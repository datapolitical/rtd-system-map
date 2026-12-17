// #331 route-end gaps: WebKit (Safari's engine) at a desktop width, on
// fractional zooms between drawings, at Union and Colfax. The plan judges the
// two radii at each drawing's own zoom; this checks what a rider sees between
// drawings: the page must draw exactly the active drawing's planned ends, and
// no drawn end may sit within both radii of a station name that says the same
// place. Run against a served build with the loose tiles (?tiles=loose).
//
//   ENGINE=webkit WIDTH=1280 HEIGHT=800 \
//     node qa/331-route-ends/gap-capture.mjs http://127.0.0.1:8788
import { chromium, webkit } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NEAR_END_METRES, NEAR_END_PX } from '../../public/js/sheets/route-ends.js';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const ENGINE = process.env.ENGINE === 'chromium' ? 'chromium' : 'webkit';
const WIDTH = Number(process.env.WIDTH ?? 1280);
const HEIGHT = Number(process.env.HEIGHT ?? 800);
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), 'gaps');
const TIMEOUT = 180000;
const METAL = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const UNION = [-105.0006, 39.7534];
const COLFAX = [-104.8231, 39.7401];

const shots = [
  { name: 'union-z13.5', pick: { mode: 'bus', route: '15' }, zoom: 13.5, centre: UNION },
  { name: 'colfax-z13.5', pick: { mode: 'bus', route: '15' }, zoom: 13.5, centre: COLFAX },
  { name: 'union-z14.5', pick: { mode: 'bus', route: '15' }, zoom: 14.5, centre: UNION },
  { name: 'colfax-z14.5', pick: { mode: 'bus', route: '15' }, zoom: 14.5, centre: COLFAX },
];

// The same card form the product compares: Union keeps "Union Station", the
// others lose a trailing "Station".
const card = (n) => (/union/i.test(String(n)) ? String(n) : String(n).replace(/\s+Station$/i, ''));

// What the plan says the active drawing draws for this pick, read from the
// served route-ends.json (the same file the page reads).
const planEnds = (plan, pick, drawingId) => {
  const ends = plan?.routes?.[`${pick.mode}:${pick.route}`];
  if (!Array.isArray(ends)) return null;
  return ends.flatMap((e) => (e?.sides?.[drawingId] && e.name ? [String(e.name)] : []));
};

