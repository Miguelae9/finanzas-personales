// Registro de operaciones con reloj lógico híbrido (HLC).
// Cada cambio es una operación inmutable. El estado de un registro es la operación con mayor HLC
// (último escritor gana, determinista en todos los dispositivos). Si dos versiones no descienden una
// de otra, se registra un conflicto para que el usuario pueda revisarlo y elegir.
import type { Col, Collections, Conflict, Op } from './types';
import { COLS } from './types';

export function uid(prefix = ''): string {
  const c = (globalThis as any).crypto;
  if (c?.randomUUID) return prefix + c.randomUUID().replace(/-/g, '').slice(0, 20);
  return prefix + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export class Clock {
  private ms = 0; private c = 0;
  constructor(public dev: string, private now: () => number = () => Date.now()) {}
  tick(): string {
    const t = this.now();
    if (t > this.ms) { this.ms = t; this.c = 0; } else this.c++;
    return this.fmt();
  }
  observe(hlc: string) {
    const [msS, cS] = hlc.split(':');
    const ms = parseInt(msS, 10), c = parseInt(cS, 36);
    if (!Number.isFinite(ms)) return;
    if (ms > this.ms || (ms === this.ms && c > this.c)) { this.ms = ms; this.c = c; }
  }
  private fmt() { return `${String(this.ms).padStart(15, '0')}:${this.c.toString(36).padStart(4, '0')}:${this.dev}`; }
}

const newer = (a: Op, b: Op) => (a.hlc === b.hlc ? a.id > b.id : a.hlc > b.hlc);

export type Records = { [K in Col]: Map<string, Op> };

export class Store {
  ops = new Map<string, Op>();
  winners: Records = Object.fromEntries(COLS.map(c => [c, new Map()])) as Records;
  conflicts: Conflict[] = [];
  private listeners = new Set<() => void>();
  version = 0;

  constructor(public clock: Clock) {}

  get dev() { return this.clock.dev; }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.version++; this.listeners.forEach(f => f()); }

  get<C extends Col>(col: C, rid: string): Collections[C] | undefined {
    const op = this.winners[col].get(rid);
    return op && op.data ? (op.data as Collections[C]) : undefined;
  }
  list<C extends Col>(col: C): Array<Collections[C] & { id: string }> {
    const out: Array<Collections[C] & { id: string }> = [];
    for (const [rid, op] of this.winners[col]) if (op.data) out.push({ ...(op.data as Collections[C]), id: rid });
    return out;
  }
  headId(col: Col, rid: string) { return this.winners[col].get(rid)?.id ?? null; }

  /** Crea una operación local (alta/edición/borrado). Devuelve la operación. */
  write<C extends Col>(col: C, rid: string, data: Collections[C] | null): Op {
    const op: Op = { id: uid('o'), hlc: this.clock.tick(), dev: this.dev, col, rid, data: data ? clean(data) : null, prev: this.headId(col, rid) };
    this.apply(op);
    return op;
  }

  /** Aplica una operación (local o recibida). Idempotente. Devuelve true si era nueva. */
  apply(op: Op, opts: { detectConflicts?: boolean } = {}): boolean {
    if (this.ops.has(op.id)) return false;
    if (!COLS.includes(op.col)) return false;
    this.ops.set(op.id, op);
    this.clock.observe(op.hlc);
    const map = this.winners[op.col];
    const cur = map.get(op.rid);
    if (!cur) { map.set(op.rid, op); }
    else {
      const concurrent = !this.isAncestor(cur.id, op) && !this.isAncestor(op.id, cur);
      const winner = newer(op, cur) ? op : cur;
      const loser = winner === op ? cur : op;
      map.set(op.rid, winner);
      if (concurrent && opts.detectConflicts !== false && !isNoop(winner, loser)) {
        this.conflicts = this.conflicts.filter(c => !(c.col === op.col && c.rid === op.rid && !c.resolved));
        this.conflicts.push({ col: op.col, rid: op.rid, winnerId: winner.id, loserId: loser.id, detectedAt: new Date().toISOString() });
      }
    }
    this.closeSettledConflicts(op.col, op.rid);
    return true;
  }

  /** ¿Es `ancestorId` un antepasado (o la misma versión) de `op` siguiendo la cadena prev? */
  isAncestor(ancestorId: string, op: Op): boolean {
    let cur: Op | undefined = op; let guard = 0;
    while (cur && guard++ < 10000) {
      if (cur.id === ancestorId) return true;
      if (!cur.prev) return false;
      cur = this.ops.get(cur.prev);
    }
    return false;
  }

  /** Un conflicto queda cerrado si alguien ha escrito una versión nueva que desciende de ambas o del ganador tras verlo. */
  private closeSettledConflicts(col: Col, rid: string) {
    const head = this.winners[col].get(rid);
    if (!head) return;
    for (const c of this.conflicts) {
      if (c.resolved || c.col !== col || c.rid !== rid) continue;
      if (head.id !== c.winnerId && (this.isAncestor(c.winnerId, head) || this.isAncestor(c.loserId, head))) c.resolved = true;
    }
  }

  openConflicts() { return this.conflicts.filter(c => !c.resolved); }

  /** Resolver: mantener la versión `keepId` (ganadora o perdedora). Crea una versión nueva que desciende del ganador. */
  resolveConflict(c: Conflict, keepId: string) {
    const keep = this.ops.get(keepId);
    c.resolved = true;
    if (!keep) return;
    const op: Op = { id: uid('o'), hlc: this.clock.tick(), dev: this.dev, col: c.col, rid: c.rid, data: keep.data, prev: this.headId(c.col, c.rid) };
    this.apply(op, { detectConflicts: false });
  }
}

function isNoop(a: Op, b: Op) { return JSON.stringify(a.data) === JSON.stringify(b.data); }

function clean<T>(data: T): T {
  // elimina undefined y cadenas vacías opcionales para que los datos sean estables
  const o: any = {};
  for (const [k, v] of Object.entries(data as any)) if (v !== undefined) o[k] = v;
  return o;
}
