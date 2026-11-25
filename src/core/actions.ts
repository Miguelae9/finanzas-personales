// Operaciones de alto nivel con validación. Devuelven los cambios a guardar en un solo bloque.
import type { Tx, Loan, ISODate, Valuation } from './types';
import { uid } from './store';
import type { Ledger } from './ledger';
import { parseDec, decToString, priceFrom } from './money';
import type { FinanzasApp } from './app';

export class ValidationError extends Error {}
const need = (cond: unknown, msg: string) => { if (!cond) throw new ValidationError(msg); };

export function checkTx(t: Tx, l: Ledger) {
  need(/^\d{4}-\d{2}-\d{2}$/.test(t.date), 'Fecha no válida.');
  need(Number.isSafeInteger(t.amountCents) && (t.type === 'ajuste' ? t.amountCents !== 0 : t.amountCents > 0), 'El importe debe ser mayor que 0.');
  need(l.account(t.accountId), 'Elige una cuenta.');
  if (t.type === 'gasto' || t.type === 'ingreso') need(l.category(t.categoryId), 'Elige una categoría.');
  if (t.type === 'traspaso') { need(l.account(t.toAccountId), 'Elige la cuenta de destino.'); need(t.toAccountId !== t.accountId, 'El origen y el destino deben ser distintos.'); }
  if (t.type === 'compra' || t.type === 'venta') { need(l.position(t.positionId), 'Elige la inversión.'); const u = parseDec(t.units); need(u !== null && u > 0n, 'Indica las unidades (pueden ser decimales).'); }
  if (t.feeCents !== undefined) need(Number.isSafeInteger(t.feeCents) && t.feeCents >= 0, 'La comisión no es válida.');
  if (t.type === 'devolucion') need(l.loans.find(x => x.id === t.loanId), 'Elige el préstamo.');
}

export async function saveTx(app: FinanzasApp, l: Ledger, t: Tx, id?: string) {
  checkTx(t, l);
  if (t.type === 'devolucion' && t.loanId) {
    const st = l.loanStates().find(s => s.id === t.loanId)!;
    const already = id ? st.repayments.find(r => r.id === id)?.amountCents ?? 0 : 0;
    need(t.amountCents <= st.pendingCents + already, `La devolución supera lo pendiente (${(st.pendingCents + already) / 100} €).`);
  }
  const rid = id ?? uid('t');
  await app.put('tx', rid, t);
  return rid;
}

export async function deleteTx(app: FinanzasApp, l: Ledger, id: string) {
  const t = l.txs.find(x => x.id === id);
  if (!t) return;
  // las compraventas vinculadas se borran juntas
  const ids = t.linkId ? l.txs.filter(x => x.linkId === t.linkId).map(x => x.id) : [id];
  await app.commit(ids.map(rid => ({ col: 'tx', rid, data: null })));
}

export interface SwapInput {
  date: ISODate;
  sell: { positionId: string; units: string; amountCents: number; feeCents: number; accountId: string };
  buy: { positionId: string; units: string; amountCents: number; feeCents: number; accountId: string };
  transferFeeCents?: number;
  notes?: string;
}

/** Venta de una inversión vinculada a la compra de otra (p. ej. Bitcoin → MSCI World).
 * Si el dinero de la venta llega a una cuenta y la compra se paga desde otra, se añade el traspaso entre ambas. */
export function swapChanges(l: Ledger, s: SwapInput) {
  const linkId = uid('k');
  const sell: Tx = { type: 'venta', date: s.date, amountCents: s.sell.amountCents, accountId: s.sell.accountId, positionId: s.sell.positionId, units: s.sell.units, feeCents: s.sell.feeCents || undefined, linkId, notes: s.notes };
  const buy: Tx = { type: 'compra', date: s.date, amountCents: s.buy.amountCents, accountId: s.buy.accountId, positionId: s.buy.positionId, units: s.buy.units, feeCents: s.buy.feeCents || undefined, linkId, notes: s.notes };
  checkTx(sell, l); checkTx(buy, l);
  need(s.sell.positionId !== s.buy.positionId, 'Elige dos inversiones distintas.');
  const st = l.positionState(l.position(s.sell.positionId)!);
  need((parseDec(s.sell.units) ?? 0n) <= st.units, 'No puedes vender más unidades de las que tienes.');
  const changes: Array<{ col: 'tx'; rid: string; data: Tx }> = [{ col: 'tx', rid: uid('t'), data: sell }];
  if (s.sell.accountId !== s.buy.accountId) {
    const net = s.sell.amountCents - (s.sell.feeCents || 0);
    if (net > 0) changes.push({ col: 'tx', rid: uid('t'), data: { type: 'traspaso', date: s.date, amountCents: net, accountId: s.sell.accountId, toAccountId: s.buy.accountId, feeCents: s.transferFeeCents || undefined, linkId, notes: s.notes ?? 'Traspaso de la venta a la compra' } });
  }
  changes.push({ col: 'tx', rid: uid('t'), data: buy });
  return { linkId, changes };
}

export function checkLoan(loan: Loan, l: Ledger) {
  need(loan.person.trim(), 'Indica a quién has prestado.');
  need(Number.isSafeInteger(loan.amountCents) && loan.amountCents > 0, 'El importe debe ser mayor que 0.');
  need(l.account(loan.accountId), 'Elige de qué cuenta salió el dinero.');
  need(/^\d{4}-\d{2}-\d{2}$/.test(loan.date), 'Fecha no válida.');
}

/** Nueva valoración: admite precio por unidad o valor total. */
export function valuationFrom(l: Ledger, positionId: string, date: ISODate, input: { price?: string; totalCents?: number }, note?: string): Valuation {
  const pos = l.position(positionId); need(pos, 'Inversión no encontrada.');
  let price: bigint | null = null;
  if (input.price) price = parseDec(input.price);
  else if (input.totalCents !== undefined) {
    const units = l.positionState(pos!, date).units;
    need(units > 0n, 'No tienes unidades en esa fecha: introduce el precio por unidad.');
    price = priceFrom(input.totalCents, units);
  }
  need(price !== null && price >= 0n, 'Indica el precio por unidad o el valor total.');
  return { positionId, date, price: decToString(price!), note };
}
