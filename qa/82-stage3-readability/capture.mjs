// #82 stage 3 captures: real data, phone viewport, Chromium, light+dark.
// node qa/82-stage3-readability/capture.mjs [base-url] [outdir]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = process.argv[3] ?? path.dirname(new URL(import.meta.url).pathname);
const VIEWPORT = { width: 390, height: 844 };

const shots = [
  // The rounding remainder (#516 after10): route 38's tight turn at Downing/29th.
  { name: 'downing-z14-39.7588_-104.9737', hash: '#14/39.7588/-104.9737' },
  // Champa St street name at zoom 14 (lettering pin, test/lettering-plan.test.mjs).
  { name: 'champa-z14-39.7445_-104.9968', hash: '#14/39.7445/-104.9968' },
  // #82 named places (qa/161-recheck-c/capture.mjs): ramp circles/interchanges.
  { name: 'federal-colfax-z14-39.7405_-105.0252', hash: '#14/39.7405/-105.0252' },
  { name: 'federal-colfax-z16-39.7405_-105.0252', hash: '#16/39.7405/-105.0252' },
  { name: 'colfax-i25-z16-39.7403_-104.9900', hash: '#16/39.7403/-104.9900' },
  // #82 terminals/halls.
  { name: 'union-z14-39.7542_-105.0017', hash: '#14/39.7542/-105.0017' },
  { name: 'civic-center-z16-39.7406_-104.9868', hash: '#16/39.7406/-104.9868' },
  // #82 terminal loop: the 120 at Eastlake/124th (#102).
  { name: 'eastlake-z14-39.9186_-104.9781', hash: '#14/39.9186/-104.9781' },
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
