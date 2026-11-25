import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatEuro, parseEuro, centsToInput } from '../core/money';
import { addDays, fromISO, toISO, today, type ISODate } from '../core/types';

export function Money({ c, sign, cls = '' }: { c: number; sign?: boolean; cls?: string }) {
  return <span className={`num ${cls}`}>{formatEuro(c, { sign })}</span>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="grab" />
        <header><h2>{title}</h2><button className="iconbtn" aria-label="Cerrar" onClick={onClose}>✕</button></header>
        {children}
      </div>
    </div>
  );
}

export function AmountInput({ value, onChange, label = 'Importe', autoFocus, big = true, id }: { value: string; onChange: (v: string) => void; label?: string; autoFocus?: boolean; big?: boolean; id?: string }) {
  return (
    <label className="f">
      <span className="l">{label}</span>
      <input id={id} className={`in num ${big ? 'amount-in' : ''}`} inputMode="decimal" autoComplete="off" placeholder="0,00" value={value} autoFocus={autoFocus}
        onChange={e => onChange(e.target.value.replace(/[^\d.,-]/g, ''))} aria-label={label} />
    </label>
  );
}
export const amountStr = (c?: number) => (c === undefined ? '' : centsToInput(c));
export const toCents = (s: string) => parseEuro(s);

export function Field({ label, children, extra }: { label: string; children: ReactNode; extra?: ReactNode }) {
  return <label className="f"><span className="l">{label}{extra}</span>{children}</label>;
}

export function Seg<T extends string>({ value, options, onChange, cls = '', label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; cls?: string; label?: string }) {
  return (
    <div className={`seg ${cls}`} role="tablist" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

// ---------- periodos ----------
export type PeriodKind = 'dia' | 'semana' | 'mes' | 'año' | 'todo' | 'rango';
export interface Period { kind: PeriodKind; anchor: ISODate; from: ISODate; to: ISODate }

export function makePeriod(kind: PeriodKind, anchor: ISODate = today(), from?: ISODate, to?: ISODate): Period {
  const d = fromISO(anchor);
  if (kind === 'dia') return { kind, anchor, from: anchor, to: anchor };
  if (kind === 'semana') { const wd = (d.getDay() + 6) % 7; const f = addDays(anchor, -wd); return { kind, anchor, from: f, to: addDays(f, 6) }; }
  if (kind === 'mes') return { kind, anchor, from: toISO(new Date(d.getFullYear(), d.getMonth(), 1)), to: toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
  if (kind === 'año') return { kind, anchor, from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` };
  if (kind === 'todo') return { kind, anchor, from: '1900-01-01', to: '2999-12-31' };
  return { kind, anchor, from: from ?? addDays(anchor, -30), to: to ?? anchor };
}
function shift(p: Period, dir: number): Period {
  const d = fromISO(p.anchor);
  if (p.kind === 'dia') return makePeriod('dia', addDays(p.anchor, dir));
  if (p.kind === 'semana') return makePeriod('semana', addDays(p.anchor, 7 * dir));
  if (p.kind === 'mes') return makePeriod('mes', toISO(new Date(d.getFullYear(), d.getMonth() + dir, 1)));
  if (p.kind === 'año') return makePeriod('año', toISO(new Date(d.getFullYear() + dir, 0, 1)));
  return p;
}
export function periodLabel(p: Period) {
  const f = fromISO(p.from), t = fromISO(p.to);
  if (p.kind === 'dia') return p.from === today() ? 'Hoy' : f.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  if (p.kind === 'semana') return `${f.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – ${t.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  if (p.kind === 'mes') return f.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  if (p.kind === 'año') return String(f.getFullYear());
  if (p.kind === 'todo') return 'Todo';
  return `${f.toLocaleDateString('es-ES')} – ${t.toLocaleDateString('es-ES')}`;
}

export function PeriodPicker({ p, onChange, kinds = ['dia', 'semana', 'mes', 'año', 'rango'] }: { p: Period; onChange: (p: Period) => void; kinds?: PeriodKind[] }) {
  const names: Record<PeriodKind, string> = { dia: 'Día', semana: 'Semana', mes: 'Mes', año: 'Año', todo: 'Todo', rango: 'Intervalo' };
  return (
    <div className="period">
      <Seg label="Periodo" value={p.kind} options={kinds.map(k => [k, names[k]] as [PeriodKind, string])} onChange={k => onChange(makePeriod(k, p.kind === 'rango' ? p.to : p.anchor, p.from, p.to))} />
      {p.kind === 'rango' ? (
        <div className="custom">
          <label><span className="flabel">Desde</span><input className="in" type="date" value={p.from} onChange={e => e.target.value && onChange({ ...p, from: e.target.value })} /></label>
          <label><span className="flabel">Hasta</span><input className="in" type="date" value={p.to} onChange={e => e.target.value && onChange({ ...p, to: e.target.value, anchor: e.target.value })} /></label>
        </div>
      ) : p.kind !== 'todo' && (
        <div className="nav">
          <button className="iconbtn" aria-label="Periodo anterior" onClick={() => onChange(shift(p, -1))}>‹</button>
          <div className="lbl">{periodLabel(p)}</div>
          <button className="iconbtn" aria-label="Periodo siguiente" onClick={() => onChange(shift(p, 1))}>›</button>
        </div>
      )}
    </div>
  );
}

export function usePersisted<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { const s = sessionStorage.getItem(key); return s ? JSON.parse(s) : initial; } catch { return initial; } });
  return [v, (nv: T) => { setV(nv); try { sessionStorage.setItem(key, JSON.stringify(nv)); } catch { /* sin almacenamiento */ } }];
}

export function relTime(iso?: string) {
  if (!iso) return 'nunca';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
