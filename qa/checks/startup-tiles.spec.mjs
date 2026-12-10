import { test, expect } from '@playwright/test';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';

test('cold opening shares its tiles and defers neighbouring drawings until movement', async ({ page }, testInfo) => {
  const requests = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/tiles/')) requests.push(path);
  });
  await page.goto('/');
  await page.waitForFunction(() => window.sheetsReady);
  // Include the 5-second offline handoff and frames after the hidden layers attach.
  await page.waitForTimeout(6000);
  const opening = drawingAt(await page.evaluate(() => window.sheetsMap.getZoom()));
  const sheets = requests.filter((path) => path.startsWith('/tiles/sheet-'));
  await testInfo.attach('opening-tile-requests', { body: JSON.stringify(requests, null, 2), contentType: 'application/json' });
  expect(sheets.length).toBeGreaterThan(0);
  expect([...new Set(sheets.map((path) => path.split('/')[2]))]).toEqual([`sheet-${opening.id}`]);
  expect(requests.length, 'each opening tile is fetched by the page only once').toBe(new Set(requests).size);

  // Warming must still begin ahead of a boundary once the reader zooms.
  const next = DRAWINGS[DRAWINGS.indexOf(opening) + 1];
  await page.evaluate((zoom) => window.sheetsMap.easeTo({ zoom, duration: 1000, essential: true }), next.zoom - 0.25);
  await expect.poll(() => requests.some((path) => path.startsWith(`/tiles/sheet-${next.id}/`))).toBe(true);
});
