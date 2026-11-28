import type { Cents } from './money';

export type ISODate = string; // YYYY-MM-DD

export type AccountKind = 'efectivo' | 'banco' | 'bolsillo' | 'broker' | 'cripto' | 'otro';
export interface Account {
  name: string;
  platform: string; // agrupación: "Trade Republic", "Efectivo"...
  kind: AccountKind;
  openingCents: Cents; // saldo al inicio de openingDate
  openingDate: ISODate;
  archived?: boolean;
  order?: number;
}

export type AssetClass = 'fondo' | 'etf' | 'accion' | 'cripto' | 'otro';
export interface Position {
  name: string;
  ticker?: string;
  platform: string;
  accountId: string; // cuenta de efectivo asociada (por defecto para compras/ventas)
  assetClass: AssetClass;
  openingUnits: string; // decimal exacto como texto
  openingCostCents: Cents; // coste de adquisición de las unidades iniciales
  openingDate: ISODate;
  archived?: boolean;
}

export interface Valuation {
  positionId: string;
  date: ISODate;
  price: string; // EUR por unidad, decimal exacto
  note?: string;
}

export type TxType = 'gasto' | 'ingreso' | 'traspaso' | 'compra' | 'venta' | 'devolucion' | 'ajuste';
export interface Tx {
  type: TxType;
  date: ISODate;
  amountCents: Cents; // siempre positivo salvo 'ajuste' (con signo)
  accountId: string; // origen (gasto/traspaso/compra) o destino (ingreso/venta/devolución)
  toAccountId?: string; // traspaso
  categoryId?: string; // gasto/ingreso
  notes?: string;
  positionId?: string; // compra/venta
  units?: string; // compra/venta
  feeCents?: Cents; // traspaso/compra/venta
  linkId?: string; // agrupa venta+compra vinculadas
  loanId?: string; // devolución
  recurringId?: string; // generado por un movimiento fijo
  unitsPending?: boolean; // aportación periódica con participaciones estimadas, pendientes de confirmar
}

export type RecurringType = 'gasto' | 'ingreso' | 'traspaso' | 'aportacion';
export type RecurringFreq = 'mensual' | 'anual' | 'cadaN';
export interface Recurring {
  name: string;
  type: RecurringType;
  amountCents: Cents;
  accountId: string; // de dónde sale (gasto/traspaso/aportación) o dónde entra (ingreso)
  toAccountId?: string; // traspaso
  categoryId?: string; // gasto/ingreso
  positionId?: string; // aportación
  feeCents?: Cents;
  notes?: string;
  freq: RecurringFreq;
  everyMonths?: number; // cadaN
  day: number; // 1-31 (si el mes es más corto, el último día)
  startDate: ISODate; // fecha del primer cobro
  generateFrom: ISODate; // no se generan cobros anteriores a esta fecha (atrasados opcionales)
  endDate?: ISODate;
  maxCount?: number; // número total de cobros
  paused?: boolean;
  confirm?: boolean; // pedir confirmación del importe en vez de registrarlo solo
}

export interface Loan {
  person: string;
  concept: string;
  date: ISODate;
  amountCents: Cents;
  accountId: string; // de dónde salió el dinero
  notes?: string;
}

export type CategoryKind = 'gasto' | 'ingreso';
export interface Category {
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  examples: string;
  archived?: boolean;
  order: number;
  budgetCents?: Cents; // presupuesto mensual opcional (solo gastos)
}

export interface Targets { liquidBp: number; fundsBp: number; otherBp: number } // puntos básicos (1500 = 15 %)

export interface Snapshot {
  date: ISODate;
  liquidCents: Cents;
  fundsCents: Cents;
  otherCents: Cents;
  loansCents: Cents;
  totalCents: Cents;
  note?: string;
}

export interface Collections {
  account: Account;
  position: Position;
  valuation: Valuation;
  tx: Tx;
  loan: Loan;
  category: Category;
  settings: Targets | Record<string, unknown>;
  snapshot: Snapshot;
  recurring: Recurring;
}
export type Col = keyof Collections;
export const COLS: Col[] = ['account', 'position', 'valuation', 'tx', 'loan', 'category', 'settings', 'snapshot', 'recurring'];

export interface Op {
  id: string; // id único de esta versión
  hlc: string; // reloj lógico híbrido, ordenable como texto
  dev: string; // dispositivo que la creó
  col: Col;
  rid: string; // id del registro
  data: unknown | null; // null = borrado
  prev: string | null; // id de la versión que esta reemplaza (para detectar ediciones simultáneas)
}

export interface Conflict {
  col: Col;
  rid: string;
  winnerId: string;
  loserId: string;
  detectedAt: string;
  resolved?: boolean;
}

export const today = (): ISODate => toISO(new Date());
export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function fromISO(s: ISODate): Date { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s: ISODate, n: number): ISODate { const d = fromISO(s); d.setDate(d.getDate() + n); return toISO(d); }
export function isISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISO(fromISO(s)) === s;
}
export function formatDate(s: ISODate, style: 'short' | 'long' = 'short'): string {
  const d = fromISO(s);
  return d.toLocaleDateString('es-ES', style === 'short' ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
