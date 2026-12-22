// Which views to capture. Pure: the page's zoom bands come in as data (window.sheetsZooms),
// pins come from pins.json; nothing about RTD's network is written here.

export const VIEWPORTS = {
  phone: { w: 402, h: 874, dpr: 3 },
  // The issue profile (#1137, #1152): a 390 x 844 phone, the size a name under a control is judged at.
  'phone-390': { w: 390, h: 844, dpr: 3 },
  // Safari with its bars showing: the page on the reviewer's phone was 402 x 654 css px.
  'phone-bars': { w: 402, h: 654, dpr: 3 },
};

/** Bands [lo, hi) from { zooms, ids }; the last runs to `maxZoom`. */
export function bands({ zooms, ids }, maxZoom) {
  return zooms.map((lo, i) => ({ id: ids[i], lo, hi: i + 1 < zooms.length ? zooms[i + 1] : maxZoom }));
}

const round = (v) => Math.round(v * 1000) / 1000;

/** Bottom, middle and top (hi - 0.05) zoom of each band. */
export function bandZooms(bs) {
  return bs.map((b) => ({ id: b.id, bottom: round(b.lo), middle: round((b.lo + b.hi) / 2), top: round(b.hi - 0.05) }));
}

/** Which band a zoom falls in (the drawing the page should be showing), or null below the first. */
export function bandAt(bs, zoom) {
  let found = null;
  for (const b of bs) if (zoom >= b.lo - 1e-9) found = b;
  return found;
}

/**
 * Is the drawing a zoom shows fully settled there? At a drawing edge the page crossfades the
 * lettering of the two drawings (#331, style.js LETTER_FADE): a copy fades in over
 * [own - fade, own + fade] when a coarser drawing is below it, and out over
 * [next - fade, next + fade] when a finer one exists. Inside either window a picture holds a
 * blend of two drawings, so it is not a sample of the map a rider settles on. `drawings` is the
 * drawing zoom list, lowest first (style.js DRAWINGS).
 */
export function settledAt(zoom, drawings, fade) {
  const i = drawings.findLastIndex((d) => d <= zoom + 1e-9);
  if (i < 0) return true;
  const d = drawings[i], prev = drawings[i - 1], next = drawings[i + 1];
  return (!prev || zoom >= d + fade - 1e-9) && (!next || zoom <= next - fade + 1e-9);
}

const viewKey = (v) => [v.theme, v.viewport, v.camera.zoom, v.camera.lat, v.camera.lon].join('|');

/** A pin's view as a grid view. */
export function pinView(pin) {
  const { zoom, lat, lon, theme = 'dark', viewport = 'phone' } = pin.view;
  return { id: `pin-${pin.id}`, set: 'pins', why: `${pin.kind}: ${pin.target ?? pin.note ?? ''}`.slice(0, 160), pins: [pin.id], theme, viewport, camera: { zoom, lat, lon } };
}

/** The `pins` set: one view per distinct camera; pins that share a camera share the view. */
export function pinsSet(pins, { theme, viewport, shots = [] } = {}) {
  const byKey = new Map();
  // The phone screenshots' own cameras, as views `shot-N` (the phone's page size unless a viewport is forced).
  for (const s of shots) {
    if (theme && (s.view.theme ?? 'dark') !== theme) continue;
    byKey.set(`shot|${s.id}`, { id: s.id, set: 'pins', why: `phone screenshot: ${s.saw ?? ''}`.slice(0, 160), pins: pins.filter((p) => p.shot === s.id).map((p) => p.id), shot: true, theme: s.view.theme ?? 'dark', viewport: viewport ?? s.view.viewport ?? 'phone-bars', camera: { zoom: s.view.zoom, lat: s.view.lat, lon: s.view.lon } });
  }
  for (const pin of pins) {
    if (!pin.view) continue;
    // A pin that compares neighbouring zooms (`pair`) owns both cameras, so its pair is captured even
    // when no other pin sits there: the lower view is `pin-<id>-pair`, the pin's own view stays the closer one.
    const list = [pinView(pin)];
    if (pin.pair) list.push(pinView({ ...pin, id: `${pin.id}-pair`, view: { ...pin.view, zoom: pin.pair.zoom } }));
    for (const v of list) {
      if (theme) v.theme = theme;
      if (viewport) v.viewport = viewport;
      const key = viewKey(v);
      const have = byKey.get(key);
      if (have) { have.pins.push(v.pins[0]); have.why += `; ${v.why}`; } else byKey.set(key, v);
    }
  }
  return [...byKey.values()];
}


