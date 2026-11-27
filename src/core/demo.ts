// Demo con los datos ficticios de «Registro Financiero.xlsx».
// Los saldos del Resumen se tratan como saldo inicial a la fecha de corte (4/10/2026):
// los movimientos anteriores se ven en listas y gráficos, pero no se vuelven a restar de los saldos.
import raw from './demo-data.json';
import type { Op, Tx, Loan, Account, Position, Valuation, Snapshot } from './types';
import { addDays } from './types';
import { parseEuro, priceFrom, parseDec, decToString } from './money';
import { isAlcohol } from './alcohol';

export const DEMO_CUTOFF = '2026-10-04';
const HLC = '000000000000001:0000:demo';

interface Raw { gastos: { date: string; cat: string; amount: number; notes: string }[]; ingresos: { date: string; source: string; amount: number }[]; prestamos: { date: string; person: string; concept: string; amount: number; repaid: number }[]; historico: { date: string; liquid: number; msci: number; btc: number; total: number }[] }
const data = raw as Raw;
const c = (n: number) => parseEuro(n)!;

const CAT_MAP: Record<string, string> = { 'Alimentación': 'cat-alimentacion', 'Ocio': 'cat-ocio', 'Estilo de Vida': 'cat-estilo-vida', 'Servicios Personales': 'cat-servicios-personales', 'Formación': 'cat-formacion', 'Extras': 'cat-extras' };
function expenseCat(cat: string, notes: string) {
  if (/amazon prime/i.test(notes)) return 'cat-suscripciones';
  if (/metro/i.test(notes)) return 'cat-transporte';
  if (/crema solar/i.test(notes)) return 'cat-salud';
  if (cat === 'Ocio' && isAlcohol(notes)) return 'cat-alcohol';
  return CAT_MAP[cat] ?? 'cat-extras';
}
function incomeCat(src: string) {
  if (/inter[eé]s/i.test(src)) return 'cat-in-intereses';
  if (/promoci/i.test(src)) return 'cat-in-promociones';
  if (/pintar/i.test(src)) return 'cat-in-trabajo';
  if (/cerveza|montaditos|devoluci/i.test(src)) return 'cat-in-reembolsos';
  return 'cat-in-familia';
}
function incomeAccount(src: string) {
  if (/trade republic/i.test(src)) return 'demo-acc-tr';
  if (/myinvestor/i.test(src)) return 'demo-acc-myi';
  return 'acc-efectivo';
}
const PEOPLE: Array<[RegExp, string]> = [[/mam[aá]/i, 'Mamá'], [/pap[aá]/i, 'Papá'], [/abuela/i, 'Abuela'], [/isra/i, 'Israel']];

