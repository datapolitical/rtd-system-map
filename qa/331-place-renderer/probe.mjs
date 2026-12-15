// #331 stage 2 probe: which ground place layers render features, and does the
// planned layer (baked non-centre side) draw any? Run on a macOS queue job
// after build:basenames + tiles, with wrangler serving public/.
import { chromium, devices } from '@playwright/test';
const base = `http://127.0.0.1:${process.env.PORT ?? 8794}`;
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('live', 'off'));
const settled = (p) => p.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 90_000 });
for (const [name, zoom, lat, lon] of [['union', 12, 39.7536, -105.00067], ['boulder', 12, 40.01703, -105.27653], ['aurora', 10, 39.70886, -104.8188], ['whole-denver', 10, 39.74, -104.99]]) {
  await page.goto(`${base}/#${zoom}/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
  await settled(page).catch(() => {});
  await page.waitForTimeout(1200);
  const out = await page.evaluate(() => {
    const m = window.sheetsMap;
    const ids = m.getStyle().layers.filter((l) => l['source-layer'] === 'place').map((l) => l.id);
    const res = {};
    for (const id of ids) {
      try {
        const feats = m.queryRenderedFeatures({ layers: [id] });
        if (feats.length) res[id] = feats.map((f) => `${f.properties.name}|${f.properties.class}|side=${f.properties.side ?? '-'}`).slice(0, 12);
      } catch (e) { res[id] = `ERR ${e.message}`; }
    }
    return res;
  });
  console.log(`== ${name} z${zoom}:`, JSON.stringify(out, null, 1));
}
console.log('pageerrors:', errors.slice(0, 8));
await browser.close();