// ---------------------------------------------------------------------------------------------
// Stage 2: the other sets. Nothing here names a place: content comes from the built sheets
// (sheet-<id>.geojson), names from stations.geojson and directory.json, zooms from the page.

export const BUDGET = 350;          // views per theme in `grid` (the brief's budget)
export const OVERLAP = 0.2;         // neighbours overlap by a fifth of the screen
export const PICKS = { stations: 40, routes: 20 };
export const SMOKE_BUSY = 4;        // busiest places added to the one-view-per-drawing smoke set
// Kinds in a sheet that are network content (rail, bus lines, station marks); labels and stops are not.
const CONTENT = new Set(['rail', 'bus', 'bus-pair', 'bus-street', 'station']);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashSeed(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
/** The default seed: the ISO week of `date`, so coverage accumulates week by week. */
export function weekSeed(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y0 = Date.UTC(d.getUTCFullYear(), 0, 1);
  return `${d.getUTCFullYear()}-W${String(Math.ceil(((d - y0) / 86400000 + 1) / 7)).padStart(2, '0')}`;
}
export function shuffle(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const TILE = 512; // MapLibre's world size at zoom 0
export const toPx = (lon, lat, zoom) => {
  const s = TILE * 2 ** zoom, sin = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * s, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s];
};
export const fromPx = (x, y, zoom) => {
  const s = TILE * 2 ** zoom;
  return [(x / s) * 360 - 180, (360 / Math.PI) * Math.atan(Math.exp((0.5 - y / s) * 2 * Math.PI)) - 90];
};
const round6 = (v) => Math.round(v * 1e5) / 1e5;

/**
 * Points of a sheet's network content: every vertex and a point at least every `gap` metres along
 * each line, flagged when the feature is a station mark and when the point is the end of a line.
 * Returns [{lon, lat, station, end}].
 */
export function contentPoints(sheet, gap = 150) {
  const out = [];
  const mPerDeg = 111320;
  for (const f of sheet.features ?? []) {
    if (!CONTENT.has(f.properties?.kind)) continue;
    const g = f.geometry, station = f.properties.kind === 'station', rail = f.properties.kind === 'rail', terminal = station && !!f.properties.end;
    const lines = g.type === 'Point' ? [[g.coordinates]] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        // An end is a terminal station or a rail piece's end, not every bus segment's vertex.
        out.push({ lon: line[i][0], lat: line[i][1], station, end: terminal || (rail && (i === 0 || i === line.length - 1)) });
        if (i + 1 < line.length) {
          const dx = (line[i + 1][0] - line[i][0]) * Math.cos((line[i][1] * Math.PI) / 180) * mPerDeg, dy = (line[i + 1][1] - line[i][1]) * mPerDeg;
          const n = Math.floor(Math.hypot(dx, dy) / gap);
          for (let k = 1; k <= n; k++) { const t = k / (n + 1); out.push({ lon: line[i][0] + t * (line[i + 1][0] - line[i][0]), lat: line[i][1] + t * (line[i + 1][1] - line[i][1]), station: false, end: false }); }
        }
      }
    }
  }
  return out;
}

/** The lattice cell of a point at one zoom: { i, j, lat, lon } with the cell's centre. */
export function cellAt(lon, lat, zoom, vp = VIEWPORTS['phone-bars']) {
  const sx = vp.w * (1 - OVERLAP), sy = vp.h * (1 - OVERLAP);
  const [x, y] = toPx(lon, lat, zoom);
  const i = Math.floor(x / sx), j = Math.floor(y / sy);
  const [clon, clat] = fromPx((i + 0.5) * sx, (j + 0.5) * sy, zoom);
  return { i, j, lat: round6(clat), lon: round6(clon) };
}

/**
 * The views that tile a drawing's content at one zoom: a lattice whose step is (1 - OVERLAP) of the
 * screen, so neighbours overlap by a fifth; a cell is kept when content falls in it. `station` marks
 * cells that hold a station mark.
 */
export function tiles(points, zoom, vp) {
  const sx = vp.w * (1 - OVERLAP), sy = vp.h * (1 - OVERLAP);
  const cells = new Map();
  for (const p of points) {
    const [x, y] = toPx(p.lon, p.lat, zoom);
    const i = Math.floor(x / sx), j = Math.floor(y / sy), k = `${i},${j}`;
    const c = cells.get(k) ?? { i, j, station: false, end: false, n: 0 };
    c.n++; c.station ||= p.station; c.end ||= p.end;
    cells.set(k, c);
  }
  return [...cells.values()].map((c) => {
    const [lon, lat] = fromPx((c.i + 0.5) * sx, (c.j + 0.5) * sy, zoom);
    return { i: c.i, j: c.j, lat: round6(lat), lon: round6(lon), station: c.station, end: c.end, n: c.n };
  });
}

