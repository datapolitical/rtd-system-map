// #82 stage 3, widths near stations: before/after phone captures at places
// where the rule changed a street's class. Chromium, light and dark.
// node capture.mjs <before-url> <after-url> [outdir] [places.json]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BEFORE = (process.argv[2] ?? 'http://127.0.0.1:8789').replace(/\/$/, '');
const AFTER = (process.argv[3] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = process.argv[4] ?? path.dirname(new URL(import.meta.url).pathname);
const PLACES = process.argv[5] ?? path.join(OUT, 'places.json');
const { places } = JSON.parse(await readFile(PLACES, 'utf8'));
console.log(`places: ${places.map((p) => `${p.routes} ${p.from}->${p.to} ${p.at}`).join('; ')}`);
if (!places.length) throw new Error('no changed places to capture');

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ browserName: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = { before: BEFORE, after: AFTER, places, shots: [] };
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let visits = 0;
    for (const place of places) {
      for (const [phase, base] of [['before', BEFORE], ['after', AFTER]]) {
        const hash = `#15/${place.at[1].toFixed(5)}/${place.at[0].toFixed(5)}`;
        await page.goto(`${base}/?theme=${theme}&qa=${++visits}${hash}`);
        await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap
          && !window.sheetsMap.isMoving() && window.sheetsMap.loaded()
          && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
        await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
        await page.waitForTimeout(500);
        const file = `${place.routes.replaceAll(' ', '-')}-${place.at[0].toFixed(5)}_${place.at[1].toFixed(5)}-${theme}-${phase}.png`;
        await page.screenshot({ path: path.join(OUT, file) });
        manifest.shots.push({ routes: place.routes, from: place.from, to: place.to, theme, phase, file });
        console.log(`${theme} ${phase} ${file}`);
      }
    }
    if (errors.length) console.log('PAGE ERRORS', theme, [...new Set(errors)]);
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log('wrote manifest');
