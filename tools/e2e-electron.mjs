// Prueba de extremo a extremo con DOS instancias reales de la app de Windows (Electron),
// cada una con su propia carpeta "de Syncthing". Entre ellas copiamos los archivos como haría Syncthing.
import { _electron as electron } from 'playwright';
import { mkdtempSync, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const out = process.argv[2] ?? '/tmp/e2e'; await fs.mkdir(out, { recursive: true });
const tmp = (p) => mkdtempSync(path.join(tmpdir(), p));
const syncA = tmp('stA-'), syncB = tmp('stB-'), userA = tmp('userA-'), userB = tmp('userB-');
let fails = 0; const check = (c, m) => { console.log(c ? '✔' : '✘', m); if (!c) fails++; };

async function launch(user, sync) {
  const app = await electron.launch({ args: ['--no-sandbox', '.'], env: { ...process.env, FINANZAS_USER_DATA: user, FINANZAS_SYNC_DIR: sync } });
  const win = await app.firstWindow();
  win.on('pageerror', e => console.log('PAGEERROR', e.message));
  await win.setViewportSize({ width: 1280, height: 860 });
  await win.waitForFunction(() => !!window.__finanzas);
  return { app, win };
}
async function syncthing(from, to) {
  const walk = async d => (await fs.readdir(d, { withFileTypes: true })).flatMap(e => e.isDirectory() ? [] : [path.join(d, e.name)]).concat(...await Promise.all((await fs.readdir(d, { withFileTypes: true })).filter(e => e.isDirectory()).map(e => walk(path.join(d, e.name)))));
  let n = 0;
  for (const f of await walk(from)) { const rel = path.relative(from, f); const dst = path.join(to, rel); const a = await fs.readFile(f); let b = null; try { b = await fs.readFile(dst); } catch {} if (!b || !a.equals(b)) { await fs.mkdir(path.dirname(dst), { recursive: true }); await fs.writeFile(dst, a); n++; } }
  return n;
}
const txNotes = w => w.evaluate(() => window.__finanzas.store.list('tx').map(t => t.notes).sort());
const syncUI = async w => { await w.evaluate(() => window.dispatchEvent(new Event('focus'))); await w.waitForTimeout(1200); };

async function addExpense(w, amount, note, cat = /Ocio/) {
  await w.getByRole('button', { name: /Nuevo gasto/ }).click();
  await w.fill('#importe', amount);
  await w.getByRole('radio', { name: cat }).click();
  await w.getByPlaceholder('Ej.: cena con Isra').fill(note);
  await w.getByRole('button', { name: 'Guardar' }).click();
  await w.waitForTimeout(1500); // escritura automática en la carpeta
}

let A = await launch(userA, syncA), B = await launch(userB, syncB);
for (const d of [A, B]) { await d.win.getByText('Empezar vacía').click(); await d.win.evaluate(() => { location.hash = 'inicio'; }); }
await A.win.evaluate(() => window.__finanzas.setDeviceName('Móvil (simulado)'));
await B.win.evaluate(() => window.__finanzas.setDeviceName('PC'));

// 1) cada dispositivo crea un movimiento distinto "sin conexión"
await addExpense(A.win, '4,50', 'Cerveza desde A');
await addExpense(B.win, '3,00', 'Café desde B', /Alimentación/);
const filesA = await fs.readdir(path.join(syncA, 'FinanzasSync/v1')).catch(() => []);
check(filesA.length === 1, `A escribe en su carpeta sin intervención (${filesA.length} subcarpeta)`);
// 2) Syncthing transfiere en ambos sentidos; la app aplica al volver a primer plano
console.log('archivos copiados A→B', await syncthing(syncA, syncB), 'B→A', await syncthing(syncB, syncA));
await syncUI(A.win); await syncUI(B.win);
const na = await txNotes(A.win), nb = await txNotes(B.win);
check(JSON.stringify(na) === JSON.stringify(['Café desde B', 'Cerveza desde A']), `A ve ambos movimientos una vez: ${na}`);
check(JSON.stringify(nb) === JSON.stringify(na), `B ve lo mismo: ${nb}`);
// releer no duplica
await syncthing(syncA, syncB); await syncthing(syncB, syncA); await syncUI(A.win); await syncUI(B.win);
check((await txNotes(A.win)).length === 2 && (await txNotes(B.win)).length === 2, 'volver a sincronizar no duplica');
await A.win.evaluate(() => { location.hash = 'sincronizacion'; }); await A.win.waitForTimeout(400);
const syncText = await A.win.locator('main').innerText();
check(/Última actualización aplicada[\s\S]*PC/.test(syncText), 'A muestra la última actualización aplicada desde «PC»');
await A.win.screenshot({ path: `${out}/a-sincronizacion.png` });

// 3) edición simultánea del mismo movimiento en ambos
const id = await A.win.evaluate(() => window.__finanzas.store.list('tx').find(t => t.notes === 'Cerveza desde A').id);
for (const [d, amt, note] of [[A, '5,00', 'Cerveza (editada en A)'], [B, '6,00', 'Cerveza (editada en B)']]) {
  await d.win.evaluate(() => { location.hash = 'movimientos'; }); await d.win.waitForTimeout(300);
  await d.win.getByRole('button', { name: /Cerveza desde A/ }).click();
  await d.win.fill('#importe', amt);
  await d.win.getByPlaceholder('Ej.: cena con Isra').fill(note);
  await d.win.getByRole('button', { name: 'Guardar' }).click();
  await d.win.waitForTimeout(1500);
}
await syncthing(syncA, syncB); await syncthing(syncB, syncA); await syncUI(A.win); await syncUI(B.win);
const va = await A.win.evaluate(i => window.__finanzas.store.get('tx', i), id), vb = await B.win.evaluate(i => window.__finanzas.store.get('tx', i), id);
check(JSON.stringify(va) === JSON.stringify(vb), `tras el conflicto ambos quedan igual: «${va.notes}»`);
for (const d of [A, B]) { await d.win.evaluate(() => { location.hash = 'inicio'; }); await d.win.waitForTimeout(400); }
check(await A.win.getByText(/Se resolvió un conflicto/).isVisible(), 'A avisa del conflicto');
check(await B.win.getByText(/Se resolvió un conflicto/).isVisible(), 'B avisa del conflicto');
await A.win.getByRole('alert').filter({ hasText: 'conflicto' }).getByRole('button', { name: 'Revisar' }).click();
await A.win.screenshot({ path: `${out}/a-conflicto.png` });
await A.win.getByRole('button', { name: 'Usar la descartada' }).click();
await A.win.waitForTimeout(1500);
const chosen = await A.win.evaluate(i => window.__finanzas.store.get('tx', i).notes, id);
check(chosen !== va.notes, `A elige la otra versión: «${chosen}»`);
await syncthing(syncA, syncB); await syncUI(B.win);
check(await B.win.evaluate(i => window.__finanzas.store.get('tx', i).notes, id) === chosen, 'B recibe la elección');
check(!(await B.win.getByText(/Se resolvió un conflicto/).isVisible()), 'el aviso desaparece también en B');

await A.win.getByRole('button', { name: /Nuevo gasto/ }).click(); await A.win.waitForTimeout(300);
await A.win.locator('input[type=date]').first().screenshot({ path: `${out}/fecha-es.png` }); await A.win.keyboard.press('Escape');
check((await A.win.evaluate(() => navigator.language)).startsWith('es'), `idioma de la app de escritorio: ${await A.win.evaluate(() => navigator.language)}`);
// 4) reabrir la app: datos y carpeta se conservan
await A.app.close();
A = await launch(userA, syncA); await A.win.waitForTimeout(800);
check((await txNotes(A.win)).length === 2, 'tras reabrir, los datos siguen');
check((await A.win.evaluate(() => window.__finanzas.folder.status())).ok, 'tras reabrir, la carpeta sigue configurada');
await A.win.screenshot({ path: `${out}/a-reabierta.png` });
await A.app.close(); await B.app.close();
console.log(fails ? `${fails} comprobaciones fallidas` : 'TODO OK');
process.exit(fails ? 1 : 0);
