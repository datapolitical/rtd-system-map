// #516 recheck captures: real data, phone 390x844, Chromium, light+dark.
// node qa/516-recheck/capture.mjs [base-url] [outdir]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8792').replace(/\/$/, '');
const OUT = process.argv[3] ?? path.dirname(new URL(import.meta.url).pathname);
const VIEWPORT = { width: 390, height: 844 };

const shots = [
  // Rounding remainder named in after10/#688: route 38's tight turn at Downing/29th.
  { name: 'downing-z14', hash: '#14/39.7588/-104.9737' },
  // Champa St street name at zoom 14 (the name the held-turn variant lost).
  { name: 'champa-z14', hash: '#14/39.7445/-104.9968' },
  // FreeRide at Union Station (sweep bound shipped in #683; station gathering remains).
  { name: 'union-z14', hash: '#14/39.7542/-105.0017' },
  // Civic Center (FreeRide short-end loop, #82 simplification).
  { name: 'civic-z14', hash: '#14/39.7406/-104.9868' },
  // Speer/Broadway far centreline (#81 divided road merged at far zooms).
  { name: 'speer-z14', hash: '#14/39.7253/-104.9848' },
  // Route 20 west divided pair (same #81 far-centreline class, recheck finding).
  { name: 'west20-z14', hash: '#14/39.7468/-105.0183' },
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
      manifest.shots.push({ ...shot, theme, file, actual: facts, errors: [...new Set(errors)] });
      console.log(`${theme} ${file} z${facts.zoom.toFixed(2)} errors=${errors.length}`);
    }
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log('wrote manifest');
