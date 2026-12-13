// Union Live toggle after-fix (cheap): key slot in Network vs Live.
import { chromium, devices } from '@playwright/test';
const BASE = 'http://127.0.0.1:8788';
const phone = { ...devices['iPhone 14'], browserName: 'chromium' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ ...phone, viewport: { width: 375, height: 844 }, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 150)));
  await page.goto(`${BASE}/?theme=${theme}&qa=1#14/39.7536/-105.00067`);
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && !window.sheetsMap.isMoving() && window.sheetsMap.loaded(), null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  const slotNet = await page.evaluate(() => document.querySelector('#key')?.dataset.slot);
  await page.click('#live-button').catch((e) => console.log('click err', String(e).slice(0, 120)));
  await page.waitForTimeout(4000);
  await page.waitForFunction(() => window.sheetsMap?.getSource('live-alerts'), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const slotLive = await page.evaluate(() => document.querySelector('#key')?.dataset.slot);
  await page.screenshot({ path: `qa/.scratch/fix431b/after-union-375x844-${theme}-live.png` });
  console.log(theme, 'network slot', slotNet, 'live slot', slotLive);
  await page.click('#live-button').catch(() => {});
  await page.waitForTimeout(2000);
  const slotOff = await page.evaluate(() => document.querySelector('#key')?.dataset.slot);
  console.log(theme, 'live-off slot', slotOff);
  await ctx.close();
}
await browser.close();
