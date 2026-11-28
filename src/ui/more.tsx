import { useEffect, useState } from 'react';
import { useApp } from './ctx';
import { Money, Field, relTime, makePeriod, PeriodPicker, usePersisted, type Period } from './components';
import { validateTargets } from '../core/ledger';
import { formatEuro } from '../core/money';
import { formatDate, today } from '../core/types';
import { exportCsv, previewCsv, importChanges, type Preview } from '../core/csv';
import { buildBackup, parseBackup, planRestore, type RestorePlan } from '../core/backup';
import { demoOps } from '../core/demo';
import { uid } from '../core/store';
import { fileIO, platform } from '../platform/folders';
import { BACKUP_DIR } from '../core/sync';
import { THEMES } from './themes';
import { ocioCandidates } from '../core/alcohol';
import { describeFreq, monthlyEquivalent, nextOccurrence } from '../core/recurring';

export function More() {
  const { go } = useApp();
  const items: Array<[string, string, string, string]> = [
    ['fijos', '🔁', 'Gastos e ingresos fijos', 'Suscripciones, gimnasio, nómina, aportaciones…'],
    ['apariencia', '🎨', 'Apariencia', 'Tema, modo discreto y avisos de este dispositivo'],
    ['sincronizacion', '🔄', 'Sincronización', 'Carpeta de Syncthing y estado'],
    ['objetivos', '🎯', 'Objetivos', '15 % líquido · 75 % fondos · 10 % ETFs y otros'],
    ['historico', '🗓️', 'Histórico', 'Fotos del patrimonio por fecha'],
    ['categorias', '🏷️', 'Categorías', 'Personaliza gastos e ingresos'],
    ['datos', '💾', 'Importar, exportar y copias', 'CSV, copia completa y demo'],
  ];
  return (
    <>
      <h1 className="page-title">Más</h1>
      <div className="card"><div className="list">{items.map(([k, i, t, s]) => (
        <button className="item" key={k} onClick={() => go(k)}><div className="ico">{i}</div><div className="grow"><div className="t">{t}</div><div className="s">{s}</div></div><span className="dim">›</span></button>
      ))}</div></div>
    </>
  );
}

// ================= FIJOS =================
export function FixedPage() {
  const { l, open } = useApp();
  const rs = l.recurrings;
  const active = rs.filter(r => !r.paused);
  const monthly = (t: string[]) => active.filter(r => t.includes(r.type)).reduce((s, r) => s + monthlyEquivalent(r), 0);
  const out = monthly(['gasto']), inc = monthly(['ingreso']), inv = monthly(['aportacion']);
  const ico = (r: (typeof rs)[number]) => r.type === 'traspaso' ? '🔀' : r.type === 'aportacion' ? '📈' : l.category(r.categoryId)?.icon ?? '🔁';
  const sect = (types: string[], title: string) => {
    const xs = rs.filter(r => types.includes(r.type));
    if (!xs.length) return null;
    return (
      <div className="card" key={title}>
        <h2>{title}</h2>
        <div className="list">{xs.map(r => { const n = nextOccurrence(r); return (
          <button className="item" key={r.id} onClick={() => open({ kind: 'recurring', id: r.id })}>
            <div className="ico" aria-hidden>{ico(r)}</div>
            <div className="grow"><div className="t ellipsis">{r.name} {r.paused && <span className="badge">pausado</span>} {r.confirm && <span className="badge cyan">confirmar</span>}</div>
              <div className="s">{describeFreq(r)} · {r.type === 'traspaso' ? `${l.account(r.accountId)?.name} → ${l.account(r.toAccountId)?.name}` : l.account(r.accountId)?.name}</div>
              <div className="s">{r.paused ? 'En pausa' : n ? `Próximo: ${formatDate(n.date)}` : 'Terminado'}</div></div>
            <div className={`amt num ${r.type === 'ingreso' ? 'pos' : r.type === 'gasto' ? 'neg' : 'muted'}`}>{formatEuro(r.amountCents)}{r.freq !== 'mensual' && <div className="tiny dim">≈ {formatEuro(monthlyEquivalent(r))}/mes</div>}</div>
          </button>); })}</div>
      </div>
    );
  };
  return (
    <>
      <h1 className="page-title">Gastos e ingresos fijos</h1>
      <div className="card">
        <p className="small muted" style={{ marginTop: 0 }}>Lo que se repite cada mes, cada año o cada N meses. La app lo apunta sola el día del cobro (al abrirla) y te avisa si una cuenta no va a tener saldo suficiente.</p>
        <div className="kpis" style={{ marginBottom: 12 }}>
          <div className="kpi"><div className="k">Gastos fijos / mes</div><div className="v num neg">{formatEuro(out)}</div></div>
          <div className="kpi"><div className="k">Ingresos fijos / mes</div><div className="v num pos">{formatEuro(inc)}</div></div>
          <div className="kpi"><div className="k">Aportaciones / mes</div><div className="v num">{formatEuro(inv)}</div></div>
          <div className="kpi"><div className="k">Margen fijo / mes</div><div className={`v num ${inc - out < 0 ? 'neg' : ''}`}>{formatEuro(inc - out - inv, { sign: true })}</div></div>
        </div>
        <div className="btns">
          <button className="btn primary" onClick={() => open({ kind: 'recurring', type: 'gasto' })}>+ Gasto fijo</button>
          <button className="btn cyan" onClick={() => open({ kind: 'recurring', type: 'ingreso' })}>+ Ingreso fijo</button>
          <button className="btn" onClick={() => open({ kind: 'recurring', type: 'traspaso' })}>+ Traspaso o aportación</button>
        </div>
      </div>
      {!rs.length && <div className="card empty">Aún no tienes movimientos fijos. Empieza por Amazon Prime o el gimnasio.</div>}
      <div className="cols2">
        {sect(['gasto'], 'Gastos fijos')}
        {sect(['ingreso'], 'Ingresos fijos')}
        {sect(['traspaso', 'aportacion'], 'Traspasos y aportaciones')}
      </div>
    </>
  );
}

