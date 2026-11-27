// Proceso principal de Electron (Windows). Sirve la app desde app://finanzas/ para tener un origen estable
// (los datos locales viven en IndexedDB dentro de la carpeta de usuario) y da acceso a la carpeta de Syncthing.
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = fs.promises;
const { pathToFileURL } = require('node:url');

if (process.env.FINANZAS_USER_DATA) app.setPath('userData', path.resolve(process.env.FINANZAS_USER_DATA));

// idioma español: fechas dd/mm/aaaa en los selectores y formato local
app.commandLine.appendSwitch('lang', 'es-ES');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false } }]);

const DIST = path.join(__dirname, '..', 'dist');
const configFile = () => path.join(app.getPath('userData'), 'config.json');
function readConfig() { try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')); } catch { return {}; } }
function writeConfig(c) { fs.mkdirSync(path.dirname(configFile()), { recursive: true }); fs.writeFileSync(configFile(), JSON.stringify(c, null, 2)); }

function root() { return readConfig().syncFolder || null; }
function safe(rel) {
  const r = root(); if (!r) throw new Error('Carpeta de sincronización sin configurar');
  const full = path.resolve(r, rel || '.');
  const base = path.resolve(r);
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error('Ruta no permitida');
  return full;
}
async function status() {
  const r = root();
  if (!r) return { configured: false, ok: false };
  try {
    await fsp.access(r, fs.constants.R_OK | fs.constants.W_OK);
    const st = await fsp.stat(r);
    return { configured: true, ok: st.isDirectory(), name: r };
  } catch { return { configured: true, ok: false, name: r, reason: 'No se puede acceder a la carpeta. ¿Se ha movido o desconectado?' }; }
}

ipcMain.handle('fs:status', () => status());
ipcMain.handle('fs:pick', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { title: 'Elige la carpeta que compartes con Syncthing', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { ...(await status()), cancelled: true };
  writeConfig({ ...readConfig(), syncFolder: r.filePaths[0] });
  return status();
});
ipcMain.handle('fs:setFolder', async (_e, dir) => { writeConfig({ ...readConfig(), syncFolder: dir }); return status(); });
ipcMain.handle('fs:forget', async () => { const c = readConfig(); delete c.syncFolder; writeConfig(c); return status(); });
ipcMain.handle('fs:list', async (_e, rel) => {
  try { const es = await fsp.readdir(safe(rel), { withFileTypes: true }); return es.filter(x => !x.name.startsWith('.syncthing.') && !x.name.endsWith('.tmp')).map(x => ({ name: x.name, isDir: x.isDirectory() })); }
  catch (err) { if (err.code === 'ENOENT') return []; throw err; }
});
ipcMain.handle('fs:read', async (_e, rel) => fsp.readFile(safe(rel), 'utf8'));
ipcMain.handle('fs:write', async (_e, rel, text) => {
  const f = safe(rel); await fsp.mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`; await fsp.writeFile(tmp, text, 'utf8'); await fsp.rename(tmp, f);
});
ipcMain.handle('fs:remove', async (_e, rel) => fsp.rm(safe(rel), { force: true }));
ipcMain.handle('file:saveAs', async (e, name, data) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name) });
  if (r.canceled || !r.filePath) return { cancelled: true };
  await fsp.writeFile(r.filePath, data, 'utf8');
  return { cancelled: false, path: r.filePath };
});
ipcMain.handle('file:open', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'CSV o copia JSON', extensions: ['csv', 'json', 'txt'] }, { name: 'Todos', extensions: ['*'] }] });
  if (r.canceled || !r.filePaths[0]) return { cancelled: true };
  return { cancelled: false, name: path.basename(r.filePaths[0]), data: await fsp.readFile(r.filePaths[0], 'utf8') };
});
ipcMain.handle('app:info', () => ({ version: app.getVersion(), hostname: require('node:os').hostname() }));

function createWindow() {
  const win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 380, minHeight: 560,
    backgroundColor: '#070a1a', title: 'Finanzas', autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('app://')) ev.preventDefault(); });
  win.loadURL('app://finanzas/index.html');
  return win;
}

const lock = process.env.FINANZAS_USER_DATA ? true : app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', (req) => {
      const u = new URL(req.url);
      let p = decodeURIComponent(u.pathname); if (p === '/' || !p) p = '/index.html';
      const f = path.normalize(path.join(DIST, p));
      if (!f.startsWith(DIST)) return new Response('no', { status: 403 });
      return net.fetch(pathToFileURL(f).toString());
    });
    if (process.env.FINANZAS_SYNC_DIR) writeConfig({ ...readConfig(), syncFolder: path.resolve(process.env.FINANZAS_SYNC_DIR) });
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
