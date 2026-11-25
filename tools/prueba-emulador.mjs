// Se conecta al WebView de la app en el emulador (CDP) y comprueba el flujo básico.
import { _android as android } from 'playwright';
const fase = process.env.FASE ?? 'inicial';
const fail = (m) => { console.log('FALLO:', m); process.exit(1); };
const [device] = await android.devices();
if (!device) fail('no hay emulador');
let page;
try { const wv = await device.webView({ pkg: 'es.miguelae9.finanzas' }, { timeout: 60000 }); page = await wv.page(); }
catch (e) { fail('no se pudo conectar al WebView: ' + e.message); }
await page.waitForFunction(() => !!window.__finanzas, null, { timeout: 30000 });
const info = await page.evaluate(async () => ({ ua: navigator.userAgent, w: innerWidth, sw: document.documentElement.scrollWidth, folder: await window.__finanzas.folder.status(), kind: window.__finanzas.folder.kind, txs: window.__finanzas.store.list('tx').map(t => t.notes) }));
console.log(fase, JSON.stringify(info));
if (info.kind !== 'android') fail('el adaptador de carpeta no es el de Android');
if (info.folder.configured !== false) fail('estado inicial de carpeta inesperado');
if (fase === 'inicial') {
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
  const ok = await page.evaluate(() => window.__finanzas.store.list('tx').some(t => t.notes === 'Prueba emulador' && t.amountCents === 1250));
  if (!ok) fail('no se guardó el gasto');
  await page.screenshot({ path: 'emulador/02-gasto-guardado.png' });
  await page.evaluate(() => { location.hash = 'sincronizacion'; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'emulador/02b-sincronizacion.png' });
} else {
  if (!info.txs.includes('Prueba emulador')) fail('el gasto no sigue tras reiniciar la app');
}
console.log('OK', fase);
await device.close().catch(() => {});
process.exit(0);
