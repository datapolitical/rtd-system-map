// The settled map at Union Station, 390x844 Chromium (iPhone 14 profile, Chromium
// engine), light and dark, for #979. The before (first.js at the branch point) and
// after (first.js rebuilt) runs use the same camera, waits and page, so the two can
// be compared pixel for pixel: spreading the settling work must not change what is
// drawn. The #poster stamp is stripped so the page reads this build's archives.json
// (page-stamp.mjs does the same on deploy when the stamp is stale).
//
//   node qa/979-settling/capture.mjs <suffix> [first.js to serve instead]
//
// writes map-<theme>-<suffix>.png beside this file. Needs the local server on
// RTD_SITE_URL (default http://localhost:8788).
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.RTD_SITE_URL ?? 'http://localhost:8788').replace(/\/$/, '');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const suffix = process.argv[2] ?? 'new';
const firstPath = process.argv[3];
const strip = (html) => html.replace(/\s(?:data-archives|data-ranges|data-early)="[^"]*"/g, '');
const browser = await chromium.launch();
const phone = { ...devices['iPhone 14'], viewport: { width: 390, height: 844 } };
delete phone.defaultBrowserType;
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ ...phone, colorScheme: theme, deviceScaleFactor: phone.deviceScaleFactor });
  const page = await context.newPage();
  await quietFaults(page);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const res = await route.fetch();
      return route.fulfill({ response: res, body: strip(await res.text()) });
    }
    if (firstPath && url.pathname === '/js/sheets/first.js') {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(firstPath, 'utf8') });
    }
    return route.continue();
  });
  await page.goto(`${BASE}/#14/39.7450/-104.9930`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsMap?.loaded?.() && window.sheetsReady, null, { timeout: 120000 });
  await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 120000 });
  await page.waitForFunction(() => window.sheetsMap.isStyleLoaded(), null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(HERE, `map-${theme}-${suffix}.png`) });
  console.log(`map-${theme}-${suffix}.png`);
  await context.close();
}
await browser.close();
