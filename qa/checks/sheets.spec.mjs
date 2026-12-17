// The deployed application, including the links and interactions that must survive Classic's retirement.
import { test, expect } from './sheets-fixture.mjs';

test('the current map loads without requesting the Classic application', async ({ sheetPage }) => {
  const asked = [];
  sheetPage.page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await sheetPage.goto();
  await expect(sheetPage.page.locator('#theme-toggle')).toBeEnabled();
  // #587 bundles main.js and its static first-frame imports into first.js, the one
  // module index.html loads, so main.js is never requested by name.
  expect(asked).toContain('/js/sheets/first.js');
  expect(asked.filter((path) => /^\/(?:classic(?:\/|$)|qa\/|css\/app\.css|js\/(?:main|network|select|legend)\.js)/.test(path))).toEqual([]);
});

test('a selected route survives theme changes and reload; Escape clears it', async ({ sheetPage }) => {
  const { page } = sheetPage;
  const metaResponse = await page.request.get('/data/meta.json');
  expect(metaResponse.ok()).toBe(true);
  const meta = await metaResponse.json();
  const sheetResponse = await page.request.get('/data/sheets.json');
  expect(sheetResponse.ok()).toBe(true);
  const { hub } = await sheetResponse.json();
  const route = meta.rail[0].route;
  await sheetPage.goto(`#12.35/${hub[1]}/${hub[0]}/rail/${encodeURIComponent(route)}`);
  await page.waitForFunction((value) => window.sheetsPick?.route === value, route);
  await expect(page.locator('#card')).toBeVisible();
  await page.locator('#theme-toggle').click();
  await sheetPage.settled();
  expect(await page.evaluate(() => window.sheetsPick?.route)).toBe(route);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sheetPage.settled();
  expect(await page.evaluate(() => window.sheetsPick?.route)).toBe(route);
  expect(await page.evaluate(() => window.sheetsMap.getZoom())).toBeCloseTo(12.35, 5);
  await page.keyboard.press('Escape');
  await expect(page.locator('#card')).toBeHidden();
  expect(await page.evaluate(() => window.sheetsPick)).toBeNull();
});

test.describe('bus selection on Alameda Avenue', () => {
  test.use({ serviceWorkers: 'block' });

  test('draws the selected street when the route line is not drawn, and the composed line when it is', async ({ sheetPage }) => {
    const { page, goto } = sheetPage;
    await goto('#12/39.73090/-104.98619');
    const alameda = await page.evaluate(() => {
      const { x, y } = window.sheetsMap.project([-104.98207, 39.71228]);
      return [x, y];
    });
    await page.touchscreen.tap(...alameda);
    await expect(page.locator('#card button[data-route="3"]')).toHaveAttribute('aria-pressed', 'true');
    const features = (id) => page.evaluate((layer) => window.sheetsMap.queryRenderedFeatures({ layers: [layer] })
      .map(({ properties }) => properties.routes), id);
    // "The route line is not drawn" is set directly, not by breaking a tile archive.
    // A routes-2 archive outage makes the continuous-zoom handoff move the active
    // drawing to sheet 1.5, which still has the route line, so busFallback never
    // triggers (probed on job 1696): the outage tests the handoff, not this fallback.
    // Hiding the picked line's layers leaves sheet 2 active with no line to show,
    // the state the street fallback exists for (#288).
    await page.evaluate(() => {
      for (const l of window.sheetsMap.getStyle().layers) {
        if (l.id.startsWith('pick-bus')) window.sheetsMap.setLayoutProperty(l.id, 'visibility', 'none');
      }
    });
    await expect.poll(() => features('pick-street-2')).toContain('3');
    expect(await features('pick-bus-2')).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(() => features('pick-street-2')).toEqual([]);

    await goto('#12/39.73090/-104.98619/bus/3');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sheetPage.settled();
    await expect.poll(() => features('pick-bus-2')).toContain('3');
    expect(await features('pick-street-2')).toEqual([]);
  });
});

// This reads public/_redirects (/classic -> / 302), which Cloudflare Pages serves.
// A plain static file server answers /classic/ with 404, so run the checks against
// `npm run dev` (wrangler pages dev), as qa/checks/README.md says.
test('an old Classic link redirects to the current map and keeps its view', async ({ sheetPage }) => {
  const { page } = sheetPage;
  const response = await page.request.get('/data/sheets.json');
  expect(response.ok()).toBe(true);
  const { hub } = await response.json();
  const hash = `#12.35/${hub[1]}/${hub[0]}`;
  await page.goto(`/classic/${hash}`, { waitUntil: 'domcontentloaded' });
  await sheetPage.settled();
  expect(new URL(page.url()).pathname).toBe('/');
  expect(new URL(page.url()).hash.split('/')[0]).toBe('#12.35');
  const center = await page.evaluate(() => window.sheetsMap.getCenter().toArray());
  expect(center[0]).toBeCloseTo(hub[0], 3);
  expect(center[1]).toBeCloseTo(hub[1], 3);
});
