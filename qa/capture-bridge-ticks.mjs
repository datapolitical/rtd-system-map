// Audit F3 captures: bridge-casing end ticks at the I-25 E/T/R pack crossings,
// in the ?bridge=tick mockup (the default `under` draws no ticks). Own-build:
// after job-prepare + build:sheets and a dev server on PORT (default 8788).
// Run: PORT=8788 node qa/capture-bridge-ticks.mjs [outdir]
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';
const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const out = process.argv[2] ?? 'qa/bridge-ticks-capture';
await mkdir(out, { recursive: true });
const VIEWS = [
  { id: 'alameda', lat: 39.7225, lon: -104.9895, zoom: 13 },
  { id: 'colorado', lat: 39.6905, lon: -104.8903, zoom: 13 },
  { id: 'yale', lat: 39.6633, lon: -104.9727, zoom: 13 },
  { id: 'orchard', lat: 39.6147, lon: -104.9613, zoom: 13 },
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
    await page.goto(`${base}/?theme=${theme}&bridge=tick#${v.zoom}/${v.lat}/${v.lon}`, { waitUntil: 'domcontentloaded' });
    await settled(page);
    await page.waitForTimeout(1500);
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const layers = m.getStyle().layers.map((l) => l.id);
      let transitFeats = 0, tickFeats = 0;
      for (const id of layers.filter((x) => /bus-|rail/.test(x))) { try { transitFeats += m.queryRenderedFeatures({ layers: [id] }).length; } catch {} }
      for (const id of layers.filter((x) => /bridge-tick/.test(x))) { try { tickFeats += m.queryRenderedFeatures({ layers: [id] }).length; } catch {} }
      return { zoom: m.getZoom(), centre: m.getCenter(), transitFeats, tickFeats };
    });
    if (!(info.transitFeats > 0)) throw new Error(`${theme}-${v.id}: transitFeats=${info.transitFeats} not >0`);
    const file = `${out}/${v.id}-${theme}.png`;
    await page.screenshot({ path: file });
    results.push({ theme, ...v, ...info, file, errors });
    console.log(theme, v.id, 'transit', info.transitFeats, 'ticks', info.tickFeats);
  }
  await ctx.close();
}
await writeFile(`${out}/info.json`, JSON.stringify(results, null, 2));
await browser.close();
console.log('done', results.length);
