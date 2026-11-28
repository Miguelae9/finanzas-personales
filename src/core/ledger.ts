// Cálculos derivados: saldos, posiciones, totales, distribución y evolución.
// Nada de esto se guarda: se recalcula a partir de los registros, así los dispositivos siempre cuadran.
import type { Account, AssetClass, ISODate, Loan, Position, Targets, Tx, Valuation, Category, Recurring } from './types';
import { addDays, today } from './types';
import { parseDec, valueCents, priceFrom, mulDivCents, type Cents } from './money';
import type { Store } from './store';

type WithId<T> = T & { id: string };

export interface PositionState {
  id: string; pos: WithId<Position>;
  units: bigint; costCents: Cents; valueCents: Cents; price: bigint | null; priceDate: ISODate | null; priceSource: 'valoración' | 'operación' | 'coste' ;
  gainCents: Cents;
}
export interface AccountState { id: string; acc: WithId<Account>; balanceCents: Cents }
export interface LoanState { id: string; loan: WithId<Loan>; repaidCents: Cents; pendingCents: Cents; status: 'pendiente' | 'parcial' | 'devuelto'; repayments: WithId<Tx>[] }

export const bucketOf = (c: AssetClass): 'funds' | 'other' => (c === 'fondo' ? 'funds' : 'other');
export const ASSET_CLASS_LABEL: Record<AssetClass, string> = { fondo: 'Fondo', etf: 'ETF', accion: 'Acción', cripto: 'Cripto', otro: 'Otro' };

export class Ledger {
  readonly accounts: WithId<Account>[];
  readonly positions: WithId<Position>[];
  readonly txs: WithId<Tx>[];
  readonly loans: WithId<Loan>[];
  readonly valuations: WithId<Valuation>[];
  readonly categories: WithId<Category>[];
  readonly targets: Targets;
  readonly recurrings: WithId<Recurring>[];

