// Auditoría de diseño adaptativo: recorre pantallas en varios anchos y detecta desplazamiento horizontal,
// elementos superpuestos y textos cortados. Guarda capturas para revisión visual.
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? '/tmp/audit';
const widths = (process.argv[4] ?? '320,360,412,600,768,900,1024,1280,1440,1920').split(',').map(Number);
const shots = process.env.SHOTS ?? '';
import { existsSync } from 'node:fs';
const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const b = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {});
const pages = ['fijos', 'sheet:fijo', 'inicio', 'movimientos', 'patrimonio:cuentas', 'patrimonio:inversiones', 'patrimonio:prestamos', 'graficos', 'mas', 'apariencia', 'sincronizacion', 'objetivos', 'historico', 'categorias', 'datos', 'sheet:gasto', 'sheet:cambio', 'sheet:inversion', 'sheet:alcohol'];
let problems = 0;
const ctx = await b.newContext({ locale: 'es-ES', timezoneId: 'Europe/Madrid' });
const p = await ctx.newPage();
if (process.env.THEME) await p.addInitScript(t => localStorage.setItem('tema', t), process.env.THEME);
p.on('pageerror', e => { console.log('PAGEERROR', e.message); problems++; });
await p.setViewportSize({ width: 1280, height: 800 });
await p.goto(url); await p.waitForTimeout(500);
await p.getByText('Cargar demo').click(); await p.waitForTimeout(500);
// datos extra para que se vean todas las tarjetas
await p.evaluate(async () => {
  const a = window.__finanzas;
  await a.put('loan', 'lx', { person: 'Israel', concept: 'Entradas concierto', date: '2026-11-20', amountCents: 3000, accountId: 'acc-efectivo' });
  await a.put('tx', 'rx', { type: 'devolucion', date: '2026-11-22', amountCents: 1000, accountId: 'acc-efectivo', loanId: 'lx' });
  await a.put('category', 'cat-alcohol', { ...a.store.get('category', 'cat-alcohol'), budgetCents: 4000 });
  await a.put('category', 'cat-alimentacion', { ...a.store.get('category', 'cat-alimentacion'), budgetCents: 15000 });
  await a.put('tx', 'gx1', { type: 'gasto', date: new Date().toISOString().slice(0, 10), amountCents: 3450, accountId: 'acc-efectivo', categoryId: 'cat-alcohol', notes: 'Cañas con un nombre de nota bastante largo para probar' });
  await a.put('tx', 'gx3', { type: 'gasto', date: '2026-11-02', amountCents: 280, accountId: 'acc-efectivo', categoryId: 'cat-ocio', notes: 'Cervezas con Isra' });
  const d = new Date(); d.setDate(d.getDate() + 3); const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  await a.put('recurring', 'r1', { name: 'Gimnasio', type: 'gasto', amountCents: 3500, accountId: 'demo-acc-myi', categoryId: 'cat-estilo-vida', freq: 'mensual', day: d.getDate(), startDate: iso(d), generateFrom: iso(d) });
  await a.put('recurring', 'r2', { name: 'Amazon Prime', type: 'gasto', amountCents: 4990, accountId: 'acc-efectivo', categoryId: 'cat-suscripciones', freq: 'anual', day: 15, startDate: '2026-03-15', generateFrom: '2026-03-15' });
  await a.put('recurring', 'r3', { name: 'Luz', type: 'gasto', amountCents: 4200, accountId: 'acc-efectivo', categoryId: 'cat-hogar', freq: 'mensual', day: 1, startDate: '2026-11-01', generateFrom: '2026-11-01', confirm: true });
  await a.put('recurring', 'r4', { name: 'Aportación MSCI World', type: 'aportacion', amountCents: 5000, accountId: 'demo-acc-myi', positionId: 'demo-pos-msci', freq: 'mensual', day: 2, startDate: '2026-11-02', generateFrom: '2026-11-02' });
  await a.runRecurring();
  await a.put('tx', 'gx2', { type: 'gasto', date: new Date().toISOString().slice(0, 10), amountCents: 123456, accountId: 'demo-acc-tr', categoryId: 'cat-alimentacion', notes: 'Compra grande' });
});
const audit = async (label) => p.evaluate((label) => {
  const out = [];
  const sw = document.documentElement.scrollWidth - window.innerWidth;
  if (sw > 0) out.push(`desplazamiento horizontal ${sw}px`);
  const sel = 'button, .kpi .v, .amt, h1, h2, h3, .chip, .badge, input, select, .legend span, .hbar > *, .syncpill, .brand, .t, .s';
  const root = document.querySelector('.sheet') ?? document;
  const visible = e => { // descarta lo recortado por un contenedor con scroll
    const r = e.getBoundingClientRect(); let a = e.parentElement;
    while (a && a !== document.body) { const cs = getComputedStyle(a); if (/(auto|hidden|scroll)/.test(cs.overflowX + cs.overflowY)) { const ra = a.getBoundingClientRect(); if (r.right <= ra.left + 1 || r.left >= ra.right - 1 || r.bottom <= ra.top + 1 || r.top >= ra.bottom - 1) return false; } a = a.parentElement; }
    return true; };
  const els = [...root.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('.bottomnav, .fab, .toast, .tip, .stickybar') && visible(e); });
  const rs = els.map(e => e.getBoundingClientRect());
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], c = els[j];
    if (a.contains(c) || c.contains(a)) continue;
    const r1 = rs[i], r2 = rs[j];
    const ox = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left), oy = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
    if (ox > 3 && oy > 3) out.push(`superpuestos: «${(a.textContent || a.tagName).trim().slice(0, 30)}» y «${(c.textContent || c.tagName).trim().slice(0, 30)}»`);
  }
  for (const e of root.querySelectorAll('button, .kpi .v, .amt, h1, h2, .chip, .badge, .t, td, th, .num')) {
    const cs = getComputedStyle(e);
    if (e.closest('.ellipsis') || cs.textOverflow === 'ellipsis' || e.closest('.tablewrap') || e.closest('.seg')) continue;
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0) out.push(`texto desbordado: «${e.textContent.trim().slice(0, 40)}» (${e.scrollWidth}>${e.clientWidth})`);
    const r = e.getBoundingClientRect();
    if (r.right > window.innerWidth + 1 && !e.closest('.seg') && !e.closest('.tablewrap')) out.push(`fuera de pantalla: «${e.textContent.trim().slice(0, 30)}»`);
  }
  return [...new Set(out)];
}, label);
for (const w of widths) {
  await p.setViewportSize({ width: w, height: 800 });
  for (const pg of pages) {
    await p.keyboard.press('Escape'); await p.waitForTimeout(80);
    const [kind, arg] = pg.split(':');
    if (kind === 'sheet') {
      await p.evaluate(() => { location.hash = 'inicio'; }); await p.waitForTimeout(150);
      const opener = { fijo: async () => { await p.evaluate(() => { location.hash = 'fijos'; }); await p.waitForTimeout(100); await p.getByRole('button', { name: '+ Gasto fijo' }).click(); }, gasto: () => p.locator('.quick .qbtn').first().click(), cambio: () => p.getByRole('button', { name: /Comprar \/ vender/ }).first().click(), alcohol: () => p.getByRole('button', { name: 'Revisar' }).first().click(), inversion: async () => { await p.evaluate(() => { location.hash = 'patrimonio'; }); await p.waitForTimeout(100); await p.getByRole('tab', { name: 'Inversiones' }).click(); await p.getByRole('button', { name: 'Editar' }).first().click(); } }[arg];
      try { await opener(); } catch (e) { console.log(`no se pudo abrir ${arg} @${w}`); continue; }
    } else {
      await p.evaluate(h => { location.hash = h; }, kind); await p.waitForTimeout(120);
      if (arg) { const map = { cuentas: 'Cuentas', inversiones: 'Inversiones', prestamos: 'Préstamos' }; await p.getByRole('tab', { name: map[arg] }).click(); }
    }
    await p.waitForTimeout(250);
    const res = await audit(pg);
    if (res.length) { problems += res.length; console.log(`[${w}px] ${pg}:\n   - ${res.slice(0, 6).join('\n   - ')}${res.length > 6 ? `\n   … y ${res.length - 6} más` : ''}`); }
    if (shots && (shots === 'all' || shots.split(',').includes(String(w)))) await p.screenshot({ path: `${out}/${w}-${pg.replace(':', '-')}.png`, fullPage: true });
  }
}
console.log(problems ? `${problems} problemas` : 'Sin problemas detectados');
await b.close();
process.exit(problems ? 1 : 0);
