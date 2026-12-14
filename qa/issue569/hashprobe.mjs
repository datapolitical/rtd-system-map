// #569 hash-path probe (609's method, NOT a real tap): does a hash-selected
// A Line at z13/13.5 show its card with the line off-screen?
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const base = process.argv[2];
const out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false });
const cases = [
  ['hash-unionpoint-z13.5', '13.5/39.7536/-105.0007/rail/A'],
  ['hash-unionpoint-z13', '13/39.7536/-105.0007/rail/A'],
  ['hash-downtown-z13', '13/39.74/-104.99/rail/A'],
  ['hash-mid-z13.5', '13.5/39.7565/-104.7945/rail/A'],
];
for (const theme of ['light', 'dark']) {
  for (const [name, hash] of cases) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: theme });
    const page = await ctx.newPage();
    await page.goto(`${base}/?theme=${theme}#${hash}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
    await page.waitForTimeout(3000);
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const card = document.querySelector('#card');
      // Projected screen span of the A bbox above the card, and whether the
      // line's own centreline points land on screen at all.
      return {
        pick: window.sheetsPick, cardHidden: card.hidden,
        title: card.querySelector('#card-title')?.textContent ?? '',
        zoom: m.getZoom(), center: m.getCenter().toArray(),
      };
    });
    console.log(`${name}/${theme}: pick=${JSON.stringify(info.pick)} title=${JSON.stringify(info.title)} zoom=${info.zoom.toFixed(2)} center=${info.center.map((v) => v.toFixed(4)).join(',')}`);
    await page.screenshot({ path: `${out}/${name}-${theme}.png` });
    await ctx.close();
  }
}
await browser.close();
console.log('done');
