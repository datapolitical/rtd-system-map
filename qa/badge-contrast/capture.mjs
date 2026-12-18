// qa/badge-contrast/capture.mjs — real-pixel evidence for the letter-badge rim
// (#879). The earlier captures in this folder never drew transit: they opened
// the dev server with query coordinates the app ignores and asserted nothing,
// so all ten PNGs were the same empty base map. This script:
//
//   * derives every target from the built drawing data (no route, station or
//     coordinate is named here): badges whose point falls over water, inside a
//     bus hall, or on plain ground, preferring lines that have no casing in the
//     light theme (the badges this change re-inks);
//   * serves the local site, waits for sheetsReady, the held poster, tiles and
//     the same transit > 0 gate as the screen/journey checks, and fails if any
//     view has no transit rendered;
//   * records where each badge really sits on screen (project + the drawing's
//     own icon-offset `px`), verifies the rendered layer and the ground under
//     it in the page, and screenshots the full view + a 3x crop;
//   * measures edge contrast on the PNG's own pixels: the rim band the eye
//     sees against the ground just outside it, per view and badge, with WCAG
//     contrast; a rim colour equal to the ground (the old non-cased rim) is
//     reported as 1:1 by construction with the surrounding pixels checked.
//
// Runs twice from qa/badge-contrast/run.sh: PHASE=before (style.js from before
// the change) and PHASE=after. Both runs recompute the same targets from the
// same data, so before/after are the same camera and badge.
//
// Usage: PHASE=after node qa/badge-contrast/capture.mjs
// Env: CAPTURE_URL (default http://127.0.0.1:8788), PORT used by the runner.
import { chromium } from '@playwright/test';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { contrastRatio } from '../screen/lib/colour.mjs';
import { assertTransitDrawn, TRANSIT_LAYER_PREFIXES } from '../journeys/prototype.mjs';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
import { PALETTES, railInk, SHEETS, drawingAt } from '../../public/js/sheets/style.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PHASE = process.env.PHASE === 'before' ? 'before' : 'after';
const BASE = (process.env.CAPTURE_URL || 'http://127.0.0.1:8788').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };
const DPR = 2;
// The closest drawing (sheet-4, the held-letter sheet): the map rests on its own zoom (16)
// and continuous mode draws its held letters with that sheet's px offsets there.
const SHEET = SHEETS.at(-1);
const SHEET_ID = SHEET.id;
const ZOOM = SHEET.zoom;
const GROUND_Z = 14; // deepest ground tile in the committed basemap pack
const FLAGGED_ROUTES = ['B', 'R', 'T']; // the pairs issue #879's triage named

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const maxDiff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

// ---- geometry helpers (data-side ground classification) ----------------------
const dist = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos((39.75 * Math.PI) / 180), a[1] - b[1]);

function inRing(pt, ring) {
  let [x, y] = pt, inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function inPolygons(pt, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  for (const p of polys) {
    if (!inRing(pt, p[0])) continue;
    let hole = false;
    for (let k = 1; k < p.length; k++) if (inRing(pt, p[k])) hole = true;
    if (!hole) return true;
  }
  return false;
}
const tileXY = (lng, lat, z = GROUND_Z) => {
  const n = 2 ** z;
  const latR = (lat * Math.PI) / 180;
  return {
    x: Math.floor(((lng + 180) / 360) * n),
    y: Math.floor(((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n),
  };
};
const toLngLat = (tile, px, py, extent, z = GROUND_Z) => {
  const n = 2 ** z;
  return [(tile.x + px / extent) / n * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * (tile.y + py / extent) / n))) * 180) / Math.PI];
};