// ================= APARIENCIA =================
export function Appearance() {
  const { prefs, setPrefs, toast } = useApp();
  const [days, setDays] = useState(String(prefs.staleDays));
  return (
    <>
      <h1 className="page-title">Apariencia</h1>
      <p className="small muted" style={{ marginTop: -6 }}>Estos ajustes son solo de este dispositivo: el móvil y el PC pueden tener temas distintos.</p>
      <div className="card">
        <h2>Tema</h2>
        {([['Oscuros', THEMES.filter(t => !t.light)], ['Claros', THEMES.filter(t => t.light)]] as const).map(([title, list]) => (
          <div key={title} style={{ marginBottom: 12 }}>
            <div className="group-title"><span>{title}</span></div>
            <div className="themegrid" role="radiogroup" aria-label={`Temas ${title.toLowerCase()}`}>
          {list.map(t => (
              <button key={t.id} role="radio" aria-checked={prefs.theme === t.id} className={`themecard ${prefs.theme === t.id ? 'on' : ''}`} onClick={() => setPrefs({ theme: t.id })}
                style={{ background: t.v.bg, borderColor: prefs.theme === t.id ? t.v.a1 : t.v.line, color: t.v.text }}>
                <div className="tprev" style={{ background: t.v.card, borderColor: t.v.line }}>
                  <div style={{ color: t.v.muted, fontSize: '.65rem', fontWeight: 700 }}>PATRIMONIO</div>
                  <div style={{ color: t.v.text, fontWeight: 900, fontSize: '1.05rem' }} className="num">1.093,94 €</div>
                  <div className="row" style={{ gap: 4, marginTop: 6 }}>
                    {[t.v.charts?.[0] ?? t.v.a1, t.v.charts?.[1] ?? t.v.a2, t.v.charts?.[2] ?? t.v.c3, t.v.charts?.[3] ?? t.v.c4].map((c, i) => <span key={i} style={{ background: c, height: 8, flex: 1, borderRadius: 4 }} />)}
                  </div>
                  <div style={{ marginTop: 8, height: 22, borderRadius: 7, background: `linear-gradient(135deg, ${t.v.a2}, ${t.v.btn2})` }} />
                </div>
                <div className="tname">{prefs.theme === t.id ? '✓ ' : ''}{t.name}</div>
                <div className="tdesc" style={{ color: t.v.muted }}>{t.desc}</div>
              </button>
            ))}
            </div>
          </div>
        ))}
      </div>
      <div className="cols2">
        <div className="card">
          <h2>Modo discreto</h2>
          <p className="small muted" style={{ marginTop: 0 }}>Oculta los importes (•••• €) para abrir la app delante de otras personas. También puedes activarlo con el botón 👁 de arriba.</p>
          <button className={`btn ${prefs.hidden ? 'cyan' : ''}`} aria-pressed={prefs.hidden} onClick={() => setPrefs({ hidden: !prefs.hidden })}>{prefs.hidden ? '🙈 Importes ocultos' : '👁 Importes visibles'}</button>
        </div>
        <div className="card">
          <h2>Aviso de valores antiguos</h2>
          <p className="small muted" style={{ marginTop: 0 }}>Te aviso en Inicio cuando una inversión lleve más de estos días sin actualizar su valor.</p>
          <div className="row"><input className="in num" inputMode="numeric" value={days} onChange={e => setDays(e.target.value.replace(/\D/g, ''))} aria-label="Días" style={{ maxWidth: 110 }} /><span>días</span>
            <button className="btn sm" onClick={() => { const n = Math.max(1, Math.min(365, Number(days) || 15)); setDays(String(n)); setPrefs({ staleDays: n }); toast('Aviso guardado'); }}>Guardar</button></div>
        </div>
      </div>
    </>
  );
}

