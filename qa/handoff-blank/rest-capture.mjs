// Issue #891 / #922 / #923: capture the map AT REST on the zooms the scorecard
// flagged (ghost-doubled names and chips), asserting transit is actually drawn.
//
//   node qa/handoff-blank/rest-capture.mjs [--browser chromium|webkit] [--theme light|dark]
//                                         [--out qa/.scratch/handoff-blank/rest]
//
// Point it at a running static server (qa/perf/serve-range.mjs public 8788) with
// URL=http://127.0.0.1:8788.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices, webkit } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (process.env.URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const opts = { browser: arg('browser', 'chromium'), theme: arg('theme', 'light'), out: arg('out', 'qa/.scratch/handoff-blank/rest') };
const phone = { ...devices['iPhone 14'], browserName: opts.browser };
const browser = opts.browser === 'webkit' ? await webkit.launch() : await chromium.launch({ args: chromiumArgs() });
const context = await browser.newContext(opts.browser === 'webkit'
  ? { viewport: { width: 390, height: 844 }, colorScheme: opts.theme }
  : { ...phone, colorScheme: opts.theme });
const page = await context.newPage();
const views = [];
try {
  const stations = await (await page.request.get(`${BASE}/data/stations.geojson`)).json();
  const find = (test) => stations.features.find(({ properties }) => test(properties))?.geometry.coordinates;
  const union = find(({ label }) => label === 'Union Station');
  const brighton = find(({ name }) => /^48th Ave\/Brighton/.test(name));
  if (!union || !brighton) throw new Error('Union Station or 48th/Brighton missing from the built stations');
  const at = [];
  for (const zoom of [11, 11.5, 12, 13, 14]) at.push({ name: `union-z${zoom}`, zoom, center: union });
  at.push({ name: 'brighton-z11', zoom: 11, center: brighton });
  mkdirSync(opts.out, { recursive: true });
  for (const view of at) {
    await page.goto(`${BASE}/?theme=${opts.theme}#${view.zoom}/${view.center[1]}/${view.center[0]}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => {
      const map = window.sheetsMap;
      const debug = window.__handoffDebug?.();
      // #922/#923: wait for the idle label settle to finish (and its frame to land)
      // before taking the at-rest picture.
      const atRest = !debug || !('rest' in debug) || (debug.settling == null && debug.rest != null && debug.rest === debug.active);
      return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded() && atRest;
    }, null, { timeout: 120_000 });
    // Two idle frames so any deferred placement has run.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const ink = await page.evaluate(() => {
      const map = window.sheetsMap;
      const { ids } = window.sheetsZooms;
      const layers = ids.flatMap((id) => [`rail-${id}`, `bus-${id}`]);
      const visible = layers.filter((id) => map.getLayer(id) && !map.getLayer(id).isHidden(map.getZoom()));
      return { transit: map.queryRenderedFeatures({ layers }).length, visibleLayers: visible.length, zoom: map.getZoom() };
    });
    if (!ink.transit) throw new Error(`${view.name}: transit is not drawn (${JSON.stringify(ink)})`);
    const file = `${opts.browser}-${opts.theme}-${view.name}.png`;
    await page.screenshot({ path: join(opts.out, file) });
    views.push({ ...view, ...ink, file });
    console.log(file, 'transit', ink.transit, 'visible', ink.visibleLayers, 'zoom', ink.zoom);
  }
  writeFileSync(join(opts.out, `${opts.browser}-${opts.theme}.json`), JSON.stringify(views, null, 1));
} finally {
  await browser.close();
}