/** Water polygons from the committed ground pack, decoded only for the tiles the badges fall in. */
async function waterPolygons(points) {
  const index = JSON.parse(await readFile(path.join(ROOT, 'basemap/ground.json'), 'utf8'));
  const bin = await readFile(path.join(ROOT, 'basemap/ground.bin'));
  const needed = new Map();
  for (const p of points) {
    const t = tileXY(p[0], p[1]);
    needed.set(`${GROUND_Z}/${t.x}/${t.y}`, t);
  }
  const byTile = new Map();
  for (const [key, t] of needed) {
    const entry = index.tiles[key];
    if (!entry) continue;
    const bytes = gunzipSync(bin.subarray(entry[0], entry[0] + entry[1]));
    const layer = new VectorTile(new PbfReader(bytes)).layers.water;
    if (!layer) { byTile.set(key, []); continue; }
    const ext = layer.extent;
    const polys = [];
    for (let i = 0; i < layer.length; i++) {
      const rings = layer.feature(i).loadGeometry().map((r) => r.map((p) => toLngLat(t, p.x, p.y, ext)));
      if (rings.length) polys.push(rings);
    }
    byTile.set(key, polys);
  }
  return (pt) => {
    const t = tileXY(pt[0], pt[1]);
    const polys = byTile.get(`${GROUND_Z}/${t.x}/${t.y}`);
    if (!polys) return false;
    for (const rings of polys) {
      if (!inRing(pt, rings[0])) continue;
      let hole = false;
      for (let k = 1; k < rings.length; k++) if (inRing(pt, rings[k])) hole = true;
      if (!hole) return true;
    }
    return false;
  };
}

// ---- target derivation from the built drawing -------------------------------
async function sheet4() {
  const file = path.join(ROOT, 'public/data/sheet-4.geojson');
  let data;
  try { data = JSON.parse(await readFile(file, 'utf8')); } catch {
    throw new Error(`missing built drawing ${file} — run scripts/job-prepare.sh first (no empty captures)`);
  }
  const letters = data.features
    .filter((f) => f.properties?.kind === 'letter' && f.geometry?.type === 'Point')
    .map((f, i) => ({ i, route: f.properties.route, color: f.properties.color, held: !!f.properties.held, square: !!f.properties.square, small: !!f.properties.small, px: f.properties.px ?? [0, 0], coord: f.geometry.coordinates }));
  const halls = data.features.filter((f) => f.properties?.kind === 'hall' && /Polygon/.test(f.geometry?.type ?? ''));
  const isWater = await waterPolygons(letters.map((l) => l.coord));
  const groundOf = (pt) => (halls.some((h) => inPolygons(pt, h.geometry)) ? 'hall' : isWater(pt) ? 'water' : 'land');
  for (const l of letters) {
    l.ground = groundOf(l.coord);
    l.casingLight = railInk('light', l.color)?.casing ?? null;
    l.nonCasedLight = !l.casingLight;
  }
  return { letters, halls };
}