// Read the live map in the page: rendered ends (the truth), every station-name
// feature per sheet source, and the pixel/metre distance from each end to each
// name that says the same place.
const readMap = ({ nearM, nearPx }) => {
  const m = window.sheetsMap;
  if (!m) return { err: 'no map' };
  const ends = m.queryRenderedFeatures({ layers: ['route-ends'] });
  const sources = {};
  const stations = [];
  for (const src of Object.keys(m.getStyle().sources).filter((k) => k.startsWith('sheet-'))) {
    try {
      const fs = m.querySourceFeatures(src, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
      if (fs.length) sources[src] = fs.length;
      stations.push(...fs.map((f) => ({ src, text: f.properties.text, edge: f.properties.edge ?? null, at: f.geometry.coordinates })));
    } catch (e) { sources[src] = String(e); }
  }
  const metres = 156543.03 * Math.cos(m.getCenter().lat * Math.PI / 180) / 2 ** m.getZoom();
  const near = [];
  const c = (n) => (/union/i.test(String(n)) ? String(n) : String(n).replace(/\s+Station$/i, ''));
  for (const e of ends) {
    if (!e.properties?.name || !e.geometry?.coordinates) continue;
    const at = m.project(e.geometry.coordinates);
    for (const f of stations) {
      if (!f.text || !f.at) continue;
      const fp = m.project(f.at);
      const px = Math.hypot(fp.x - at.x, fp.y - at.y);
      if (c(f.text).trim().toLowerCase() !== c(e.properties.name).trim().toLowerCase()) continue;
      if (px <= nearPx && px * metres < nearM) near.push({ end: e.properties.name, station: f.text, src: f.src, distPx: Math.round(px), distM: Math.round(px * metres) });
    }
  }
  // The drawing the handoff actually has active (sheetsDrawing is the build's
  // opening drawing, not the one on screen).
  const activeDrawing = window.__handoffDebug?.()?.active?.id ?? window.sheetsDrawing?.id ?? null;
  return { activeDrawing, zoom: m.getZoom(), metresPerPx: metres,
    sources, stations: stations.length, renderedEnds: ends.map((e) => e.properties?.name), near };
};

const glRenderer = (page) => page.evaluate(() => {
  const c = document.createElement('canvas');
  const g = c.getContext('webgl');
  const d = g?.getExtension('WEBGL_debug_renderer_info');
  return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : (g ? g.getParameter(g.RENDERER) : null);
});
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

await mkdir(OUT, { recursive: true });
const plan = JSON.parse(await readFile(new URL('../../public/data/route-ends.json', import.meta.url), 'utf8'));
const browser = ENGINE === 'chromium' ? await chromium.launch({ args: METAL }).catch(() => chromium.launch()) : await webkit.launch();
const manifest = { base: BASE, engine: ENGINE, viewport: { width: WIDTH, height: HEIGHT }, timeoutMs: TIMEOUT,
  nearMetres: NEAR_END_METRES, nearPx: NEAR_END_PX, gpu: null, shots: [] };
let captureToken = 0;
const theme = 'light';
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, hasTouch: false, isMobile: false, colorScheme: theme, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const read = () => page.evaluate(readMap, { nearM: NEAR_END_METRES, nearPx: NEAR_END_PX });
manifest.gpu = await glRenderer(page);
for (const s of shots) {
  const token = ++captureToken;
  const hash = `#${s.zoom}/${s.centre[1]}/${s.centre[0]}/${s.pick.mode}/${encodeURIComponent(s.pick.route)}`;
  const t0 = Date.now();
  let state = {};
  try {
    await page.goto(`${BASE}/?theme=${theme}&tiles=loose${hash}`);
    await page.waitForFunction((pk) => { const m = window.sheetsMap; return window.sheetsReady && window.sheetsAll && m && !m.isMoving() && m.loaded() && window.sheetsPick?.route === pk.route; }, s.pick, { timeout: TIMEOUT });
  } catch (e) { errors.push('shot:' + s.name + ':ready:' + e.message); }
  let last = null, stable = 0;
  while (Date.now() - t0 < TIMEOUT && token === captureToken) {
    try { state = await read(); } catch (e) { state = { err: String(e) }; }
    const sig = JSON.stringify([state.renderedEnds, state.near, state.stations]);
    if (state.stations > 0 && !state.near?.length && sig === last) stable++; else stable = 0;
    last = sig;
    const dwellOk = (state.renderedEnds?.length ?? 0) > 0 || Date.now() - t0 >= 3000;
    if (state.stations > 0 && !state.near?.length && stable >= 2 && dwellOk) break;
    await page.waitForTimeout(1000);
  }
  state.elapsedMs = Date.now() - t0;
  state.settled = !!(state.stations > 0 && !state.near?.length && stable >= 2);
  if (!state.settled) errors.push('shot:' + s.name + ':unsettled:' + JSON.stringify({ renderedEnds: state.renderedEnds, stations: state.stations, near: state.near, sources: state.sources, activeDrawing: state.activeDrawing }));
  const expected = planEnds(plan, s.pick, state.activeDrawing);
  const drawsPlan = expected === null ? null : same(expected, state.renderedEnds ?? []);
  const verdict = { pass: state.settled && !state.near?.length && drawsPlan !== false,
    expected, renderedEnds: state.renderedEnds, drawsPlan, near: state.near,
    why: !state.settled ? 'not settled' : state.near?.length ? 'an end repeats a station name within both radii' : drawsPlan === false ? 'drawn ends differ from the active drawing\'s plan' : 'settled, no duplicate end, drawn ends match the plan' };
  await page.screenshot({ path: path.join(OUT, `${s.name}-${theme}-${ENGINE}-${WIDTH}.png`) }).catch(() => {});
  await writeFile(path.join(OUT, `debug-${s.name}-${theme}-${ENGINE}-${WIDTH}.json`), JSON.stringify({ ...state, verdict }, null, 2));
  manifest.shots.push({ name: s.name, pick: s.pick, zoomAsked: s.zoom, theme, engine: ENGINE, viewport: manifest.viewport,
    activeDrawing: state.activeDrawing, zoomShown: state.zoom, renderedEnds: state.renderedEnds, expected, drawsPlan, near: state.near,
    stations: state.stations, sources: state.sources, elapsedMs: state.elapsedMs, settled: state.settled, verdict, errors: [...errors] });
  console.log(`${s.name}: ${verdict.pass ? 'pass' : 'FAIL'} - ${verdict.why} (drawing ${state.activeDrawing}, shown z${state.zoom}, ends ${JSON.stringify(state.renderedEnds)})`);
}
await ctx.close();
await browser.close();
manifest.errors = errors;
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`manifest: ${path.join(OUT, 'manifest.json')}; ${manifest.shots.filter((s) => s.verdict.pass).length}/${manifest.shots.length} shots pass`);
process.exit(manifest.shots.every((s) => s.verdict.pass) ? 0 : 1);
