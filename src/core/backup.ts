// Copia completa en JSON: todos los registros con sus ids, así se conservan las relaciones
// (movimiento → cuenta/categoría/posición/préstamo, venta ↔ compra vinculadas, valoración → posición).
import type { Col } from './types';
import { COLS } from './types';
import type { Store } from './store';

export interface Backup {
  format: 'finanzas-backup';
  version: 1;
  exportedAt: string;
  device?: string;
  records: Partial<Record<Col, Record<string, unknown>>>;
}

export function buildBackup(store: Store, device?: string): Backup {
  const records: Backup['records'] = {};
  for (const col of COLS) {
    const r: Record<string, unknown> = {};
    for (const [rid, op] of store.winners[col]) if (op.data) r[rid] = op.data;
    records[col] = r;
  }
  return { format: 'finanzas-backup', version: 1, exportedAt: new Date().toISOString(), device, records };
}

export function parseBackup(text: string): Backup {
  let j: any;
  try { j = JSON.parse(text); } catch { throw new Error('El archivo no es un JSON válido.'); }
  if (!j || j.format !== 'finanzas-backup' || typeof j.records !== 'object') throw new Error('El archivo no es una copia de seguridad de esta app.');
  return j as Backup;
}

export interface RestorePlan { changes: Array<{ col: Col; rid: string; data: unknown | null }>; counts: Record<string, number>; removed: number; warnings: string[] }

/** Plan de restauración que deja los datos exactamente como en la copia (sustituye lo actual). */
export function planRestore(store: Store, b: Backup): RestorePlan {
  const changes: RestorePlan['changes'] = []; const counts: Record<string, number> = {}; let removed = 0; const warnings: string[] = [];
  const recs = b.records;
  const has = (col: Col, id?: string) => !!id && !!recs[col] && id in (recs[col] as object);
  for (const col of COLS) {
    const incoming = (recs[col] ?? {}) as Record<string, any>;
    counts[col] = Object.keys(incoming).length;
    for (const [rid, op] of store.winners[col]) if (op.data && !(rid in incoming)) { changes.push({ col, rid, data: null }); removed++; }
    for (const [rid, data] of Object.entries(incoming)) {
      const cur = store.winners[col].get(rid)?.data;
      if (JSON.stringify(cur) !== JSON.stringify(data)) changes.push({ col, rid, data });
    }
  }
  // comprobación de relaciones
  for (const [id, t] of Object.entries((recs.tx ?? {}) as Record<string, any>)) {
    if (t.accountId && !has('account', t.accountId)) warnings.push(`Movimiento ${id}: cuenta inexistente`);
    if (t.positionId && !has('position', t.positionId)) warnings.push(`Movimiento ${id}: posición inexistente`);
    if (t.loanId && !has('loan', t.loanId)) warnings.push(`Movimiento ${id}: préstamo inexistente`);
  }
  return { changes, counts, removed, warnings };
}