/** Spread `budget` over groups, smallest first (water filling), so no group takes more than its share of what is left. */
export function allocate(sizes, budget) {
  const out = new Array(sizes.length).fill(0);
  let left = Math.min(budget, sizes.reduce((a, b) => a + b, 0));
  let active = sizes.map((s, i) => i).filter((i) => sizes[i] > 0);
  while (left > 0 && active.length) {
    const share = Math.max(1, Math.floor(left / active.length));
    let gave = 0;
    const next = [];
    for (const i of active) {
      const take = Math.min(sizes[i] - out[i], share, left - gave);
      if (take > 0) { out[i] += take; gave += take; }
      if (out[i] < sizes[i]) next.push(i);
    }
    if (!gave) break;
    left -= gave;
    active = next;
  }
  return out;
}

const zoomName = ['bottom', 'middle', 'top'];

/**
 * The `grid` set for one theme/viewport. `sheets` is { [drawingId]: geojson }, `zooms` the page's bands.
 * Allocation is by stated priority: every pin as its own view, then the pre-check's worst cells
 * promoted inside each drawing/zoom group, then cells holding a station or a terminal/rail end, then
 * a seeded sample of the rest. Returns { views, coverage, priority, seed, budget }; coverage says per
 * drawing how many content cells there were, how many views were kept and how the kept views split
 * by tier.
 */