function pickFar(list, n) {
  const sorted = [...list].sort((a, b) => String(a.route).localeCompare(String(b.route)) || a.coord[0] - b.coord[0] || a.coord[1] - b.coord[1]);
  if (!sorted.length) return [];
  const chosen = [sorted[0]];
  while (chosen.length < n) {
    let best = null, bestD = -1;
    for (const c of sorted) {
      if (chosen.includes(c)) continue;
      const d = Math.min(...chosen.map((x) => dist(x.coord, c.coord)));
      if (d > bestD) { bestD = d; best = c; }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen;
}

export async function chooseTargets() {
  const { letters } = await sheet4();
  const placements = {};
  for (const l of letters) {
    placements[l.route] ??= { water: 0, hall: 0, land: 0 };
    placements[l.route][l.ground]++;
  }
  const flaggedPlacements = Object.fromEntries(FLAGGED_ROUTES.map((r) => [r, placements[r] ?? { water: 0, hall: 0, land: 0 }]));

  // Water: a badge drawn over water that is non-cased in light (so this change re-inks its rim).
  let water = letters.filter((l) => l.ground === 'water' && l.nonCasedLight && !l.held);
  if (!water.length) water = letters.filter((l) => l.ground === 'water' && !l.held);
  if (!water.length) throw new Error('no badge over water in sheet-4; cannot capture the flagged water rim');
  const waterTargets = pickFar(water, 2).map((l, i) => ({
    id: `water-${i + 1}`, kind: 'water', themes: ['light'], center: l.coord, zoom: ZOOM,
    points: [{ route: l.route, color: l.color, px: l.px, coord: l.coord, ground: 'water' }],
  }));

  // Hall: the group of held badges sharing an anchor inside a bus hall.
  const hallLetters = letters.filter((l) => l.ground === 'hall');
  if (!hallLetters.length) throw new Error('no badge over a bus hall in sheet-4; cannot capture the flagged hall rim');
  const groups = new Map();
  for (const l of hallLetters) {
    const key = l.coord.map((v) => v.toFixed(5)).join(',');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  const group = [...groups.entries()]
    .sort((a, b) => b[1].filter((l) => l.nonCasedLight).length - a[1].filter((l) => l.nonCasedLight).length || b[1].length - a[1].length || a[0].localeCompare(b[0]))[0];
  const hallTarget = {
    id: 'hall-group', kind: 'hall', themes: ['dark'], center: group[1][0].coord, zoom: ZOOM,
    points: group[1].map((l) => ({ route: l.route, color: l.color, px: l.px, coord: l.coord, ground: 'hall' })),
  };

  // Plain ground: two ordinary badges (different routes, non-cased in light, circles, not the flagged letters).
  const landPool = letters.filter((l) => l.ground === 'land' && l.nonCasedLight && !l.held && !l.square && !FLAGGED_ROUTES.includes(l.route));
  if (landPool.length < 3) throw new Error(`only ${landPool.length} ordinary land badges in sheet-4; need two with context`);
  const landChosen = [];
  landChosen.push([...landPool].sort((a, b) => String(a.route).localeCompare(String(b.route)) || a.coord[0] - b.coord[0])[0]);
  for (let attempt = 0; landChosen.length < 2; attempt++) {
    const usedRoutes = new Set(landChosen.map((l) => l.route));
    const pool = landPool.filter((l) => !landChosen.includes(l) && !usedRoutes.has(l.route));
    if (!pool.length) throw new Error('could not choose two land badges with distinct routes');
    const far = pickFar(pool, 1)[0];
    landChosen.push(far);
  }
  const landTargets = landChosen.map((l, i) => ({
    id: `land-${i + 1}`, kind: 'land', themes: ['light', 'dark'], center: l.coord, zoom: ZOOM,
    points: [{ route: l.route, color: l.color, px: l.px, coord: l.coord, ground: 'land' }],
  }));

  // The flagged T letter is not placed inside a hall; capture it where it is drawn (plain ground) so its dark rim is still checked.
  const tPool = letters.filter((l) => l.route === 'T' && l.ground === 'land' && l.nonCasedLight && !l.held);
  const tBadge = tPool.length ? pickFar(tPool, 1)[0] : null;
  const extraTargets = tBadge ? [{
    id: 'flag-T', kind: 'land', themes: ['dark'], center: tBadge.coord, zoom: ZOOM,
    points: [{ route: tBadge.route, color: tBadge.color, px: tBadge.px, coord: tBadge.coord, ground: 'land' }],
  }] : [];

  return {
    targets: [...waterTargets, hallTarget, ...extraTargets, ...landTargets],
    placements, flaggedPlacements,
  };
}

// ---- browser waits (same gates as qa/wide-names-1217 and the screen/journey checks)
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });
// The page installs the neighbouring drawings' layers two frames after sheetsReady and sets
// sheetsAll on idle once they and their tiles are placed; the target layers are on the deepest drawing.
const waitSheetsAll = (page) => page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 120_000 }).catch(() => {});
const waitDrawingLayers = (page) => page.waitForFunction((id) => {
  const m = window.sheetsMap;
  return Boolean(m && m.getLayer(`letter-${id}`) && m.getLayer(`letter-chip-${id}`) && m.getLayer(`hall-${id}`));
}, SHEET_ID, { timeout: 120_000 });

