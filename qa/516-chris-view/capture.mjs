// #516 follow-up captures: Chris's 2026-12-14 screenshot view (390x844,
// Chromium, Network), centred near Union Station, at calibration zooms
// 12/12.5/13 plus zoom 14 for the closer-zoom faults (ISO #516).
//   node qa/516-chris-view/capture.mjs [base-url] [outdir]
// Default base is the live site.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.argv[2] ?? 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const OUT = process.argv[3] ?? path.dirname(new URL(import.meta.url).pathname);
const VIEWPORT = { width: 390, height: 844 };
const CENTER = '39.7528/-105.0003';

const shots = [
  { name: 'live-calib-z12-dark', theme: 'dark', hash: `#12/${CENTER}` },
  { name: 'live-calib-z12.5-dark', theme: 'dark', hash: `#12.5/${CENTER}` },
  { name: 'live-calib-z13-dark', theme: 'dark', hash: `#13/${CENTER}` },
  // Chris's view calibrated to z12 (see VERDICT.md): 41st/Fox at 31% and
  // 10th/Osage at 69% of the 844px height, 38th/Blake on screen at upper
  // right; z12.5 pushes 38th/Blake off the right edge and 41st/Fox to 24%.
  { name: 'live-z12-light', theme: 'light', hash: `#12/${CENTER}` },
  { name: 'live-z14-dark', theme: 'dark', hash: `#14/${CENTER}` },
  { name: 'live-z14-light', theme: 'light', hash: `#14/${CENTER}` },
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ browserName: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = { base: BASE, viewport: VIEWPORT, shots: [] };
try {
  for (const theme of ['light', 'dark']) {
    const todo = shots.filter((s) => s.theme === theme);
    if (!todo.length) continue;
    const context = await browser.newContext({
      viewport: VIEWPORT, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
      colorScheme: theme, serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let visits = 0;
    for (const shot of todo) {
      const url = `${BASE}/?theme=${theme}&qa=${++visits}${shot.hash}`;
      await page.goto(url);
      await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap
        && !window.sheetsMap.isMoving() && window.sheetsMap.loaded()
        && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      await page.waitForFunction(() => !window.sheetsMap.isMoving()
        && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
      await page.waitForTimeout(500);
      const file = `${shot.name}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      const facts = await page.evaluate(() => { const m = window.sheetsMap, c = m.getCenter(); return { zoom: m.getZoom(), center: [c.lng, c.lat] }; });
      manifest.shots.push({ ...shot, file, actual: facts, errors: [...new Set(errors)] });
      console.log(`${theme} ${file} z${facts.zoom.toFixed(2)} errors=${errors.length}`);
    }
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log('wrote manifest');
