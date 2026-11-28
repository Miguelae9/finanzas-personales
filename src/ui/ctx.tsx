import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { FinanzasApp, SyncReport } from '../core/app';
import { Ledger } from '../core/ledger';
import { setHiddenAmounts } from '../core/money';
import { applyTheme, currentThemeId } from './themes';

export type Sheet =
  | { kind: 'tx'; type: 'gasto' | 'ingreso'; id?: string }
  | { kind: 'transfer'; id?: string; from?: string; to?: string }
  | { kind: 'trade'; mode: 'compra' | 'venta' | 'cambio'; positionId?: string; id?: string }
  | { kind: 'loan'; id?: string }
  | { kind: 'repay'; loanId?: string; id?: string }
  | { kind: 'account'; id?: string }
  | { kind: 'position'; id?: string }
  | { kind: 'valuation'; positionId: string }
  | { kind: 'adjust'; accountId: string }
  | { kind: 'category'; id?: string; type?: 'gasto' | 'ingreso' }
  | { kind: 'txDetail'; id: string }
  | { kind: 'alcohol' }
  | { kind: 'recurring'; id?: string; type?: 'gasto' | 'ingreso' | 'traspaso' | 'aportacion' };

// Preferencias de este dispositivo (no se sincronizan)
export interface Prefs { theme: string; hidden: boolean; staleDays: number }
const lsGet = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
export function loadPrefs(): Prefs {
  return { theme: currentThemeId(), hidden: lsGet('modo-discreto', '0') === '1', staleDays: Number(lsGet('aviso-valor-dias', '15')) || 15 };
}

export interface Ctx {
  app: FinanzasApp;
  l: Ledger;
  sheet: Sheet | null;
  open(s: Sheet | null): void;
  toast(msg: string): void;
  page: string; go(p: string): void;
  syncNow(): Promise<SyncReport | null>;
  syncing: boolean;
  prefs: Prefs; setPrefs(p: Partial<Prefs>): void;
}
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

export function Provider({ app, children, syncNow, syncing }: { app: FinanzasApp; children: ReactNode; syncNow: () => Promise<SyncReport | null>; syncing: boolean }) {
  const version = useSyncExternalStore(cb => { app.onChange.add(cb); return () => { app.onChange.delete(cb); }; }, () => app.store.version + ':' + (app.meta.lastCheck ?? '') + (app.meta.pending.length));
  const l = useMemo(() => new Ledger(app.store), [app, version.split(':')[0]]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  setHiddenAmounts(prefs.hidden);
  const setPrefs = (p: Partial<Prefs>) => {
    const n = { ...prefs, ...p };
    if (p.theme) applyTheme(p.theme);
    if (p.hidden !== undefined) { lsSet('modo-discreto', p.hidden ? '1' : '0'); setHiddenAmounts(p.hidden); }
    if (p.staleDays !== undefined) lsSet('aviso-valor-dias', String(p.staleDays));
    setPrefsState(n);
  };
  const [page, setPage] = useState(() => location.hash.slice(1) || 'inicio');
  useEffect(() => { const f = () => setPage(location.hash.slice(1) || 'inicio'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 2600); return () => clearTimeout(t); }, [msg]);
  const ctx: Ctx = { app, l, sheet, open: setSheet, toast: setMsg, page, go: p => { location.hash = p; window.scrollTo(0, 0); }, syncNow, syncing, prefs, setPrefs };
  return <C.Provider value={ctx}>{children}{msg && <div className="toast" role="status">{msg}</div>}</C.Provider>;
}
