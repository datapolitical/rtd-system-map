// The browser stage: per theme one page, per view the pictures (rider, A, B, C) and what the page
// says is on screen, written to <dir>/ as PNGs and capture.json. Nothing is measured here.
// Engine is a flag: chromium or webkit. One view at a time; contexts are closed when done
// (WebKit's GPU process is memory hungry).
import { chromium, webkit } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { stubAnalytics } from '../lib/analytics.mjs';
import { quietFaults } from '../lib/faults.mjs';
import { VIEWPORTS, bands, bandAt } from './grid.mjs';
import { applyPlant } from './plant.mjs';
import { assertTransitRendered } from '../lib/transit-guard.mjs';
import { trackPageErrors } from '../lib/page-errors.mjs';
import { findControls, glRenderer, goTo, labelLayers, railRoutes, readData, readFeatures, repaint, setPass, settleHere } from './inpage.mjs';

// Directions on the colour cube far enough apart to tell by hue (see pixels.colourMask).
export const CLASS_COLOURS = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255],
  [255, 128, 0], [128, 255, 0], [0, 255, 128], [0, 128, 255], [128, 0, 255], [255, 0, 128],
  [255, 128, 128], [128, 255, 128], [128, 128, 255], [255, 255, 128], [255, 128, 255], [128, 255, 255],
  [255, 192, 96], [96, 255, 192], [192, 96, 255], [255, 96, 192], [192, 255, 96], [96, 192, 255]];
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
export const classOfLayer = (id) => id.replace(/-\d+(\.\d+)?$/, '');

const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];

export async function launch(engine, { software = false } = {}) {
  if (engine === 'webkit') return webkit.launch();
  return chromium.launch(software ? {} : { args: GPU_ARGS });
}

