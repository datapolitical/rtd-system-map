// The nightly watchdog checks the current sheet map, in both themes at every built scale.
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';
import { test, expect } from './sheets-fixture.mjs';

test('the sheet map has no page, console, request or style errors', async ({ sheetPage }, testInfo) => {
  test.setTimeout(240_000);
  const { page } = sheetPage;
  const response = await page.request.get('/data/sheets.json');
  expect(response.ok()).toBe(true);
  const { hub } = await response.json();
  await sheetPage.goto();
  const zooms = DRAWINGS.flatMap(({ zoom }, i) => i ? [zoom - 0.04, zoom, zoom + 0.3] : [zoom, zoom + 0.3]);
  for (const zoom of zooms) {
    const id = drawingAt(zoom).id;
    await page.evaluate(({ zoom, hub }) => { location.hash = `#${zoom.toFixed(2)}/${hub[1]}/${hub[0]}`; }, { zoom, hub });
    await expect.poll(() => page.evaluate(() => window.sheetsMap.getZoom())).toBeCloseTo(zoom, 4);
    await sheetPage.settled();
    await expect.poll(() => page.evaluate((id) =>
      window.sheetsMap.queryRenderedFeatures({ layers: [`rail-${id}`, `bus-${id}`] }).length, id),
    { message: `drawing ${id} at zoom ${zoom}` }).toBeGreaterThan(0);
  }
  const style = await page.evaluate(() => window.sheetsMap.getStyle());
  await sheetPage.flushConsole();
  const report = {
    page: sheetPage.errors,
    console: sheetPage.consoleLog,
    requests: sheetPage.failed,
    style: validateStyleMin(style).map((error) => error.message),
    preloadTiming: sheetPage.preloadTiming,
    zooms,
  };
  await testInfo.attach('health', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  for (const key of ['page', 'console', 'requests', 'style']) expect.soft(report[key], key).toEqual([]);
});
