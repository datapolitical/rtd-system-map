import { test, expect } from '@playwright/test';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';

test('cold opening shares its tiles and defers neighbouring drawings until movement', async ({ page, context }, testInfo) => {
  const requests = [];
  const ground = new Map();
  const network = await context.newCDPSession(page);
  await network.send('Network.enable');
  network.on('Network.requestWillBeSent', ({ requestId, request }) => {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/tiles/ground/')) ground.set(requestId, { path, bytes: null });
  });
  network.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    if (ground.has(requestId)) ground.get(requestId).bytes = encodedDataLength;
  });
  const raw = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/tiles/')) { requests.push(path); raw.push({ path, range: request.headers()['range'] ?? '' }); }
  });
  await page.goto('/');
  await page.waitForFunction(() => window.sheetsReady);
  // Include the 5-second offline handoff and frames after the hidden layers attach.
  await page.waitForTimeout(6000);
  const opening = drawingAt(await page.evaluate(() => window.sheetsMap.getZoom()));
  const sheets = requests.filter((path) => path.startsWith('/tiles/sheet-'));
  await testInfo.attach('opening-tile-requests', { body: JSON.stringify(requests, null, 2), contentType: 'application/json' });
  console.log('DIAG-TILE-REQUESTS', JSON.stringify(raw));
  const transfers = [...ground.values()];
  await testInfo.attach('opening-ground-transfers', { body: JSON.stringify(transfers, null, 2), contentType: 'application/json' });
  expect(transfers.length).toBeGreaterThan(0);
  expect(transfers.every(({ bytes }) => bytes !== null), 'all basemap transfers finished').toBe(true);
  expect(transfers.reduce((total, { bytes }) => total + bytes, 0), 'cold basemap byte budget').toBeLessThan(300_000);
  expect(sheets.length).toBeGreaterThan(0);
  expect([...new Set(sheets.map((path) => path.split('/')[2]))]).toEqual([`sheet-${opening.id}`]);
  expect(requests.length, 'each opening tile is fetched by the page only once').toBe(new Set(requests).size);

  // Warming must still begin ahead of a boundary once the reader zooms.
  const next = DRAWINGS[DRAWINGS.indexOf(opening) + 1];
  if (next) {
    await page.evaluate((zoom) => { window.sheetsMap.easeTo({ zoom, duration: 1000, essential: true }); }, next.zoom - 0.25);
    await expect.poll(() => requests.some((path) => path.startsWith(`/tiles/sheet-${next.id}/`))).toBe(true);
  }
});

test('a district opening prepares only its local lettering fallback', async ({ page }, testInfo) => {
  const response = await page.request.get('/data/sheets.json');
  expect(response.ok()).toBe(true);
  const { hub } = await response.json();
  const [district, local] = DRAWINGS;
  const sources = new Set();
  const allPaths = new Set();
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/tiles/')) allPaths.add(path);
    const source = path.match(/^\/tiles\/(sheet-[^/]+)\//)?.[1];
    if (source) sources.add(source);
  });
  await page.goto(`/#${district.zoom}/${hub[1]}/${hub[0]}`);
  await page.waitForFunction(() => window.sheetsReady);
  await testInfo.attach('district-opening-sources', { body: JSON.stringify([...sources]), contentType: 'application/json' });
  console.log('DIAG-DISTRICT-SOURCES', JSON.stringify([...sources]), page.url());
  console.log('DIAG-DISTRICT-ALL', JSON.stringify([...allPaths]));
  expect([...sources].sort()).toEqual([`sheet-${district.id}`, `sheet-${local.id}`].sort());
});
