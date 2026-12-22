// #1203 missing stops capture: real RTD data, / page, 390x844, light+dark, Chromium.
// Usage: node qa/1203-missing-stops/capture.mjs <base> <outdir> [prefix]
//   prefix: written before each file name ("after-", "before-", ...).
// The three places are stops the timetable serves that RTD's stops layer left
// out: Midway Blvd & Ash St (no other stop within 600 m), 8th & Coffman PnR
// Gate F (a busy gate), and W 32nd Ave & Youngfield St (the control: an
// existing stop 20 m away, so the ring may merge and the card is the change).
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:8788';
const out = process.argv[3] ?? 'qa/1203-missing-stops';
const prefix = process.argv[4] ?? '';
fs.mkdirSync(out, { recursive: true });

const places = {
  midway: { lon: -105.061342, lat: 39.925065 },
  cofrman: { lon: -105.103672, lat: 40.173062 },
  youngfield: { lon: -105.141442, lat: 39.761785 },
};

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function view(theme, key, place) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, colorScheme: theme,
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(`${base}/?theme=${theme}#16/${place.lat}/${place.lon}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  // A phone opens at the opening sheet's zoom whatever the link says; set the
  // view a rider reaches by pinching in, at the place under test.
  await page.evaluate((p) => { window.sheetsMap.jumpTo({ center: [p.lon, p.lat], zoom: 16 }); }, place);
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const file = `${prefix}${key}-z16-${theme}.png`;
  await page.screenshot({ path: path.join(out, file) });
  console.log(`${file} errs=${errs.length ? errs.join('|') : '-'}`);
  await ctx.close();
}

for (const theme of ['light', 'dark']) {
  for (const [key, place] of Object.entries(places)) await view(theme, key, place);
}
await browser.close();
