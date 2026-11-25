// Genera iconos de Android/Windows a partir de public/icon.svg
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
const svg = readFileSync('public/icon.svg', 'utf8');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const p = await b.newPage();
async function render(path, w, h, inner, bg = 'transparent', round = false) {
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(`<html><body style="margin:0;background:${bg};width:${w}px;height:${h}px;display:grid;place-items:center;overflow:hidden">
    <div style="width:${inner}px;height:${inner}px;${round ? 'border-radius:50%;overflow:hidden;' : ''}">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  await p.screenshot({ path, omitBackground: bg === 'transparent' });
}
await render('electron/icon.png', 512, 512, 512);
const res = 'android/app/src/main/res';
for (const [d, s] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
  await render(`${res}/mipmap-${d}/ic_launcher.png`, s, s, s);
  await render(`${res}/mipmap-${d}/ic_launcher_round.png`, s, s, s, 'transparent', true);
  const f = Math.round(s * 108 / 48);
  await render(`${res}/mipmap-${d}/ic_launcher_foreground.png`, f, f, Math.round(f * 0.62));
}
for (const dir of readdirSync(res).filter(x => x.startsWith('drawable'))) {
  const f = `${res}/${dir}/splash.png`;
  if (!existsSync(f)) continue;
  const buf = readFileSync(f); const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  await render(f, w, h, Math.round(Math.min(w, h) * 0.28), '#070a1a');
}
await b.close();
