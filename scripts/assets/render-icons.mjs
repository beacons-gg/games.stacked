// Regenerates the placeholder app icons from HTML with Playwright + Chromium:
//   node scripts/assets/render-icons.mjs assets/images   (needs playwright-core and a Chromium)
import { chromium } from 'playwright-core';
const out = process.argv[2];
// variant: full (iOS / favicon), fg (Android foreground, transparent, safe zone), bg (solid), mono (white silhouette), splash (transparent)
const cards = (scale, mono) => {
  // The STACKED palette (src/theme): sage, rose, brass cards with cream edges on ink and bottle green.
  const colors = mono ? ['#fff', '#fff', '#fff'] : ['#86B89A', '#E07A6E', '#C8A66C'];
  const tilt = [-14, -3, 9];
  const w = 300 * scale, h = 420 * scale, r = 40 * scale, b = 22 * scale;
  return colors.map((c, i) => `<div style="position:absolute;left:50%;top:50%;width:${w}px;height:${h}px;
    margin-left:${-w / 2 + (i - 1) * 120 * scale}px;margin-top:${-h / 2 + (1 - i) * 28 * scale}px;
    background:${c};border-radius:${r}px;border:${b}px solid ${mono ? '#fff' : '#F6EBD3'};
    transform:rotate(${tilt[i]}deg);box-shadow:${mono ? 'none' : `0 ${24 * scale}px ${60 * scale}px rgba(0,0,0,.55)`};
    opacity:${mono ? [0.55, 0.8, 1][i] : 1}"></div>`).join('');
};
const page = (bg, scale, mono = false) => `<html><body style="margin:0;width:1024px;height:1024px;overflow:hidden;background:${bg};position:relative">
  ${bg !== 'transparent' && !mono ? '<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 42%, #24392C 0%, #151316 64%)"></div>' : ''}
  ${cards(scale, mono)}</body></html>`;
const variants = {
  'icon.png': page('#151316', 1.05),
  'android-icon-foreground.png': page('transparent', 0.72),
  'android-icon-background.png': `<html><body style="margin:0;width:1024px;height:1024px;background:radial-gradient(circle at 50% 42%, #24392C 0%, #151316 64%)"></body></html>`,
  'android-icon-monochrome.png': page('transparent', 0.72, true),
  'splash-icon.png': page('transparent', 0.9),
};
const b = await chromium.launch({ executablePath: '/usr/bin/chromium' });
for (const [name, html] of Object.entries(variants)) {
  const p = await (await b.newContext({ viewport: { width: 1024, height: 1024 } })).newPage();
  await p.setContent(html);
  await p.screenshot({ path: `${out}/${name}`, omitBackground: html.includes("background:transparent") });
}
// Android notification icon: white silhouette on transparent, 96 px.
const n = await (await b.newContext({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 96 / 1024 })).newPage();
await n.setContent(page('transparent', 0.95, true));
await n.screenshot({ path: `${out}/notification-icon.png`, omitBackground: true });
const p = await (await b.newContext({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 48 / 1024 })).newPage();
await p.setContent(variants['icon.png']);
await p.screenshot({ path: `${out}/favicon.png` });
await b.close();
