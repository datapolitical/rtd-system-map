// Live check (job 1305, mac/live-check2): opening light+dark and HOP
// Boulder downtown z12.5 light, against the live site.
// 390x844 Chromium, deviceScaleFactor 2 (as qa/347-hop). Theme via both
// ?theme= and colorScheme (prefers-color-scheme).
// Usage: node qa/live-check2/capture.mjs <base> <outdir>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] || 'https://map.chrisfnicholson.com';
const out = process.argv[3] || 'qa/.scratch/live-check2';
fs.mkdirSync(out, { recursive: true });

const views = [
  { name: 'opening', theme: 'light', hash: '' },
  { name: 'opening', theme: 'dark', hash: '' },
  { name: 'hop-boulder-downtown-12.5', theme: 'light', hash: '#12.5/40.016/-105.268' },
];

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=default'],
});
const results = [];
for (const v of views) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    colorScheme: v.theme,
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  const url = `${base}/?theme=${v.theme}${v.hash}`;
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => ({
    zoom: window.sheetsMap?.getZoom(),
    center: window.sheetsMap?.getCenter().toArray(),
    hash: location.hash,
    themeAttr: document.documentElement.dataset.theme,
    innerWidth: innerWidth,
    innerHeight: innerHeight,
    ready: window.sheetsReady,
  }));
  const file = `${v.name}-${v.theme}.png`;
  await page.screenshot({ path: path.join(out, file) });
  console.log(file, 'zoom=', info.zoom, 'center=', info.center, 'theme=', info.themeAttr, 'errs=', errs.length);
  results.push({ name: v.name, theme: v.theme, viewport: [390, 844], deviceScaleFactor: 2, url, ...info, file, errors: errs });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(out, 'views.json'), JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