  constructor(store: Store) {
    this.accounts = store.list('account').sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.platform.localeCompare(b.platform) || a.name.localeCompare(b.name));
    this.positions = store.list('position').sort((a, b) => a.platform.localeCompare(b.platform) || a.name.localeCompare(b.name));
    this.txs = store.list('tx').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
    this.loans = store.list('loan').sort((a, b) => (a.date < b.date ? 1 : -1));
    this.valuations = store.list('valuation');
    this.categories = store.list('category').sort((a, b) => a.order - b.order);
    this.recurrings = store.list('recurring').sort((a, b) => a.name.localeCompare(b.name));
    const t = store.get('settings', 'targets') as Targets | undefined;
    this.targets = t ?? DEFAULT_TARGETS;
  }

  account(id?: string) { return this.accounts.find(a => a.id === id); }
  category(id?: string) { return this.categories.find(c => c.id === id); }
  position(id?: string) { return this.positions.find(p => p.id === id); }

  accountBalance(acc: WithId<Account>, at: ISODate = '9999-12-31'): Cents {
    if (acc.openingDate > at) return 0;
    let b = acc.openingCents;
    const counts = (d: ISODate) => d >= acc.openingDate && d <= at;
    for (const t of this.txs) {
      if (!counts(t.date)) continue;
      const fee = t.feeCents ?? 0;
      if (t.accountId === acc.id) {
        switch (t.type) {
          case 'gasto': b -= t.amountCents; break;
          case 'ingreso': case 'devolucion': b += t.amountCents; break;
          case 'traspaso': case 'compra': b -= t.amountCents + fee; break;
          case 'venta': b += t.amountCents - fee; break;
          case 'ajuste': b += t.amountCents; break;
        }
      }
      if (t.type === 'traspaso' && t.toAccountId === acc.id) b += t.amountCents;
    }
    for (const l of this.loans) if (l.accountId === acc.id && counts(l.date)) b -= l.amountCents;
    return b;
  }

  accountStates(at?: ISODate): AccountState[] {
    return this.accounts.filter(a => !a.archived || this.accountBalance(a, at) !== 0).map(a => ({ id: a.id, acc: a, balanceCents: this.accountBalance(a, at) }));
  }

  positionState(pos: WithId<Position>, at: ISODate = '9999-12-31'): PositionState {
    let units = 0n, cost = 0;
    let price: bigint | null = null, priceDate: ISODate | null = null, src: PositionState['priceSource'] = 'coste';
    if (pos.openingDate <= at) { units = parseDec(pos.openingUnits) ?? 0n; cost = pos.openingCostCents; }
    const trades = this.txs.filter(t => t.positionId === pos.id && (t.type === 'compra' || t.type === 'venta') && t.date >= pos.openingDate && t.date <= at)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
    for (const t of trades) {
      const u = parseDec(t.units) ?? 0n;
      if (t.type === 'compra') { units += u; cost += t.amountCents + (t.feeCents ?? 0); }
      else { const before = units; if (before > 0n) cost -= mulDivCents(cost, u < before ? u : before, before); units -= u; }
      const p = priceFrom(t.amountCents, u);
      if (p !== null && (!priceDate || t.date >= priceDate)) { price = p; priceDate = t.date; src = 'operación'; }
    }
    for (const v of this.valuations) {
      if (v.positionId !== pos.id || v.date > at) continue;
      const p = parseDec(v.price);
      if (p === null) continue;
      if (!priceDate || v.date >= priceDate) { price = p; priceDate = v.date; src = 'valoración'; }
    }
    if (units <= 0n) { units = units < 0n ? units : 0n; if (units === 0n) cost = 0; }
    const value = price !== null ? valueCents(units, price) : cost;
    return { id: pos.id, pos, units, costCents: cost, valueCents: value, price, priceDate, priceSource: price !== null ? src : 'coste', gainCents: value - cost };
  }

  positionStates(at?: ISODate): PositionState[] {
    return this.positions.map(p => this.positionState(p, at)).filter(s => !s.pos.archived || s.units !== 0n);
  }

  loanStates(): LoanState[] {
    return this.loans.map(l => {
      const reps = this.txs.filter(t => t.type === 'devolucion' && t.loanId === l.id);
      const repaid = reps.reduce((s, t) => s + t.amountCents, 0);
      const pending = Math.max(0, l.amountCents - repaid);
      return { id: l.id, loan: l, repaidCents: repaid, pendingCents: pending, status: pending === 0 ? 'devuelto' : repaid > 0 ? 'parcial' : 'pendiente', repayments: reps };
    });
  }

  loansPending(at: ISODate = '9999-12-31'): Cents {
    let s = 0;
    for (const l of this.loans) {
      if (l.date > at) continue;
      const rep = this.txs.filter(t => t.type === 'devolucion' && t.loanId === l.id && t.date <= at).reduce((a, t) => a + t.amountCents, 0);
      s += Math.max(0, l.amountCents - rep);
    }
    return s;
  }

  worth(at?: ISODate) {
    const liquid = this.accounts.reduce((s, a) => s + this.accountBalance(a, at), 0);
    let funds = 0, other = 0;
    for (const p of this.positions) { const st = this.positionState(p, at); if (bucketOf(p.assetClass) === 'funds') funds += st.valueCents; else other += st.valueCents; }
    const loans = this.loansPending(at);
    return { liquid, funds, other, invested: funds + other, loans, total: liquid + funds + other + loans };
  }

  /** Totales ordinarios del periodo (traspasos, compraventas, préstamos y ajustes quedan fuera). */
  periodTotals(from: ISODate, to: ISODate) {
    let income = 0, expense = 0, fees = 0, bought = 0, sold = 0, adjust = 0, repaid = 0, lent = 0;
    for (const t of this.txs) {
      if (t.date < from || t.date > to) continue;
      if (t.type === 'gasto') expense += t.amountCents;
      else if (t.type === 'ingreso') income += t.amountCents;
      else if (t.type === 'compra') bought += t.amountCents;
      else if (t.type === 'venta') sold += t.amountCents;
      else if (t.type === 'ajuste') adjust += t.amountCents;
      else if (t.type === 'devolucion') repaid += t.amountCents;
      fees += t.feeCents ?? 0;
    }
    for (const l of this.loans) if (l.date >= from && l.date <= to) lent += l.amountCents;
    return { income, expense, balance: income - expense, fees, bought, sold, adjust, repaid, lent };
  }

  /** Descompone la variación de patrimonio: ahorro + revalorización − comisiones + ajustes + altas de saldos iniciales. */
  variation(from: ISODate, to: ISODate) {
    const start = this.worth(addDays(from, -1));
    const end = this.worth(to);
    const t = this.periodTotals(from, to);
    let openings = 0;
    for (const a of this.accounts) if (a.openingDate >= from && a.openingDate <= to) openings += a.openingCents;
    let posOpenings = 0;
    for (const p of this.positions) if (p.openingDate >= from && p.openingDate <= to) posOpenings += this.positionState(p, p.openingDate).valueCents - 0;
    const change = end.total - start.total;
    // revalorización = variación del valor invertido − (compras − ventas) − altas iniciales de posiciones
    const reval = (end.invested - start.invested) - (t.bought - t.sold) - posOpenings;
    return { start, end, change, savings: t.balance, reval, fees: t.fees, adjust: t.adjust, openings: openings + posOpenings };
  }

  expenseByCategory(from: ISODate, to: ISODate) {
    const m = new Map<string, Cents>();
    for (const t of this.txs) if (t.type === 'gasto' && t.date >= from && t.date <= to) m.set(t.categoryId ?? '', (m.get(t.categoryId ?? '') ?? 0) + t.amountCents);
    return [...m.entries()].map(([id, cents]) => ({ id, cat: this.category(id), cents })).sort((a, b) => b.cents - a.cents);
  }

  /** Presupuestos del mes que contiene `day`: gastado frente a presupuesto por categoría. */
  budgets(day: ISODate = today()) {
    const from = day.slice(0, 8) + '01';
    const [y, m] = day.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    const to = day.slice(0, 8) + String(last).padStart(2, '0');
    const spent = new Map(this.expenseByCategory(from, to).map(r => [r.id, r.cents]));
    return this.categories.filter(c => c.kind === 'gasto' && (c.budgetCents ?? 0) > 0).map(c => {
      const s = spent.get(c.id) ?? 0; const b = c.budgetCents!;
      return { cat: c, spent: s, budget: b, left: b - s, pct: (s / b) * 100 };
    }).sort((a, b) => b.pct - a.pct);
  }

  /** Inversiones con unidades cuya última valoración es más antigua que `days` días. */
  staleValuations(days: number, ref: ISODate = today()) {
    const limit = addDays(ref, -days);
    return this.positionStates().filter(s => s.units > 0n && (!s.priceDate || s.priceDate < limit))
      .map(s => ({ ...s, age: s.priceDate ? Math.round((Date.parse(ref) - Date.parse(s.priceDate)) / 864e5) : null }));
  }

  monthly(months: number, end: ISODate = today()) {
    const out: { key: string; from: ISODate; to: ISODate; income: Cents; expense: Cents }[] = [];
    const [y, m] = end.split('-').map(Number);
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(y, m - 1 - i, 1);
      const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      const to = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
      const t = this.periodTotals(from, to);
      out.push({ key: from.slice(0, 7), from, to, income: t.income, expense: t.expense });
    }
    return out;
  }

  /** Primer día con datos de saldo (para la evolución calculada). */
  firstDataDate(): ISODate | null {
    const ds = [...this.accounts.map(a => a.openingDate), ...this.positions.map(p => p.openingDate)].filter(d => d > '2000-01-01');
    const txd = this.txs.map(t => t.date);
    const all = ds.length ? ds : txd;
    return all.length ? all.reduce((a, b) => (a < b ? a : b)) : null;
  }

  byPlatform(at?: ISODate) {
    const m = new Map<string, { liquid: Cents; invested: Cents }>();
    for (const a of this.accounts) { const r = m.get(a.platform) ?? { liquid: 0, invested: 0 }; r.liquid += this.accountBalance(a, at); m.set(a.platform, r); }
    for (const p of this.positions) { const r = m.get(p.platform) ?? { liquid: 0, invested: 0 }; r.invested += this.positionState(p, at).valueCents; m.set(p.platform, r); }
    return [...m.entries()].map(([platform, v]) => ({ platform, ...v, total: v.liquid + v.invested })).filter(r => r.total !== 0).sort((a, b) => b.total - a.total);
  }

  allocation() {
    const w = this.worth();
    const base = w.liquid + w.invested; // los préstamos pendientes no cuentan para la distribución
    const rows = [
      { key: 'liquid', label: 'Líquido', targetBp: this.targets.liquidBp, real: w.liquid },
      { key: 'funds', label: 'Fondos', targetBp: this.targets.fundsBp, real: w.funds },
      { key: 'other', label: 'ETFs y otros activos', targetBp: this.targets.otherBp, real: w.other },
    ];
    return {
      base,
      rows: rows.map(r => {
        const targetCents = base > 0 ? Math.round((base * r.targetBp) / 10000) : 0;
        const realPct = base > 0 ? (r.real / base) * 100 : 0;
        return { ...r, targetCents, realPct, targetPct: r.targetBp / 100, devCents: base > 0 ? r.real - targetCents : 0, devPts: base > 0 ? realPct - r.targetBp / 100 : 0 };
      }),
    };
  }
}

export const DEFAULT_TARGETS: Targets = { liquidBp: 1500, fundsBp: 7500, otherBp: 1000 };

export function validateTargets(t: Targets): string | null {
  for (const v of [t.liquidBp, t.fundsBp, t.otherBp]) if (!Number.isInteger(v) || v < 0 || v > 10000) return 'Cada objetivo debe estar entre 0 % y 100 %.';
  const sum = t.liquidBp + t.fundsBp + t.otherBp;
  if (sum !== 10000) return `Los objetivos suman ${(sum / 100).toLocaleString('es-ES')} %, deben sumar 100 %.`;
  return null;
}
