// The front page keeps fractional cameras through controls, gestures and links.
import { DRAWINGS, LOWEST, HIGHEST } from '../../public/js/sheets/style.js';
import { test, expect } from './sheets-fixture.mjs';

const zoom = (page) => page.evaluate(() => window.sheetsMap.getZoom());

async function open(sheetPage, at) {
  const { hub } = await (await sheetPage.page.request.get('/data/sheets.json')).json();
  await sheetPage.goto(`#${at}/${hub[1]}/${hub[0]}`);
  return hub;
}

test('zoom buttons ease one level and the fractional camera survives reload', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 12.6);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.6, 5);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.6, 5);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(12.6, 5);
});

test('two rapid touch taps advance two levels even if Safari drops a click', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await page.addInitScript(() => {
    let taps = 0;
    addEventListener('click', (e) => {
      if (e.target.id !== 'in' || ++taps !== 2) return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  });
  await open(sheetPage, 11.3);
  const b = await page.locator('#in').boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.5, 5);
});

test('#508: + taps from the opening view rest past the label grow, not on its edge', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, DRAWINGS.find((d) => d.opens).zoom);
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await sheetPage.settled();
    const at = await zoom(page);
    const drawing = DRAWINGS.findLast((d) => d.zoom <= at);
    // Resting within the first half zoom of a drawing means its new labels
    // are still growing (style.js smoothLayer) — the #508 fault.
    expect(at - drawing.zoom).toBeGreaterThanOrEqual(0.5);
  }
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await sheetPage.settled();
  const back = await zoom(page);
  expect(back - DRAWINGS.findLast((d) => d.zoom <= back).zoom).toBeGreaterThanOrEqual(0.5);
});

test('the whole-district control frames the network from a fractional zoom', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 15.7);
  await page.getByRole('button', { name: 'Show whole district' }).tap();
  await sheetPage.settled();
  expect(await zoom(page)).toBeLessThan(DRAWINGS[1].zoom);
  const fits = await page.evaluate(async () => {
    const { frame: [w, s, e, n] } = await (await fetch('/data/sheets.json')).json();
    const map = window.sheetsMap;
    const a = map.project([w, n]), b = map.project([e, s]);
    return a.x >= 0 && a.y >= 0 && b.x <= map.getContainer().clientWidth && b.y <= map.getContainer().clientHeight;
  });
  expect(fits).toBe(true);
});

test('zoom buttons clamp at both camera limits', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, HIGHEST - 0.2);
  await page.locator('#in').click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(HIGHEST, 5);
  await expect(page.locator('#in')).toBeDisabled();
  await page.evaluate((min) => { window.sheetsMap.jumpTo({ zoom: min + 0.2 }); }, LOWEST);
  await sheetPage.settled();
  await page.locator('#out').click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(LOWEST, 5);
  await expect(page.locator('#out')).toBeDisabled();
});

test('a pinch settles at its own fractional zoom', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 12.25);
  const touch = await page.context().newCDPSession(page);
  const points = (half) => [{ x: 190 - half, y: 330, id: 1 }, { x: 190 + half, y: 330, id: 2 }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(45) });
  for (const half of [51, 56, 60, 65, 70]) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(half) });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
  await sheetPage.settled();
  const at = await zoom(page);
  expect(at).toBeGreaterThan(12.4);
  expect(Math.abs(at - Math.round(at))).toBeGreaterThan(0.02);
  expect(Number(new URL(page.url()).hash.split('/')[0].slice(1))).toBeCloseTo(at, 2);
});

test('a map double tap zooms one level about the tapped point', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 12.3);
  const [x, y] = [155, 325];
  const project = () => page.evaluate(([x, y]) => window.sheetsMap.unproject([x, y]).toArray(), [x, y]);
  const anchor = await project();
  const touch = await page.context().newCDPSession(page);
  const start = Date.now() / 1000 - 0.08;
  for (const t of [0, 0.06]) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp: start + t });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: start + t + 0.02 });
  }
  await touch.detach();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.3, 5);
  const at = await project();
  expect(at[0]).toBeCloseTo(anchor[0], 4);
  expect(at[1]).toBeCloseTo(anchor[1], 4);
});

test('a continuous zoom sweep keeps a transit drawing visible through the handoffs', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, DRAWINGS[0].zoom);
  const frames = await page.evaluate(async () => {
    const map = window.sheetsMap;
    const { zooms, ids } = window.sheetsZooms;
    const frames = [];
    const allLayers = map.getLayersOrder().filter((id) => /^(rail|bus)-/.test(id) && map.getLayer(id));
    const measure = () => {
      if (!map.isZooming()) return;
      const at = map.getZoom();
      const id = ids[Math.max(0, zooms.findLastIndex((z) => z <= at))];
      const ink = map.queryRenderedFeatures({ layers: [`rail-${id}`, `bus-${id}`] }).length;
      if (ink) { frames.push({ zoom: at, ink }); return; }
      const active = window.__handoffDebug?.().active;
      const sources = {};
      for (const layerId of [`rail-${id}`, `bus-${id}`, `rail-${active}`, `bus-${active}`]) {
        const layer = map.getLayer(layerId);
        if (!layer || sources[layer.source] != null) continue;
        try { sources[layer.source] = map.querySourceFeatures(layer.source).length; } catch { sources[layer.source] = -1; }
      }
      frames.push({ zoom: at, ink, anyInk: map.queryRenderedFeatures({ layers: allLayers }).length, band: id, active, tilesLoaded: map.areTilesLoaded(), sources });
    };
    map.on('render', measure);
    const ended = map.once('moveend');
    map.easeTo({ zoom: 16.5, duration: 7000, easing: (t) => t });
    await ended;
    map.off('render', measure);
    return frames;
  });
  console.log('DIAG-STEPS', JSON.stringify(frames.filter(({ ink }) => !ink)));
  expect(frames.length).toBeGreaterThan(DRAWINGS.length);
  expect(frames.filter(({ ink }) => !ink)).toEqual([]);
});
