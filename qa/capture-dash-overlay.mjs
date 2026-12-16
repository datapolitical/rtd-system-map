// Dash-overlay captures (2026-12-15): bright dashes on top of the solid line,
// stitched through junctions. Own-build: run after job-prepare + build:sheets
// and a dev server on PORT (default 8788). Run: PORT=8788 node qa/capture-dash-overlay.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';
const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const out = 'qa/dash-overlay-capture';
await mkdir(out, { recursive: true });
const VIEWS = [
  { id: 'i25-northglenn', lat: 39.896, lon: -104.971, zoom: 11.75 },
  { id: 'ff-us36', lat: 39.935, lon: -105.185, zoom: 11.75 },
];
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120000 });
const results = [];
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('live', 'off'));
  for (const v of VIEWS) {
    await page.goto(`${base}/?theme=${theme}#${v.zoom}/${v.lat}/${v.lon}`, { waitUntil: 'domcontentloaded' });
    await settled(page);
    await page.waitForTimeout(1500);
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const layers = m.getStyle().layers.map((l) => l.id);
      let transitFeats = 0, dashFeats = 0;
      for (const id of layers.filter((x) => /bus-|marked-dash/.test(x))) { try { transitFeats += m.queryRenderedFeatures({ layers: [id] }).length; } catch {} }
      for (const id of layers.filter((x) => /dash/.test(x))) { try { dashFeats += m.queryRenderedFeatures({ layers: [id] }).length; } catch {} }
      return { zoom: m.getZoom(), centre: m.getCenter(), transitFeats, dashFeats };
    });
    if (!(info.transitFeats > 0)) throw new Error(`${theme}-${v.id}: transitFeats=${info.transitFeats} not >0`);
    const file = `${out}/${v.id}-${theme}.png`;
    await page.screenshot({ path: file });
    results.push({ theme, ...v, ...info, file, errors });
    console.log(theme, v.id, 'transit', info.transitFeats, 'dash', info.dashFeats);
  }
  await ctx.close();
}
await writeFile(`${out}/info.json`, JSON.stringify(results, null, 2));
await browser.close();
console.log('done', results.length);
