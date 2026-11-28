import { useMemo, useState } from 'react';
import { useApp } from './ctx';
import { Money, PeriodPicker, makePeriod, periodLabel, Seg, usePersisted, relTime, type Period } from './components';
import { HBars, IncomeExpense, WorthLine, PlatformBars, TargetBars, COLORS } from './charts';
import { formatDate, today, addDays, type Tx, type ISODate } from '../core/types';
import { formatEuro, formatDec, parseDec } from '../core/money';
import { ASSET_CLASS_LABEL, type Ledger } from '../core/ledger';
import { ocioCandidates } from '../core/alcohol';
import { dueRecurring, upcoming, forecastShortfalls, ruleTx } from '../core/recurring';
import { toCents, amountStr } from './components';

type T = Tx & { id: string };
export function txView(t: T, l: Ledger) {
  const acc = l.account(t.accountId)?.name ?? '¿cuenta?';
  const cat = l.category(t.categoryId);
  switch (t.type) {
    case 'gasto': return { icon: cat?.icon ?? '💸', title: t.notes || cat?.name || 'Gasto', sub: `${cat?.name ?? ''} · ${acc}`, amount: -t.amountCents, cls: 'neg' };
    case 'ingreso': return { icon: cat?.icon ?? '💰', title: t.notes || cat?.name || 'Ingreso', sub: `${cat?.name ?? ''} · ${acc}`, amount: t.amountCents, cls: 'pos' };
    case 'traspaso': return { icon: '🔀', title: `${acc} → ${l.account(t.toAccountId)?.name ?? '?'}`, sub: `Traspaso${t.feeCents ? ` · comisión ${formatEuro(t.feeCents)}` : ''}${t.notes ? ` · ${t.notes}` : ''}`, amount: t.amountCents, cls: 'muted', neutral: true };
    case 'compra': return { icon: '📈', title: `Compra ${l.position(t.positionId)?.name ?? ''}`, sub: `${(t.units ?? '').replace('.', ',')} u. · desde ${acc}${t.linkId ? ' · vinculada' : ''}`, amount: t.amountCents, cls: 'muted', neutral: true };
    case 'venta': return { icon: '📉', title: `Venta ${l.position(t.positionId)?.name ?? ''}`, sub: `${(t.units ?? '').replace('.', ',')} u. · a ${acc}${t.linkId ? ' · vinculada' : ''}`, amount: t.amountCents, cls: 'muted', neutral: true };
    case 'devolucion': { const ln = l.loans.find(x => x.id === t.loanId); return { icon: '↩️', title: `Devolución de ${ln?.person ?? '?'}`, sub: `${ln?.concept ?? 'Préstamo'} · a ${acc}`, amount: t.amountCents, cls: 'muted', neutral: true }; }
    default: return { icon: '⚖️', title: 'Ajuste de saldo', sub: acc, amount: t.amountCents, cls: 'muted', neutral: true };
  }
}

export function TxItem({ t }: { t: T }) {
  const { l, open } = useApp();
  const v = txView(t, l);
  return (
    <button className="item" onClick={() => open({ kind: 'txDetail', id: t.id })}>
      <div className="ico" aria-hidden>{v.icon}</div>
      <div className="grow"><div className="t ellipsis">{v.title}</div><div className="s ellipsis">{t.recurringId ? '🔁 ' : ''}{t.unitsPending ? '⏳ participaciones por confirmar · ' : ''}{v.sub}</div></div>
      <div className={`amt num ${v.cls}`}>{v.neutral ? formatEuro(v.amount) : formatEuro(v.amount, { sign: true })}</div>
    </button>
  );
}

