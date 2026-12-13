// #323: derive examples from this build, then exercise the rider's line -> stop -> arrivals flow.
import { drawingAt } from '../../public/js/sheets/style.js';
import { test, expect } from './sheets-fixture.mjs';

test.use({ serviceWorkers: 'block' });

for (const mode of ['bus', 'rail']) test(`${mode}: a line's stops open its arrivals and stay through zoom and theme changes`, async ({ sheetPage }, testInfo) => {
  test.setTimeout(240_000);
  const { page, theme } = sheetPage;
  const get = async (path) => {
    const response = await page.request.get(path);
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const data = await get('/data/route-stops.geojson');
  const stop = data.features.find((f) => f.properties.mode === mode && (mode === 'rail' ? f.properties.lines : f.properties.routes));
  expect(stop).toBeTruthy();
  const route = String(mode === 'rail' ? stop.properties.lines : stop.properties.routes).split(/[\s,]+/)[0];
  const [lon, lat] = stop.geometry.coordinates;
  let releaseDirectory;
  const directoryGate = new Promise((resolve) => { releaseDirectory = resolve; });
  await page.route('**/data/directory.json', async (request) => { await directoryGate; await request.continue(); });
  await sheetPage.goto(`#14.3/${lat}/${lon}/${mode}/${encodeURIComponent(route)}`);
  await expect.poll(() => page.evaluate(() => window.sheetsMap.queryRenderedFeatures({ layers: ['route-stops'] }).length)).toBeGreaterThan(0);
  const tapStop = async () => {
    const [x, y] = await page.evaluate((at) => {
      const p = window.sheetsMap.project(at);
      return [p.x, p.y];
    }, stop.geometry.coordinates);
    await page.touchscreen.tap(x, y);
    await expect(page.locator('#card.arrival')).toBeVisible();
    await expect(page.locator('#card .departures')).not.toContainText('Loading');
    await expect(page.locator('#card .departures .head')).toContainText(route);
    expect(await page.evaluate(() => window.sheetsPick)).toEqual({ mode, route });
    for (const chip of await page.locator('#card .next [data-route]').all()) expect(await chip.getAttribute('data-route')).toBe(route);
    const size = await page.locator('#card').boundingBox();
    expect(size.height).toBeLessThan(360);
    expect(await page.locator('#card').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  };
  await tapStop();
  const directoryResponse = page.waitForResponse('**/data/directory.json');
  releaseDirectory();
  await directoryResponse;
  await expect(page.locator('#card.arrival')).toBeVisible();
  const error = await page.evaluate((key) => {
    const map = window.sheetsMap;
    const mark = map.queryRenderedFeatures({ layers: ['route-stops'] }).find((f) => f.properties.key === key);
    const p = map.project(mark.geometry.coordinates);
    const ring = document.querySelector('.found').getBoundingClientRect();
    const box = map.getContainer().getBoundingClientRect();
    return Math.hypot(ring.x + ring.width / 2 - box.x - p.x, ring.y + ring.height / 2 - box.y - p.y);
  }, stop.properties.key);
  expect(error).toBeLessThan(1.5);
  await page.screenshot({ path: testInfo.outputPath(`${mode}-${theme}-phone.png`) });
  await page.locator('#theme-toggle').tap();
  await sheetPage.settled();
  expect(await page.evaluate(() => window.sheetsPick)).toEqual({ mode, route });
  for (const zoom of [12.99, 13.01, 14.99, 15.01, 16.3]) {
    await page.evaluate((zoom) => { window.sheetsMap.jumpTo({ zoom }); }, zoom);
    await sheetPage.settled();
    expect(await page.evaluate(() => window.sheetsMap.queryRenderedFeatures({ layers: ['route-stops'] }).length)).toBeGreaterThan(0);
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sheetPage.settled();
  expect(await page.evaluate(() => window.sheetsPick)).toEqual({ mode, route });
  await page.keyboard.press('Escape');
  await expect(page.locator('#card')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.sheetsMap.queryRenderedFeatures({ layers: ['route-stops'] }).length)).toBe(0);
});

test('tapping a drawn bus line away from any rail station reveals stops', async ({ sheetPage }) => {
  const { page, theme } = sheetPage;
  const { features } = await (await page.request.get('/data/route-stops.geojson')).json();
  const rail = features.filter((f) => f.properties.mode === 'rail').map((f) => f.geometry.coordinates);
  // A bus stop at a rail station would put a rail line under the tap, so take one well clear of every station.
  const clear = (f) => rail.every(([x, y]) => Math.hypot(f.geometry.coordinates[0] - x, f.geometry.coordinates[1] - y) > 0.01);
  const stop = features.find((f) => f.properties.mode === 'bus' && clear(f));
  expect(stop, 'a bus stop clear of every rail station').toBeTruthy();
  const [lon, lat] = stop.geometry.coordinates;
  await page.goto(`/?theme=${theme}#14.3/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
  await sheetPage.settled();
  const n = drawingAt(14.3).id;
  const line = await page.evaluate((n) => {
    const map = window.sheetsMap;
    const candidates = map.queryRenderedFeatures({ layers: [`bus-${n}`] });
    for (const f of candidates) {
      const paths = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const path of paths) for (let i = 1; i < path.length; i++) {
        const at = path[i].map((v, j) => (v + path[i - 1][j]) / 2);
        const p = map.project(at);
        if (p.x > 35 && p.x < innerWidth - 35 && p.y > 150 && p.y < innerHeight - 250) return { point: [p.x, p.y] };
      }
    }
  }, n);
  expect(line).toBeTruthy();
  await page.touchscreen.tap(...line.point);
  await expect(page.locator('#card')).toBeVisible();
  if (!await page.evaluate(() => window.sheetsPick)) await page.locator('#card button[data-mode="bus"]').first().tap();
  expect(await page.evaluate(() => window.sheetsPick?.mode)).toBe('bus');
  await expect.poll(() => page.evaluate(() => window.sheetsMap.queryRenderedFeatures({ layers: ['route-stops'] }).length)).toBeGreaterThan(0);
});

// A route chip pressed by keyboard inside a stop card's departures box keeps focus (the box redraws), so Enter clears the pick.
test('a route chip pressed in a stop card keeps keyboard focus and Enter clears the pick', async ({ sheetPage }) => {
  test.setTimeout(240_000);
  const { page, theme } = sheetPage;
  const { features } = await (await page.request.get('/data/route-stops.geojson')).json();
  const stop = features.find((f) => f.properties.mode === 'bus' && String(f.properties.routes).split(/[\s,]+/).filter(Boolean).length > 1);
  expect(stop, 'a bus stop that more than one route serves').toBeTruthy();
  const [lon, lat] = stop.geometry.coordinates;
  await page.goto(`/?theme=${theme}#16.3/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
  await sheetPage.settled();
  const [x, y] = await page.evaluate((at) => { const p = window.sheetsMap.project(at); return [p.x, p.y]; }, stop.geometry.coordinates);
  await page.touchscreen.tap(x, y);
  await expect(page.locator('#card.arrival')).toBeVisible();
  await expect(page.locator('#card .departures')).not.toContainText('Loading');
  const more = page.locator('#card button.all-departures');
  await more.focus();
  await page.keyboard.press('Enter');
  const chip = page.locator('#card .departures button[data-route]').first();
  await expect(chip).toBeVisible();
  const route = await chip.getAttribute('data-route');
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate((r) => document.activeElement?.dataset?.route === r && document.activeElement.getAttribute('aria-pressed') === 'true', route)).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.sheetsPick ?? null)).toBeNull();
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('#card') !== null)).toBe(true);
});
