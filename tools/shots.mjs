// Capturas y comprobaciones de la interfaz con Chromium (sin desplazamiento horizontal en móvil, etc.)
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? '/tmp/shots';
const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const b = await chromium.launch({ executablePath: exe });
async function run(name, viewport, steps) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 1, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await p.goto(url); await p.waitForTimeout(600);
  await steps(p, async (n) => {
    await p.waitForTimeout(250);
    const sw = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (sw > 0) console.log(`HSCROLL ${name}-${n}: ${sw}px`);
    await p.screenshot({ path: `${out}/${name}-${n}.png`, fullPage: true });
  });
  await ctx.close();
}
const flow = async (p, shot) => {
  await shot('00-bienvenida');
  await p.getByText('Cargar demo').click(); await p.waitForTimeout(500);
  await shot('01-inicio');
  await p.getByRole('button', { name: 'Gasto', exact: true }).first().click();
  await p.fill('#importe', '12,50');
  await p.getByRole('button', { name: '¿Qué categoría pongo?' }).click();
  await shot('02-gasto');
  await p.getByRole('radio', { name: /Alimentación/ }).click();
  await p.getByRole('button', { name: 'Guardar' }).click();
  await p.waitForTimeout(400);
  for (const [h, n] of [['movimientos', '03-movimientos'], ['patrimonio', '04-patrimonio'], ['graficos', '05-graficos'], ['mas', '06-mas'], ['sincronizacion', '07-sync'], ['objetivos', '08-objetivos'], ['datos', '09-datos'], ['historico', '10-historico']]) {
    await p.evaluate(x => { location.hash = x; }, h); await shot(n);
  }
  await p.evaluate(() => { location.hash = 'patrimonio'; });
  await p.getByRole('tab', { name: /Inversiones/ }).click(); await shot('11-inversiones');
  await p.evaluate(() => { location.hash = 'inicio'; });
  await p.getByRole('button', { name: /Comprar \/ vender/ }).first().click(); await shot('12-cambio');
};
await run('movil', { width: 360, height: 760 }, flow);
await run('pc', { width: 1440, height: 900 }, flow);
await b.close();
