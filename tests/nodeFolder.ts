import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FolderAdapter, DirEntry } from '../src/core/sync';

/** Carpeta real del sistema de archivos: simula la carpeta que comparte Syncthing. */
export class NodeFolder implements FolderAdapter {
  kind = 'node' as const;
  online = true;
  constructor(public root: string) {}
  async status() { return { configured: true, ok: this.online, name: this.root }; }
  private p(rel: string) { const full = path.resolve(this.root, rel); if (!full.startsWith(path.resolve(this.root))) throw new Error('ruta fuera'); return full; }
  async list(dir: string): Promise<DirEntry[]> {
    try { const es = await fs.readdir(this.p(dir), { withFileTypes: true }); return es.map(e => ({ name: e.name, isDir: e.isDirectory() })); } catch { return []; }
  }
  async read(rel: string) { return fs.readFile(this.p(rel), 'utf8'); }
  async write(rel: string, text: string) { const f = this.p(rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f + '.tmp', text); await fs.rename(f + '.tmp', f); }
  async remove(rel: string) { await fs.rm(this.p(rel), { force: true }); }
}

/** Copia en una dirección los archivos que faltan, como haría Syncthing (nunca sobrescribe archivos de otro). */
export async function syncthingCopy(from: string, to: string) {
  const walk = async (dir: string): Promise<string[]> => {
    const out: string[] = [];
    let es: import('node:fs').Dirent[] = [];
    try { es = await fs.readdir(dir, { withFileTypes: true }); } catch { return out; }
    for (const e of es) { const f = path.join(dir, e.name); if (e.isDirectory()) out.push(...await walk(f)); else out.push(f); }
    return out;
  };
  let n = 0;
  for (const f of await walk(from)) {
    const rel = path.relative(from, f); const dst = path.join(to, rel);
    const src = await fs.readFile(f);
    let cur: Buffer | null = null; try { cur = await fs.readFile(dst); } catch {}
    if (!cur || !cur.equals(src)) { await fs.mkdir(path.dirname(dst), { recursive: true }); await fs.writeFile(dst, src); n++; }
  }
  return n;
}
