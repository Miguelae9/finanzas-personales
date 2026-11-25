// CSV de movimientos (gastos, ingresos y traspasos). Separador ";" y coma decimal, compatible con Excel en español.
import type { Tx, TxType, ISODate } from './types';
import { isISODate } from './types';
import { centsToInput, parseEuro } from './money';
import type { Ledger } from './ledger';

export const CSV_HEADER = ['id', 'fecha', 'tipo', 'importe', 'cuenta', 'cuenta_destino', 'categoria', 'notas'];
const CSV_TYPES: TxType[] = ['gasto', 'ingreso', 'traspaso'];

function esc(v: string) { return /[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }

export function exportCsv(l: Ledger, filter?: (t: Tx & { id: string }) => boolean): string {
  const rows = [CSV_HEADER.join(';')];
  const txs = l.txs.filter(t => CSV_TYPES.includes(t.type) && (!filter || filter(t))).slice().reverse();
  for (const t of txs) {
    rows.push([t.id, t.date, t.type, centsToInput(t.amountCents), l.account(t.accountId)?.name ?? '', t.toAccountId ? l.account(t.toAccountId)?.name ?? '' : '', l.category(t.categoryId)?.name ?? '', t.notes ?? ''].map(esc).join(';'));
  }
  return '﻿' + rows.join('\r\n') + '\r\n';
}

export function parseCsvText(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  const counts = [';', ',', '\t'].map(d => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 1 ? counts[0][0] : ';';
  const rows: string[][] = []; let row: string[] = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

const HEADER_ALIASES: Record<string, string[]> = {
  id: ['id'],
  fecha: ['fecha', 'date', 'dia'],
  tipo: ['tipo', 'type'],
  importe: ['importe', 'monto', 'cantidad', 'amount', 'valor'],
  cuenta: ['cuenta', 'account', 'origen', 'cuenta_origen'],
  cuenta_destino: ['cuenta_destino', 'destino', 'to'],
  categoria: ['categoria', 'category', 'fuente'],
  notas: ['notas', 'nota', 'notes', 'concepto', 'descripcion'],
};

export function parseDateFlexible(s: string): ISODate | null {
  s = s.trim();
  if (isISODate(s)) return s;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/);
  if (m) { const d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; return isISODate(d) ? d : null; }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; const d = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return isISODate(d) ? d : null; }
  return null;
}

export type RowStatus = 'nuevo' | 'duplicado' | 'actualiza' | 'error';
export interface PreviewRow {
  line: number; cells: string[]; status: RowStatus; problems: string[]; warnings: string[]; include: boolean;
  id?: string; tx?: Tx; newCategory?: { name: string; kind: 'gasto' | 'ingreso' };
}
export interface Preview { rows: PreviewRow[]; header: string[]; error?: string; summary: Record<RowStatus, number> }

export function fingerprint(t: Pick<Tx, 'date' | 'type' | 'amountCents' | 'accountId' | 'toAccountId' | 'categoryId' | 'notes'>) {
  return [t.date, t.type, t.amountCents, t.accountId, t.toAccountId ?? '', t.categoryId ?? '', norm(t.notes ?? '')].join('|');
}

export function previewCsv(text: string, l: Ledger, defaultAccountId: string): Preview {
  const all = parseCsvText(text);
  const summary: Record<RowStatus, number> = { nuevo: 0, duplicado: 0, actualiza: 0, error: 0 };
  if (!all.length) return { rows: [], header: [], error: 'El archivo está vacío.', summary };
  const header = all[0].map(h => norm(h).replace(/ /g, '_'));
  const idx: Record<string, number> = {};
  for (const [k, al] of Object.entries(HEADER_ALIASES)) { const i = header.findIndex(h => al.includes(h)); if (i >= 0) idx[k] = i; }
  if (idx.fecha === undefined || idx.importe === undefined) return { rows: [], header, error: 'Faltan columnas obligatorias: necesito al menos «fecha» e «importe».', summary };

  const accByName = new Map(l.accounts.map(a => [norm(a.name), a.id]));
  const catByName = new Map(l.categories.map(c => [`${c.kind}|${norm(c.name)}`, c.id]));
  const byId = new Map(l.txs.map(t => [t.id, t]));
  const existing = new Map<string, number>();
  for (const t of l.txs) { const fp = fingerprint(t); existing.set(fp, (existing.get(fp) ?? 0) + 1); }
  const pendingNewCats = new Map<string, string>();

  const rows: PreviewRow[] = [];
  all.slice(1).forEach((cells, i) => {
    const get = (k: string) => (idx[k] !== undefined ? (cells[idx[k]] ?? '').trim() : '');
    const problems: string[] = []; const warnings: string[] = [];
    const date = parseDateFlexible(get('fecha'));
    if (!date) problems.push(`Fecha no válida: «${get('fecha')}»`);
    let amount = parseEuro(get('importe'));
    if (amount === null) problems.push(`Importe no válido: «${get('importe')}»`);
    let type = norm(get('tipo')) as TxType;
    if (!get('tipo')) type = amount !== null && amount < 0 ? 'gasto' : 'ingreso';
    if (!CSV_TYPES.includes(type)) problems.push(`Tipo no admitido: «${get('tipo')}» (usa gasto, ingreso o traspaso)`);
    if (amount !== null) { if (amount < 0) amount = -amount; if (amount === 0) problems.push('El importe es 0'); }
    let accountId = defaultAccountId;
    const accName = get('cuenta');
    if (accName) { const a = accByName.get(norm(accName)); if (a) accountId = a; else warnings.push(`Cuenta «${accName}» no existe: se usará ${l.account(defaultAccountId)?.name}`); }
    let toAccountId: string | undefined;
    if (type === 'traspaso') {
      const n = get('cuenta_destino'); toAccountId = n ? accByName.get(norm(n)) : undefined;
      if (!toAccountId) problems.push(`Traspaso sin cuenta de destino válida${n ? `: «${n}»` : ''}`);
      else if (toAccountId === accountId) problems.push('Origen y destino son la misma cuenta');
    }
    let categoryId: string | undefined; let newCategory: PreviewRow['newCategory'];
    if (type === 'gasto' || type === 'ingreso') {
      const cn = get('categoria');
      if (cn) {
        const key = `${type}|${norm(cn)}`;
        categoryId = catByName.get(key) ?? pendingNewCats.get(key);
        if (!categoryId) { categoryId = `cat-imp-${norm(cn).replace(/[^a-z0-9]+/g, '-')}-${type}`; pendingNewCats.set(key, categoryId); newCategory = { name: cn, kind: type }; warnings.push(`Se creará la categoría «${cn}»`); }
      } else { categoryId = type === 'gasto' ? 'cat-extras' : 'cat-in-otros'; warnings.push('Sin categoría: se usará ' + (type === 'gasto' ? 'Extras' : 'Otros ingresos')); }
    }
    const notes = get('notas') || undefined;
    const id = get('id') || undefined;
    const row: PreviewRow = { line: i + 2, cells, status: 'nuevo', problems, warnings, include: true, id, newCategory };
    if (problems.length) { row.status = 'error'; row.include = false; }
    else {
      const tx: Tx = { type, date: date!, amountCents: amount!, accountId, toAccountId, categoryId, notes };
      row.tx = tx;
      const prev = id ? byId.get(id) : undefined;
      if (prev) {
        const same = fingerprint(prev) === fingerprint(tx);
        row.status = same ? 'duplicado' : 'actualiza'; row.include = !same;
        if (same) warnings.push('Ya existe (mismo id)'); else warnings.push('Ya existe con otros datos: se actualizará');
      } else {
        const fp = fingerprint(tx); const n = existing.get(fp) ?? 0;
        if (n > 0) { existing.set(fp, n - 1); row.status = 'duplicado'; row.include = false; warnings.push('Posible duplicado: ya hay un movimiento idéntico. Márcalo si es otro distinto.'); }
      }
    }
    summary[row.status]++;
    rows.push(row);
  });
  return { rows, header, summary };
}

export function importChanges(p: Preview, makeId: () => string, existingIds: Set<string>) {
  const changes: Array<{ col: 'tx' | 'category'; rid: string; data: unknown }> = [];
  const createdCats = new Set<string>();
  let order = 500;
  for (const r of p.rows) {
    if (!r.include || !r.tx) continue;
    if (r.tx.categoryId?.startsWith('cat-imp-') && !createdCats.has(r.tx.categoryId)) {
      const nc = p.rows.find(x => x.tx?.categoryId === r.tx!.categoryId && x.newCategory)?.newCategory;
      if (nc) { changes.push({ col: 'category', rid: r.tx.categoryId, data: { name: nc.name, kind: nc.kind, icon: '🏷️', color: '#8d99ae', examples: '', order: order++ } }); createdCats.add(r.tx.categoryId); }
    }
    const rid = r.status === 'actualiza' && r.id ? r.id : r.id && !existingIds.has(r.id) ? r.id : makeId();
    changes.push({ col: 'tx', rid, data: r.tx });
  }
  return changes;
}
