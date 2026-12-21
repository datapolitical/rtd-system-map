// #1036: townsOnScreen (first.js, minified `Di`/`nl`) spreads map.getFilter(placeLayer).
// With a place layer whose filter is missing (a harness forcing place-label placement by
// clearing it), a plain jumpTo throws `TypeError: i is not iterable` from its moveend
// handler. Run with a dev server up (npm run dev): node qa/1036-towns-iterable/repro.mjs
import { chromium } from '@playwright/test';
import { checkURL } from '../../scripts/lib/ports.mjs';

const base = checkURL();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${base}/#8.75/39.7392/-104.9903`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded(); }, null, { timeout: 60000 });
// Clear the place layers' filters, as forcing every place name to place would.
await page.evaluate(() => {
  const m = window.sheetsMap;
  for (const id of ['place-0', 'place-0-planned']) if (m.getLayer(id)) m.setFilter(id, null);
});
let thrown = null;
try {
  await page.evaluate(() => { window.sheetsMap.jumpTo({ center: [-104.8319, 39.7294], zoom: 10 }); });
} catch (e) {
  thrown = e.message.split('\n')[0];
}
console.log(JSON.stringify({ thrown, pageerrors: errors }));
await browser.close();
// 0 when the mechanism reproduces (the message, however the runner prefixes it).
process.exitCode = thrown?.endsWith('i is not iterable') ? 0 : 1;
