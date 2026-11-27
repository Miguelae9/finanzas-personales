import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatEuro, amountsHidden } from '../core/money';

// colores de las series: salen del tema activo (variables CSS)
export const COLORS = { cyan: 'var(--c1)', pink: 'var(--c2)', gold: 'var(--c3)', violet: 'var(--c4)' };
const short = (c: number) => {
  if (amountsHidden()) return '•••';
  const v = c / 100; const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M€`;
  if (a >= 1e4) return `${(v / 1e3).toLocaleString('es-ES', { maximumFractionDigits: 1 })} k€`;
  return `${v.toLocaleString('es-ES', { maximumFractionDigits: 0 })} €`;
};
function niceMax(v: number) { if (v <= 0) return 100; const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

function useWidth(def = 640) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(def);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(es => { const cw = Math.round(es[0].contentRect.width); if (cw > 0) setW(Math.max(280, cw)); });
    ro.observe(ref.current); return () => ro.disconnect();
  }, []);
  return { ref, w };
}

function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const el = tip ? <div className="tip" style={{ left: Math.min(tip.x + 12, window.innerWidth - 200), top: tip.y - 10 }}>{tip.body}</div> : null;
  return { el, show: (e: { clientX: number; clientY: number }, body: ReactNode) => setTip({ x: e.clientX, y: e.clientY, body }), hide: () => setTip(null) };
}

export function TableToggle({ children, table }: { children: ReactNode; table: ReactNode }) {
  const [t, setT] = useState(false);
  return <>
    {t ? <div className="tablewrap">{table}</div> : children}
    <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setT(!t)}>{t ? 'Ver gráfico' : 'Ver tabla'}</button>
  </>;
}

/** Barras horizontales (una serie): gasto por categoría, valor por plataforma... */
export function HBars({ rows, color = COLORS.pink, empty = 'Sin datos en este periodo' }: { rows: Array<{ key: string; label: ReactNode; value: number; color?: string }>; color?: string; empty?: string }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length) return <div className="empty">{empty}</div>;
  return (
    <TableToggle table={<table className="t"><thead><tr><th>Nombre</th><th>Importe</th><th>%</th></tr></thead><tbody>{rows.map(r => <tr key={r.key}><td>{r.label}</td><td className="num">{formatEuro(r.value)}</td><td className="num">{total ? ((r.value / total) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) : 0} %</td></tr>)}</tbody></table>}>
      <div>
        {rows.map(r => (
          <div className="hbar" key={r.key} title={`${formatEuro(r.value)} · ${total ? ((r.value / total) * 100).toFixed(1) : 0} %`}>
            <div className="ellipsis small">{r.label}</div>
            <div className="track"><div className="fill" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: r.color ?? color }} /></div>
            <div className="num small" style={{ textAlign: 'right', minWidth: 74 }}>{formatEuro(r.value)}<div className="tiny dim">{total ? ((r.value / total) * 100).toLocaleString('es-ES', { maximumFractionDigits: 0 }) : 0} %</div></div>
          </div>
        ))}
      </div>
    </TableToggle>
  );
}

/** Ingresos frente a gastos por mes (barras agrupadas, un solo eje). */
export function IncomeExpense({ data }: { data: Array<{ key: string; income: number; expense: number }> }) {
  const tip = useTip(); const { ref: box, w: W } = useWidth();
  const H = 220, L = 46, B = 26, T = 10;
  const max = niceMax(Math.max(...data.map(d => Math.max(d.income, d.expense)), 1));
  const bw = (W - L - 8) / data.length;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const label = (k: string) => new Date(k + '-01T00:00').toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  const table = <table className="t"><thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Balance</th></tr></thead><tbody>{data.map(d => <tr key={d.key}><td>{d.key}</td><td className="num">{formatEuro(d.income)}</td><td className="num">{formatEuro(d.expense)}</td><td className="num">{formatEuro(d.income - d.expense, { sign: true })}</td></tr>)}</tbody></table>;
  return (
    <TableToggle table={table}>
      <div className="legend"><span><i style={{ background: COLORS.cyan }} />Ingresos</span><span><i style={{ background: COLORS.pink }} />Gastos</span></div>
      <div ref={box}><svg className="chart" viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label="Ingresos frente a gastos por mes">
        {[0, .5, 1].map(f => <g key={f}><line x1={L} x2={W} y1={y(max * f)} y2={y(max * f)} style={{ stroke: 'var(--line)' }} strokeDasharray={f ? '3 4' : undefined} /><text x={L - 6} y={y(max * f) + 4} textAnchor="end">{short(max * f)}</text></g>)}
        {data.map((d, i) => {
          const x = L + i * bw; const w = Math.min(18, (bw - 10) / 2);
          const cx = x + bw / 2;
          return (
            <g key={d.key} onMouseMove={e => tip.show(e, <><b>{label(d.key)} {d.key.slice(0, 4)}</b><br />Ingresos {formatEuro(d.income)}<br />Gastos {formatEuro(d.expense)}<br />Balance {formatEuro(d.income - d.expense, { sign: true })}</>)} onMouseLeave={tip.hide}>
              <rect x={x} y={T} width={bw} height={H - T - B} fill="transparent" />
              <rect x={cx - w - 1} y={y(d.income)} width={w} height={Math.max(0, y(0) - y(d.income))} rx={3} style={{ fill: COLORS.cyan }} />
              <rect x={cx + 1} y={y(d.expense)} width={w} height={Math.max(0, y(0) - y(d.expense))} rx={3} style={{ fill: COLORS.pink }} />
              <text x={cx} y={H - 8} textAnchor="middle">{label(d.key)}</text>
            </g>
          );
        })}
      </svg></div>
      {tip.el}
    </TableToggle>
  );
}

/** Evolución del patrimonio: línea calculada y puntos del histórico guardado. */
export function WorthLine({ series, points }: { series: Array<{ date: string; total: number; invested: number }>; points: Array<{ date: string; total: number }> }) {
  const tip = useTip(); const ref = useRef<SVGSVGElement>(null); const { ref: box, w: W } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 230, L = 52, B = 26, T = 12, R = 10;
  const all = [...series.map(s => s.date), ...points.map(p => p.date)].sort();
  if (all.length < 1) return <div className="empty">Aún no hay datos para la evolución.</div>;
  const t0 = Date.parse(all[0]), t1 = Math.max(Date.parse(all[all.length - 1]), t0 + 864e5);
  const max = niceMax(Math.max(...series.map(s => s.total), ...series.map(s => s.invested), ...points.map(p => p.total), 1));
  const minV = Math.min(0, ...series.map(s => s.total), ...series.map(s => s.invested), ...points.map(p => p.total));
  const lo = minV < 0 ? -niceMax(-minV) : 0;
  const x = (d: string) => L + ((Date.parse(d) - t0) / (t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (max - lo));
  const path = (k: 'total' | 'invested') => series.map((s, i) => `${i ? 'L' : 'M'}${x(s.date).toFixed(1)},${y(s[k]).toFixed(1)}`).join('');
  const ticks = Array.from(new Set(all.map(d => d.slice(0, 7)))).filter((_, i, a) => { const n = Math.max(3, Math.floor(W / 80)); return a.length <= n || i % Math.ceil(a.length / n) === 0; });
  const table = <table className="t"><thead><tr><th>Fecha</th><th>Patrimonio</th><th>Invertido</th></tr></thead><tbody>{[...points.map(p => ({ date: p.date, total: p.total, invested: NaN, h: true })), ...series.map(s => ({ ...s, h: false }))].sort((a, b) => (a.date < b.date ? -1 : 1)).map((r, i) => <tr key={i}><td>{r.date}{r.h ? ' (histórico)' : ''}</td><td className="num">{formatEuro(r.total)}</td><td className="num">{Number.isNaN(r.invested) ? '—' : formatEuro(r.invested)}</td></tr>)}</tbody></table>;
  const onMove = (e: React.MouseEvent) => {
    if (!series.length || !ref.current) return;
    const r = ref.current.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0; series.forEach((s, i) => { if (Math.abs(x(s.date) - px) < Math.abs(x(series[best].date) - px)) best = i; });
    setHover(best); const s = series[best];
    tip.show(e, <><b>{new Date(s.date).toLocaleDateString('es-ES')}</b><br />Patrimonio {formatEuro(s.total)}<br />Invertido {formatEuro(s.invested)}</>);
  };
  return (
    <TableToggle table={table}>
      <div className="legend"><span><i style={{ background: COLORS.cyan }} />Patrimonio</span><span><i style={{ background: COLORS.pink }} />Invertido</span>{points.length > 0 && <span><i style={{ background: COLORS.gold, borderRadius: 6 }} />Histórico guardado</span>}</div>
      <div ref={box}><svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label="Evolución del patrimonio" onMouseMove={onMove} onMouseLeave={() => { setHover(null); tip.hide(); }}>
        {[...(lo < 0 ? [lo] : []), 0, max / 2, max].map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--line)' }} strokeDasharray={v ? '3 4' : undefined} /><text x={L - 6} y={y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
        {ticks.map(m => <text key={m} x={x(m + '-01') < L ? L : x(m + '-01')} y={H - 8} textAnchor="middle">{new Date(m + '-01T00:00').toLocaleDateString('es-ES', { month: 'short', year: '2-digit' })}</text>)}
        {series.length > 1 && <><path d={path('invested')} fill="none" style={{ stroke: COLORS.pink }} strokeWidth={2} /><path d={path('total')} fill="none" strokeWidth={2.5} style={{ stroke: COLORS.cyan, filter: 'drop-shadow(0 0 4px rgba(var(--a1-rgb),.6))' }} /></>}
        {series.length === 1 && <circle cx={x(series[0].date)} cy={y(series[0].total)} r={5} style={{ fill: COLORS.cyan }} />}
        {points.map(p => <circle key={p.date} cx={x(p.date)} cy={y(p.total)} r={5} style={{ fill: COLORS.gold, stroke: 'var(--card)' }} strokeWidth={2}><title>{`${p.date}: ${formatEuro(p.total)}`}</title></circle>)}
        {hover !== null && series[hover] && <line x1={x(series[hover].date)} x2={x(series[hover].date)} y1={T} y2={H - B} style={{ stroke: 'var(--muted)' }} strokeDasharray="2 3" />}
      </svg></div>
      {tip.el}
    </TableToggle>
  );
}

/** Distribución por plataforma: líquido + invertido apilados (dos series, con leyenda). */
export function PlatformBars({ rows }: { rows: Array<{ platform: string; liquid: number; invested: number; total: number }> }) {
  const max = Math.max(1, ...rows.map(r => Math.max(0, r.liquid) + Math.max(0, r.invested)));
  if (!rows.length) return <div className="empty">Sin cuentas todavía</div>;
  return (
    <TableToggle table={<table className="t"><thead><tr><th>Plataforma</th><th>Líquido</th><th>Invertido</th><th>Total</th></tr></thead><tbody>{rows.map(r => <tr key={r.platform}><td>{r.platform}</td><td className="num">{formatEuro(r.liquid)}</td><td className="num">{formatEuro(r.invested)}</td><td className="num">{formatEuro(r.total)}</td></tr>)}</tbody></table>}>
      <div className="legend"><span><i style={{ background: COLORS.cyan }} />Líquido</span><span><i style={{ background: COLORS.pink }} />Invertido</span></div>
      {rows.map(r => (
        <div className="hbar" key={r.platform} title={`Líquido ${formatEuro(r.liquid)} · Invertido ${formatEuro(r.invested)}`}>
          <div className="ellipsis small">{r.platform}</div>
          <div className="track" style={{ display: 'flex', gap: 2, background: 'transparent' }}>
            {r.liquid > 0 && <div className="fill" style={{ width: `${(r.liquid / max) * 100}%`, background: COLORS.cyan }} />}
            {r.invested > 0 && <div className="fill" style={{ width: `${(r.invested / max) * 100}%`, background: COLORS.pink }} />}
          </div>
          <div className={`num small ${r.total < 0 ? 'neg' : ''}`} style={{ textAlign: 'right', minWidth: 74 }}>{formatEuro(r.total)}</div>
        </div>
      ))}
    </TableToggle>
  );
}

/** Objetivo frente a real. */
export function TargetBars({ rows }: { rows: Array<{ key: string; label: string; targetPct: number; realPct: number; real: number; targetCents: number; devCents: number; devPts: number }> }) {
  const col: Record<string, string> = { liquid: COLORS.cyan, funds: COLORS.pink, other: COLORS.gold };
  return (
    <TableToggle table={<table className="t"><thead><tr><th>Grupo</th><th>Objetivo</th><th>Real</th><th>Desviación</th></tr></thead><tbody>{rows.map(r => <tr key={r.key}><td>{r.label}</td><td className="num">{r.targetPct.toLocaleString('es-ES')} % · {formatEuro(r.targetCents)}</td><td className="num">{r.realPct.toLocaleString('es-ES', { maximumFractionDigits: 1 })} % · {formatEuro(r.real)}</td><td className="num">{formatEuro(r.devCents, { sign: true })} · {r.devPts >= 0 ? '+' : '−'}{Math.abs(r.devPts).toLocaleString('es-ES', { maximumFractionDigits: 1 })} pp</td></tr>)}</tbody></table>}>
      {rows.map(r => (
        <div className="target-row" key={r.key}>
          <div className="row between small"><b>{r.label}</b><span className="num">{r.realPct.toLocaleString('es-ES', { maximumFractionDigits: 1 })} % <span className="dim">/ objetivo {r.targetPct.toLocaleString('es-ES')} %</span></span></div>
          <div className="target-bar" aria-hidden>
            <div className="fill" style={{ width: `${Math.min(100, r.realPct)}%`, background: col[r.key] }} />
            <div className="mark" style={{ left: `calc(${Math.min(100, r.targetPct)}% - 1px)` }} />
          </div>
          <div className="row between tiny">
            <span className="muted">Real <span className="num">{formatEuro(r.real)}</span> · objetivo <span className="num">{formatEuro(r.targetCents)}</span></span>
            <span className={`num ${Math.abs(r.devPts) < 2 ? 'muted' : r.devCents > 0 ? 'pos' : 'neg'}`}>{formatEuro(r.devCents, { sign: true })} · {r.devPts >= 0 ? '+' : '−'}{Math.abs(r.devPts).toLocaleString('es-ES', { maximumFractionDigits: 1 })} pp</span>
          </div>
        </div>
      ))}
      <p className="tiny dim">La marca blanca es el objetivo. Los préstamos pendientes no cuentan para la distribución.</p>
    </TableToggle>
  );
}