// ================= OBJETIVOS =================
export function Targets() {
  const { app, l, toast } = useApp();
  const t = l.targets;
  const [v, setV] = useState({ liquid: String(t.liquidBp / 100).replace('.', ','), funds: String(t.fundsBp / 100).replace('.', ','), other: String(t.otherBp / 100).replace('.', ',') });
  const bp = (s: string) => Math.round(Number(s.replace(',', '.')) * 100);
  const next = { liquidBp: bp(v.liquid), fundsBp: bp(v.funds), otherBp: bp(v.other) };
  const err = [next.liquidBp, next.fundsBp, next.otherBp].some(Number.isNaN) ? 'Escribe solo números.' : validateTargets(next);
  const sum = (next.liquidBp + next.fundsBp + next.otherBp) / 100;
  const alloc = l.allocation();
  return (
    <>
      <h1 className="page-title">Objetivos de distribución</h1>
      <div className="cols2">
        <div className="card">
          <p className="small muted" style={{ marginTop: 0 }}>Qué parte de tu patrimonio quieres en cada grupo. Deben sumar 100 %.</p>
          {([['liquid', '💶 Líquido (cuentas y efectivo)'], ['funds', '🏦 Fondos'], ['other', '🪙 ETFs y otros activos']] as const).map(([k, n]) => (
            <Field key={k} label={n}><div className="row"><input className="in num" inputMode="decimal" value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value.replace(/[^\d.,]/g, '') })} aria-label={n} /><b>%</b></div></Field>
          ))}
          <p className={`small ${err ? 'neg' : 'pos'}`} role="status">Suma: {sum.toLocaleString('es-ES')} % {err ? `— ${err}` : '✓'}</p>
          <div className="btns">
            <button className="btn primary" disabled={!!err} onClick={async () => { await app.put('settings', 'targets', next); toast('Objetivos guardados'); }}>Guardar</button>
            <button className="btn ghost" onClick={() => setV({ liquid: '15', funds: '75', other: '10' })}>Volver a 15 / 75 / 10</button>
          </div>
        </div>
        <div className="card">
          <h2>Situación actual <span className="sub">sobre <Money c={alloc.base} /></span></h2>
          <div className="tablewrap"><table className="t"><thead><tr><th>Grupo</th><th>Objetivo</th><th>Real</th><th>Desviación</th></tr></thead><tbody>
            {alloc.rows.map(r => <tr key={r.key}><td>{r.label}</td><td className="num">{r.targetPct.toLocaleString('es-ES')} %<div className="tiny dim">{formatEuro(r.targetCents)}</div></td><td className="num">{r.realPct.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %<div className="tiny dim">{formatEuro(r.real)}</div></td><td className={`num ${r.devCents < 0 ? 'neg' : 'pos'}`}>{formatEuro(r.devCents, { sign: true })}<div className="tiny">{r.devPts >= 0 ? '+' : '−'}{Math.abs(r.devPts).toLocaleString('es-ES', { maximumFractionDigits: 1 })} pp</div></td></tr>)}
          </tbody></table></div>
          <p className="tiny dim">Desviación positiva: tienes más de lo previsto en ese grupo. «pp» = puntos porcentuales.</p>
        </div>
      </div>
    </>
  );
}

