import { useEffect, useState } from 'react';
import { useApp } from './ctx';
import { SheetHost } from './forms';
import { Home, Movements, Wealth, Charts } from './pages';
import { More, Targets, History, Categories, SyncPage, DataPage, Appearance, FixedPage } from './more';
import { relTime } from './components';
import { demoOps } from '../core/demo';

const NAV: Array<[string, string, string]> = [['inicio', '🏠', 'Inicio'], ['movimientos', '📋', 'Movimientos'], ['patrimonio', '💼', 'Patrimonio'], ['graficos', '📊', 'Gráficos'], ['mas', '⚙️', 'Más']];
const SUB: Record<string, string> = { fijos: 'mas', apariencia: 'mas', sincronizacion: 'mas', objetivos: 'mas', historico: 'mas', categorias: 'mas', datos: 'mas' };

function SyncPill() {
  const { app, go, syncing } = useApp();
  const [st, setSt] = useState<{ configured: boolean; ok: boolean } | null>(null);
  useEffect(() => { app.folder.status().then(setSt).catch(() => setSt({ configured: false, ok: false })); }, [app.meta.lastCheck, app.meta.lastWrite]);
  const conflicts = app.store.openConflicts().length;
  const cls = !st?.configured ? 'off' : !st.ok || conflicts || app.meta.lastError ? 'warn' : 'ok';
  const txt = syncing ? 'Sincronizando…' : !st?.configured ? 'Sin sincronizar' : conflicts ? `${conflicts} conflicto${conflicts > 1 ? 's' : ''}` : !st.ok ? 'Sin acceso a carpeta' : `Act. ${relTime(app.meta.lastApplied?.at ?? app.meta.lastCheck)}`;
  return <button className="syncpill" onClick={() => go('sincronizacion')} aria-label={`Sincronización: ${txt}`} data-testid="syncpill"><span className={`dot ${cls}`} />{txt}</button>;
}

/** Registra los cobros fijos vencidos al abrir la app, tras cada sincronización y al volver a primer plano. */
function RecurringRunner() {
  const { app, toast } = useApp();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 5 * 60000);
    const vis = () => { if (document.visibilityState === 'visible') setTick(x => x + 1); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => {
    let alive = true;
    app.runRecurring().then(r => {
      if (!alive || !r.created.length) return;
      const names = [...new Set(r.created.map(c => c.rule.name))];
      toast(`🔁 Registrado${r.created.length > 1 ? 's' : ''}: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`);
    }).catch(() => {});
    return () => { alive = false; };
  }, [app.meta.lastCheck, tick]);
  return null;
}

function EyeBtn() {
  const { prefs, setPrefs } = useApp();
  return <button className="iconbtn" aria-pressed={prefs.hidden} aria-label={prefs.hidden ? 'Mostrar importes' : 'Ocultar importes (modo discreto)'} title={prefs.hidden ? 'Mostrar importes' : 'Ocultar importes'} onClick={() => setPrefs({ hidden: !prefs.hidden })}>{prefs.hidden ? '🙈' : '👁'}</button>;
}

function Welcome({ done }: { done: () => void }) {
  const { app, go } = useApp();
  return (
    <div className="welcome">
      <div className="brand" style={{ fontSize: '1.4rem' }}>Finanzas</div>
      <h1>Hola 👋</h1>
      <p className="muted">Controla tus gastos, cuentas, inversiones y préstamos. Todo se guarda en este dispositivo y funciona sin conexión.</p>
      <div className="card">
        <h2>¿Cómo quieres empezar?</h2>
        <div className="btns" style={{ flexDirection: 'column' }}>
          <button className="btn primary block" onClick={() => { done(); go('patrimonio'); }}>Empezar vacía</button>
          <button className="btn block" onClick={async () => { await app.importOps(demoOps()); done(); go('inicio'); }}>Cargar demo con datos ficticios del Excel</button>
          <button className="btn cyan block" onClick={() => { done(); go('sincronizacion'); }}>Ya uso la app en otro dispositivo: conectar carpeta de Syncthing</button>
        </div>
        <p className="tiny dim">Los objetivos 15 % líquido · 75 % fondos · 10 % ETFs y otros ya vienen configurados. Puedes cambiarlos en Más → Objetivos.</p>
      </div>
    </div>
  );
}

export function App() {
  const { page, go, open, app } = useApp();
  const [welcomed, setWelcomed] = useState(() => { try { return localStorage.getItem('welcomed') === '1' || !app.isEmpty; } catch { return !app.isEmpty; } });
  const finish = () => { try { localStorage.setItem('welcomed', '1'); } catch { /* */ } setWelcomed(true); };
  if (!welcomed) return <main className="main"><Welcome done={finish} /><SheetHost /></main>;
  const top = SUB[page] ?? page;
  const body = (() => {
    switch (page) {
      case 'movimientos': return <Movements />;
      case 'patrimonio': return <Wealth />;
      case 'graficos': return <Charts />;
      case 'mas': return <More />;
      case 'objetivos': return <Targets />;
      case 'historico': return <History />;
      case 'categorias': return <Categories />;
      case 'sincronizacion': return <SyncPage />;
      case 'datos': return <DataPage />;
      case 'apariencia': return <Appearance />;
      case 'fijos': return <FixedPage />;
      default: return <Home />;
    }
  })();
  return (
    <div className="shell">
      <nav className="side" aria-label="Navegación principal">
        <div className="brand">Finanzas</div>
        {NAV.map(([k, i, n]) => <button key={k} className={`nav ${top === k ? 'on' : ''}`} aria-current={top === k ? 'page' : undefined} onClick={() => go(k)}><span className="ic">{i}</span>{n}</button>)}
        <div className="addbtn btns" style={{ flexDirection: 'column' }}>
          <button className="btn primary block" onClick={() => open({ kind: 'tx', type: 'gasto' })}>➖ Nuevo gasto</button>
          <button className="btn cyan block" onClick={() => open({ kind: 'tx', type: 'ingreso' })}>➕ Nuevo ingreso</button>
        </div>
        <div className="foot row" style={{ gap: 8 }}><EyeBtn /><SyncPill /></div>
      </nav>
      <main className="main">
        <div className="topbar">
          {SUB[page] ? <button className="btn sm ghost" onClick={() => go('mas')}>‹ Más</button> : <div className="brand">Finanzas</div>}
          <div className="row" style={{ gap: 8 }}><EyeBtn /><SyncPill /></div>
        </div>
        {body}
      </main>
      <nav className="bottomnav" aria-label="Navegación">
        {NAV.map(([k, i, n]) => <button key={k} className={top === k ? 'on' : ''} aria-current={top === k ? 'page' : undefined} onClick={() => go(k)}><span className="ic" aria-hidden>{i}</span><span className="lbl">{n}</span></button>)}
      </nav>
      {(page === 'inicio' || page === 'movimientos') && <button className="fab" onClick={() => open({ kind: 'tx', type: 'gasto' })} aria-label="Registrar gasto">＋ Gasto</button>}
      <SheetHost />
      <RecurringRunner />
    </div>
  );
}
