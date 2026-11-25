// Almacenamiento local en IndexedDB (dentro de la app en Android y Windows).
import type { Persistence } from '../core/app';
import type { Op } from '../core/types';
import type { SyncMeta } from '../core/sync';

const DB = 'finanzas'; const VER = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('ops')) db.createObjectStore('ops', { keyPath: 'id' }); if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const done = (t: IDBTransaction) => new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });

export class IdbPersistence implements Persistence {
  private db: Promise<IDBDatabase> = open();
  async load() {
    const db = await this.db;
    const t = db.transaction(['ops', 'meta'], 'readonly');
    const ops = await new Promise<Op[]>((res, rej) => { const r = t.objectStore('ops').getAll(); r.onsuccess = () => res(r.result as Op[]); r.onerror = () => rej(r.error); });
    const meta = await new Promise<SyncMeta | null>((res, rej) => { const r = t.objectStore('meta').get('sync'); r.onsuccess = () => res((r.result as SyncMeta) ?? null); r.onerror = () => rej(r.error); });
    try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
    return { ops, meta };
  }
  async saveOps(ops: Op[]) { if (!ops.length) return; const db = await this.db; const t = db.transaction('ops', 'readwrite'); const s = t.objectStore('ops'); for (const o of ops) s.put(o); await done(t); }
  async saveMeta(m: SyncMeta) { const db = await this.db; const t = db.transaction('meta', 'readwrite'); t.objectStore('meta').put(JSON.parse(JSON.stringify(m)), 'sync'); await done(t); }
  async clear() { const db = await this.db; const t = db.transaction(['ops', 'meta'], 'readwrite'); t.objectStore('ops').clear(); t.objectStore('meta').clear(); await done(t); }
}