// ================= HISTÓRICO =================
export function History() {
  const { app, l, toast } = useApp();
  const snaps = app.store.list('snapshot').sort((a, b) => (a.date < b.date ? 1 : -1));
  const [note, setNote] = useState('');
  const save = async () => {
    const w = l.worth(); const d = today();
    await app.put('snapshot', `snap-${d}`, { date: d, liquidCents: w.liquid, fundsCents: w.funds, otherCents: w.other, loansCents: w.loans, totalCents: w.total, note: note.trim() || undefined });
    setNote(''); toast('Foto del patrimonio guardada');
  };
  return (
    <>
      <h1 className="page-title">Histórico</h1>
      <div className="card">
        <p className="small muted" style={{ marginTop: 0 }}>Guarda una foto de cómo está tu patrimonio hoy (una por día; si guardas otra el mismo día, se sustituye). La evolución en Gráficos también se calcula sola.</p>
        <div className="row wrap"><input className="in grow" placeholder="Nota (opcional)" value={note} onChange={e => setNote(e.target.value)} style={{ flex: '1 1 200px' }} /><button className="btn primary" onClick={save}>📸 Guardar foto de hoy</button></div>
      </div>
      <div className="card">
        {!snaps.length && <div className="empty">Aún no hay fotos guardadas.</div>}
        {snaps.length > 0 && <div className="tablewrap"><table className="t"><thead><tr><th>Fecha</th><th>Líquido</th><th>Fondos</th><th>ETFs y otros</th><th>Total</th><th>Dif.</th><th></th></tr></thead><tbody>
          {snaps.map((s, i) => { const prev = snaps[i + 1]; return (
            <tr key={s.id}><td>{formatDate(s.date)}{s.note && <div className="tiny dim">{s.note}</div>}</td><td className="num">{formatEuro(s.liquidCents)}</td><td className="num">{formatEuro(s.fundsCents)}</td><td className="num">{formatEuro(s.otherCents)}</td><td className="num"><b>{formatEuro(s.totalCents)}</b></td><td className="num">{prev ? formatEuro(s.totalCents - prev.totalCents, { sign: true }) : '—'}</td>
              <td><button className="btn sm danger" aria-label={`Borrar foto del ${formatDate(s.date)}`} onClick={async () => { await app.del('snapshot', s.id); toast('Foto borrada'); }}>✕</button></td></tr>); })}
        </tbody></table></div>}
      </div>
    </>
  );
}

// ================= CATEGORÍAS =================
export function Categories() {
  const { l, open } = useApp();
  const sect = (kind: 'gasto' | 'ingreso', title: string) => (
    <div className="card">
      <div className="row between"><h2>{title}</h2><button className="btn sm cyan" onClick={() => open({ kind: 'category', type: kind })}>+ Nueva</button></div>
      <div className="list">{l.categories.filter(c => c.kind === kind).map(c => (
        <button className="item" key={c.id} onClick={() => open({ kind: 'category', id: c.id })}><div className="ico">{c.icon}</div><div className="grow"><div className="t">{c.name} {c.archived && <span className="badge">oculta</span>}</div><div className="s">{c.examples}</div>{c.budgetCents ? <div className="s">Presupuesto: <span className="num">{formatEuro(c.budgetCents)}</span>/mes</div> : null}</div></button>
      ))}</div>
    </div>
  );
  const oc = ocioCandidates(l);
  return <><h1 className="page-title">Categorías</h1>
    {oc.likely.length + oc.others.length > 0 && <div className="card row between wrap"><span className="small">🍺 ¿Tienes gastos de Ocio que en realidad eran de Alcohol? ({oc.likely.length} lo parecen)</span><button className="btn sm cyan" onClick={() => open({ kind: 'alcohol' })}>Revisar</button></div>}
    <div className="cols2">{sect('gasto', 'Gastos')}{sect('ingreso', 'Ingresos')}</div></>;
}