export function gridSet({ sheets, zooms, viewport = 'phone-bars', theme = 'dark', seed = weekSeed(), budget = BUDGET, pins = [], precheck = [] }) {
  const vp = VIEWPORTS[viewport];
  const rand = mulberry32(hashSeed(seed));
  const bs = bands(zooms, zooms.max), groups = [];
  for (const [idx, b] of bandZooms(bs).entries()) {
    const sheet = sheets[bs[idx].id];
    if (!sheet) continue;
    const pts = contentPoints(sheet);
    if (!pts.length) continue;
    for (const [zi, name] of zoomName.entries()) {
      const zoom = [b.bottom, b.middle, b.top][zi];
      const cells = tiles(pts, zoom, vp);
      groups.push({ drawing: b.id, zoom, name, cells });
    }
  }
  // Priority 1: every pin, one view per camera (pins are few and each is a known fault).
  const extra = [], seenCam = new Set();
  for (const pin of pins) {
    if (!pin.view) continue;
    const c = pin.view, k = `${c.zoom}|${c.lat}|${c.lon}`;
    if (seenCam.has(k)) continue;
    seenCam.add(k);
    extra.push({ id: `pin-${pin.id}`, set: 'grid', why: `pin ${pin.id}: ${pin.kind ?? ''} ${pin.target ?? pin.note ?? ''}`.slice(0, 160), pins: [pin.id], theme, viewport, camera: { zoom: c.zoom, lat: c.lat, lon: c.lon } });
  }
  const usedExtra = extra.slice(0, budget), views = [...usedExtra];
  // Priority 2: pre-check candidates, promoted in their drawing's group whose zoom is nearest. There
  // are thousands of them, so only the worst PRECHECK_PER_GROUP of a group are promoted; they are
  // cells of the ordinary grid views, not extra views.
  const PRECHECK_PER_GROUP = 3, promote = new Map(), preCount = new Map();
  const nearestGroup = (drawing, zoom) => {
    const list = groups.map((g, gi) => ({ g, gi })).filter(({ g }) => g.drawing === drawing);
    return list.length ? list.reduce((a, b) => (Math.abs(b.g.zoom - zoom) < Math.abs(a.g.zoom - zoom) ? b : a)) : null;
  };
  const pinGroups = usedExtra.map((v) => ({ v, at: nearestGroup(v.drawing, v.camera.zoom) })).filter((x) => x.at);
  for (const { v, at } of pinGroups) {
    const c = cellAt(v.camera.lon, v.camera.lat, at.g.zoom, vp);
    (promote.get(at.gi) ?? promote.set(at.gi, new Map()).get(at.gi)).set(`${c.i},${c.j}`, { tier: 'pin', hits: Infinity });
  }
  for (const c of [...precheck].sort((a, b) => (b.hits ?? 0) - (a.hits ?? 0))) {
    const at = nearestGroup(c.drawing, c.zoom);
    if (!at || (preCount.get(at.gi) ?? 0) >= PRECHECK_PER_GROUP) continue;
    const cell = cellAt(c.lon, c.lat, at.g.zoom, vp), m = promote.get(at.gi) ?? promote.set(at.gi, new Map()).get(at.gi), key = `${cell.i},${cell.j}`;
    if (m.has(key)) continue;
    m.set(key, { tier: 'precheck', hits: c.hits ?? 0 });
    preCount.set(at.gi, (preCount.get(at.gi) ?? 0) + 1);
  }
  const kept = allocate(groups.map((g) => g.cells.length), Math.max(0, budget - usedExtra.length));
  const coverage = {};
  const priority = { pins: usedExtra.length, precheck: 0, stationEnd: 0, seeded: 0 };
  groups.forEach((g, gi) => {
    const ko = (c) => `${c.i},${c.j}`, pm = promote.get(gi) ?? new Map(), slots = kept[gi];
    const pr = g.cells.filter((c) => pm.has(ko(c))).sort((a, b) => (pm.get(ko(b)).tier === 'pin' ? 1 : 0) - (pm.get(ko(a)).tier === 'pin' ? 1 : 0) || pm.get(ko(b)).hits - pm.get(ko(a)).hits || ko(a).localeCompare(ko(b))).slice(0, slots);
    const st = shuffle(g.cells.filter((c) => !pm.has(ko(c)) && (c.station || c.end)), rand);
    const rest = shuffle(g.cells.filter((c) => !pm.has(ko(c)) && !(c.station || c.end)), rand);
    const after = Math.max(0, slots - pr.length);
    // Stations and ends come next, but the seeded remainder keeps half of what they do not take:
    // without that reserve every view is a station and a rotating seed accumulates nothing.
    const stTake = Math.min(st.length, Math.max(0, after - Math.min(rest.length, Math.floor(after / 2))));
    const chosen = [...pr, ...st.slice(0, stTake), ...rest.slice(0, after - stTake)];
    for (const c of pr) if (pm.get(ko(c)).tier === 'precheck') priority.precheck++;
    priority.stationEnd += stTake;
    priority.seeded += chosen.length - pr.length - stTake;
    for (const c of chosen) {
      const tier = pm.has(ko(c)) ? 'priority' : c.station || c.end ? 'station-end' : 'seeded';
      views.push({ ...mkView('grid', `grid-d${g.drawing}-${g.name}-${c.lat}_${c.lon}`, `drawing ${g.drawing} ${g.name}${c.station ? ', holds a station' : c.end ? ', holds a line end' : ''}${tier === 'priority' ? ', pre-check or pin' : ''}`, theme, viewport, g.zoom, c.lat, c.lon, g.drawing), tier });
    }
    const cov = (coverage[g.drawing] ??= { drawing: g.drawing, cells: 0, views: 0, stationCells: 0, stationViews: 0, endCells: 0, endViews: 0, zooms: {} });
    cov.cells += g.cells.length; cov.views += chosen.length; cov.stationCells += st.length; cov.stationViews += chosen.filter((c) => c.station).length;
    cov.endCells += g.cells.filter((c) => c.end).length; cov.endViews += chosen.filter((c) => c.end).length;
    cov.zooms[g.name] = { zoom: g.zoom, cells: g.cells.length, views: chosen.length, share: round(chosen.length / g.cells.length), stationCells: st.length, stationViews: chosen.filter((c) => c.station).length };
  });
  for (const c of Object.values(coverage)) c.share = round(c.views / c.cells);
  return { views: views.map(({ tier, ...v }) => v), coverage, priority, seed, budget };
}

function mkView(set, id, why, theme, viewport, zoom, lat, lon, drawing) {
  return { id, set, why, theme, viewport, drawing, camera: { zoom, lat, lon } };
}

/** `around`: one place, every band's three zooms. */
export function aroundSet({ zooms, place, theme = 'dark', viewport = 'phone-bars' }) {
  const out = [];
  for (const b of bandZooms(bands(zooms, zooms.max))) for (const [zi, name] of zoomName.entries()) {
    const zoom = [b.bottom, b.middle, b.top][zi];
    out.push(mkView('around', `around-d${b.id}-${name}`, `${place.name ?? 'place'}: drawing ${b.id} ${name}`, theme, viewport, zoom, place.lat, place.lon, b.id));
  }
  return out;
}