async function transitCount(page) {
  return page.evaluate((prefixes) => {
    const map = window.sheetsMap;
    if (!map) return 0;
    const ids = map.getStyle().layers.map((l) => l.id).filter((id) => prefixes.some((p) => id.startsWith(p)) && map.getLayer(id));
    return ids.length ? map.queryRenderedFeatures({ layers: ids }).length : 0;
  }, TRANSIT_LAYER_PREFIXES).catch(() => 0);
}
async function pageDiagnostics(page) {
  return page.evaluate(async (TRANSIT_PREFIXES_FOR_DIAG) => {
    const m = window.sheetsMap;
    const out = {
      href: location.href, title: document.title, vt: window.innerWidth + 'x' + window.innerHeight,
      sheetsReady: !!window.sheetsReady, sheetsAll: !!window.sheetsAll,
      webgl: (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return String(e); } })(),
      mapError: (document.querySelector('#map-error')?.innerText ?? '').slice(0, 300),
      poster: !!document.querySelector('#poster'),
    };
    if (!m) return { ...out, map: null };
    const layers = m.getStyle()?.layers ?? [];
    const ids = layers.map((l) => l.id);
    const transitIds = ids.filter((id) => TRANSIT_PREFIXES_FOR_DIAG.some((p) => id.startsWith(p)) && m.getLayer(id));
    const n = Math.round(m.getZoom());
    Object.assign(out, {
      zoom: m.getZoom(), loaded: m.loaded(), styleLoaded: m.isStyleLoaded(), moving: m.isMoving(),
      canvas: [m.getCanvas().width, m.getCanvas().height], layerCount: layers.length,
      transitIds: transitIds.length, firstTransit: transitIds.slice(0, 4),
      allRendered: m.queryRenderedFeatures().length,
      live: localStorage.getItem('live'), themeSaved: localStorage.getItem('theme'),
      stage: document.documentElement.dataset.stage ?? null, theme: document.documentElement.dataset.theme ?? null,
      activeDrawing: window.sheetsDrawing?.id ?? null,
      sourceKeys: Object.keys(m.getStyle().sources).slice(0, 12),
      liveErrs: (window.__errs ?? []).slice(0, 8),
    });
    for (const src of ['ground', 'sheet-0', 'sheet-1', 'sheet-1.5', 'routes-1']) {
      try {
        out['feat_' + src] = m.getSource(src) ? m.querySourceFeatures(src).length : 'no source';
        out['url_' + src] = m.getStyle().sources[src]?.tiles?.[0] ?? m.getStyle().sources[src]?.url ?? null;
      } catch (e) { out['feat_' + src] = 'err ' + String(e?.message ?? e).slice(0, 80); }
    }
    for (const id of ['rail-1', 'bus-1', 'rail-1.5', 'name-1', 'letter-1', 'place-1']) {
      if (!m.getLayer(id)) { out['vis_' + id] = 'missing'; continue; }
      try {
        out['vis_' + id] = {
          vis: m.getLayoutProperty(id, 'visibility') ?? 'default',
          hidden: m.getLayer(id).isHidden(m.getZoom()),
          rendered: m.queryRenderedFeatures({ layers: [id] }).length,
        };
      } catch (e) { out['vis_' + id] = 'err ' + String(e?.message ?? e).slice(0, 80); }
    }
    out.sheet1TilesLoaded = (() => {
      try { const c = m.style.sourceCaches['sheet-1']; return c ? { loaded: c.loaded(), tiles: Object.keys(c._tiles ?? {}).length, renderable: c.getRenderableIds().length } : null; } catch (e) { return String(e?.message ?? e); }
    })();
    out.groundTilesLoaded = (() => {
      try { const c = m.style.sourceCaches['ground']; return c ? { loaded: c.loaded(), tiles: Object.keys(c._tiles ?? {}).length, renderable: c.getRenderableIds().length } : null; } catch (e) { return String(e?.message ?? e); }
    })();
    const byLayer = {};
    for (const f of m.queryRenderedFeatures()) byLayer[f.layer.id] = (byLayer[f.layer.id] ?? 0) + 1;
    out.topLayers = Object.entries(byLayer).sort((a, b) => b[1] - a[1]).slice(0, 12);
    out.routeCounts = Object.fromEntries(['route-1', 'rail-1', 'bus-1', 'bus-spine-1', 'rail-rim-1'].map((id) => [id, m.getLayer(id) ? m.queryRenderedFeatures({ layers: [id] }).length : 'missing']));
    // Fetch the first 16 bytes of every archive the page knows about: a bad one shows a
    // wrong magic, a status other than 200/206, or a content-type that is not the archive.
    let archives = [];
    try { archives = (await (await fetch('/tiles/archives.json')).json()).archives.map((a) => a.file); } catch { archives = []; }
    out.archiveProbe = Object.fromEntries(await Promise.all(archives.map(async (file) => {
      try {
        const res = await fetch('/tiles/' + file, { headers: { range: 'bytes=0-15' } });
        const b = new Uint8Array(await res.arrayBuffer());
        return [file, `${res.status} ${res.headers.get('content-type')} ${b.length}b ${String.fromCharCode(...b.slice(0, 8))}`];
      } catch (e) { return [file, 'err ' + String(e?.message ?? e)]; }
    })));
    try { out.bigQuery = m.queryRenderedFeatures({ layers: transitIds }).length; } catch (e) { out.bigQueryError = String(e?.message ?? e); }
    return out;
  }, TRANSIT_LAYER_PREFIXES).catch((e) => ({ evalError: String(e?.message ?? e) }));
}