export function demoOps(): Op[] {
  const ops: Op[] = [];
  const add = (col: Op['col'], rid: string, d: unknown, prev: string | null = null) => ops.push({ id: `demo:${col}:${rid}`, hlc: HLC, dev: 'demo', col, rid, data: d, prev });

  const accounts: Array<[string, Account, string | null]> = [
    ['acc-efectivo', { name: 'Efectivo', platform: 'Efectivo', kind: 'efectivo', openingCents: c(345), openingDate: DEMO_CUTOFF, order: 0 }, 'seed:account:acc-efectivo'],
    ['demo-acc-tr', { name: 'Cash Trade Republic', platform: 'Trade Republic', kind: 'broker', openingCents: c(291.95), openingDate: DEMO_CUTOFF, order: 1 }, null],
    ['demo-acc-myi', { name: 'Cash MyInvestor', platform: 'MyInvestor', kind: 'broker', openingCents: c(0.07), openingDate: DEMO_CUTOFF, order: 2 }, null],
    ['demo-acc-binance', { name: 'EUR Binance', platform: 'Binance', kind: 'cripto', openingCents: 0, openingDate: DEMO_CUTOFF, order: 3 }, null],
  ];
  for (const [id, a, prev] of accounts) add('account', id, a, prev);

  const positions: Array<[string, Position, number]> = [
    ['demo-pos-eors', { name: 'EORS EUR', ticker: 'EORS', platform: 'Trade Republic', accountId: 'demo-acc-tr', assetClass: 'etf', openingUnits: '15', openingCostCents: c(84.18), openingDate: DEMO_CUTOFF }, 84.18],
    ['demo-pos-msci', { name: 'Fondo MSCI World', ticker: 'MSCI World', platform: 'MyInvestor', accountId: 'demo-acc-myi', assetClass: 'fondo', openingUnits: '25.13', openingCostCents: c(309.2), openingDate: DEMO_CUTOFF }, 309.2],
    ['demo-pos-btc', { name: 'Bitcoin', ticker: 'BTC', platform: 'Binance', accountId: 'demo-acc-binance', assetClass: 'cripto', openingUnits: '0.00082787', openingCostCents: c(63.54), openingDate: DEMO_CUTOFF }, 63.54],
  ];
  for (const [id, p, value] of positions) {
    add('position', id, p);
    const price = priceFrom(c(value), parseDec(p.openingUnits)!)!;
    add('valuation', `${id}-v0`, { positionId: id, date: DEMO_CUTOFF, price: decToString(price), note: 'Valor del Excel a la fecha de corte' } satisfies Valuation);
  }

  data.gastos.forEach((g, i) => {
    if (g.cat === 'Prestamos') return; // los préstamos van a su propio apartado
    add('tx', `demo-g${String(i).padStart(3, '0')}`, { type: 'gasto', date: g.date, amountCents: c(g.amount), accountId: 'acc-efectivo', categoryId: expenseCat(g.cat, g.notes), notes: g.notes || undefined } satisfies Tx);
  });

  // préstamos y devoluciones: cada «devolución» de Ingresos se reparte entre los préstamos pendientes de esa persona
  const loans = data.prestamos.map((p, i) => ({ id: `demo-loan${String(i).padStart(2, '0')}`, ...p, left: c(p.amount) }));
  for (const l of loans) add('loan', l.id, { person: l.person, concept: l.concept, date: l.date, amountCents: c(l.amount), accountId: 'acc-efectivo' } satisfies Loan);
  let r = 0;
  data.ingresos.forEach((inc, i) => {
    const id = `demo-i${String(i).padStart(3, '0')}`;
    let amount = c(inc.amount);
    if (/devoluci/i.test(inc.source)) {
      const person = PEOPLE.find(([re]) => re.test(inc.source))?.[1];
      for (const l of loans.filter(l => l.person === person && l.date <= inc.date && l.left > 0)) {
        if (amount <= 0) break;
        const part = Math.min(l.left, amount);
        l.left -= part; amount -= part;
        add('tx', `demo-r${String(r++).padStart(3, '0')}`, { type: 'devolucion', date: inc.date, amountCents: part, accountId: 'acc-efectivo', loanId: l.id, notes: inc.source } satisfies Tx);
      }
    }
    if (amount > 0) add('tx', id, { type: 'ingreso', date: inc.date, amountCents: amount, accountId: incomeAccount(inc.source), categoryId: incomeCat(inc.source), notes: inc.source } satisfies Tx);
  });
  for (const l of loans) if (l.left > 0) add('tx', `demo-r${String(r++).padStart(3, '0')}`, { type: 'devolucion', date: addDays(DEMO_CUTOFF, -1), amountCents: l.left, accountId: 'acc-efectivo', loanId: l.id, notes: 'Devuelto (según el Excel)' } satisfies Tx);

  data.historico.forEach((h, i) => {
    const other = c(h.total) - c(h.liquid) - c(h.msci);
    add('snapshot', `demo-snap${i}`, { date: h.date, liquidCents: c(h.liquid), fundsCents: c(h.msci), otherCents: other, loansCents: 0, totalCents: c(h.total), note: 'Importado del Excel' } satisfies Snapshot);
  });
  return ops;
}
