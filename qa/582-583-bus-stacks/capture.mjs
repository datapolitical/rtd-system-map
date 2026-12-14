// Before/after captures (#582/#583): Aurora Metro, Civic Center, Union
// Station, Downtown Boulder at z16.0 and z16.6, light and dark, 390x844.
// PHASE=before|after picks the output prefix; the caller swaps
// public/js/sheets/style.js between runs (pre-fix 6278b13 vs fixed).
// Run: PORT=8788 PHASE=before node qa/582-583-bus-stacks/capture.mjs
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const OUT = new URL('.', import.meta.url).pathname;
const PHASE = process.env.PHASE || 'after';
const places = [
  { name: 'aurora', lat: 39.70886, lon: -104.8188 },
  { name: 'civic', lat: 39.74106, lon: -104.9868 },
  { name: 'union', lat: 39.7536, lon: -105.00067 },
  { name: 'boulder', lat: 40.01703, lon: -105.27653 },
];
await mkdir(path.join(OUT, 'png'), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const theme of ['light', 'dark']) {
    for (const place of places) {
      for (const z of [16, 16.6]) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript(() => localStorage.setItem('live', 'off'));
        await page.goto(`${BASE}/?theme=${theme}#${z}/${place.lat}/${place.lon}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => {});
        await page.waitForTimeout(2000);
        const file = `${PHASE}-${place.name}-${theme}-z${z}.png`;
        await page.screenshot({ path: path.join(OUT, 'png', file) });
        console.log(file, 'errors', errors.length);
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
