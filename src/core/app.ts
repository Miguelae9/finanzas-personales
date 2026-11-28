// Controlador: une el registro de operaciones, el almacenamiento local y la carpeta de sincronización.
import { Clock, Store, uid } from './store';
import { applySeeds } from './seed';
import type { Col, Collections, Conflict, Op } from './types';
import { OPS_DIR, BACKUP_DIR, parseOpsFile, opsFileName, type FolderAdapter, type SyncMeta, type OpsFile } from './sync';
import { buildBackup } from './backup';
import { Ledger } from './ledger';
import { dueRecurring } from './recurring';
import { today } from './types';

export interface Persistence {
  load(): Promise<{ ops: Op[]; meta: SyncMeta | null }>;
  saveOps(ops: Op[]): Promise<void>;
  saveMeta(meta: SyncMeta): Promise<void>;
  clear?(): Promise<void>;
}

export class MemoryPersistence implements Persistence {
  ops = new Map<string, Op>(); meta: SyncMeta | null = null;
  async load() { return { ops: [...this.ops.values()], meta: this.meta ? structuredClone(this.meta) : null }; }
  async saveOps(ops: Op[]) { for (const o of ops) this.ops.set(o.id, o); }
  async saveMeta(m: SyncMeta) { this.meta = structuredClone(m); }
}

export interface SyncReport { wrote: number; files: number; ops: number; newConflicts: number; error?: string; devices: string[] }

export class FinanzasApp {
  store!: Store;
  meta!: SyncMeta;
  private flushTimer: any = null;
  private syncing: Promise<SyncReport> | null = null;
  onChange = new Set<() => void>();

  constructor(public persistence: Persistence, public folder: FolderAdapter, private opts: { deviceName?: string; platform?: string; now?: () => number; autoFlushMs?: number } = {}) {}

