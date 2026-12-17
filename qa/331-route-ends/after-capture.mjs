// #331 route-end labels, post-PR841 after-captures: Union z16, Colfax z16 and
// route A Union z16, light and dark. Run against a served build with the
// loose tiles (?tiles=loose), on a Mac with the Metal GPU.
//
// The rendered route-ends are the truth: the page's route-ends source is
// queried after it has drawn, and every station name in every sheet source is
// projected so the debug dump records the pixel distance from each end.
// Expectations: Union z16 end DROPPED, route A Union z16 end DROPPED,
// Colfax z16 end KEPT (its station name is 363 px away, outside both radii).
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NEAR_END_METRES, NEAR_END_PX } from '../../public/js/sheets/route-ends.js';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), 'after');
const TIMEOUT = 120000; // the product polls up to 90 s; give the harness room
const METAL = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];

const shots = [
  { name: 'route15-union-z16', pick: { mode: 'bus', route: '15' }, zoom: 16, centre: [-105.0006, 39.7534], expect: { kind: 'dropped', end: 'Union' } },
  { name: 'route15-otherend-z16', pick: { mode: 'bus', route: '15' }, zoom: 16, centre: [-104.8231, 39.7401], expect: { kind: 'kept', end: 'Colfax', station: 'Colfax', distPx: 363 } },
  { name: 'routeA-union-z16', pick: { mode: 'rail', route: 'A' }, zoom: 16, centre: [-105.0006, 39.7534], expect: { kind: 'dropped', end: 'Union' } },
];

// The same card form the product compares: Union keeps "Union Station", the
// others lose a trailing "Station".
const card = (n) => (/union/i.test(String(n)) ? String(n) : String(n).replace(/\s+Station$/i, ''));

// Read the live map in the page: rendered ends (the truth), every station-name
// feature per sheet source, and the pixel distance from each end to each name.
const readMap = ({ nearM, nearPx, rows }) => {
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
  const rowsOut = [];
  for (const e of ends) {
    if (!e.properties?.name || !e.geometry?.coordinates) continue;
    const at = m.project(e.geometry.coordinates);
    for (const f of stations) {
      if (!f.text || !f.at) continue;
      const fp = m.project(f.at);
      const px = Math.hypot(fp.x - at.x, fp.y - at.y);
      if (rows && /union|colfax/i.test(f.text)) rowsOut.push({ end: e.properties.name, endAt: e.geometry.coordinates, stationText: f.text, stationAt: f.at, src: f.src, edge: f.edge, distPx: Math.round(px) });
      const c = (n) => (/union/i.test(String(n)) ? String(n) : String(n).replace(/\s+Station$/i, ''));
      if (c(f.text).trim().toLowerCase() !== c(e.properties.name).trim().toLowerCase()) continue;
      if (px <= nearPx && px * metres < nearM) near.push({ end: e.properties.name, station: f.text, src: f.src, distPx: Math.round(px) });
    }
  }
  return { activeDrawing: window.sheetsDrawing?.id ?? null, zoom: m.getZoom(), metresPerPx: metres,
    sources, stations: stations.length, renderedEnds: ends.map((e) => e.properties?.name), near, rows: rows ? rowsOut : undefined };
};

const glRenderer = (page) => page.evaluate(() => {
  const c = document.createElement('canvas');
  const g = c.getContext('webgl');
  const d = g?.getExtension('WEBGL_debug_renderer_info');
  return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : (g ? g.getParameter(g.RENDERER) : null);
});

function judge(shot, state) {
  const ends = state.renderedEnds ?? [];
  if (shot.expect.kind === 'dropped') {
    const left = ends.filter((e) => new RegExp(shot.expect.end, 'i').test(String(e)));
    return { pass: left.length === 0, expected: `${shot.expect.end} end dropped`, renderedEnds: ends, endStillRendered: left, near: state.near };
  }
  const kept = ends.some((e) => new RegExp(shot.expect.end, 'i').test(String(e)));
  const rows = (state.rows ?? []).filter((r) => new RegExp(shot.expect.station, 'i').test(String(r.stationText)));
  const nearest = rows.slice().sort((a, b) => a.distPx - b.distPx)[0] ?? null;
  const pxOk = nearest ? Math.abs(nearest.distPx - shot.expect.distPx) <= 2 : false;
  return { pass: kept && pxOk, expected: `${shot.expect.end} end kept, station ${shot.expect.station} about ${shot.expect.distPx}px`, renderedEnds: ends, kept, nearestStation: nearest, pxOk };
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: METAL }).catch(() => chromium.launch());
const manifest = { base: BASE, timeoutMs: TIMEOUT, nearMetres: NEAR_END_METRES, nearPx: NEAR_END_PX, gpu: null, shots: [] };
let captureToken = 0;
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const read = (rows = false) => page.evaluate(readMap, { nearM: NEAR_END_METRES, nearPx: NEAR_END_PX, rows });
  const gl = await glRenderer(page);
  manifest.gpu = manifest.gpu ?? gl;
  for (const s of shots) {
    const token = ++captureToken;
    const hash = `#${s.zoom}/${s.centre[1]}/${s.centre[0]}/${s.pick.mode}/${encodeURIComponent(s.pick.route)}`;
    const t0 = Date.now();
    let state = {};
    try {
      await page.goto(`${BASE}/?theme=${theme}&tiles=loose${hash}`);
      await page.waitForFunction((pk) => { const m = window.sheetsMap; return window.sheetsReady && window.sheetsAll && m && !m.isMoving() && m.loaded() && window.sheetsPick?.route === pk.route; }, s.pick, { timeout: TIMEOUT });
    } catch (e) { errors.push('shot:' + s.name + ':' + theme + ':ready:' + e.message); }
    // Settle: the station names have arrived and no rendered end still sits
    // inside both product radii of a same-named name. Two stable polls, and for
    // an empty result at least 3 s, so an end that has not drawn yet is not
    // mistaken for a dropped one.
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
    if (!state.settled) errors.push('shot:' + s.name + ':' + theme + ':unsettled:' + JSON.stringify({ renderedEnds: state.renderedEnds, stations: state.stations, near: state.near, sources: state.sources, activeDrawing: state.activeDrawing }));
    const file = `${s.name}-${theme}.png`;
    await page.screenshot({ path: path.join(OUT, file) }).catch(() => {});
    const verdict = judge(s, state);
    const entry = { ...s, theme, file, gpu: gl, activeDrawing: state.activeDrawing, sources: state.sources, stations: state.stations, renderedEnds: state.renderedEnds, near: state.near, elapsedMs: state.elapsedMs, settled: state.settled, verdict, errors: [...errors] };
    manifest.shots.push(entry);
    await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
    try {
      const dbg = await read(true);
      await writeFile(path.join(OUT, `debug-${s.name}-${theme}.json`), JSON.stringify({ ...dbg, elapsedMs: state.elapsedMs, settled: state.settled, verdict }, null, 2));
    } catch (e) {
      await writeFile(path.join(OUT, `debug-${s.name}-${theme}.json`), JSON.stringify({ outerErr: String(e), state, verdict }, null, 2));
    }
  }
  await ctx.close();
}
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
await browser.close();
const failed = manifest.shots.filter((s) => !s.verdict?.pass);
console.log('shots', manifest.shots.length, 'gpu', manifest.gpu, 'expectations failed', failed.length);
for (const s of failed) console.log('FAIL', s.name, s.theme, JSON.stringify(s.verdict));
process.exit(failed.length ? 1 : 0);
