// Targeted follow-up to the #989 Spanish walk: open route 15 in Live and tap
// vehicle rows until a card shows a prediction/occupancy line, then save a
// small capture of the untranslated vehicle detail strings.
//
// Run: node qa/989-spanish/vehicle-detail.mjs
// Live site only: RTD_SITE_URL or the public site; no local build/dev server.
import { chromium } from '@playwright/test';

const BASE = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const VIEW = '11/39.745/-104.99/bus/15?mode=live';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const browser = await chromium.launch({ args: ARGS });
try {
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, colorScheme: theme, userAgent: UA,
    });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?lang=es&theme=${theme}#${VIEW}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 });
    await page.waitForTimeout(7000);
    const rows = page.locator('#card .vehicle-row');
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        await page.goto(`${BASE}/?lang=es&theme=${theme}&v=${Date.now()}#${VIEW}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 });
        await page.waitForTimeout(7000);
      }
      await page.locator('#card .vehicle-row').nth(i).click();
      await page.waitForTimeout(6500);
      const text = await page.locator('#card').innerText().catch(() => '');
      if (/\d+ min (?:late|early)|On time/.test(text)) {
        const file = new URL(`./captures/vehicle-card-delay-${theme}.png`, import.meta.url);
        await page.screenshot({ path: file.pathname, scale: 'css', animations: 'disabled' });
        console.log(`${theme}: saved captures/vehicle-card-delay-${theme}.png`);
        await ctx.close();
        process.exit(0);
      }
    }
    console.log(`${theme}: no delayed vehicle found right now`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
