// #82 part-time dash at street zooms: z16 captures at the snapped places
// AT and LX2 (from the #82 verification comment), light+dark, phone viewport.
// node qa/82-parttime-dash/capture.mjs [base-url] [outdir]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = process.argv[3] ?? path.dirname(new URL(import.meta.url).pathname);
const VIEWPORT = { width: 390, height: 844 };

const shots = [
  { name: 'at-z16', hash: '#16/39.76378/-104.78943' },
  { name: 'lx2-z16', hash: '#16/40.14940/-105.10386' },
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ browserName: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = { base: BASE, viewport: VIEWPORT, shots: [] };
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: VIEWPORT, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
      colorScheme: theme, serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let visits = 0;
    for (const shot of shots) {
      const url = `${BASE}/?theme=${theme}&qa=${++visits}${shot.hash}`;
      await page.goto(url);
      await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap
        && !window.sheetsMap.isMoving() && window.sheetsMap.loaded()
        && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      await page.waitForFunction(() => !window.sheetsMap.isMoving()
        && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
      await page.waitForTimeout(500);
      const file = `${shot.name}-${theme}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      const facts = await page.evaluate(() => { const m = window.sheetsMap, c = m.getCenter(); return { zoom: m.getZoom(), center: [c.lng, c.lat] }; });
      manifest.shots.push({ ...shot, theme, file, actual: facts });
      console.log(`${theme} ${file} z${facts.zoom.toFixed(2)}`);
    }
    if (errors.length) console.log('PAGE ERRORS', theme, [...new Set(errors)]);
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log('wrote manifest');
