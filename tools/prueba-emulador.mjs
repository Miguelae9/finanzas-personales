// Prueba en el emulador de Android a través del WebView de la app (Playwright, soporte Android).
// Fases: inicial (registrar gasto) → carpeta (elegir carpeta con el selector real del sistema, escribir y
// recibir un archivo "de Syncthing") → reinicio (los datos y el permiso de la carpeta se conservan).
import { _android as android } from 'playwright';
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const fase = process.env.FASE ?? 'inicial';
const fail = (m) => { console.log('FALLO:', m); process.exit(1); };
const adb = (c) => execSync(`adb shell ${c}`).toString();
// pulsa un elemento nativo (fuera del WebView) buscando su texto con uiautomator
async function tapText(re, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      execSync('adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1');
      const xml = execSync('adb shell cat /sdcard/ui.xml').toString();
      for (const m of xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)) {
        if (re.test(m[1])) { const x = (+m[2] + +m[4]) >> 1, y = (+m[3] + +m[5]) >> 1; execSync(`adb shell input tap ${x} ${y}`); console.log('pulsado', m[1]); return; }
      }
    } catch { /* reintentar */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('no encontrado en pantalla: ' + re);
}
const [device] = await android.devices();
if (!device) fail('no hay emulador');
// el emulador sin GPU a veces reinicia el WebView al arrancar: se reintenta la conexión
let page;
for (let intento = 1; intento <= 3 && !page; intento++) {
  try {
    const wv = await device.webView({ pkg: 'es.miguelae9.finanzas' }, { timeout: 60000 });
    const pg = await wv.page();
    await pg.waitForFunction(() => !!window.__finanzas, null, { timeout: 30000 });
    await pg.waitForTimeout(1500);
    await pg.evaluate(() => 1);
    page = pg;
  } catch (e) {
    console.log(`intento ${intento} de conexión fallido: ${e.message.split('\n')[0]}`);
    if (intento === 2) execSync('adb shell am start -n es.miguelae9.finanzas/.MainActivity');
    await new Promise(r => setTimeout(r, 5000));
  }
}
if (!page) fail('no se pudo conectar al WebView');
const info = () => page.evaluate(async () => ({ w: innerWidth, sw: document.documentElement.scrollWidth, folder: await window.__finanzas.folder.status(), kind: window.__finanzas.folder.kind, dev: window.__finanzas.meta.deviceId, txs: window.__finanzas.store.list('tx').map(t => t.notes), lastApplied: window.__finanzas.meta.lastApplied }));
const i0 = await info();
console.log(fase, JSON.stringify(i0));
if (i0.kind !== 'android') fail('el adaptador de carpeta no es el de Android');

if (fase === 'inicial') {
  if (i0.folder.configured !== false) fail('estado inicial de carpeta inesperado');
  const w = page.getByText('Empezar vacía'); if (await w.count()) await w.click();
  await page.evaluate(() => { location.hash = 'inicio'; });
  await page.getByRole('button', { name: 'Registrar gasto' }).click();
  await page.fill('#importe', '12,50');
  await page.getByRole('button', { name: '¿Qué categoría pongo?' }).click();
  await page.getByRole('radio', { name: /Alimentación/ }).click();
  await page.getByPlaceholder('Ej.: cena con Isra').fill('Prueba emulador');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForTimeout(800);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (sw > 0) fail('desplazamiento horizontal de ' + sw + 'px');
  if (!(await info()).txs.includes('Prueba emulador')) fail('no se guardó el gasto');
  await page.screenshot({ path: 'emulador/02-gasto-guardado.png' });
} else if (fase === 'carpeta') {
  adb('mkdir -p /sdcard/Finanzas');
  await page.evaluate(() => { location.hash = 'sincronizacion'; });
  await page.getByRole('button', { name: 'Elegir carpeta' }).click();
  await page.waitForTimeout(4000);
  execSync('adb exec-out screencap -p > emulador/04-selector.png');
  await tapText(/use this folder|usar esta carpeta/i);
  await page.waitForTimeout(1500);
  execSync('adb exec-out screencap -p > emulador/05-permiso.png');
  await tapText(/^(allow|permitir)$/i);
  await page.waitForTimeout(5000);
  const i1 = await info();
  console.log('tras elegir', JSON.stringify(i1.folder));
  if (!i1.folder.ok) fail('la carpeta no quedó accesible');
  const ls = adb(`ls /sdcard/Finanzas/FinanzasSync/v1/${i1.dev}/`);
  console.log('archivos escritos por la app:', ls.trim().replace(/\n/g, ' '));
  if (!/\d{15}-\d{6}\.json/.test(ls)) fail('la app no escribió sus cambios en la carpeta');
  // simular que Syncthing trae un archivo del PC
  const op = { id: 'oPCtest1', hlc: `${String(Date.now()).padStart(15, '0')}:0000:dPCtest`, dev: 'dPCtest', col: 'tx', rid: 'tPCtest1', prev: null,
    data: { type: 'gasto', date: new Date().toISOString().slice(0, 10), amountCents: 300, accountId: 'acc-efectivo', categoryId: 'cat-ocio', notes: 'Desde el PC' } };
  writeFileSync('/tmp/pc.json', JSON.stringify({ format: 'finanzas-ops', v: 1, device: 'dPCtest', deviceName: 'PC', createdAt: new Date().toISOString(), ops: [op] }));
  writeFileSync('/tmp/device.json', JSON.stringify({ device: 'dPCtest', name: 'PC', platform: 'windows', lastWrite: new Date().toISOString() }));
  execSync('adb shell mkdir -p /sdcard/Finanzas/FinanzasSync/v1/dPCtest && adb push /tmp/pc.json /sdcard/Finanzas/FinanzasSync/v1/dPCtest/000000000000001-000001.json && adb push /tmp/device.json /sdcard/Finanzas/FinanzasSync/v1/dPCtest/device.json');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(4000);
  const i2 = await info();
  if (!i2.txs.includes('Desde el PC')) fail('no se aplicó el archivo recibido');
  if (!/PC/.test(JSON.stringify(i2.lastApplied))) fail('no se muestra la última actualización aplicada');
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(2000);
  if ((await info()).txs.filter(n => n === 'Desde el PC').length !== 1) fail('duplicado al releer');
  await page.screenshot({ path: 'emulador/06-sincronizado.png' });
} else {
  if (!i0.txs.includes('Prueba emulador') || !i0.txs.includes('Desde el PC')) fail('los datos no siguen tras reiniciar la app');
  if (!i0.folder.ok) fail('el permiso de la carpeta no se conservó tras reiniciar');
}
console.log('OK', fase);
await device.close().catch(() => {});
process.exit(0);