async function waitTransit(page, label, diag = {}) {
  let n = await transitCount(page);
  for (let waited = 0; n === 0 && waited < 30_000; waited += 1_000) {
    await page.waitForTimeout(1_000);
    n = await transitCount(page);
  }
  if (n === 0) {
    const d = await pageDiagnostics(page);
    console.error(`transit diagnostics (${label}): ${JSON.stringify({
      ...d,
      pageErrors: (diag.errors ?? []).slice(0, 6),
      consoleErrors: (diag.consoleErrors ?? []).slice(0, 8),
      failedRequests: (diag.failedRequests ?? []).slice(0, 8),
      tileResponses: diag.tileResponses ?? {},
    })}`);
  }
  return assertTransitDrawn(n);
}

// ---- real-pixel measurement --------------------------------------------------
const median = (nums) => {
  const s = [...nums].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const medianRgb = (rgbs) => [0, 1, 2].map((c) => median(rgbs.map((v) => v[c])));
const hexToRgb = (hex) => rgbOf(hex);

function pixelReader(img) {
  return (x, y) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= img.w || yi >= img.h) return null;
    const i = (yi * img.w + xi) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };
}

/**
 * Edge contrast on the rendered pixels: along 32 rays from the badge's rendered centre, find the
 * ground outside the badge, find the rim band just inside it (pixels matching the expected rim
 * colour), and compare those two sets of real pixels.
 */
export function measurePoint(img, cssX, cssY, groundHex, rimHex, dpr, imgBefore = null) {
  const get = pixelReader(img);
  const getB = imgBefore ? pixelReader(imgBefore) : null;
  const cx = cssX * dpr, cy = cssY * dpr;
  const g = hexToRgb(groundHex), r = hexToRgb(rimHex);
  const near = (c, t, tol) => c && maxDiff(c, t) <= tol;
  const base = { cx: cssX, cy: cssY, groundHex, rimHex, nominalContrast: +contrastRatio(r, g).toFixed(2) };

  // The old non-cased rim was the ground colour itself: a 1:1 edge by construction, but confirm
  // the pixels around the badge really are that ground.
  if (maxDiff(r, g) <= 2) {
    let hits = 0, total = 0;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI;
      for (const rad of [16, 20, 24, 28]) {
        const c = get(cx + Math.cos(a) * rad * dpr, cy + Math.sin(a) * rad * dpr);
        total++;
        if (near(c, g, 20)) hits++;
      }
    }
    return { ...base, equalsGround: true, contrast: 1, minContrast: 1, maxContrast: 1, anglesMatched: 0, groundPixelsMatch: +(hits / total).toFixed(2), rimRgb: groundHex, groundRgb: groundHex };
  }
  if (!getB) return { ...base, error: 'no before image for a paired measurement', contrast: null };

  // The rim as drawn. The halo is antialiased (about a pixel at each edge) and the chip is
  // translucent, so no pixel is the pure rim colour. Isolate it instead: everything but the
  // rim is identical between the before and after captures, so in each ray the rim pixel is
  // where the two images differ most. Measure that pixel's contrast against the ground just
  // outside the badge. The shape is a rounded square, so the edge distance varies by angle;
  // each ray finds its own ground edge.
  const maxR = 34; // CSS px
  const angles = 32;
  const rims = [], grounds = [], contrasts = [];
  let edges = 0;
  for (let k = 0; k < angles; k++) {
    const a = (k / angles) * 2 * Math.PI;
    const cos = Math.cos(a), sin = Math.sin(a);
    let edge = null;
    for (let rr = 2; rr < maxR; rr += 0.5) {
      const c1 = get(cx + cos * rr * dpr, cy + sin * rr * dpr);
      const c2 = get(cx + cos * (rr + 0.5) * dpr, cy + sin * (rr + 0.5) * dpr);
      const c3 = get(cx + cos * (rr + 1) * dpr, cy + sin * (rr + 1) * dpr);
      if (near(c1, g, 22) && near(c2, g, 22) && near(c3, g, 22)) { edge = rr; break; }
    }
    if (edge === null) continue;
    edges++;
    let best = null, bestD = -1;
    for (let rr = edge - 0.25; rr >= Math.max(1, edge - 2.75); rr -= 0.25) {
      const ca = get(cx + cos * rr * dpr, cy + sin * rr * dpr);
      const cb = getB(cx + cos * rr * dpr, cy + sin * rr * dpr);
      if (!ca || !cb) continue;
      const d = maxDiff(ca, cb);
      if (d > bestD) { bestD = d; best = ca; }
    }
    if (!best || bestD < 6) continue; // no rim here: the phases are the same
    const gc = get(cx + cos * (edge + 1.5) * dpr, cy + sin * (edge + 1.5) * dpr)
      ?? get(cx + cos * (edge + 2.5) * dpr, cy + sin * (edge + 2.5) * dpr);
    rims.push(best);
    grounds.push(near(gc, g, 26) ? gc : g);
    contrasts.push(contrastRatio(best, grounds[grounds.length - 1]));
  }
  if (!contrasts.length) return { ...base, error: 'no rim pixel changed between the phases', anglesMatched: 0, edges, contrast: null };
  const rimMed = medianRgb(rims), groundMed = medianRgb(grounds);
  return {
    ...base,
    equalsGround: false,
    method: 'before-after-difference',
    contrast: +contrastRatio(rimMed, groundMed).toFixed(2),
    minContrast: +Math.min(...contrasts).toFixed(2),
    maxContrast: +Math.max(...contrasts).toFixed(2),
    anglesMatched: contrasts.length,
    anglesAtLeast3: contrasts.filter((x) => x >= 3).length,
    anglesTotal: angles,
    edges,
    rimRgb: hexOf(rimMed),
    groundRgb: hexOf(groundMed),
  };
}

