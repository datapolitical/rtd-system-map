// #160 z9-12: is the Civic Center / Boulder hall tappable at z12.1-13, and
// what does a tap on the hall polygon itself show? Real taps at the projected
// hall centre. Usage: node qa/160-z9-12/taphall.mjs <base> <outdir>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const base = process.argv[2];
const out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false });

const halls = [
  ['civic', -104.9868, 39.74106],
  ['boulder', -105.27653, 40.01703],
];
for (const [name, lon, lat] of halls) {
  for (const z of [12.1, 12.6, 13.1]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto(`${base}/?theme=light#${z}/${lat}/${lon}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
    await page.waitForTimeout(2000);
    const scr = await page.evaluate(([lo, la]) => {
      const m = window.sheetsMap;
      const p = m.project([lo, la]);
      const c = m.getCanvas();
      const s = c.width / c.clientWidth;
      return { x: p.x / s, y: p.y / s };
    }, [lon, lat]);
    console.log(`${name} z${z} centre screen ${scr.x.toFixed(0)},${scr.y.toFixed(0)}`);
    await page.touchscreen.tap(scr.x, scr.y);
    await page.waitForTimeout(2000);
    const info = await page.evaluate(() => {
      const card = document.querySelector('#card');
      return { pick: window.sheetsPick ?? null, title: card?.querySelector('#card-title')?.textContent ?? '' };
    });
    console.log(`  -> pick=${JSON.stringify(info.pick)} title=${JSON.stringify(info.title)}`);
    await page.screenshot({ path: path.join(out, `taphall-${name}-z${z}-light.png`) });
    await ctx.close();
  }
}
await browser.close();
console.log('done-taphall');
