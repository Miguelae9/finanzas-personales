// Adaptadores de la carpeta de sincronización para cada plataforma.
import type { FolderAdapter, DirEntry } from '../core/sync';
import { Capacitor, registerPlugin } from '@capacitor/core';

type Status = { configured: boolean; ok: boolean; name?: string; reason?: string; cancelled?: boolean };

export interface FileIO {
  saveAs(name: string, data: string, mime: string): Promise<boolean>;
  openFile(): Promise<{ name: string; data: string } | null>;
}

// ---------- Windows (Electron) ----------
interface NativeBridge {
  platform: string; status(): Promise<Status>; pick(): Promise<Status>; forget(): Promise<Status>;
  list(p: string): Promise<DirEntry[]>; read(p: string): Promise<string>; write(p: string, t: string): Promise<void>; remove(p: string): Promise<void>;
  saveAs(name: string, data: string): Promise<{ cancelled: boolean }>; openFile(): Promise<{ cancelled: boolean; name?: string; data?: string }>;
  info(): Promise<{ version: string; hostname: string }>;
}
const bridge = (globalThis as any).finanzasNative as NativeBridge | undefined;

class ElectronFolder implements FolderAdapter {
  kind = 'electron' as const;
  constructor(private b: NativeBridge) {}
  status() { return this.b.status(); }
  pick() { return this.b.pick(); }
  async forget() { await this.b.forget(); }
  list(d: string) { return this.b.list(d); }
  read(p: string) { return this.b.read(p); }
  write(p: string, t: string) { return this.b.write(p, t); }
  remove(p: string) { return this.b.remove(p); }
}

// ---------- Android (Capacitor + Storage Access Framework) ----------
interface SyncFolderPlugin {
  status(): Promise<Status>; pick(): Promise<Status>; forget(): Promise<Status>;
  list(o: { path: string }): Promise<{ entries: DirEntry[] }>; read(o: { path: string }): Promise<{ data: string }>;
  write(o: { path: string; data: string }): Promise<void>; remove(o: { path: string }): Promise<void>;
  saveAs(o: { name: string; data: string; mime: string }): Promise<{ cancelled: boolean }>;
  openFile(): Promise<{ cancelled: boolean; name?: string; data?: string }>;
}
const SyncFolder = registerPlugin<SyncFolderPlugin>('SyncFolder');

class AndroidFolder implements FolderAdapter {
  kind = 'android' as const;
  status() { return SyncFolder.status(); }
  pick() { return SyncFolder.pick(); }
  async forget() { await SyncFolder.forget(); }
  async list(d: string) { return (await SyncFolder.list({ path: d })).entries; }
  async read(p: string) { return (await SyncFolder.read({ path: p })).data; }
  write(p: string, t: string) { return SyncFolder.write({ path: p, data: t }); }
  remove(p: string) { return SyncFolder.remove({ path: p }); }
}

// ---------- Navegador de escritorio (Chrome/Edge, API File System Access) ----------
const HKEY = 'syncDirHandle';
function kv(): Promise<IDBDatabase> { return new Promise((res, rej) => { const r = indexedDB.open('finanzas-kv', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function kvGet(k: string) { const db = await kv(); return new Promise<any>((res) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); }); }
async function kvSet(k: string, v: any) { const db = await kv(); return new Promise<void>((res) => { const t = db.transaction('kv', 'readwrite'); v === undefined ? t.objectStore('kv').delete(k) : t.objectStore('kv').put(v, k); t.oncomplete = () => res(); }); }

class WebFolder implements FolderAdapter {
  kind = 'web' as const;
  private h: any = null;
  private async handle() { if (!this.h) this.h = await kvGet(HKEY); return this.h; }
  async status(): Promise<Status> {
    const h = await this.handle(); if (!h) return { configured: false, ok: false };
    const p = await h.queryPermission({ mode: 'readwrite' });
    return p === 'granted' ? { configured: true, ok: true, name: h.name } : { configured: true, ok: false, name: h.name, reason: 'El navegador pide confirmar el permiso de la carpeta: pulsa «Conceder acceso».' };
  }
  async pick(): Promise<Status> {
    const h = this.h;
    if (h && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted') { await h.requestPermission({ mode: 'readwrite' }); return this.status(); }
    const nh = await (window as any).showDirectoryPicker({ mode: 'readwrite', id: 'finanzas-sync' });
    this.h = nh; await kvSet(HKEY, nh); return this.status();
  }
  async forget() { this.h = null; await kvSet(HKEY, undefined); }
  private async dir(path: string, create: boolean) {
    let d = await this.handle();
    for (const part of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(part, { create });
    return d;
  }
  async list(path: string): Promise<DirEntry[]> {
    let d; try { d = await this.dir(path, false); } catch { return []; }
    const out: DirEntry[] = [];
    for await (const [name, e] of d.entries()) out.push({ name, isDir: e.kind === 'directory' });
    return out;
  }
  async read(path: string) { const parts = path.split('/'); const d = await this.dir(parts.slice(0, -1).join('/'), false); const f = await (await d.getFileHandle(parts.at(-1)!)).getFile(); return f.text(); }
  async write(path: string, text: string) { const parts = path.split('/'); const d = await this.dir(parts.slice(0, -1).join('/'), true); const fh = await d.getFileHandle(parts.at(-1)!, { create: true }); const w = await fh.createWritable(); await w.write(text); await w.close(); }
  async remove(path: string) { const parts = path.split('/'); const d = await this.dir(parts.slice(0, -1).join('/'), false); await d.removeEntry(parts.at(-1)!); }
}

class NoFolder implements FolderAdapter {
  kind = 'none' as const;
  async status(): Promise<Status> { return { configured: false, ok: false, reason: 'Este navegador no permite acceder a carpetas. Usa la app de Android o Windows.' }; }
  async list() { return []; } async read(): Promise<string> { throw new Error('sin carpeta'); } async write() { throw new Error('sin carpeta'); }
}

export const platform: 'android' | 'windows' | 'web' = Capacitor.getPlatform() === 'android' ? 'android' : bridge ? 'windows' : 'web';

export function createFolder(): FolderAdapter {
  if (platform === 'android') return new AndroidFolder();
  if (bridge) return new ElectronFolder(bridge);
  if ('showDirectoryPicker' in window) return new WebFolder();
  return new NoFolder();
}

export const fileIO: FileIO = {
  async saveAs(name, data, mime) {
    if (platform === 'android') return !(await SyncFolder.saveAs({ name, data, mime })).cancelled;
    if (bridge) return !(await bridge.saveAs(name, data)).cancelled;
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  },
  async openFile() {
    if (platform === 'android') { const r = await SyncFolder.openFile(); return r.cancelled ? null : { name: r.name ?? '', data: r.data ?? '' }; }
    if (bridge) { const r = await bridge.openFile(); return r.cancelled ? null : { name: r.name ?? '', data: r.data ?? '' }; }
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.csv,.json,.txt,text/csv,application/json';
      i.onchange = async () => { const f = i.files?.[0]; res(f ? { name: f.name, data: await f.text() } : null); };
      i.click();
    });
  },
};

export async function deviceDefaultName() {
  if (platform === 'android') return 'Móvil Android';
  if (bridge) { try { return `PC ${(await bridge.info()).hostname}`; } catch { return 'PC Windows'; } }
  return 'Navegador';
}
