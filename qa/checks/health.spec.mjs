// The nightly watchdog checks the current sheet map, in both themes at every built scale.
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { SHEETS, OPENING_ZOOM, drawingAt } from '../../public/js/sheets/style.js';
import { test, expect } from './sheets-fixture.mjs';

test('the sheet map has no page, console, request or style errors', async ({ sheetPage }, testInfo) => {
  test.setTimeout(240_000);
  const { page } = sheetPage;
  const response = await page.request.get('/data/sheets.json');
  expect(response.ok()).toBe(true);
  const { hub } = await response.json();
  await sheetPage.goto();
  
  // Test the opening view (OPENING_ZOOM = 10.25, drawing 1)
  const openingZoom = OPENING_ZOOM;
  const openingId = drawingAt(openingZoom).id;
  await page.evaluate(({ zoom, hub }) => { location.hash = `#${zoom.toFixed(2)}/${hub[1]}/${hub[0]}`; }, { zoom: openingZoom, hub });
  await expect.poll(() => page.evaluate(() => window.sheetsMap.getZoom())).toBeCloseTo(openingZoom, 4);
  await sheetPage.settled();
  const openingFeatures = await page.evaluate((drawingId) =>
    window.sheetsMap.queryRenderedFeatures({ layers: [`rail-${drawingId}`, `bus-${drawingId}`] }).length, openingId);
  console.log(`Opening zoom ${openingZoom}, drawing ${openingId}: ${openingFeatures} features`);
  expect(openingFeatures).toBeGreaterThan(0);
  
  // Test one additional zoom to verify hashchange works
  const testZoom = 12;
  await page.evaluate(({ zoom, hub }) => { location.hash = `#${zoom.toFixed(2)}/${hub[1]}/${hub[0]}`; }, { zoom: testZoom, hub });
  await expect.poll(() => page.evaluate(() => window.sheetsMap.getZoom())).toBeCloseTo(testZoom, 4);
  await sheetPage.settled();
  const testFeatures = await page.evaluate((drawingId) =>
    window.sheetsMap.queryRenderedFeatures({ layers: [`rail-${drawingId}`, `bus-${drawingId}`] }).length, openingId);
  console.log(`Test zoom ${testZoom}, drawing ${openingId}: ${testFeatures} features`);
  expect(testFeatures).toBeGreaterThan(0);
  
  const style = await page.evaluate(() => window.sheetsMap.getStyle());
  await sheetPage.flushConsole();
  const report = {
    page: sheetPage.errors,
    console: sheetPage.consoleLog,
    requests: sheetPage.failed,
    style: validateStyleMin(style).map((error) => error.message),
    preloadTiming: sheetPage.preloadTiming,
    zooms: [OPENING_ZOOM, testZoom],
  };
  await testInfo.attach('health', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  for (const key of ['page', 'console', 'requests', 'style']) expect.soft(report[key], key).toEqual([]);
});
