// The browser stage: per theme one page, per view the pictures (rider, A, B, C) and what the page
// says is on screen, written to <dir>/ as PNGs and capture.json. Nothing is measured here.
// Engine is a flag: chromium or webkit. One view at a time; contexts are closed when done
// (WebKit's GPU process is memory hungry).
import { chromium, webkit } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { stubAnalytics } from '../lib/analytics.mjs';
import { VIEWPORTS, bands, bandAt } from './grid.mjs';
import { findControls, glRenderer, goTo, labelLayers, readFeatures, repaint, setPass } from './inpage.mjs';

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
export async function openPage(browser, { url, theme, viewport }) {
  const vp = VIEWPORTS[viewport];
  const context = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubAnalytics(page);
  await page.goto(`${url.replace(/\/$/, '')}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  await page.addStyleTag({ content: '.__scr-hide{visibility:hidden!important}' });
  const zooms = await page.evaluate(() => ({ ...window.sheetsZooms, max: window.sheetsMap.getMaxZoom(), min: window.sheetsMap.getMinZoom() }));
  const renderer = await page.evaluate(glRenderer);
  return { context, page, errors, zooms, renderer, theme, viewport, engine: browser.browserType().name(), version: browser.version() };
}

async function stage(page, mode, shotPath, extra) {
  await page.evaluate(setPass, { mode, ...extra });
  await page.evaluate(repaint);
  await page.screenshot({ path: shotPath });
}

/** Capture one view into dir. Returns the capture.json content. */
export async function captureView(session, view, dir) {
  const { page, zooms } = session;
  const t0 = Date.now();
  await mkdir(dir, { recursive: true });
  const bs = bands(zooms, zooms.max);
  const band = bandAt(bs, view.camera.zoom);
  const actual = await page.evaluate(goTo, { ...view.camera, expectId: band?.id ?? null });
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
  await page.screenshot({ path: `${dir}/rider.png` });
  const controls = await page.evaluate(findControls, { hide: false });
  const found = await page.evaluate(readFeatures, { classOf });
  const drawing = await page.evaluate((ids) => ids.find((id) => window.sheetsMap.getLayer(`name-${id}`)?.minzoom < 24) ?? null, zooms.ids);
  // Controls hidden, nothing else changed.
  const hidden = (await page.evaluate(findControls, { hide: true })).length;
  await page.evaluate(repaint);
  await page.screenshot({ path: `${dir}/A.png` });
  await stage(page, 'B', `${dir}/B.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'T', `${dir}/T.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'C', `${dir}/C.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'K', `${dir}/K.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await stage(page, 'I', `${dir}/I.png`, { colours, classOf });
  await page.evaluate(setPass, { mode: 'restore' });
  await page.evaluate(() => { for (const el of document.querySelectorAll('.__scr-hide')) el.classList.remove('__scr-hide'); });
  await page.evaluate(repaint);
  const cap = {
    version: 1, id: view.id, set: view.set, why: view.why, theme: view.theme, viewport: view.viewport,
    size: { ...VIEWPORTS[view.viewport] },
    camera: { requested: view.camera, actual }, drawing: band?.id ?? null, drawingOnScreen: drawing,
    env: { engine: session.engine, version: session.version, renderer: session.renderer, dpr: VIEWPORTS[view.viewport].dpr },
    classes, controls, hiddenTopLevel: hidden, ...found, seconds: (Date.now() - t0) / 1000,
  };
  await writeFile(`${dir}/capture.json`, JSON.stringify(cap));
  return cap;
}

/** Once per run and theme: the full style JSON. */
export async function saveStyle(session, file) {
  await writeFile(file, JSON.stringify(await session.page.evaluate(() => window.sheetsMap.getStyle())));
}

export async function closeSession(session) { await session.context.close(); }
