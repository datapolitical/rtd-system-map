// Targeted Spanish captures for #1212: Go from the map centre (its Directions
// link) and any card that shows a Directions link. Light and dark, 390x844.
// Run: node qa/1212-spanish/target.mjs [before|after]
import { chromium } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

const BASE = (process.env.RTD_SITE_URL || 'http://localhost:8790').replace(/\/$/, '');
const TAG = process.argv[2] || 'before';
const VIEWPORT = { width: 390, height: 844 };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const browser = await chromium.launch({ args: ARGS });
const report = {};
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({
    browserName: 'chromium', viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: theme, userAgent: UA,
  });
  await quietFaults(context);
  const page = await context.newPage();
  const log = [];
  try {
    await page.goto(`${BASE}/?lang=es&theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 });
    await page.waitForTimeout(2000);
    // 1. Go from the map centre: no geolocation permission, so it lists "From here".
    await page.locator('#go-button').click();
    await page.waitForTimeout(2500);
    const goText = await page.evaluate(() => ({
      line: document.querySelector('#go-line')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
      strip: document.querySelector('#go-strip')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
      links: [...document.querySelectorAll('#go-strip a')].map((a) => a.textContent.replace(/\s+/g, ' ').trim()),
    }));
    log.push({ screen: 'go-from-here', ...goText });
    await page.screenshot({ path: `qa/1212-spanish/captures/${TAG}-go-${theme}.png`, scale: 'css', animations: 'disabled' });
    await page.locator('#go-button').click();
    await page.waitForTimeout(800);
    // 2. A card with a Directions link: one result per search term.
    for (const term of ['Union Station', 'Civic Center', 'Denver', 'Colfax']) {
      await page.locator('#search').fill(term);
      await page.waitForTimeout(1600);
      if (!(await page.locator('.opt').count())) { await page.locator('#search').fill(''); continue; }
      await page.locator('.opt').first().click();
      await page.waitForTimeout(2000);
      const has = await page.locator('#card .directions a').count();
      const text = await page.locator('#card').innerText().catch(() => '');
      log.push({ screen: has ? 'card-directions' : 'card-no-directions', search: term, text: text.replace(/\s+/g, ' ').trim().slice(0, 300) });
      if (has) await page.screenshot({ path: `qa/1212-spanish/captures/${TAG}-directions-${theme}.png`, scale: 'css', animations: 'disabled' });
      await page.locator('#card .close').click().catch(() => {});
      await page.waitForTimeout(400);
      await page.locator('#search').fill('');
      await page.waitForTimeout(300);
      if (has) break;
    }
  } catch (error) {
    log.push({ screen: 'error', text: String(error?.message ?? error).slice(0, 300) });
  }
  report[theme] = log;
  console.log(theme, JSON.stringify(log, null, 1));
  await context.close();
}
await browser.close();
