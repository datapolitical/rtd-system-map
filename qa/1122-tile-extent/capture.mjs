// Captures the map at the view where the health check first sees the ground
// place warning (drawing 1.5, z11, the district hub) and on Sheridan's label,
// in both themes. Uses the health check's own zoom sequence so MapLibre loads
// the same tiles the nightly check loads.
// Usage: node qa/1122-tile-extent/capture.mjs <before|after>
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';

const tag = process.argv[2] ?? 'after';
const base = process.env.BASE_URL ?? 'http://localhost:8788';
const { hub } = JSON.parse(await readFile(new URL('../../public/data/sheets.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await context.newPage();
  const warnings = [];
  page.on('console', (m) => { if (m.type() === 'warning' && /exceeds allowed extent/.test(m.text())) warnings.push(m.text()); });
  await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  const settled = () => page.waitForFunction(() => {
    const map = window.sheetsMap;
    return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
  }, null, { timeout: 90_000 });
  await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await settled();
  const zooms = DRAWINGS.flatMap(({ zoom }, i) => (i ? [zoom - 0.04, zoom, zoom + 0.3] : [zoom, zoom + 0.3]));
  for (const zoom of zooms) {
    const id = drawingAt(zoom).id;
    await page.evaluate(({ zoom, hub }) => { location.hash = `#${zoom.toFixed(2)}/${hub[1]}/${hub[0]}`; }, { zoom, hub });
    await page.waitForFunction((z) => Math.abs(window.sheetsMap.getZoom() - z) < 1e-4, zoom, { timeout: 30_000 });
    await settled();
    if (zoom === 11) {
      await page.waitForTimeout(800);
      await page.screenshot({ path: new URL(`${tag}-${theme}-hub-z11.png`, import.meta.url).pathname });
      console.log(`${tag} ${theme} hub-z11 (drawing ${id}): ${warnings.length} extent warning(s)`);
    }
  }
  await page.evaluate(() => { location.hash = '#11.00/39.638325/-105.036215'; });
  await page.waitForFunction(() => Math.abs(window.sheetsMap.getZoom() - 11) < 1e-4, null, { timeout: 30_000 });
  await settled();
  await page.waitForTimeout(800);
  await page.screenshot({ path: new URL(`${tag}-${theme}-sheridan-z11.png`, import.meta.url).pathname });
  console.log(`${tag} ${theme} sheridan-z11: ${warnings.length} extent warning(s) total`);
  await context.close();
}
await browser.close();