export function ConflictAlert() {
  const { app, l, toast } = useApp();
  const cs = app.store.openConflicts();
  const [open, setOpen] = useState(false);
  if (!cs.length) return null;
  const desc = (opId: string) => {
    const op = app.store.ops.get(opId); if (!op) return '?';
    if (!op.data) return 'Borrado';
    if (op.col === 'tx') { const d = op.data as Tx; return `${formatDate(d.date)} · ${formatEuro(d.amountCents)} · ${d.notes ?? l.category(d.categoryId)?.name ?? d.type}`; }
    const d = op.data as any; return d.name ?? d.person ?? JSON.stringify(d).slice(0, 60);
  };
  const who = (opId: string) => { const op = app.store.ops.get(opId); return op?.dev === app.meta.deviceId ? 'este dispositivo' : app.meta.peers[op?.dev ?? '']?.name ?? 'otro dispositivo'; };
  return (
    <div className="alert" role="alert">
      <div className="row between wrap"><b>⚠️ {cs.length === 1 ? 'Se resolvió un conflicto de edición' : `Se resolvieron ${cs.length} conflictos de edición`}</b><button className="btn sm" onClick={() => setOpen(!open)}>{open ? 'Ocultar' : 'Revisar'}</button></div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>El mismo registro se editó en dos dispositivos. Se aplicó la versión más reciente; puedes elegir la otra.</p>
      {open && cs.map(c => (
        <div key={c.winnerId} className="card" style={{ marginTop: 10, padding: 12 }}>
          <div className="small"><span className="badge good">Aplicada</span> {desc(c.winnerId)} <span className="dim">({who(c.winnerId)})</span></div>
          <div className="small" style={{ marginTop: 6 }}><span className="badge warn">Descartada</span> {desc(c.loserId)} <span className="dim">({who(c.loserId)})</span></div>
          <div className="btns" style={{ marginTop: 10 }}>
            <button className="btn sm" onClick={async () => { await app.resolveConflict(c, c.winnerId); toast('Conservada la versión aplicada'); }}>Mantener aplicada</button>
            <button className="btn sm cyan" onClick={async () => { await app.resolveConflict(c, c.loserId); toast('Recuperada la otra versión'); }}>Usar la descartada</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function evolution(l: Ledger) {
  const first = l.firstDataDate(); const end = today();
  if (!first || first > end) return [];
  const dates: ISODate[] = [first];
  const [y, m] = first.split('-').map(Number);
  for (let i = 0; i < 240; i++) {
    const last = new Date(y, m + i, 0);
    const d = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
    if (d >= end) break;
    if (d > first) dates.push(d);
  }
  if (end > first) dates.push(end);
  return dates.map(d => { const w = l.worth(d); return { date: d, total: w.total, invested: w.invested }; });
}

// ================= INICIO =================
export function Home() {
  const { l, open, go } = useApp();
  const [p, setP] = usePersisted<Period>('p-home', makePeriod('mes'));
  const w = l.worth();
  const tot = l.periodTotals(p.from, p.to);
  const v = useMemo(() => l.variation(p.from, p.to), [l, p.from, p.to]);
  const cats = l.expenseByCategory(p.from, p.to);
  const alloc = l.allocation();
  const recent = l.txs.slice(0, 8);
  const loans = l.loanStates().filter(s => s.pendingCents > 0);
  const { prefs } = useApp();
  const stale = l.staleValuations(prefs.staleDays);
  const budgetDay = p.kind === 'mes' ? p.from : today();
  const budgets = l.budgets(budgetDay);
  const { app } = useApp();
  const due = useMemo(() => dueRecurring(app.store, l), [l]);
  const next = useMemo(() => upcoming(app.store, 31), [l]);
  const shortfalls = useMemo(() => forecastShortfalls(app.store, l, 31), [l]);
  const unitsPending = l.txs.filter(t => t.unitsPending);
  const alc = ocioCandidates(l).likely.length;
  const alcSeen = (() => { try { return localStorage.getItem('alcohol-revisado') === '1'; } catch { return false; } })();
  return (
    <>
      <ConflictAlert />
      {alc > 0 && !alcSeen && <div className="alert row between wrap"><span>🍺 <b>Nueva categoría Alcohol.</b> Hay {alc} gastos de Ocio que parecen de alcohol.</span><button className="btn sm cyan" onClick={() => open({ kind: 'alcohol' })}>Revisar</button></div>}
      {shortfalls.map(w => (
        <div className="alert row between wrap" role="alert" key={w.accountId}>
          <span>⚠️ El <b>{formatDate(w.date)}</b>, «{w.rule.name}» ({formatEuro(w.rule.amountCents)}) dejará <b>{l.account(w.accountId)?.name}</b> en <span className="num neg">{formatEuro(w.balanceAfter)}</span>. Faltan <b className="num">{formatEuro(w.needed)}</b>.</span>
          <button className="btn sm cyan" onClick={() => open({ kind: 'transfer', to: w.accountId, from: l.accounts.find(a => a.id !== w.accountId)?.id })}>Mover dinero</button>
        </div>))}
      {stale.length > 0 && <div className="alert warnbox" role="status">
        <b>⏰ Valores por actualizar</b>
        <div className="list">{stale.map(s => (
          <div className="row between wrap" key={s.id} style={{ padding: '6px 0', gap: 8 }}>
            <span className="small">{s.pos.name} · <span className="muted">{s.age === null ? 'sin valoración' : `hace ${s.age} días`}</span></span>
            <button className="btn sm" onClick={() => open({ kind: 'valuation', positionId: s.id })}>Actualizar valor</button>
          </div>))}</div>
      </div>}
      <div className="dash cols2 m3">

          <div className="card hero">
            <div className="label">Patrimonio total</div>
            <div className="big num" data-testid="patrimonio">{formatEuro(w.total)}</div>
            <div className="kpis">
              <div className="kpi"><div className="k">💶 Líquido</div><div className="v num">{formatEuro(w.liquid)}</div></div>
              <div className="kpi"><div className="k">📈 Invertido</div><div className="v num">{formatEuro(w.invested)}</div></div>
              <div className="kpi"><div className="k ellipsis" title={`Balance · ${periodLabel(p)}`}>⚖️ Balance <span className="dim">· {periodLabel(p)}</span></div><div className={`v num ${tot.balance < 0 ? 'neg' : 'pos'}`} data-testid="balance">{formatEuro(tot.balance, { sign: true })}</div></div>
              <div className="kpi"><div className="k">🤝 Te deben</div><div className="v num">{formatEuro(w.loans)}</div></div>
            </div>
          </div>
          <div className="qwrap"><div className="quick">
            <button className="qbtn pink" onClick={() => open({ kind: 'tx', type: 'gasto' })}><span className="ic" aria-hidden>➖</span>Gasto</button>
            <button className="qbtn cyan" onClick={() => open({ kind: 'tx', type: 'ingreso' })}><span className="ic" aria-hidden>➕</span>Ingreso</button>
            <button className="qbtn" onClick={() => open({ kind: 'transfer' })}><span className="ic" aria-hidden>🔀</span>Mover dinero</button>
            <button className="qbtn" onClick={() => open({ kind: 'trade', mode: 'cambio' })}><span className="ic" aria-hidden>📊</span>Comprar / vender</button>
            <button className="qbtn" onClick={() => open({ kind: 'loan' })} style={{ gridColumn: 'span 1' }}><span className="ic" aria-hidden>🤝</span>Préstamo</button>
            <button className="qbtn" onClick={() => open({ kind: 'repay' })} disabled={!loans.length}><span className="ic" aria-hidden>↩️</span>Devolución</button>
          </div></div>
          {(due.pending.length > 0 || unitsPending.length > 0) && <div className="card">
            <h2>🔁 Por confirmar</h2>
            {due.pending.map(p => <PendingRow key={p.rid} p={p} />)}
            {unitsPending.map(t => (
              <div className="row between wrap" key={t.id} style={{ padding: '8px 0', borderBottom: '1px solid rgba(var(--line-rgb),.5)', gap: 8 }}>
                <span className="small">📈 {t.notes} · {formatDate(t.date)}<div className="tiny muted">Participaciones estimadas: {formatDec(parseDec(t.units) ?? 0n, 6)}. Escribe las reales.</div></span>
                <button className="btn sm" onClick={() => open({ kind: 'txDetail', id: t.id })}>Confirmar</button>
              </div>))}
          </div>}
          <div className="card">
            <PeriodPicker p={p} onChange={setP} kinds={['dia', 'semana', 'mes', 'año', 'rango']} />
            <div className="kpis" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
              <div className="kpi"><div className="k">Ingresos</div><div className="v num pos">{formatEuro(tot.income)}</div></div>
              <div className="kpi"><div className="k">Gastos</div><div className="v num neg">{formatEuro(tot.expense)}</div></div>
            </div>
            <h3 style={{ marginTop: 16 }}>¿Por qué cambió el patrimonio? <span className="sub">{periodLabel(p)}</span></h3>
            <div className="list small">
              <Row k="Ahorro (ingresos − gastos)" v={v.savings} />
              <Row k="Revalorización de inversiones" v={v.reval} hint="cambio de valor, no es dinero que hayas movido" />
              {v.fees !== 0 && <Row k="Comisiones" v={-v.fees} />}
              {v.adjust !== 0 && <Row k="Ajustes de saldo" v={v.adjust} />}
              {v.openings !== 0 && <Row k="Saldos iniciales añadidos" v={v.openings} />}
              <Row k="Variación total" v={v.change} bold />
            </div>
            <p className="tiny dim" style={{ marginBottom: 0 }}>Los traspasos entre cuentas, las compraventas y los préstamos solo cambian el dinero de sitio: no son ingresos ni gastos.</p>
          </div>
          <div className="card">
            <div className="row between"><h2>Últimos movimientos</h2><button className="btn sm ghost" onClick={() => go('movimientos')}>Ver todos</button></div>
            {recent.length ? <div className="list">{recent.map(t => <TxItem key={t.id} t={t} />)}</div> : <div className="empty">Aún no hay movimientos. Pulsa «Gasto» para registrar el primero.</div>}
          </div>
          {next.length > 0 && <div className="card">
            <div className="row between"><h2>Próximos cobros <span className="sub">31 días</span></h2><button className="btn sm ghost" onClick={() => go('fijos')}>Ver fijos</button></div>
            <div className="list">{next.slice(0, 6).map((u, i) => (
              <div className="item" key={i} style={{ minHeight: 52 }}>
                <div className="ico" aria-hidden>{u.rule.type === 'ingreso' ? '💰' : u.rule.type === 'traspaso' ? '🔀' : u.rule.type === 'aportacion' ? '📈' : l.category(u.rule.categoryId)?.icon ?? '🔁'}</div>
                <div className="grow"><div className="t ellipsis small">{u.rule.name}</div><div className="s">{formatDate(u.date)} · {l.account(u.rule.accountId)?.name}</div></div>
                <div className={`amt num small ${u.sign > 0 ? 'pos' : u.rule.type === 'gasto' ? 'neg' : 'muted'}`}>{u.sign > 0 || u.rule.type !== 'gasto' ? formatEuro(u.amountCents) : formatEuro(-u.amountCents)}</div>
              </div>))}</div>
            {next.length > 6 && <p className="tiny dim">y {next.length - 6} más…</p>}
          </div>}
          {budgets.length > 0 && <div className="card">
            <h2>Presupuestos <span className="sub">{periodLabel(makePeriod('mes', budgetDay))}</span></h2>
            {budgets.map(b => (
              <div key={b.cat.id} style={{ margin: '10px 0 14px' }}>
                <div className="row between small"><span>{b.cat.icon} {b.cat.name}</span><span className="num">{formatEuro(b.spent)} <span className="dim">/ {formatEuro(b.budget)}</span></span></div>
                <div className="target-bar" style={{ height: 10, margin: '6px 0 4px' }}><div className="fill" style={{ width: `${Math.min(100, b.pct)}%`, background: b.pct >= 100 ? 'var(--bad)' : b.pct >= 80 ? 'var(--warn)' : 'var(--c1)' }} /></div>
                <div className={`tiny ${b.pct >= 100 ? 'neg' : b.pct >= 80 ? '' : 'muted'}`} style={b.pct >= 80 && b.pct < 100 ? { color: 'var(--warn)' } : undefined}>{b.left >= 0 ? `Te quedan ${formatEuro(b.left)} (${Math.round(b.pct)} % usado)` : `⚠️ Te has pasado ${formatEuro(-b.left)}`}</div>
              </div>))}
          </div>}
          <div className="card">
            <h2>Gasto por categoría <span className="sub">{periodLabel(p)}</span></h2>
            <HBars rows={cats.slice(0, 6).map(c => ({ key: c.id, label: <>{c.cat?.icon} {c.cat?.name ?? 'Sin categoría'}</>, value: c.cents }))} />
          </div>
          <div className="card">
            <div className="row between"><h2>Objetivo vs real</h2><button className="btn sm ghost" onClick={() => go('objetivos')}>Editar</button></div>
            <TargetBars rows={alloc.rows} />
          </div>
      </div>
    </>
  );
}
function PendingRow({ p }: { p: ReturnType<typeof dueRecurring>['pending'][number] }) {
  const { app, l, open, toast } = useApp();
  const [amount, setAmount] = useState(amountStr(p.rule.amountCents));
  if (p.reason === 'sin-precio') return (
    <div className="row between wrap" style={{ padding: '8px 0', borderBottom: '1px solid rgba(var(--line-rgb),.5)', gap: 8 }}>
      <span className="small">📈 {p.rule.name} · {formatDate(p.occ.date)}<div className="tiny muted">Sin precio conocido para estimar participaciones: actualiza el valor de la inversión.</div></span>
      <button className="btn sm" onClick={() => p.rule.positionId && open({ kind: 'valuation', positionId: p.rule.positionId })}>Actualizar valor</button>
    </div>);
  return (
    <div style={{ padding: '8px 0', borderBottom: '1px solid rgba(var(--line-rgb),.5)' }}>
      <div className="small"><b>{p.rule.name}</b> · {formatDate(p.occ.date)} · {l.account(p.rule.accountId)?.name}</div>
      <div className="row wrap" style={{ gap: 8, marginTop: 6 }}>
        <input className="in num" style={{ flex: '1 1 110px', minHeight: 44 }} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} aria-label={`Importe real de ${p.rule.name}`} />
        <button className="btn sm primary" onClick={async () => {
          const c = toCents(amount); if (c === null || c <= 0) { toast('Importe no válido'); return; }
          const tx = ruleTx(l, p.rule, p.occ.date, c); if (!tx) return;
          await app.put('tx', p.rid, tx); toast(`${p.rule.name} registrado`);
        }}>Confirmar</button>
        <button className="btn sm ghost" onClick={async () => { await app.del('tx', p.rid); toast('Cobro saltado este periodo'); }}>Saltar</button>
      </div>
    </div>);
}

function Row({ k, v, bold, hint }: { k: string; v: number; bold?: boolean; hint?: string }) {
  return <div className="row between" style={{ padding: '7px 0', borderBottom: '1px solid rgba(38,45,92,.5)', fontWeight: bold ? 800 : 500 }}><span>{k}{hint && <div className="tiny dim">{hint}</div>}</span><span className={`num ${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}`}>{formatEuro(v, { sign: true })}</span></div>;
}

// ================= MOVIMIENTOS =================
const TYPE_FILTERS: Array<[string, string]> = [['todos', 'Todos'], ['gasto', 'Gastos'], ['ingreso', 'Ingresos'], ['traspaso', 'Traspasos'], ['inversion', 'Inversión'], ['prestamo', 'Préstamos']];
export function Movements() {
  const { l, open } = useApp();
  const [p, setP] = usePersisted<Period>('p-mov', makePeriod('mes'));
  const [type, setType] = usePersisted('f-type', 'todos');
  const [cat, setCat] = usePersisted('f-cat', '');
  const [acc, setAcc] = usePersisted('f-acc', '');
  const [q, setQ] = useState('');
  const list = l.txs.filter(t => {
    if (t.date < p.from || t.date > p.to) return false;
    if (type === 'inversion' ? !(t.type === 'compra' || t.type === 'venta') : type === 'prestamo' ? t.type !== 'devolucion' : type !== 'todos' && t.type !== type) return false;
    if (cat && t.categoryId !== cat) return false;
    if (acc && t.accountId !== acc && t.toAccountId !== acc) return false;
    if (q) { const s = `${t.notes ?? ''} ${l.category(t.categoryId)?.name ?? ''} ${txView(t, l).title}`.toLowerCase(); if (!s.includes(q.toLowerCase())) return false; }
    return true;
  });
  const inc = list.filter(t => t.type === 'ingreso').reduce((s, t) => s + t.amountCents, 0);
  const exp = list.filter(t => t.type === 'gasto').reduce((s, t) => s + t.amountCents, 0);
  const byDay = new Map<string, T[]>();
  for (const t of list) { const a = byDay.get(t.date) ?? []; a.push(t); byDay.set(t.date, a); }
  const cats = l.categories.filter(c => type === 'todos' || c.kind === type);
  return (
    <>
      <h1 className="page-title">Movimientos</h1>
      <div className="mov-layout">
        <div className="filters">
          <div className="card">
            <PeriodPicker p={p} onChange={setP} kinds={['dia', 'semana', 'mes', 'año', 'rango', 'todo']} />
            <div style={{ marginBottom: 10 }}><Seg cls="cyan wrapseg" label="Tipo" value={type} options={TYPE_FILTERS} onChange={v => { setType(v); setCat(''); }} /></div>
            <div className="grid2">
              <select className="in" aria-label="Filtrar por categoría" value={cat} onChange={e => setCat(e.target.value)} disabled={type !== 'todos' && type !== 'gasto' && type !== 'ingreso'}>
                <option value="">Todas las categorías</option>
                {cats.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}{c.kind === 'ingreso' && type === 'todos' ? ' (ingreso)' : ''}</option>)}
              </select>
              <select className="in" aria-label="Filtrar por cuenta" value={acc} onChange={e => setAcc(e.target.value)}>
                <option value="">Todas las cuentas</option>
                {l.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <input className="in" style={{ marginTop: 10 }} type="search" placeholder="Buscar en notas…" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar" />
            <div className="kpis" style={{ marginTop: 12, gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
              <div className="kpi"><div className="k">Ingresos</div><div className="v num pos small">{formatEuro(inc)}</div></div>
              <div className="kpi"><div className="k">Gastos</div><div className="v num neg small">{formatEuro(exp)}</div></div>
              <div className="kpi"><div className="k">Balance</div><div className="v num small">{formatEuro(inc - exp, { sign: true })}</div></div>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="row between"><h2>{list.length} movimiento{list.length === 1 ? '' : 's'}</h2><button className="btn sm cyan" onClick={() => open({ kind: 'tx', type: 'gasto' })}>+ Añadir</button></div>
          {!list.length && <div className="empty">No hay movimientos con estos filtros.</div>}
          {[...byDay.entries()].map(([d, ts]) => {
            const net = ts.reduce((s, t) => s + (t.type === 'gasto' ? -t.amountCents : t.type === 'ingreso' ? t.amountCents : 0), 0);
            return <div key={d}><div className="dayhead"><span>{formatDate(d, 'long')}</span><span className="num">{net ? formatEuro(net, { sign: true }) : ''}</span></div><div className="list">{ts.map(t => <TxItem key={t.id} t={t} />)}</div></div>;
          })}
        </div>
      </div>
    </>
  );
}

// ================= PATRIMONIO (cuentas, inversiones, préstamos) =================
export function Wealth() {
  const { l, open } = useApp();
  const [tab, setTab] = usePersisted<'cuentas' | 'inversiones' | 'prestamos'>('w-tab', 'cuentas');
  const w = l.worth();
  return (
    <>
      <h1 className="page-title">Patrimonio · <span className="num" style={{ color: 'var(--cyan)' }}>{formatEuro(w.total)}</span></h1>
      <div style={{ marginBottom: 14 }}><Seg value={tab} onChange={setTab} options={[['cuentas', 'Cuentas'], ['inversiones', 'Inversiones'], ['prestamos', 'Préstamos']]} /></div>
      {tab === 'cuentas' && <Accounts />}
      {tab === 'inversiones' && <Investments />}
      {tab === 'prestamos' && <Loans />}
    </>
  );
}

function groupBy<T>(xs: T[], k: (x: T) => string) { const m = new Map<string, T[]>(); for (const x of xs) { const a = m.get(k(x)) ?? []; a.push(x); m.set(k(x), a); } return [...m.entries()]; }

function Accounts() {
  const { l, open } = useApp();
  const st = l.accountStates();
  const kindIcon: Record<string, string> = { efectivo: '💶', banco: '🏦', bolsillo: '👛', broker: '📊', cripto: '🪙', otro: '📁' };
  return (
    <div className="cols2">
      <div className="card">
        <div className="row between"><h2>Cuentas</h2><button className="btn sm cyan" onClick={() => open({ kind: 'account' })}>+ Cuenta</button></div>
        {groupBy(st, s => s.acc.platform).map(([plat, xs]) => (
          <div key={plat}>
            <div className="group-title"><span>{plat}</span><span className="num">{formatEuro(xs.reduce((s, x) => s + x.balanceCents, 0))}</span></div>
            <div className="list">{xs.map(a => (
              <button className="item" key={a.id} onClick={() => open({ kind: 'account', id: a.id })}>
                <div className="ico" aria-hidden>{kindIcon[a.acc.kind]}</div>
                <div className="grow"><div className="t ellipsis">{a.acc.name} {a.acc.archived && <span className="badge">archivada</span>}</div><div className="s">Saldo inicial {formatEuro(a.acc.openingCents)} el {formatDate(a.acc.openingDate)}</div></div>
                <div className={`amt num ${a.balanceCents < 0 ? 'neg' : ''}`}>{formatEuro(a.balanceCents)}</div>
              </button>))}</div>
          </div>
        ))}
      </div>
      <div className="card">
        <h2>Mover dinero</h2>
        <p className="small muted">Para casos como <b>efectivo → Trade Republic</b>. El total no cambia: el dinero solo cambia de sitio.</p>
        <button className="btn primary block" onClick={() => open({ kind: 'transfer' })}>🔀 Mover dinero</button>
        <h2 style={{ marginTop: 18 }}>Distribución por plataforma</h2>
        <PlatformBars rows={l.byPlatform()} />
      </div>
    </div>
  );
}

function Investments() {
  const { l, open, prefs } = useApp();
  const st = l.positionStates();
  return (
    <div className="cols2">
      <div className="card">
        <div className="row between wrap"><h2>Inversiones</h2><div className="row"><button className="btn sm" onClick={() => open({ kind: 'trade', mode: 'cambio' })}>Comprar / vender</button><button className="btn sm cyan" onClick={() => open({ kind: 'position' })}>+ Inversión</button></div></div>
        {!st.length && <div className="empty">Añade tus fondos, ETFs o cripto con «+ Inversión».</div>}
        {groupBy(st, s => s.pos.platform).map(([plat, xs]) => (
          <div key={plat}>
            <div className="group-title"><span>{plat}</span><span className="num">{formatEuro(xs.reduce((s, x) => s + x.valueCents, 0))}</span></div>
            {xs.map(s => (
              <div className="card" key={s.id} style={{ padding: 12, background: 'var(--bg)' }}>
                <div className="row between wrap" style={{ alignItems: 'flex-start' }}>
                  <div className="grow" style={{ minWidth: 170 }}><div className="t" style={{ fontWeight: 750 }}>{s.pos.name} <span className="badge pink">{ASSET_CLASS_LABEL[s.pos.assetClass]}</span></div>
                    <div className="s small muted"><span className="num">{formatDec(s.units)} u.</span> · {s.priceDate ? `valor a ${formatDate(s.priceDate)}${s.priceSource === 'operación' ? ' (última operación)' : ''}` : 'sin valoración'}</div>
                    {s.units > 0n && (() => { const age = s.priceDate ? Math.round((Date.parse(today()) - Date.parse(s.priceDate)) / 864e5) : null; return age === null || age > prefs.staleDays ? <span className="badge warn" style={{ marginTop: 4 }}>⏰ {age === null ? 'sin valorar' : `valor de hace ${age} días`}</span> : null; })()}
                    {s.costCents > 0 && s.valueCents > 0 && (s.costCents < s.valueCents / 4 || s.costCents > s.valueCents * 4) && <span className="badge warn" style={{ marginTop: 4, marginLeft: 4 }}>⚠️ revisa el coste</span>}</div>
                  <div style={{ textAlign: 'right', marginLeft: 'auto' }}><div className="amt num" style={{ fontWeight: 800, fontSize: '1.1rem' }}>{formatEuro(s.valueCents)}</div>
                    <div className={`tiny num ${s.gainCents < 0 ? 'neg' : 'pos'}`} title="Ganancia o pérdida: valor actual − coste total">{formatEuro(s.gainCents, { sign: true })}{s.costCents > 0 ? ` (${((s.gainCents / s.costCents) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %)` : ''} vs coste</div>
                    <div className="tiny dim num">coste {formatEuro(s.costCents)}</div></div>
                </div>
                <div className="btns" style={{ marginTop: 10 }}>
                  <button className="btn sm cyan" onClick={() => open({ kind: 'valuation', positionId: s.id })}>Actualizar valor</button>
                  <button className="btn sm" onClick={() => open({ kind: 'trade', mode: 'compra', positionId: s.id })}>Comprar</button>
                  <button className="btn sm" onClick={() => open({ kind: 'trade', mode: 'venta', positionId: s.id })} disabled={s.units <= 0n}>Vender</button>
                  <button className="btn sm ghost" onClick={() => open({ kind: 'position', id: s.id })}>Editar</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="card">
        <h2>Por tipo de activo</h2>
        <HBars rows={groupBy(st, s => s.pos.assetClass).map(([k, xs]) => ({ key: k, label: ASSET_CLASS_LABEL[k as keyof typeof ASSET_CLASS_LABEL], value: xs.reduce((s, x) => s + x.valueCents, 0), color: k === 'fondo' ? COLORS.pink : COLORS.gold })).filter(r => r.value > 0).sort((a, b) => b.value - a.value)} empty="Sin inversiones" />
        <p className="tiny dim">«vs coste» es la revalorización: cambio de valor, no dinero que hayas metido o sacado.</p>
      </div>
    </div>
  );
}

function Loans() {
  const { l, open } = useApp();
  const st = l.loanStates();
  const pend = st.filter(s => s.pendingCents > 0), done = st.filter(s => s.pendingCents === 0);
  const tot = st.reduce((a, s) => ({ lent: a.lent + s.loan.amountCents, rep: a.rep + s.repaidCents, pend: a.pend + s.pendingCents }), { lent: 0, rep: 0, pend: 0 });
  const item = (s: (typeof st)[number]) => (
    <div className="card" key={s.id} style={{ padding: 12, background: 'var(--bg)' }}>
      <div className="row between">
        <div className="grow"><div style={{ fontWeight: 750 }}>{s.loan.person} · <span className="muted">{s.loan.concept || 'sin concepto'}</span></div>
          <div className="small muted">{formatDate(s.loan.date)} · prestado <span className="num">{formatEuro(s.loan.amountCents)}</span> · devuelto <span className="num">{formatEuro(s.repaidCents)}</span></div></div>
        <div style={{ textAlign: 'right' }}><span className={`badge ${s.status === 'devuelto' ? 'good' : s.status === 'parcial' ? 'warn' : 'pink'}`}>{s.status === 'devuelto' ? '✅ Devuelto' : s.status === 'parcial' ? '⚠️ Parcial' : '⏳ Pendiente'}</span><div className="num" style={{ fontWeight: 800, marginTop: 4 }}>{formatEuro(s.pendingCents)}</div></div>
      </div>
      {s.repayments.length > 0 && <div className="tiny dim" style={{ marginTop: 6 }}>Devoluciones: {s.repayments.map(r => `${formatDate(r.date)} ${formatEuro(r.amountCents)}`).join(' · ')}</div>}
      <div className="btns" style={{ marginTop: 10 }}>
        {s.pendingCents > 0 && <button className="btn sm cyan" onClick={() => open({ kind: 'repay', loanId: s.id })}>Registrar devolución</button>}
        <button className="btn sm ghost" onClick={() => open({ kind: 'loan', id: s.id })}>Editar</button>
      </div>
    </div>
  );
  return (
    <div className="cols2">
      <div className="card">
        <div className="row between"><h2>Pendientes de cobro</h2><button className="btn sm cyan" onClick={() => open({ kind: 'loan' })}>+ Préstamo</button></div>
        <div className="kpis" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', marginBottom: 12 }}>
          <div className="kpi"><div className="k">Prestado</div><div className="v num small">{formatEuro(tot.lent)}</div></div>
          <div className="kpi"><div className="k">Devuelto</div><div className="v num small">{formatEuro(tot.rep)}</div></div>
          <div className="kpi"><div className="k">Pendiente</div><div className="v num small">{formatEuro(tot.pend)}</div></div>
        </div>
        {pend.length ? pend.map(item) : <div className="empty">Nadie te debe dinero 🎉</div>}
        <p className="tiny dim">El dinero prestado no es un gasto y lo que te devuelven no es un ingreso: solo cambia de sitio.</p>
      </div>
      <div className="card"><h2>Devueltos</h2>{done.length ? done.map(item) : <div className="empty">Todavía ninguno.</div>}</div>
    </div>
  );
}

// ================= GRÁFICOS =================
export function Charts() {
  const { l, app } = useApp();
  const [p, setP] = usePersisted<Period>('p-charts', makePeriod('año'));
  const [months, setMonths] = usePersisted('ch-months', '6');
  const cats = l.expenseByCategory(p.from, p.to);
  const evo = useMemo(() => evolution(l), [l]);
  const snaps = app.store.list('snapshot').map(s => ({ date: s.date.slice(0, 10), total: s.totalCents }));
  const w = l.worth();
  return (
    <>
      <h1 className="page-title">Gráficos</h1>
      <div className="cols2 m3">
        <div className="card">
          <h2>Gasto por categoría</h2>
          <PeriodPicker p={p} onChange={setP} kinds={['mes', 'año', 'rango', 'todo']} />
          <HBars rows={cats.map(c => ({ key: c.id, label: <>{c.cat?.icon} {c.cat?.name ?? 'Sin categoría'}</>, value: c.cents }))} />
        </div>
        <div className="card">
          <div className="row between wrap"><h2>Ingresos vs gastos</h2><Seg cls="cyan" value={months} onChange={setMonths} options={[['6', '6 meses'], ['12', '12 meses']]} /></div>
          <IncomeExpense data={l.monthly(Number(months))} />
        </div>
        <div className="card">
          <h2>Evolución del patrimonio</h2>
          <WorthLine series={evo} points={snaps} />
          <p className="tiny dim">La línea se calcula con tus saldos, operaciones y valoraciones. Los puntos dorados son fotos guardadas en Histórico.</p>
        </div>
        <div className="card">
          <h2>Distribución</h2>
          <h3>Por tipo de activo</h3>
          <HBars rows={[{ key: 'l', label: '💶 Líquido', value: w.liquid, color: COLORS.cyan }, { key: 'f', label: '🏦 Fondos', value: w.funds, color: COLORS.pink }, { key: 'o', label: '🪙 ETFs y otros', value: w.other, color: COLORS.gold }, { key: 'p', label: '🤝 Préstamos', value: w.loans, color: COLORS.violet }].filter(r => r.value > 0)} />
          <h3 style={{ marginTop: 16 }}>Por plataforma</h3>
          <PlatformBars rows={l.byPlatform()} />
        </div>
        <div className="card">
          <h2>Objetivo vs real</h2>
          <TargetBars rows={l.allocation().rows} />
        </div>
      </div>
    </>
  );
}

export { evolution, relTime, addDays };
export type { Period };