  async init() {
    const { ops, meta } = await this.persistence.load();
    this.meta = meta ?? {
      deviceId: uid('d').slice(0, 13), deviceName: this.opts.deviceName ?? 'Dispositivo', applied: [], pending: [], seq: 0,
      conflicts: [], peers: {}, badFiles: {},
    };
    this.meta.badFiles ??= {}; this.meta.peers ??= {}; this.meta.conflicts ??= [];
    this.store = new Store(new Clock(this.meta.deviceId, this.opts.now));
    applySeeds(this.store);
    // reaplicar en orden HLC para reconstruir el estado
    ops.sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0));
    for (const op of ops) this.store.apply(op, { detectConflicts: false });
    this.store.conflicts = this.meta.conflicts;
    if (!meta) await this.persistence.saveMeta(this.meta);
    this.store.subscribe(() => this.onChange.forEach(f => f()));
    return this;
  }

  get isEmpty() { return this.store.list('tx').length === 0 && this.store.list('loan').length === 0 && this.store.list('position').length === 0 && this.store.list('account').length <= 1; }

  /** Guarda varios cambios como un solo bloque (p. ej. venta + compra vinculadas). */
  async commit(changes: Array<{ col: Col; rid: string; data: unknown | null }>) {
    const ops: Op[] = [];
    for (const c of changes) ops.push(this.store.write(c.col, c.rid, c.data as any));
    await this.persistence.saveOps(ops);
    this.meta.pending.push(...ops.map(o => o.id));
    await this.persistence.saveMeta(this.meta);
    this.store.emit();
    this.scheduleFlush();
    return ops;
  }
  put<C extends Col>(col: C, rid: string, data: Collections[C]) { return this.commit([{ col, rid, data }]); }
  del(col: Col, rid: string) { return this.commit([{ col, rid, data: null }]); }

  private scheduleFlush() {
    const ms = this.opts.autoFlushMs ?? 800;
    if (ms < 0) return;
    clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => { this.flush().catch(() => {}); }, ms);
  }

  /** Escribe en la carpeta los cambios locales pendientes (un archivo nuevo por lote). */
  async flush(): Promise<number> {
    if (!this.meta.pending.length) return 0;
    const st = await this.folder.status();
    if (!st.configured || !st.ok) return 0;
    const ids = [...this.meta.pending];
    const ops = ids.map(id => this.store.ops.get(id)).filter(Boolean) as Op[];
    const seq = ++this.meta.seq;
    const name = opsFileName(seq, (this.opts.now ?? Date.now)());
    const file: OpsFile = { format: 'finanzas-ops', v: 1, device: this.meta.deviceId, deviceName: this.meta.deviceName, createdAt: new Date().toISOString(), ops };
    try {
      await this.folder.write(`${OPS_DIR}/${this.meta.deviceId}/${name}`, JSON.stringify(file));
      await this.writeDeviceInfo();
    } catch (e: any) { this.meta.lastError = `No se pudo escribir en la carpeta: ${e?.message ?? e}`; await this.persistence.saveMeta(this.meta); throw e; }
    this.meta.applied.push(`${this.meta.deviceId}/${name}`);
    const done = new Set(ids);
    this.meta.pending = this.meta.pending.filter(id => !done.has(id));
    this.meta.lastWrite = new Date().toISOString();
    this.meta.lastError = undefined;
    await this.persistence.saveMeta(this.meta);
    this.onChange.forEach(f => f());
    return ops.length;
  }

  private async writeDeviceInfo() {
    await this.folder.write(`${OPS_DIR}/${this.meta.deviceId}/device.json`, JSON.stringify({ device: this.meta.deviceId, name: this.meta.deviceName, platform: this.opts.platform ?? this.folder.kind, lastWrite: new Date().toISOString() }));
  }

  /** Lee archivos nuevos de otros dispositivos y aplica sus cambios. */
  async ingest(): Promise<Omit<SyncReport, 'wrote'>> {
    const applied = new Set(this.meta.applied);
    const before = this.store.openConflicts().length;
    let files = 0, nOps = 0; const devices = new Set<string>();
    const newOps: Op[] = [];
    const dirs = (await this.folder.list(OPS_DIR)).filter(e => e.isDir);
    for (const d of dirs) {
      const entries = await this.folder.list(`${OPS_DIR}/${d.name}`);
      const info = entries.find(e => e.name === 'device.json');
      if (info && d.name !== this.meta.deviceId) {
        try { const j = JSON.parse(await this.folder.read(`${OPS_DIR}/${d.name}/device.json`)); this.meta.peers[d.name] = { name: j.name, platform: j.platform, lastWrite: j.lastWrite, seenAt: new Date().toISOString() }; } catch { /* se reintenta */ }
      }
      const names = entries.filter(e => !e.isDir && /^\d{15}-\d{6}\.json$/.test(e.name)).map(e => e.name).sort();
      for (const name of names) {
        const key = `${d.name}/${name}`;
        if (applied.has(key)) continue;
        let file: OpsFile;
        try { file = parseOpsFile(await this.folder.read(`${OPS_DIR}/${key}`)); }
        catch { this.meta.badFiles[key] = (this.meta.badFiles[key] ?? 0) + 1; continue; } // puede estar a medio transferir: se reintenta
        delete this.meta.badFiles[key];
        for (const op of file.ops.sort((a, b) => (a.hlc < b.hlc ? -1 : 1))) {
          if (this.store.apply(op)) { nOps++; newOps.push(op); devices.add(file.deviceName || d.name); }
        }
        this.meta.applied.push(key); applied.add(key); files++;
      }
    }
    this.meta.lastCheck = new Date().toISOString();
    if (newOps.length) {
      await this.persistence.saveOps(newOps);
      this.meta.lastApplied = { at: new Date().toISOString(), ops: nOps, files, devices: [...devices] };
    }
    this.meta.conflicts = this.store.conflicts;
    await this.persistence.saveMeta(this.meta);
    if (newOps.length) this.store.emit(); else this.onChange.forEach(f => f());
    return { files, ops: nOps, newConflicts: Math.max(0, this.store.openConflicts().length - before), devices: [...devices] };
  }

  /** Escribe pendientes, lee lo nuevo y hace copia semanal. Evita ejecuciones solapadas. */
  sync(): Promise<SyncReport> {
    if (this.syncing) return this.syncing;
    this.syncing = (async () => {
      try {
        const st = await this.folder.status();
        if (!st.configured) return { wrote: 0, files: 0, ops: 0, newConflicts: 0, devices: [], error: 'Carpeta sin configurar' };
        if (!st.ok) { this.meta.lastError = st.reason ?? 'No hay acceso a la carpeta'; await this.persistence.saveMeta(this.meta); return { wrote: 0, files: 0, ops: 0, newConflicts: 0, devices: [], error: this.meta.lastError }; }
        const wrote = await this.flush();
        const r = await this.ingest();
        await this.autoBackup().catch(() => {});
        return { wrote, ...r };
      } catch (e: any) {
        this.meta.lastError = String(e?.message ?? e); await this.persistence.saveMeta(this.meta);
        return { wrote: 0, files: 0, ops: 0, newConflicts: 0, devices: [], error: this.meta.lastError };
      } finally { this.syncing = null; }
    })();
    return this.syncing;
  }

  async autoBackup(force = false) {
    const day = new Date().toISOString().slice(0, 10);
    const last = this.meta.lastBackup ? Date.parse(this.meta.lastBackup) : 0;
    if (!force && Date.now() - last < 7 * 864e5) return false;
    if (this.isEmpty) return false;
    const name = `${BACKUP_DIR}/copia-${day}-${this.meta.deviceId}.json`;
    await this.folder.write(name, JSON.stringify(buildBackup(this.store, this.meta.deviceName)));
    this.meta.lastBackup = new Date().toISOString();
    // conservar solo las 8 copias más recientes de este dispositivo
    try {
      const mine = (await this.folder.list(BACKUP_DIR)).filter(e => e.name.endsWith(`-${this.meta.deviceId}.json`)).map(e => e.name).sort();
      if (this.folder.remove) for (const old of mine.slice(0, Math.max(0, mine.length - 8))) await this.folder.remove(`${BACKUP_DIR}/${old}`);
    } catch { /* opcional */ }
    await this.persistence.saveMeta(this.meta);
    return true;
  }

  async resolveConflict(c: Conflict, keepId: string) {
    const before = this.store.ops.size;
    this.store.resolveConflict(c, keepId);
    const newOps = [...this.store.ops.values()].slice(before);
    await this.persistence.saveOps(newOps);
    this.meta.pending.push(...newOps.map(o => o.id));
    this.meta.conflicts = this.store.conflicts;
    await this.persistence.saveMeta(this.meta);
    this.store.emit();
    this.scheduleFlush();
  }

  /** Aplica operaciones ya construidas (demo). Son deterministas: cargarlas en dos dispositivos no duplica nada. */
  async importOps(ops: Op[]) {
    const fresh = ops.filter(o => this.store.apply(o, { detectConflicts: false }));
    await this.persistence.saveOps(fresh);
    this.meta.pending.push(...fresh.map(o => o.id));
    await this.persistence.saveMeta(this.meta);
    this.store.emit(); this.scheduleFlush();
    return fresh.length;
  }

  async removeDemo() {
    const changes: Array<{ col: Col; rid: string; data: null }> = [];
    for (const col of Object.keys(this.store.winners) as Col[]) for (const [rid, op] of this.store.winners[col]) if (rid.startsWith('demo-') && op.data) changes.push({ col, rid, data: null });
    const ef = this.store.get('account', 'acc-efectivo');
    const ch: Array<{ col: Col; rid: string; data: unknown | null }> = [...changes];
    if (ef && ef.openingDate === '2026-10-04') ch.push({ col: 'account', rid: 'acc-efectivo', data: { ...ef, openingCents: 0, openingDate: '2000-01-01' } });
    if (ch.length) await this.commit(ch);
    return changes.length;
  }

  private recurringRunning = false;
  /** Registra los cobros fijos vencidos que falten. Devuelve lo creado para avisar al usuario. */
  async runRecurring(day: string = today()) {
    if (this.recurringRunning) return { created: [], pending: [] };
    this.recurringRunning = true;
    try {
      const due = dueRecurring(this.store, new Ledger(this.store), day);
      if (due.changes.length) await this.commit(due.changes);
      return { created: due.created, pending: due.pending };
    } finally { this.recurringRunning = false; }
  }

  async setDeviceName(name: string) { this.meta.deviceName = name; await this.persistence.saveMeta(this.meta); this.onChange.forEach(f => f()); }
}
