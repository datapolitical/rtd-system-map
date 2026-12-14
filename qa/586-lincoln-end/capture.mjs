// #586: route 483's drawn end at Lincoln Station, at the drawing's closing
// zooms, beside held-out termini. Real-data 390x844@2x Chromium captures,
// light and dark, Live off, tiles settled. Run with a dev server on PORT.
//   node qa/586-lincoln-end/capture.mjs close/before
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const OUT = path.join(new URL('.', import.meta.url).pathname, process.argv[2] || 'close');
await mkdir(OUT, { recursive: true });

const shots = [
  { place: 'Lincoln Station', c: [39.545363, -104.869546], z: 15, stem: 'lincoln-z15' },
  { place: 'Lincoln Station', c: [39.545363, -104.869546], z: 16, stem: 'lincoln-z16' },
  { place: 'Lincoln Station', c: [39.545363, -104.869546], z: 16.6, stem: 'lincoln-z16.6' },
  { place: 'Peoria Station', c: [39.767433, -104.851101], z: 16.6, stem: 'peoria-z16.6' },
  { place: 'Pecos Junction', c: [39.805136, -105.005037], z: 16.6, stem: 'pecos-z16.6' },
  { place: 'Nederland High School', c: [39.9536, -105.52548], z: 16.6, stem: 'nederland-z16.6' },
  { place: 'Pine Junction', c: [39.5186, -105.1172], z: 16.6, stem: 'pinejunction-z16.6' },
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
try {
  for (const s of shots) for (const theme of ['light', 'dark']) {
    const t0 = Date.now();
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block', browserName: 'chromium',
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    await page.goto(`${BASE}/?theme=${theme}&tiles=loose#${s.z}/${s.c[0]}/${s.c[1]}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.sheetsMap, null, { timeout: 90000 });
    await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      return { zoom: m.getZoom(), center: m.getCenter().toArray(), moving: m.isMoving(), loaded: m.areTilesLoaded() };
    }).catch((e) => ({ error: e.message }));
    const file = `${s.stem}-${theme}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    manifest.push({ ...s, theme, file, ms: Date.now() - t0, errors: errors.slice(0, 5), ...info });
    console.log(`${file} zoom=${info.zoom} err=${errors.length} ${Date.now() - t0}ms`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