/** `smoke`: each drawing once at its middle zoom at the hub, then the busiest places (most content in one screen) at the top zoom of the first few drawings. */
export function smokeSet({ sheets, zooms, hub, theme = 'dark', viewport = 'phone-bars', busy = SMOKE_BUSY }) {
  const vp = VIEWPORTS[viewport], bs = bands(zooms, zooms.max), bz = bandZooms(bs), out = [];
  for (const b of bz) out.push(mkView('smoke', `smoke-d${b.id}-hub`, `drawing ${b.id} middle, at the hub`, theme, viewport, b.middle, hub[1], hub[0], b.id));
  // The busiest tile at the top of the drawings that have most content per screen: the ones where names crowd.
  const crowd = [];
  for (const [idx, b] of bz.entries()) {
    const sheet = sheets[bs[idx].id];
    if (!sheet) continue;
    const t = tiles(contentPoints(sheet), b.top, vp).sort((a, c) => c.n - a.n)[0];
    if (t) crowd.push({ b, t });
  }
  // Prefer the drawings in the middle of the range (3 to 5 of 8): small drawings are all hub, the large ones all streets.
  crowd.sort((a, c) => c.t.n - a.t.n);
  for (const { b, t } of crowd.slice(0, busy)) out.push(mkView('smoke', `smoke-d${b.id}-busy`, `drawing ${b.id} top, the busiest screen`, theme, viewport, b.top, t.lat, t.lon, b.id));
  return out;
}

/** The sweep over drawing 0's band for the notes: each name of a pin, zoom lo to hi in steps. */
export function sweepSet({ zooms, stations, names, theme = 'dark', viewport = 'phone', step = 0.25, drawing = 0 }) {
  const bs = bands(zooms, zooms.max), b = bs.find((x) => x.id === drawing) ?? bs[0], out = [];
  const flat = (s) => String(s).replace(/\s+/g, '');
  const zs = []; for (let z = b.lo; z < b.hi - 0.01; z += step) zs.push(Math.round(z * 100) / 100);
  zs.push(Math.round((b.hi - 0.01) * 100) / 100);
  for (const name of names) {
    const st = stations.find((s) => flat(s.properties.label ?? s.properties.name) === flat(name) || flat(s.properties.name) === flat(name));
    if (!st) continue;
    const [lon, lat] = st.geometry.coordinates;
    for (const z of zs) out.push({ ...mkView('sweep', `sweep-${flat(name).slice(0, 14)}-${z}`, `sweep ${name} at ${z}`, theme, viewport, z, round6(lat), round6(lon), b.id), sweepName: name });
  }
  return out;
}

/** `picks`: what the page chooses. Each view is a search the page answers itself; its camera is read after. */
export function picksSet({ stations, routes, seed = weekSeed(), theme = 'dark', viewport = 'phone-bars', counts = PICKS }) {
  const rand = mulberry32(hashSeed(`picks|${seed}`));
  const st = shuffle(stations.filter((s) => s.properties?.name), rand).slice(0, counts.stations);
  const rt = shuffle(routes.filter((r) => r.route), rand).slice(0, counts.routes);
  const mk = (kind, query, label, i) => ({ id: `pick-${kind}-${i}`, set: 'picks', why: `search for ${kind} ${label}`, theme, viewport, camera: null, pick: { kind, query, label } });
  return [...st.map((s, i) => mk('station', s.properties.name, s.properties.name, i)), ...rt.map((r, i) => mk('route', String(r.route), `${r.route} ${r.name ?? ''}`.trim(), i))];
}

/** The same views in the other theme too (each run folder is per theme, so ids can repeat). */
export const bothThemes = (views) => ['dark', 'light'].flatMap((theme) => views.map((v) => ({ ...v, theme })));

/** The views of a named set. `data` is what run.mjs reads from the build and the page: { zooms, sheets, stations, routes, hub, place }. */
export function viewsFor(set, { pins = [], shots = [], data = {}, theme, viewport, seed, budget } = {}) {
  const themes = !theme || theme === 'both' ? ['dark', 'light'] : [theme];
  if (set === 'pins') return (theme === 'both' ? ['dark', 'light'] : [theme]).flatMap((t) => pinsSet(pins, { viewport, theme: t, shots }));
  const vp = viewport ?? 'phone-bars';
  const per = (make) => themes.flatMap((t) => make(t));
  if (set === 'grid') return per((t) => gridSet({ ...data, pins, theme: t, viewport: vp, seed, budget }).views);
  if (set === 'smoke') return per((t) => smokeSet({ ...data, theme: t, viewport: vp }));
  if (set === 'around') return per((t) => aroundSet({ zooms: data.zooms, place: data.place, theme: t, viewport: vp }));
  if (set === 'picks') return per((t) => picksSet({ ...data, theme: t, viewport: vp, seed }));
  if (set === 'sweep') return sweepSet({ ...data, theme: theme && theme !== 'both' ? theme : 'dark', viewport: viewport ?? 'phone' });
  throw new Error(`set "${set}" is unknown (pins, smoke, grid, around, picks, sweep)`);
}
