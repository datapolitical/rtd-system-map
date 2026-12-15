// #347 HOP captures: real RTD+Via data, 390x844 Chromium, light+dark.
// Views match qa/353-hop-after (Downtown Boulder 12.5/15, Boulder Junction
// 15, CU 14) so before/after are directly comparable.
// Usage: node qa/347-hop/capture.mjs <base> <outdir> <before|after>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2];
const out = process.argv[3];
const prefix = process.argv[4] || '';
fs.mkdirSync(out, { recursive: true });

const views = [
  { name: 'downtown-12.5', zoom: 12.5, lat: 40.016, lon: -105.268 },
  { name: 'downtown-15', zoom: 15, lat: 40.017, lon: -105.271 },
  { name: 'boulder-junction-15', zoom: 15, lat: 40.021, lon: -105.252 },
  { name: 'cu-14', zoom: 14, lat: 40.009, lon: -105.27 },
];

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=default'] });
const results = [];
for (const theme of ['light', 'dark']) {
  for (const v of views) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      hasTouch: true, isMobile: true, colorScheme: theme,
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    const hash = `${v.zoom}/${v.lat}/${v.lon}`;
    await page.goto(`${base}/?theme=${theme}#${hash}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
    await page.waitForTimeout(3000);
    const info = await page.evaluate(() => ({ zoom: window.sheetsMap?.getZoom(), center: window.sheetsMap?.getCenter().toArray() }));
    const file = `${prefix}${v.name}-${theme}.png`;
    await page.screenshot({ path: path.join(out, file) });
    console.log(file, 'zoom=', info.zoom, 'errs=', errs.length);
    results.push({ theme, view: v.name, zoom: info.zoom, file, errors: errs });
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(out, `${prefix}views.json`), JSON.stringify(results, null, 1));