export async function decodePng(file) {
  const img = await loadImage(file);
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, img.width, img.height);
  return { w: img.width, h: img.height, data };
}

async function writeCrop(srcFile, outFile, boxCss, dpr, scale = 3) {
  const img = await loadImage(srcFile);
  const x0 = Math.max(0, Math.round((boxCss.x0 - boxCss.pad) * dpr));
  const y0 = Math.max(0, Math.round((boxCss.y0 - boxCss.pad) * dpr));
  const x1 = Math.min(img.width, Math.round((boxCss.x1 + boxCss.pad) * dpr));
  const y1 = Math.min(img.height, Math.round((boxCss.y1 + boxCss.pad) * dpr));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const canvas = createCanvas(w * scale, h * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x0, y0, w, h, 0, 0, w * scale, h * scale);
  await writeFile(outFile, canvas.toBuffer('image/png'));
  return { file: path.basename(outFile), width: w * scale, height: h * scale, scale };
}

// ---- capture -----------------------------------------------------------------
async function runTheme(browser, theme, targets) {
  const c = PALETTES[theme];
  const ctx = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: DPR, isMobile: true, hasTouch: true,
    browserName: 'chromium', colorScheme: theme, serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const errors = [];
  const consoleErrors = [];
  const failedRequests = [];
  const tileResponses = {};
  page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${m.type()}: ${m.text()}`.slice(0, 300)); });
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ''}`.slice(0, 300)));
  page.on('response', (res) => {
    const u = res.url();
    if (!u.includes('/tiles/')) return;
    const range = res.request().headers().range;
    const k = `${res.status()} range=${range ? (range.startsWith('bytes=0-') ? 'from0' : 'mid') : 'none'} content-range=${res.headers()['content-range'] ? 'yes' : 'no'} len=${res.headers()['content-length'] ?? ''} ${u.split('/').pop()}`;
    tileResponses[k] = (tileResponses[k] ?? 0) + 1;
  });
  // Matches the other local captures: no Live relay on this server, and no worker cache in front of tiles.
  await page.addInitScript(() => {
    try { localStorage.setItem('live', 'off'); } catch {}
    window.__errs = [];
    const ce = console.error;
    console.error = (...a) => {
      try {
        window.__errs.push(a.map((x) => {
          if (x instanceof Error) return `${x.name}: ${x.message} ${String(x.stack || '').split('\n')[0]}`.slice(0, 400);
          if (typeof x === 'string') return x.slice(0, 400);
          try { return JSON.stringify(x).slice(0, 300); } catch { return String(x).slice(0, 300); }
        }).join(' ').slice(0, 500));
      } catch {}
      ce.apply(console, a);
    };
    window.addEventListener('unhandledrejection', (e) => window.__errs.push('unhandledrejection: ' + String(e.reason?.message ?? e.reason).slice(0, 300)));
  });
  await stubAnalytics(page);
  const t0 = Date.now();
  await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000, polling: 100 }).catch(() => {});
  await waitSheetsAll(page);
  await waitDrawingLayers(page);
  await settled(page);
  const diag = { errors, consoleErrors, failedRequests, tileResponses };
  const openingTransit = await waitTransit(page, `${theme} opening`, diag);

  const records = [];
  for (const target of targets.filter((t) => t.themes.includes(theme))) {
    await page.evaluate(({ center, zoom }) => { window.sheetsMap.jumpTo({ center, zoom }); }, target);
    await waitSheetsAll(page);
    await page.waitForTimeout(250);
    await settled(page);
    const layerIds = {
      letters: [`letter-${SHEET_ID}`, `letter-chip-${SHEET_ID}`, `letter-disc-${SHEET_ID}`, `letter-square-${SHEET_ID}`],
      hall: [`hall-${SHEET_ID}`],
      water: ['water'],
    };
    const pointQuery = ({ pts, layerIds }) => {
      const m = window.sheetsMap;
      const have = (ids) => ids.filter((id) => m.getLayer(id));
      const letterLayers = have(layerIds.letters), hallLayers = have(layerIds.hall), waterLayers = have(layerIds.water);
      return pts.map((p) => {
        const s = m.project(p.coord);
        const x = s.x + (p.px?.[0] ?? 0), y = s.y + (p.px?.[1] ?? 0);
        const water = waterLayers.length ? m.queryRenderedFeatures([x, y], { layers: waterLayers }).length : 0;
        const hall = hallLayers.length ? m.queryRenderedFeatures([x, y], { layers: hallLayers }).length : 0;
        const hits = letterLayers.length
          ? m.queryRenderedFeatures([x, y], { layers: letterLayers }).map((f) => f.properties?.route).filter(Boolean)
          : [];
        const z = m.getZoom();
        return { route: p.route, color: p.color, coord: p.coord, px: p.px, sx: x, sy: y, water, hall, hits, zoom: z };
      });
    };
    // Poll until the badges are returned at their computed points (new view's tiles and drawing drawn).
    let info = await page.evaluate(pointQuery, { pts: target.points, layerIds });
    for (let waited = 0; !info.every((p) => p.hits.includes(p.route)) && waited < 10_000; waited += 250) {
      await page.waitForTimeout(250);
      info = await page.evaluate(pointQuery, { pts: target.points, layerIds });
    }
    await settled(page);
    await page.waitForTimeout(500);
    const transit = await waitTransit(page, `${theme} ${target.id}`, diag);
    const file = `${PHASE}-${theme}-${target.id}.png`;
    await page.screenshot({ path: path.join(HERE, file) });
    const points = info.map((p, idx) => {
      const tp = target.points[idx];
      const casing = railInk(theme, p.color)?.casing ?? null;
      const groundRole = p.hall > 0 ? 'hall' : p.water > 0 ? 'water' : 'land';
      const groundHex = groundRole === 'hall' ? c.hall : groundRole === 'water' ? c.water : c.ground;
      const rimHex = casing ? casing : PHASE === 'after' ? (c.badgeRim ?? c.ground) : c.ground;
      return {
        route: p.route, color: p.color, coord: p.coord, px: p.px, screen: { x: +p.sx.toFixed(2), y: +p.sy.toFixed(2) },
        renderedLetter: p.hits.includes(p.route), letterHits: [...new Set(p.hits)],
        groundRole, groundHex, expectedGround: tp.ground,
        casing, measure: !casing, rimHex,
      };
    });
    for (const p of points) {
      if (!p.renderedLetter) console.warn(`warn ${file}: badge ${p.route} not returned at projected point ${p.screen.x},${p.screen.y} (hits ${p.letterHits.join('|') || 'none'})`);
      if (p.expectedGround && p.groundRole !== p.expectedGround) console.warn(`warn ${file}: ${p.route} classified ${p.expectedGround} offline but ${p.groundRole} in the page`);
    }
    records.push({ target: target.id, kind: target.kind, theme, file, transit, openingTransit, camera: { center: target.center, zoom: target.zoom }, points });
    console.log(`${file}: transit=${transit} ${target.points.map((q) => `${q.route}@${q.coord.map((n) => n.toFixed(4)).join(',')}`).join(' ')}`);
  }
  await ctx.close().catch(() => {});
  return { theme, url: `${BASE}/?theme=${theme}`, ms: Date.now() - t0, errors, records };
}

