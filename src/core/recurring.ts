// Movimientos fijos: gastos, ingresos, traspasos y aportaciones que se repiten (mensual, anual o cada N meses).
// Cada cobro tiene un id determinista (fijo + periodo), así que aunque lo registren el móvil y el PC a la vez
// queda uno solo. Si el usuario borra un cobro generado, no se vuelve a crear.
import type { ISODate, Recurring, Tx } from './types';
import { today, addDays } from './types';
import type { Ledger } from './ledger';
import type { Store } from './store';
import { parseDec, decToString, priceFrom } from './money';

type WithId<T> = T & { id: string };

export const stepMonths = (r: Pick<Recurring, 'freq' | 'everyMonths'>) => (r.freq === 'mensual' ? 1 : r.freq === 'anual' ? 12 : Math.max(1, Math.floor(r.everyMonths ?? 1)));

function dateIn(y: number, m0: number, day: number): ISODate {
  const yy = y + Math.floor(m0 / 12), mm = ((m0 % 12) + 12) % 12;
  const last = new Date(yy, mm + 1, 0).getDate();
  return `${yy}-${String(mm + 1).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

export interface Occurrence { n: number; date: ISODate; key: string }

/** Cobros de la regla entre `from` y `to` (incluidos). n = número de cobro desde el primero (0, 1, 2…). */
export function occurrences(r: Recurring, from: ISODate, to: ISODate): Occurrence[] {
  const out: Occurrence[] = [];
  const [y, m] = r.startDate.split('-').map(Number);
  const step = stepMonths(r);
  for (let n = 0; n < 2400; n++) {
    if (r.maxCount && n >= r.maxCount) break;
    const date = dateIn(y, m - 1 + n * step, r.day);
    if (date > to) break;
    if (r.endDate && date > r.endDate) break;
    if (date < r.startDate || date < from) continue;
    out.push({ n, date, key: date.slice(0, 7) });
  }
  return out;
}

export const occurrenceTxId = (ruleId: string, o: Occurrence) => `rec-${ruleId}-${o.key}`;

export function nextOccurrence(r: Recurring, after: ISODate = today()) {
  return occurrences(r, after, addDays(after, 366 * Math.max(1, stepMonths(r) / 12) + 31))[0] ?? null;
}

/** Equivalente mensual (anual/12, cada N meses/N) para mostrar el total fijo al mes. */
export const monthlyEquivalent = (r: Recurring) => Math.round(r.amountCents / stepMonths(r));

export function ruleTx(l: Ledger, r: WithId<Recurring>, date: ISODate, amountCents = r.amountCents): Tx | null {
  const base = { date, amountCents, accountId: r.accountId, notes: r.notes || r.name, recurringId: r.id };
  if (r.type === 'gasto' || r.type === 'ingreso') return { ...base, type: r.type, categoryId: r.categoryId };
  if (r.type === 'traspaso') return { ...base, type: 'traspaso', toAccountId: r.toAccountId, feeCents: r.feeCents || undefined };
  // aportación: participaciones estimadas con el último precio conocido; se confirman después
  const pos = l.position(r.positionId);
  if (!pos) return null;
  const st = l.positionState(pos, date);
  if (!st.price || st.price <= 0n) return null;
  const units = (BigInt(amountCents) * 10n ** 24n / 100n) / st.price; // escala 1e12
  if (units <= 0n) return null;
  return { ...base, type: 'compra', positionId: pos.id, units: decToString(units), feeCents: r.feeCents || undefined, unitsPending: true };
}

export interface DueResult {
  changes: Array<{ col: 'tx'; rid: string; data: Tx }>;
  created: Array<{ rule: WithId<Recurring>; date: ISODate }>;
  pending: Array<{ rule: WithId<Recurring>; occ: Occurrence; rid: string; reason: 'confirmar' | 'sin-precio' }>;
}

/** Cobros vencidos (fecha ≤ hoy) que aún no existen. Los que piden confirmación quedan pendientes. */
export function dueRecurring(store: Store, l: Ledger, day: ISODate = today()): DueResult {
  const res: DueResult = { changes: [], created: [], pending: [] };
  for (const r of store.list('recurring')) {
    if (r.paused) continue;
    for (const o of occurrences(r, r.generateFrom, day)) {
      const rid = occurrenceTxId(r.id, o);
      if (store.winners.tx.has(rid)) continue; // ya registrado, editado o borrado a propósito
      if (r.confirm) { res.pending.push({ rule: r, occ: o, rid, reason: 'confirmar' }); continue; }
      const tx = ruleTx(l, r, o.date);
      if (!tx) { res.pending.push({ rule: r, occ: o, rid, reason: 'sin-precio' }); continue; }
      res.changes.push({ col: 'tx', rid, data: tx });
      res.created.push({ rule: r, date: o.date });
    }
  }
  return res;
}

export interface Upcoming { rule: WithId<Recurring>; date: ISODate; amountCents: number; sign: 1 | -1 }

/** Próximos cobros desde mañana (o desde `from`) durante `days` días. */
export function upcoming(store: Store, days = 31, from: ISODate = addDays(today(), 1)): Upcoming[] {
  const to = addDays(from, days - 1);
  const out: Upcoming[] = [];
  for (const r of store.list('recurring')) {
    if (r.paused) continue;
    for (const o of occurrences(r, r.generateFrom > from ? r.generateFrom : from, to)) {
      if (store.winners.tx.has(occurrenceTxId(r.id, o))) continue;
      out.push({ rule: r, date: o.date, amountCents: r.amountCents, sign: r.type === 'ingreso' ? 1 : -1 });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.rule.name.localeCompare(b.rule.name)));
}

export interface ShortfallWarning { accountId: string; date: ISODate; rule: WithId<Recurring>; balanceAfter: number; needed: number }

/** Simula los saldos con los cobros previstos y avisa del primero que dejaría cada cuenta en negativo. */
export function forecastShortfalls(store: Store, l: Ledger, days = 31): ShortfallWarning[] {
  const bal = new Map(l.accounts.map(a => [a.id, l.accountBalance(a)]));
  const warned = new Set<string>(); const out: ShortfallWarning[] = [];
  for (const u of upcoming(store, days, today())) {
    const r = u.rule;
    const fee = r.feeCents ?? 0;
    const move = (id: string | undefined, d: number) => { if (id && bal.has(id)) bal.set(id, bal.get(id)! + d); };
    if (r.type === 'ingreso') { move(r.accountId, r.amountCents); continue; }
    move(r.accountId, -(r.amountCents + fee));
    if (r.type === 'traspaso') move(r.toAccountId, r.amountCents);
    const b = bal.get(r.accountId);
    if (b !== undefined && b < 0 && !warned.has(r.accountId)) {
      warned.add(r.accountId);
      out.push({ accountId: r.accountId, date: u.date, rule: r, balanceAfter: b, needed: -b });
    }
  }
  return out;
}

export function describeFreq(r: Pick<Recurring, 'freq' | 'everyMonths' | 'day' | 'startDate'>) {
  const mes = (d: string) => new Date(d + 'T00:00').toLocaleDateString('es-ES', { month: 'long' });
  const day = r.day >= 29 ? `${r.day} (o el último día del mes)` : String(r.day);
  if (r.freq === 'mensual') return `El día ${day} de cada mes`;
  if (r.freq === 'anual') return `Cada año, el ${r.day} de ${mes(r.startDate)}`;
  return `Cada ${stepMonths(r)} meses, el día ${day}`;
}

export { parseDec, priceFrom };
