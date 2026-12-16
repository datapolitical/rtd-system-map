// #578 hall names capture: real RTD data, / page, 390x844, light+dark, Chromium.
// Usage: node qa/578-hall-names/capture.mjs <base> <outdir> [prefix] [hide]
//   prefix: written before each file name ("after-", "before-", ...)
//   hide:   also take each view with the hall-label layers hidden (a diagnostic
//           only: hiding a layer re-runs symbol placement, so the pair is noisy;
//           the committed before/after pairs come from the two builds instead).
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:8790';
const out = process.argv[3] ?? 'qa/578-hall-names';
const prefix = process.argv[4] ?? '';
const hide = process.argv[5] === 'hide';
fs.mkdirSync(out, { recursive: true });

const places = {
  civic: { lon: -104.9868, lat: 39.74106 },
  boulder: { lon: -105.27653, lat: 40.01703 },
  union: { lon: -105.00067, lat: 39.7536 },
};
const zooms = [12, 12.4, 12.5, 13, 13.5, 14];

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function view(theme, key, place, z, hideHall) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, colorScheme: theme,
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(`${base}/?theme=${theme}#${z}/${place.lat}/${place.lon}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  if (hideHall) {
    await page.evaluate(() => {
      const m = window.sheetsMap;
      for (const l of m.getStyle().layers) if (/^hall-label-/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none');
    });
    await page.waitForTimeout(1500);
  }
  const file = `${prefix}${hideHall ? 'hidden-' : ''}${key}-z${z}-${theme}.png`;
  await page.screenshot({ path: path.join(out, file) });
  console.log(`${file} errs=${errs.length ? errs.join('|') : '-'}`);
  await ctx.close();
}

for (const theme of ['light', 'dark']) {
  for (const [key, place] of Object.entries(places)) {
    for (const z of zooms) {
      if (key === 'union' && ![12.5, 14].includes(z)) continue;
      await view(theme, key, place, z, false);
      if (hide) await view(theme, key, place, z, true);
    }
  }
}
await browser.close();
