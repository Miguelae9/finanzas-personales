import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import './ui/styles.css';
import { FinanzasApp, type SyncReport } from './core/app';
import { IdbPersistence } from './platform/idb';
import { createFolder, deviceDefaultName, platform } from './platform/folders';
import { Provider } from './ui/ctx';
import { App } from './ui/App';
import { applyTheme, currentThemeId } from './ui/themes';

applyTheme(currentThemeId());

const POLL_MS = 20000;

function Root({ app }: { app: FinanzasApp }) {
  const [syncing, setSyncing] = useState(false);
  const busy = useRef(false);
  const syncNow = useCallback(async (): Promise<SyncReport | null> => {
    if (busy.current) return null;
    busy.current = true; setSyncing(true);
    try { return await app.sync(); } finally { busy.current = false; setSyncing(false); }
  }, [app]);
  useEffect(() => {
    syncNow();
    const t = setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, POLL_MS);
    const vis = () => { if (document.visibilityState === 'visible') syncNow(); else app.flush().catch(() => {}); };
    document.addEventListener('visibilitychange', vis);
    addEventListener('focus', vis);
    let sub: { remove(): void } | undefined;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('resume', () => syncNow()).then(s => { sub = s; });
      CapApp.addListener('pause', () => { app.flush().catch(() => {}); });
    }
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); removeEventListener('focus', vis); sub?.remove(); };
  }, [app, syncNow]);
  return <Provider app={app} syncNow={syncNow} syncing={syncing}><App /></Provider>;
}

async function boot() {
  const root = createRoot(document.getElementById('root')!);
  try {
    const app = await new FinanzasApp(new IdbPersistence(), createFolder(), { deviceName: await deviceDefaultName(), platform }).init();
    (window as any).__finanzas = app; // para pruebas automáticas
    root.render(<StrictMode><Root app={app} /></StrictMode>);
  } catch (e: any) {
    root.render(<div style={{ padding: 24 }}><h1>No se pudo abrir la app</h1><p>{String(e?.message ?? e)}</p></div>);
  }
}
boot();