// ================= SINCRONIZACIÓN =================
export function SyncPage() {
  const { app, toast, syncNow, syncing } = useApp();
  const [st, setSt] = useState<{ configured: boolean; ok: boolean; name?: string; reason?: string } | null>(null);
  const [name, setName] = useState(app.meta.deviceName);
  const refresh = async () => setSt(await app.folder.status());
  useEffect(() => { refresh(); }, [app.meta.lastCheck]);
  const m = app.meta;
  const peers = Object.entries(m.peers);
  const bad = Object.keys(m.badFiles).length;
  return (
    <>
      <h1 className="page-title">Sincronización con Syncthing</h1>
      <div className="cols2">
        <div className="card">
          <h2>Carpeta compartida</h2>
          {platform === 'web' && app.folder.kind === 'none' && <div className="note">Este navegador no puede acceder a carpetas. Usa la app de Android o la de Windows.</div>}
          <p className="small">{st?.configured ? <>Carpeta: <b style={{ overflowWrap: 'anywhere' }}>{st.name}</b></> : 'Aún no has elegido carpeta.'}</p>
          {st?.configured && <p className="small"><span className={`dot ${st.ok ? 'ok' : 'warn'}`} style={{ display: 'inline-block', marginRight: 6 }} />{st.ok ? 'Acceso correcto (el permiso se conserva al volver a abrir la app).' : st.reason}</p>}
          <div className="btns">
            {app.folder.pick && <button className="btn primary" onClick={async () => { try { const r = await app.folder.pick!(); setSt(r); if (r.ok) { toast('Carpeta configurada'); syncNow(); } } catch (e: any) { if (e?.name !== 'AbortError') toast('No se pudo elegir la carpeta'); } }}>{st?.configured ? (st.ok ? 'Cambiar carpeta' : 'Volver a dar acceso') : 'Elegir carpeta'}</button>}
            <button className="btn cyan" disabled={!st?.ok || syncing} onClick={async () => { const r = await syncNow(); await refresh(); toast(r?.error ? r.error : `Sincronizado: ${r?.wrote ?? 0} enviados, ${r?.ops ?? 0} recibidos`); }}>{syncing ? 'Sincronizando…' : 'Sincronizar ahora'}</button>
          </div>
          <div className="note" style={{ marginTop: 14 }}>
            <b>Cómo funciona:</b> elige la misma carpeta que compartes con Syncthing-Fork (Android) y Syncthing (Windows). La app guarda sus cambios en <code>FinanzasSync/</code> dentro de esa carpeta y lee los del otro dispositivo al abrirse, al volver a primer plano y cada 20 segundos. No hace falta exportar ni copiar nada.
          </div>
          <Field label="Nombre de este dispositivo"><div className="row"><input className="in" value={name} onChange={e => setName(e.target.value)} /><button className="btn sm" onClick={async () => { await app.setDeviceName(name.trim() || 'Dispositivo'); toast('Nombre guardado'); }}>Guardar</button></div></Field>
          {st?.configured && app.folder.forget && <button className="btn ghost sm" onClick={async () => { await app.folder.forget!(); refresh(); toast('Carpeta olvidada'); }}>Dejar de sincronizar</button>}
        </div>
        <div className="card">
          <h2>Estado</h2>
          <div className="list small">
            <Info k="Última actualización aplicada" v={m.lastApplied ? `${relTime(m.lastApplied.at)} · ${m.lastApplied.ops} cambio${m.lastApplied.ops === 1 ? '' : 's'} de ${m.lastApplied.devices.join(', ') || 'otro dispositivo'}` : 'todavía ninguna'} />
            <Info k="Última comprobación" v={relTime(m.lastCheck)} />
            <Info k="Último envío a la carpeta" v={relTime(m.lastWrite)} />
            <Info k="Cambios pendientes de escribir" v={String(m.pending.length)} />
            <Info k="Copia automática semanal" v={m.lastBackup ? relTime(m.lastBackup) : 'aún no'} />
            <Info k="Conflictos por revisar" v={String(app.store.openConflicts().length)} />
            <Info k="Id de este dispositivo" v={m.deviceId} />
          </div>
          {m.lastError && <p className="err" style={{ marginTop: 10 }}>Último error: {m.lastError}</p>}
          {bad > 0 && <p className="small muted">Hay {bad} archivo(s) que aún no se pueden leer (probablemente a medio transferir). Se reintentará solo.</p>}
          <h3 style={{ marginTop: 14 }}>Otros dispositivos vistos</h3>
          {peers.length ? <div className="list small">{peers.map(([id, p]) => <Info key={id} k={`${p.name} (${p.platform ?? '?'})`} v={`escribió ${relTime(p.lastWrite)}`} />)}</div> : <p className="small muted">Ninguno todavía. Cuando Syncthing traiga los archivos del otro dispositivo, aparecerá aquí.</p>}
        </div>
      </div>
    </>
  );
}
function Info({ k, v }: { k: string; v: string }) { return <div className="row between" style={{ padding: '8px 0', borderBottom: '1px solid rgba(38,45,92,.5)', gap: 12 }}><span className="muted">{k}</span><span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span></div>; }

