// #1213 Route lines: the two places the whole-district drawing carried a bus route
// onto a street it does not run, in both themes on a phone.
// Run: node qa/1213-route-lines/capture.mjs before|after
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubAnalytics } from '../lib/analytics.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const round = process.argv[2] ?? 'after';
const BASE = (process.env.LIVE_BASE || 'http://localhost:8788').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };
const VIEWS = [
  { id: 'route80-commerce-city', center: [-104.98245, 39.83237], zoom: 8.75 },
  { id: 'route23-west-denver', center: [-105.06308, 39.73507], zoom: 8.75 },
];

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 180_000 });

const browser = await chromium.launch();
try {
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({
      viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      browserName: 'chromium', colorScheme: theme, serviceWorkers: 'allow',
    });
    const page = await ctx.newPage();
    await stubAnalytics(page);
    await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 }).catch(() => {});
    for (const view of VIEWS) {
      await page.evaluate(({ center, zoom }) => { window.sheetsMap.jumpTo({ center, zoom }); }, view);
      await page.waitForFunction(() => !window.sheetsHeld, null, { timeout: 120_000 }).catch(() => {});
      await settled(page);
      await page.waitForTimeout(1200);
      const dir = path.join(here, round);
      await mkdir(dir, { recursive: true });
      const file = path.join(dir, `${view.id}-${theme}.png`);
      await page.screenshot({ path: file });
      console.log(`${file} (drawing ${await page.evaluate(() => window.sheetsDrawing)})`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