/** One page per theme: blocked service workers, stubbed analytics, Live off. */
export async function openPage(browser, { url, theme, viewport, hash = '', transit = true }) {
  const vp = VIEWPORTS[viewport];
  const context = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const errorLog = await trackPageErrors(page, { pageErrors: false });
  await stubAnalytics(page);
  await quietFaults(page);
  await page.goto(`${url.replace(/\/$/, '')}/?theme=${theme}${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  // An opened map with no transit is not evidence (qa/lib/transit-guard.mjs):
  // every check that opens a page gets the same loud failure as a capture, so
  // a stale tile stamp can never be mistaken for a map or label defect. Opt
  // out only for a page that is deliberately not the map. One real frame
  // first: tiles can be loaded before the first paint, and queryRenderedFeatures
  // has nothing to report until the layers have drawn.
  if (transit) {
    await page.evaluate(repaint);
    await assertTransitRendered(page, { label: `open ${theme} ${viewport}` });
  }
  await page.addStyleTag({ content: '.__scr-hide{visibility:hidden!important} .__scr-ghost, .__scr-ghost * { background: transparent !important; background-image: none !important; color: transparent !important; box-shadow: none !important; border-color: transparent !important; text-shadow: none !important; fill: transparent !important; stroke: transparent !important; outline-color: transparent !important; } .__scr-ghost *::before, .__scr-ghost *::after { background: transparent !important; color: transparent !important; border-color: transparent !important; } .__scr-ghost input::placeholder { color: transparent !important; } .__scr-ghost img, .__scr-ghost svg { opacity: 0 !important; }' });
  const zooms = await page.evaluate(() => ({ ...window.sheetsZooms, max: window.sheetsMap.getMaxZoom(), min: window.sheetsMap.getMinZoom() }));
  const home = await page.evaluate(() => { const m = window.sheetsMap, c = m.getCenter(); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng }; });
  const renderer = await page.evaluate(glRenderer);
  return { context, page, errors, errorLog, zooms, home, renderer, theme, viewport, engine: browser.browserType().name(), version: browser.version() };
}

async function stage(page, mode, shotPath, extra) {
  await page.evaluate(setPass, { mode, ...extra });
  await page.evaluate(repaint);
  await page.screenshot({ path: shotPath });
}

/** Type the search and tap the matching result, as a rider does; the page's own handler moves the camera. */
async function choose(page, pick) {
  const input = page.locator('#finder input');
  await input.click();
  await input.fill(pick.query);
  const opts = page.locator('#finder .opt');
  await opts.first().waitFor({ timeout: 20000 });
  const want = pick.query.toLowerCase();
  const labels = await opts.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent));
  let i = labels.findIndex((l) => l.toLowerCase().startsWith(want) || l.toLowerCase().includes(want));
  if (i < 0) i = 0;
  await opts.nth(i).click();
  return { query: pick.query, result: labels[i] };
}

/** Capture one view into dir. Returns the capture.json content. */
export async function captureView(session, view, dir) {
  const { page, zooms } = session;
  const t0 = Date.now();
  await mkdir(dir, { recursive: true });
  const bs = bands(zooms, zooms.max);
  let band, actual, picked = null;
  if (view.pick) {
    // The page chooses the camera: put the map where a rider starts, type the search, tap the result, let the page move.
    await page.evaluate(goTo, { ...session.home, expectId: null });
    picked = await choose(page, view.pick);
    actual = await page.evaluate(settleHere, { ids: zooms.ids, lows: zooms.zooms });
    band = bandAt(bs, actual.zoom);
    view = { ...view, camera: { zoom: actual.zoom, lat: actual.lat, lon: actual.lon } };
  } else {
    band = bandAt(bs, view.camera.zoom);
    // `move` (the default): the page was opened elsewhere and the camera is set after load, as a pinch ends somewhere.
    // `link`: the page was opened on the address itself (run.mjs opens a fresh page for the view); goTo only waits until it is drawn.
    actual = await page.evaluate(goTo, { ...view.camera, expectId: band?.id ?? null, route: view.selectedRoute });
  }
  let plant = null;
  if (view.plant) {
    plant = { id: view.plant, ...(await applyPlant(page, view.plant, zooms.ids, view.hint ?? null)) };
    actual = await page.evaluate(() => { const c = window.sheetsMap.getCenter(); return { zoom: window.sheetsMap.getZoom(), lat: c.lat, lon: c.lng }; });
  }
  const layers = await page.evaluate(labelLayers);
  const classes = {};
  for (const l of layers) {
    const cls = classOfLayer(l.id);
    if (l.text && !classes[cls]) classes[cls] = { colour: CLASS_COLOURS[Object.keys(classes).length], layers: [] };
    if (l.text) classes[cls].layers.push(l.id);
  }
  if (Object.keys(classes).length > CLASS_COLOURS.length) throw new Error('more label classes than flat colours');
  const classOf = Object.fromEntries(layers.map((l) => [l.id, classOfLayer(l.id)]));
  const colours = Object.fromEntries(Object.entries(classes).map(([k, v]) => [k, hex(v.colour)]));
  await page.evaluate((l) => { window.__scrLabels = l; }, layers);
  // Never save a picture of an empty map as evidence (qa/lib/transit-guard.mjs).
  await assertTransitRendered(page, { label: `screen ${view.id ?? `${view.camera.zoom}/${view.camera.lat}/${view.camera.lon}`}` });
  await page.screenshot({ path: `${dir}/rider.png` });
  const controls = await page.evaluate(findControls, { hide: false });
  const found = await page.evaluate(readFeatures, { classOf });
  // The id of the sheet drawing on screen (0 is the regional overview sheet), not a feature count.
  const drawing = await page.evaluate((ids) => ids.find((id) => window.sheetsMap.getLayer(`name-${id}`)?.minzoom < 24) ?? null, zooms.ids);
  // Controls hidden, nothing else changed.
  const hidden = (await page.evaluate(findControls, { hide: true, ghost: true })).length;
  await page.evaluate(repaint);
  await page.screenshot({ path: `${dir}/A.png` });
  await stage(page, 'B', `${dir}/B.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'T', `${dir}/T.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  // Every label text off (T keeps line letters): the ground the glyph measure reads.
  await stage(page, 'T2', `${dir}/T2.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'C', `${dir}/C.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'K', `${dir}/K.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'I', `${dir}/I.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  // Rail lines alone, one flat colour per route; the sheet's own rail geometry projected with the same camera.
  const routes = await page.evaluate(railRoutes);
  const routeColours = Object.fromEntries(routes.map((r, i) => [r, hex(CLASS_COLOURS[i % CLASS_COLOURS.length])]));
  if (routes.length > CLASS_COLOURS.length) throw new Error('more rail routes than flat colours');
  await stage(page, 'R', `${dir}/R.png`, { routeColours });
  await page.evaluate(setPass, { mode: 'restore' });
  const data = await page.evaluate(readData, { margin: 80 });
  await page.evaluate(() => { for (const el of document.querySelectorAll('.__scr-hide, .__scr-ghost')) el.classList.remove('__scr-hide', '__scr-ghost'); });
  await page.evaluate(repaint);
  const cap = {
    version: 1, id: view.id, set: view.set, why: view.why, theme: view.theme, viewport: view.viewport,
    size: { ...VIEWPORTS[view.viewport] },
    camera: { requested: view.camera, actual }, drawing: band?.id ?? null, ...(picked ? { picked } : {}), ...(view.selectedRoute ? { selectedRoute: view.selectedRoute } : {}), ...(plant ? { plant } : {}), drawingSheet: drawing,
    env: { engine: session.engine, version: session.version, renderer: session.renderer, dpr: VIEWPORTS[view.viewport].dpr },
    classes, controls, hiddenTopLevel: hidden, ...found, routeColours, ...data, arrive: view.arrive ?? 'move', seconds: (Date.now() - t0) / 1000,
  };
  await writeFile(`${dir}/capture.json`, JSON.stringify(cap));
  return cap;
}

/** Once per run and theme: the full style JSON. */
export async function saveStyle(session, file) {
  await writeFile(file, JSON.stringify(await session.page.evaluate(() => window.sheetsMap.getStyle())));
}

export async function closeSession(session) { await session.context.close(); }