async function main() {
  await mkdir(HERE, { recursive: true });
  const { targets, placements, flaggedPlacements } = await chooseTargets();
  console.log(`targets (${PHASE}): ${targets.map((t) => `${t.id}[${t.kind}:${t.points.map((p) => p.route).join('+')}]`).join(' ')}`);
  console.log(`flagged routes placement in sheet-4: ${JSON.stringify(flaggedPlacements)}`);

  // MAC_GPU asks for ANGLE Metal, meant for the physical Mac; GitHub's macOS runner is a
  // VM without Metal, where that leaves WebGL unavailable. Use Chromium's default there.
  const browser = await chromium.launch({ args: process.env.CI ? [] : chromiumArgs() });
  const themes = [];
  try {
    for (const theme of ['light', 'dark']) themes.push(await runTheme(browser, theme, targets));
  } finally {
    await browser.close().catch(() => {});
  }

  // Real-pixel measurement over every captured PNG and each badge point.
  const measured = [];
  const beforeImages = new Map();
  for (const th of themes) {
    for (const rec of th.records) {
      const img = await decodePng(path.join(HERE, rec.file));
      const points = [];
      for (const p of rec.points) {
        if (!p.measure) continue;
        const beforeFile = path.join(HERE, `before-${rec.theme}-${rec.target}.png`);
        if (!beforeImages.has(beforeFile)) beforeImages.set(beforeFile, PHASE === 'after' && existsSync(beforeFile) ? await decodePng(beforeFile) : null);
        const m = measurePoint(img, p.screen.x, p.screen.y, p.groundHex, p.rimHex, DPR, beforeImages.get(beforeFile));
        points.push({ route: p.route, groundRole: p.groundRole, ...m });
      }
      const pts = rec.points.filter((p) => p.measure);
      const xs = pts.map((p) => p.screen.x), ys = pts.map((p) => p.screen.y);
      const crop = await writeCrop(path.join(HERE, rec.file), path.join(HERE, `${PHASE}-${rec.theme}-${rec.target}-crop.png`), {
        x0: Math.min(...xs) - 18, x1: Math.max(...xs) + 18, y0: Math.min(...ys) - 18, y1: Math.max(...ys) + 18, pad: 0,
      }, DPR, 3);
      measured.push({ ...rec, png: { width: img.w, height: img.h }, crop, measurements: points });
      for (const m of points) console.log(`  ${rec.file} ${m.route} ${m.groundRole}: ${m.contrast}:1 (${m.rimRgb} on ${m.groundRgb}, ${m.anglesMatched ?? 0}/32 rays${m.error ? ', ' + m.error : ''})`);
    }
  }

  // merge both phases into results.json
  let prev = {};
  try { prev = JSON.parse(await readFile(path.join(HERE, 'results.json'), 'utf8')); } catch {}
  const out = {
    ...prev,
    [PHASE]: {
      phase: PHASE, base: BASE, capturedAt: new Date().toISOString(), viewport: VIEWPORT, dpr: DPR, zoom: ZOOM,
      palette: Object.fromEntries(['light', 'dark'].map((t) => [t, { ground: PALETTES[t].ground, water: PALETTES[t].water, hall: PALETTES[t].hall, badgeRim: PALETTES[t].badgeRim ?? null }])),
      placements, flaggedPlacements,
      targets: targets.map((t) => ({ id: t.id, kind: t.kind, themes: t.themes, center: t.center, zoom: t.zoom, points: t.points.map((p) => ({ route: p.route, color: p.color, coord: p.coord, px: p.px, ground: p.ground })) })),
      themes: measured.map((rec) => ({ theme: rec.theme, target: rec.target, kind: rec.kind, file: rec.file, transit: rec.transit, openingTransit: rec.openingTransit, camera: rec.camera, png: rec.png, crop: rec.crop, measurements: rec.measurements })),
    },
  };
  await writeFile(path.join(HERE, 'results.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`wrote ${path.join(HERE, 'results.json')} (${PHASE})`);
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) main().catch((e) => { console.error(e); process.exitCode = 1; });
