// Audit F5: width steps at sheet boundaries / tier pinches.
// Pecos Junction (B/G rail bend) and Federal Blvd (bus class steps), light+dark.
// Usage: node qa/audit-f5/capture.mjs [label] [base]
import { launch, openPage } from '../screen/capture.mjs';
import { goTo } from '../screen/inpage.mjs';
import { mkdir } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const [label = 'main', base = `http://127.0.0.1:${process.env.PORT || 8788}`] = process.argv.slice(2);
const out = `qa/audit-f5/${label}`;
await mkdir(out, { recursive: true });

// [zoom, lat, lon] framed on the place the finding names.
const views = {
  home: null, // whatever the page opens on: proves the canvas paints at all
  pecosBend: [15, 39.805136, -105.005037], // B/G pack joins the curve at Pecos Junction
  pecosWide: [13.5, 39.8051, -105.005],
  federalMid: [14.5, 39.72, -105.025], // 30/31 shared corridor, steady class
  federalStep: [14, 39.829, -105.03], // 31 alone: c10 -> c30 -> c60 going north
  federalColfax: [15, 39.7404, -105.0252], // station junction on Federal
};

// Saturated (non-ground, non-grey) pixels: the transit ink gate the audit used.
async function transit(path) {
  const img = await loadImage(path);
  const ctx = createCanvas(img.width, img.height).getContext('2d');
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, img.width, img.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 40) n++;
  }
  return n;
}

const browser = await launch('chromium');
for (const theme of ['light', 'dark']) {
  const s = await openPage(browser, { url: base, theme, viewport: 'phone' });
  console.log(theme, 'renderer', s.renderer, 'home', JSON.stringify(s.home));
  s.page.on('console', (m) => { if (m.type() === 'error') console.log(theme, 'console', m.text().slice(0, 300)); });
  for (const [k, view] of Object.entries(views)) {
    if (view) {
      const where = await s.page.evaluate(goTo, { zoom: view[0], lat: view[1], lon: view[2], expectId: null });
      console.log(theme, k, 'at', JSON.stringify(where));
    }
    await s.page.waitForTimeout(800);
    const info = await s.page.evaluate(() => {
      const m = window.sheetsMap;
      const layers = m.getStyle().layers.map((l) => l.id).filter((id) => /^(rail|rail-casing|rail-rim|bus|bus-spine|bus-rim)-/.test(id));
      const c = m.getCanvas();
      const centre = m.getCenter();
      return { layers: layers.length, rendered: m.queryRenderedFeatures({ layers }).length,
        canvas: [c.width, c.height], zoom: +m.getZoom().toFixed(3), centre: [+centre.lng.toFixed(4), +centre.lat.toFixed(4)],
        sources: Object.keys(m.getStyle().sources) };
    });
    const path = `${out}/${k}-${theme}-${label}.png`;
    await s.page.screenshot({ path });
    const ink = await transit(path);
    console.log(theme, k, 'ink', ink, JSON.stringify(info));
    if (ink < 100) console.log(theme, k, '!! BLANK: transit gate would fail');
  }
  await s.context.close();
}
await browser.close();
