// Before/after captures for #578: Civic Center + Downtown Boulder halls at z12-15.
// Pattern follows qa/160-z16plus/capture.mjs (fresh context per shot, wait for tiles).
// Usage: node shoot.mjs <tag>   (tag = before|after)
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const tag = process.argv[2] || 'before';
const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const OUT = `qa/578-civic-center-hall/${tag}`;
await mkdir(OUT, { recursive: true });

const places = [
  ['civic', [39.74106, -104.9868]],
  ['boulder', [40.01703, -105.27653]],
];
const shots = [
  { name: 'civic-z12-east-light', c: [39.74106, -104.975], z: 12, theme: 'light' },
  { name: 'civic-z12.5-light', c: [39.74106, -104.9868], z: 12.5, theme: 'light' },
  { name: 'civic-z12.5-dark', c: [39.74106, -104.9868], z: 12.5, theme: 'dark' },
];
if (process.argv[3] !== 'extra') shots.length = 0;
for (const theme of ['light', 'dark']) {
  for (const [name, c] of places) {
    for (const z of [12, 13, 14, 15]) shots.push({ name: `${name}-z${z}-${theme}`, c, z, theme });
  }
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
try {
  for (const s of shots) {
    const t0 = Date.now();
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      deviceScaleFactor: 2, colorScheme: s.theme, serviceWorkers: 'block', browserName: 'chromium',
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    await page.goto(`${BASE}/?theme=${s.theme}#${s.z}/${s.c[0]}/${s.c[1]}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.sheetsMap, null, { timeout: 90000 });
    await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      return { zoom: m.getZoom(), center: m.getCenter().toArray(), tilesLoaded: m.areTilesLoaded(), styleLoaded: m.isStyleLoaded() };
    }).catch((e) => ({ error: e.message }));
    const file = `${s.name}.png`;
    await page.screenshot({ path: `${OUT}/${file}` });
    manifest.push({ ...s, file, ms: Date.now() - t0, errors: errors.slice(0, 5), ...info });
    console.log(`${s.name} z=${info.zoom} tiles=${info.tilesLoaded} err=${errors.length} ${Date.now() - t0}ms`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await writeFile(`qa/578-civic-center-hall/${tag}-manifest.json`, JSON.stringify(manifest, null, 2));
}
console.log(`shots=${manifest.length} withErrors=${manifest.filter((m) => m.errors?.length || m.error).length}`);
