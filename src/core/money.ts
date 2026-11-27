// Importes exactos en céntimos (enteros) y unidades decimales exactas (BigInt escalado).

export type Cents = number;

/** Convierte un texto como "1.234,56", "1234.56", "12,5" o "-3" en céntimos. Devuelve null si no es válido. */
export function parseEuro(input: string | number | null | undefined): Cents | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }
  let s = input.trim().replace(/\s|€|eur/gi, '');
  if (!s) return null;
  let neg = false;
  if (s.startsWith('-')) { neg = true; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let intPart: string, decPart = '';
  if (lastComma >= 0 && lastDot >= 0) {
    const decSep = lastComma > lastDot ? ',' : '.';
    const thouSep = decSep === ',' ? '.' : ',';
    s = s.split(thouSep).join('');
    [intPart, decPart = ''] = s.split(decSep);
  } else if (lastComma >= 0) {
    const parts = s.split(',');
    if (parts.length > 2) { intPart = parts.join(''); }
    else { intPart = parts[0]; decPart = parts[1] ?? ''; }
  } else if (lastDot >= 0) {
    const parts = s.split('.');
    // "1.234" con 3 decimales exactos y más de un grupo se trata como miles; "12.5" como decimal
    if (parts.length > 2) { intPart = parts.join(''); }
    else if (parts[1].length === 3 && parts[0].length >= 1 && parts[0] !== '0' && /^\d{1,3}$/.test(parts[0])) { intPart = parts.join(''); }
    else { intPart = parts[0]; decPart = parts[1]; }
  } else intPart = s;
  if (intPart === '') intPart = '0';
  if (!/^\d+$/.test(intPart) || !/^\d*$/.test(decPart)) return null;
  if (decPart.length > 2) {
    // redondeo half-up a céntimos
    const third = Number(decPart[2]);
    decPart = decPart.slice(0, 2);
    let c = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'));
    if (third >= 5) c += 1;
    return neg ? -c : c;
  }
  const c = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(c)) return null;
  return neg && c !== 0 ? -c : c;
}

const fmt = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' as unknown as boolean });

// Modo discreto: oculta los importes en pantalla (no afecta a datos, CSV ni copias)
let hidden = false;
export function setHiddenAmounts(v: boolean) { hidden = v; }
export const amountsHidden = () => hidden;

export function formatEuro(cents: Cents, opts: { sign?: boolean; force?: boolean } = {}): string {
  if (hidden && !opts.force) return '•••• €';
  const v = fmt.format(Math.abs(cents) / 100);
  const sign = cents < 0 ? '−' : opts.sign && cents > 0 ? '+' : '';
  return `${sign}${v} €`;
}

/** Formato para CSV/inputs: "1234,56" */
export function centsToInput(cents: Cents): string {
  const neg = cents < 0 ? '-' : '';
  const a = Math.abs(cents);
  return `${neg}${Math.floor(a / 100)},${String(a % 100).padStart(2, '0')}`;
}

// ---------- Decimales exactos para unidades y precios ----------
export const DEC_SCALE = 12; // 12 decimales: suficiente para satoshis (8) y participaciones de fondos (6)
const SCALE = 10n ** BigInt(DEC_SCALE);

export function parseDec(input: string | number | null | undefined): bigint | null {
  if (input === null || input === undefined) return null;
  let s = String(input).trim().replace(/\s/g, '');
  if (!s) return null;
  if (/e/i.test(s)) { const n = Number(s); if (!Number.isFinite(n)) return null; s = n.toFixed(DEC_SCALE); }
  // separador decimal: el último de , o .; los demás se consideran miles
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  const sepIdx = Math.max(lc, ld);
  let neg = false;
  if (s.startsWith('-')) { neg = true; s = s.slice(1); }
  let ip = s, dp = '';
  const idx = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  if (sepIdx >= 0) { ip = s.slice(0, idx).replace(/[.,]/g, ''); dp = s.slice(idx + 1); }
  if (ip === '') ip = '0';
  if (!/^\d+$/.test(ip) || !/^\d*$/.test(dp)) return null;
  if (dp.length > DEC_SCALE) dp = dp.slice(0, DEC_SCALE);
  const v = BigInt(ip) * SCALE + BigInt(dp.padEnd(DEC_SCALE, '0') || '0');
  return neg ? -v : v;
}

export function decToString(v: bigint, maxDecimals = DEC_SCALE): string {
  const neg = v < 0n; const a = neg ? -v : v;
  const ip = a / SCALE; let dp = (a % SCALE).toString().padStart(DEC_SCALE, '0').slice(0, maxDecimals);
  dp = dp.replace(/0+$/, '');
  return `${neg ? '-' : ''}${ip}${dp ? '.' + dp : ''}`;
}

export function formatDec(v: bigint, maxDecimals = 8): string {
  return decToString(v, maxDecimals).replace('.', ',');
}

export const decAdd = (a: string, b: string) => decToString((parseDec(a) ?? 0n) + (parseDec(b) ?? 0n));
export const ZERO = 0n;

/** unidades × precio (EUR/unidad) → céntimos, redondeo half-up */
export function valueCents(units: bigint, price: bigint): Cents {
  const raw = units * price * 100n; // escala SCALE²
  const div = SCALE * SCALE;
  const neg = raw < 0n; const a = neg ? -raw : raw;
  let q = a / div; if ((a % div) * 2n >= div) q += 1n;
  return Number(neg ? -q : q);
}

/** céntimos / unidades → precio EUR/unidad (escala SCALE) */
export function priceFrom(cents: Cents, units: bigint): bigint | null {
  if (units === 0n) return null;
  const num = BigInt(cents) * SCALE * SCALE / 100n;
  return num / units;
}

/** a * num / den sobre céntimos (para coste medio), redondeado */
export function mulDivCents(cents: Cents, num: bigint, den: bigint): Cents {
  if (den === 0n) return 0;
  const raw = BigInt(cents) * num; const neg = raw < 0n; const a = neg ? -raw : raw;
  let q = a / den; if ((a % den) * 2n >= den) q += 1n;
  return Number(neg ? -q : q);
}
