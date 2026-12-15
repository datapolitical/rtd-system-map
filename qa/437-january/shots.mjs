// Screenshots for #437: usage: node qa/437-january/shots.mjs <prefix> [baseURL]
// Views: opening, downtown rail (T/D corridor), route 131 corridor (E Iliff, Aurora), ART/49 corridor.
import { chromium } from 'playwright';
import { stubAnalytics } from '../lib/analytics.mjs';
const prefix = process.argv[2] || 'shot';
const base = (process.argv[3] || 'http://127.0.0.1:8788').replace(/\/$/, '');
const views = [
  ['opening', ''],
  ['rail-downtown', '#11.5/39.72/-104.98'],
  ['route131', '#12.5/39.65/-104.85'],
  ['art49', '#12.5/39.75/-104.97'],
];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
  const page = await ctx.newPage();
  await stubAnalytics(page);
  page.on('pageerror', (e) => console.log('PAGEERROR', scheme, e.message.slice(0, 200)));
  for (const [name, hash] of views) {
    await page.goto(`${base}/?theme=${scheme}${hash}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => {
      const map = window.sheetsMap;
      return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
    }, null, { timeout: 90000 }).catch(() => console.log('NOT SETTLED', scheme, name));
    await page.waitForTimeout(1200);
    const file = `qa/437-january/${prefix}-${scheme}-${name}.png`;
    await page.screenshot({ path: file });
    console.log('shot', file);
  }
  await ctx.close();
}
await browser.close();
