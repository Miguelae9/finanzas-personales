// Sincronización por carpeta compartida (Syncthing).
// Estructura dentro de la carpeta elegida:
//   FinanzasSync/v1/<idDispositivo>/device.json          ← lo reescribe solo su dueño
//   FinanzasSync/v1/<idDispositivo>/<marca>-<n>.json     ← lotes de cambios, se escriben una vez y no se tocan
//   FinanzasSync/copias/copia-<fecha>-<idDispositivo>.json ← copias completas automáticas
// Cada dispositivo solo escribe en su subcarpeta, así Syncthing nunca ve dos ediciones del mismo archivo.
import type { Op, Conflict } from './types';
import { COLS } from './types';

export interface DirEntry { name: string; isDir: boolean; size?: number; mtime?: number }
export interface FolderAdapter {
  kind: 'electron' | 'android' | 'web' | 'node' | 'none';
  status(): Promise<{ configured: boolean; ok: boolean; name?: string; reason?: string }>;
  pick?(): Promise<{ configured: boolean; ok: boolean; name?: string; reason?: string }>;
  forget?(): Promise<void>;
  list(dir: string): Promise<DirEntry[]>;
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
  remove?(path: string): Promise<void>;
}

export const ROOT = 'FinanzasSync';
export const OPS_DIR = `${ROOT}/v1`;
export const BACKUP_DIR = `${ROOT}/copias`;

export interface SyncMeta {
  deviceId: string;
  deviceName: string;
  applied: string[]; // "dispositivo/archivo" ya aplicados
  pending: string[]; // ids de operaciones locales aún no escritas en la carpeta
  seq: number;
  lastApplied?: { at: string; ops: number; files: number; devices: string[] };
  lastCheck?: string;
  lastWrite?: string;
  lastBackup?: string;
  lastError?: string;
  conflicts: Conflict[];
  peers: Record<string, { name: string; platform?: string; lastWrite?: string; seenAt: string }>;
  badFiles: Record<string, number>;
}

export interface OpsFile { format: 'finanzas-ops'; v: 1; device: string; deviceName: string; createdAt: string; ops: Op[] }

export function isValidOp(o: any): o is Op {
  return o && typeof o.id === 'string' && typeof o.hlc === 'string' && typeof o.dev === 'string' && COLS.includes(o.col) && typeof o.rid === 'string' && 'data' in o && (o.prev === null || typeof o.prev === 'string');
}

export function parseOpsFile(text: string): OpsFile {
  const j = JSON.parse(text);
  if (!j || j.format !== 'finanzas-ops' || !Array.isArray(j.ops)) throw new Error('Formato de archivo de cambios no reconocido');
  if (!j.ops.every(isValidOp)) throw new Error('Operación no válida en el archivo');
  return j as OpsFile;
}

export function opsFileName(seq: number, now = Date.now()) {
  return `${String(now).padStart(15, '0')}-${String(seq).padStart(6, '0')}.json`;
}
