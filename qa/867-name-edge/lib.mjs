// Shared open helper for the #867 probes: serves the page with any stale #poster
// tile stamp stripped (scripts/lib/page-stamp.mjs), so the page reads this
// checkout's own public/tiles/archives.json. Otherwise a repacked local build
// asks for archive names that are not on disk and no transit draws.
import { readFile } from 'node:fs/promises';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';

export const BASE = 'http://127.0.0.1:8788';
export const VIEW = { width: 390, height: 844 };

export async function openView(browser, { theme, zoom, lat, lon }) {
  const ctx = await browser.newContext({ viewport: { ...VIEW }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { archives } = JSON.parse(await readFile('public/tiles/archives.json', 'utf8'));
  const html = prepareStamp(await readFile('public/index.html', 'utf8'), archives, { label: '867' }).html;
  await page.route('**/*', (route) => (route.request().resourceType() === 'document'
    ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html })
    : route.continue()));
  await page.goto(`${BASE}/?theme=${theme}#${zoom}/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
}