// ================= DATOS =================
export function DataPage() {
  const { app, l, toast } = useApp();
  const [p, setP] = usePersisted<Period>('p-export', makePeriod('todo'));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [defAcc, setDefAcc] = useState('acc-efectivo');
  const [csvText, setCsvText] = useState('');
  const [restore, setRestore] = useState<{ plan: RestorePlan; date: string } | null>(null);
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const hasDemo = !!app.store.get('account', 'demo-acc-tr');

  const doExport = async () => {
    const csv = exportCsv(l, t => t.date >= p.from && t.date <= p.to);
    const ok = await fileIO.saveAs(`movimientos-${today()}.csv`, csv, 'text/csv');
    if (ok) toast('CSV exportado');
  };
  const pickCsv = async () => {
    const f = await fileIO.openFile(); if (!f) return;
    setCsvText(f.data); setPreview(previewCsv(f.data, l, defAcc));
  };
  const toggle = (i: number) => { if (!preview) return; const rows = preview.rows.slice(); rows[i] = { ...rows[i], include: !rows[i].include }; setPreview({ ...preview, rows }); };
  const doImport = async () => {
    if (!preview) return;
    const ch = importChanges(preview, () => uid('t'), new Set(l.txs.map(t => t.id)));
    await app.commit(ch);
    toast(`${ch.filter(c => c.col === 'tx').length} movimientos importados`); setPreview(null);
  };
  const doBackup = async () => {
    const ok = await fileIO.saveAs(`finanzas-copia-${today()}.json`, JSON.stringify(buildBackup(app.store, app.meta.deviceName), null, 1), 'application/json');
    if (ok) toast('Copia guardada');
  };
  const pickBackup = async () => {
    setMsg(null);
    const f = await fileIO.openFile(); if (!f) return;
    try { const b = parseBackup(f.data); setRestore({ plan: planRestore(app.store, b), date: b.exportedAt }); setSure(false); }
    catch (e: any) { setMsg(e.message); }
  };
  const incl = preview?.rows.filter(r => r.include).length ?? 0;
  return (
    <>
      <h1 className="page-title">Importar, exportar y copias</h1>
      <div className="cols2">
        <div>
          <div className="card">
            <h2>Exportar movimientos (CSV)</h2>
            <p className="small muted" style={{ marginTop: 0 }}>Gastos, ingresos y traspasos. Se abre en Excel (separador «;»).</p>
            <PeriodPicker p={p} onChange={setP} kinds={['mes', 'año', 'rango', 'todo']} />
            <button className="btn cyan block" onClick={doExport}>⬇️ Exportar CSV</button>
          </div>
          <div className="card">
            <h2>Importar movimientos (CSV)</h2>
            <p className="small muted" style={{ marginTop: 0 }}>Columnas mínimas: <code>fecha</code> e <code>importe</code>. Opcionales: <code>id, tipo, cuenta, cuenta_destino, categoria, notas</code>. Verás una vista previa antes de importar.</p>
            <Field label="Cuenta para filas sin cuenta reconocida"><select className="in" value={defAcc} onChange={e => { setDefAcc(e.target.value); if (csvText) setPreview(previewCsv(csvText, l, e.target.value)); }}>{l.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
            <button className="btn block" onClick={pickCsv}>📂 Elegir archivo CSV…</button>
          </div>
          <div className="card">
            <h2>Copia completa (JSON)</h2>
            <p className="small muted" style={{ marginTop: 0 }}>Incluye cuentas, movimientos, inversiones, valoraciones, préstamos, categorías, objetivos e histórico, con sus relaciones. Además, la app deja una copia automática semanal en <code>{BACKUP_DIR}</code> dentro de la carpeta de Syncthing.</p>
            <div className="btns"><button className="btn cyan" onClick={doBackup}>💾 Guardar copia</button><button className="btn" onClick={pickBackup}>♻️ Restaurar copia…</button></div>
            {msg && <p className="err">{msg}</p>}
            {restore && <div className="alert" style={{ marginTop: 12 }}>
              <b>Restaurar copia del {new Date(restore.date).toLocaleString('es-ES')}</b>
              <p className="small">Contiene {restore.plan.counts.tx} movimientos, {restore.plan.counts.account} cuentas, {restore.plan.counts.position} inversiones, {restore.plan.counts.loan} préstamos, {restore.plan.counts.category} categorías y {restore.plan.counts.snapshot} fotos del histórico. Tus datos actuales se sustituirán ({restore.plan.removed} registros que no están en la copia se borrarán). El cambio se sincronizará con tu otro dispositivo.</p>
              {restore.plan.warnings.length > 0 && <p className="small neg">{restore.plan.warnings.length} avisos de relaciones: {restore.plan.warnings.slice(0, 3).join('; ')}</p>}
              <div className="btns">
                {!sure ? <button className="btn danger" onClick={() => setSure(true)}>Restaurar</button> : <button className="btn danger" onClick={async () => { await app.commit(restore.plan.changes); setRestore(null); toast('Copia restaurada'); }}>Sí, sustituir mis datos</button>}
                <button className="btn ghost" onClick={() => setRestore(null)}>Cancelar</button>
              </div>
            </div>}
          </div>
          <div className="card">
            <h2>Demo con los datos del Excel</h2>
            <p className="small muted" style={{ marginTop: 0 }}>Datos ficticios de «Registro Financiero.xlsx». Los saldos se cargan como saldo inicial a 4/10/2026; los movimientos anteriores se muestran sin volver a restarse.</p>
            <div className="btns">
              <button className="btn" disabled={hasDemo} onClick={async () => { const n = await app.importOps(demoOps()); toast(n ? 'Demo cargada' : 'La demo ya estaba cargada'); }}>Cargar demo</button>
              <button className="btn danger" disabled={!hasDemo} onClick={async () => { const n = await app.removeDemo(); toast(`${n} registros de la demo borrados`); }}>Quitar demo</button>
            </div>
          </div>
        </div>
        <div>
          {preview && <div className="card">
            <h2>Vista previa de la importación</h2>
            {preview.error ? <p className="err">{preview.error}</p> : <>
              <p className="small">
                <span className="badge good">{preview.summary.nuevo} nuevas</span> <span className="badge warn">{preview.summary.duplicado} duplicadas</span> <span className="badge cyan">{preview.summary.actualiza} a actualizar</span> <span className="badge pink">{preview.summary.error} con errores</span>
              </p>
              <p className="tiny muted">Las filas duplicadas vienen desmarcadas. Si de verdad son dos movimientos distintos (mismo importe y fecha), márcalas.</p>
              <div className="list" style={{ maxHeight: 520, overflowY: 'auto' }}>
                {preview.rows.map((r, i) => (
                  <label className="item" key={i} style={{ alignItems: 'flex-start', opacity: r.status === 'error' ? .8 : 1 }}>
                    <input type="checkbox" checked={r.include} disabled={r.status === 'error'} onChange={() => toggle(i)} style={{ width: 22, height: 22, marginTop: 4 }} aria-label={`Importar fila ${r.line}`} />
                    <div className="grow">
                      <div className="small"><b>Fila {r.line}</b> <span className={`badge ${r.status === 'nuevo' ? 'good' : r.status === 'error' ? 'pink' : r.status === 'duplicado' ? 'warn' : 'cyan'}`}>{r.status}</span></div>
                      {r.tx && <div className="small">{formatDate(r.tx.date)} · {r.tx.type} · <span className="num">{formatEuro(r.tx.amountCents)}</span> · {l.category(r.tx.categoryId)?.name ?? r.newCategory?.name ?? ''} · {r.tx.notes ?? ''}</div>}
                      {[...r.problems, ...r.warnings].map((w, j) => <div key={j} className={`tiny ${r.problems.includes(w) ? 'neg' : 'muted'}`}>{w}</div>)}
                    </div>
                  </label>
                ))}
              </div>
              <div className="btns" style={{ marginTop: 12 }}><button className="btn primary" disabled={!incl} onClick={doImport}>Importar {incl} fila{incl === 1 ? '' : 's'}</button><button className="btn ghost" onClick={() => setPreview(null)}>Cancelar</button></div>
            </>}
          </div>}
        </div>
      </div>
    </>
  );
}
