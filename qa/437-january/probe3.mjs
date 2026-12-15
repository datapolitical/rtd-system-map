import { chromium } from 'playwright';
import { stubAnalytics } from '../lib/analytics.mjs';
const variants = [
  ['default', []],
  ['swift', ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']],
  ['swift-repaint', ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--run-all-compositor-stages-before-draw', '--disable-threaded-animation', '--disable-threaded-scrolling']],
];
for (const [name, args] of variants) {
  const browser = await chromium.launch({ args });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  await stubAnalytics(page);
  await page.goto('http://127.0.0.1:8788/?theme=light#11.5/39.72/-104.98', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => console.log(name, 'NOT SETTLED'));
  await page.evaluate(() => { window.sheetsMap?.triggerRepaint(); });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `qa/437-january/probe3-${name}.png` });
  console.log('done', name);
  await browser.close();
}
