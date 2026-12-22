// #1167: capture the search list for "Broadway" on the running dev site, light and dark,
// at a phone's size (390x844, Chromium). From qa/1167-search: `node capture.mjs <label>`,
// with RTD_URL pointing at the dev server (default http://127.0.0.1:8790).
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const base = process.env.RTD_URL ?? 'http://127.0.0.1:8790';
const label = process.argv[2] ?? 'after';
const here = new URL('./', import.meta.url);

const browser = await chromium.launch();
try {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    // The map script wires the search box after it starts; typing before that does nothing.
    await page.waitForTimeout(4000);
    await page.locator('#search').click();
    await page.locator('#search').fill('Broadway');
    await page.waitForFunction(() => document.querySelectorAll('#finder [role="option"]').length > 0, null, { timeout: 90_000 });
    // The stops file is the last to load and re-renders the list; let it settle.
    await page.waitForTimeout(2500);
    const rows = await page.$$eval('#finder [role="option"]', (options) => options.map((option) => ({
      group: option.closest('[role="group"]')?.querySelector('.group')?.textContent ?? '',
      main: option.querySelector('.main')?.textContent ?? '',
      sub: option.querySelector('.sub')?.textContent ?? '',
    })));
    writeFileSync(new URL(`${label}-${theme}.json`, here), JSON.stringify(rows, null, 2));
    await page.screenshot({ path: new URL(`${label}-${theme}.png`, here).pathname });
    console.log(`${label} ${theme}: ${rows.map((r) => `${r.group}: ${r.main}`).join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
}
