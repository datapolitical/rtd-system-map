// The no-browser families, each as one function that reads public/data (and the feed) and returns raw findings.
// They run one at a time, each in its own process (qa/screen/data-checks.mjs), so the run's peak memory is the
// largest family's. Nothing about the network is written here; each family reads it from the data.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { markPlant } from './data-score.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const FEED_CACHE = path.join(ROOT, 'qa/.scratch/screen/feed');

/** Run order. Plants are scored with the pins and are never counted as map faults. */
export const FAMILIES = ['truth', 'colour', 'shape', 'relations', 'steady'];
export const PLANT_FAMILY = 'plants';

async function loadTruthInputs() {
  const { buildFeed, loadFeedZip } = await import('./feed.mjs');
  const json = async (f) => JSON.parse(await readFile(path.join(DATA, f), 'utf8'));
  const sheets = {};
  for (const f of await readdir(DATA)) {
    const m = f.match(/^sheet-([\d.]+)\.geojson$/);
    if (m) sheets[m[1]] = (await json(f)).features;
  }
  const data = { meta: await json('meta.json'), stations: (await json('stations.geojson')).features, routes: (await json('routes.geojson')).features, sheets };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(new Date()).replaceAll('-', '');
  const zip = await loadFeedZip({ cacheDir: FEED_CACHE });
  const feed = buildFeed(zip.texts, { today });
  return { feed, data, today, published: { version: feed.info.version, sha256: zip.sha256, local: zip.local } };
}

async function truthFamily() {
  const { truth } = await import('../truth.mjs');
  const { feed, data, today, published } = await loadTruthInputs();
  return truth({ feed, data, today, published });
}

// --- truth plants (#592) ---------------------------------------------------
// One fault per truth rule (TR-01..TR-06), put into a copy of the shipped
// data the way a build mistake would: a station dropped or invented, a
// station flipped to unserved, two stations joined to each other's points,
// an end station swapped for a middle one, a line added or taken away, the
// feed record altered, a station missing from the finest drawing, bus routes
// stripped from it or invented in it. Candidates are derived from the data
// (the rail line with the most stations, its middle station, its finest
// drawing), never named. `apply(data, feed)` returns a copy sharing
// everything it did not change, or null when the data has no candidate.

const wordsOf = (v) => String(v ?? '').split(/[\s,|]+/).filter(Boolean);
const flatM = ([lon, lat], lat0) => [lon * 111320 * Math.cos((lat0 * Math.PI) / 180), lat * 110540];
const distM = (a, b) => {
  const [x1, y1] = flatM(a, a[1]), [x2, y2] = flatM(b, a[1]);
  return Math.hypot(x1 - x2, y1 - y2);
};
// Distance of a point from a polyline, and how far along it the nearest point is (as in truth.mjs).
function alongM(line, at, lat0) {
  const pts = line.map((p) => flatM(p, lat0)), q = flatM(at, lat0);
  let best = { d: Infinity, arc: 0 }, run = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1, len = Math.sqrt(len2);
    const t = Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / len2));
    const d = Math.hypot(q[0] - ax - t * dx, q[1] - ay - t * dy);
    if (d < best.d) best = { d, arc: run + t * len };
    run += len;
  }
  return best;
}
const railPieces = (data, route) => data.routes
  .filter((f) => f.properties?.mode === 'rail' && String(f.properties.route) === route && (f.properties.slot ?? 0) === 0)
  .flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates));
const servedStationsOf = (data, route) => data.stations.filter((f) => f.properties?.served && wordsOf(f.properties.lines).includes(route));

/** The rail line with the most served stations (ties by name), and its stations along the line. */
function plantLine(data) {
  const routes = [...new Set(data.routes.filter((f) => f.properties?.mode === 'rail').map((f) => String(f.properties.route)))].sort();
  let best = null;
  for (const route of routes) {
    const stations = servedStationsOf(data, route);
    if (!best || stations.length > best.stations.length) best = { route, stations };
  }
  if (!best || best.stations.length < 4) return null;
  const pieces = railPieces(data, best.route);
  const lat0 = best.stations[0].geometry.coordinates[1];
  const along = best.stations.map((f) => {
    let b = null;
    pieces.forEach((pc, i) => { const r = alongM(pc, f.geometry.coordinates, lat0); if (!b || r.d < b.d) b = { ...r, piece: i }; });
    return { f, ...b };
  }).filter((x) => x.d <= 150).sort((a, b) => a.piece - b.piece || a.arc - b.arc);
  return along.length >= 4 ? { route: best.route, along } : null;
}
const middleStation = (line) => line.along[Math.floor(line.along.length / 2)].f;
const finestSheet = (data) => Object.keys(data.sheets).sort((a, b) => data.sheets[b].length - data.sheets[a].length)[0];
const unusedCode = (data, base) => {
  const used = new Set([...data.routes.flatMap((f) => [f.properties?.route, ...wordsOf(f.properties?.gtfs)]), ...(data.meta?.rail ?? []).map((r) => r.route)].filter(Boolean).map(String));
  let code = base;
  while (used.has(code)) code += 'X';
  return code;
};
const cloneFeature = (f, properties = {}, coordinates = f.geometry.coordinates) => ({ ...f, properties: { ...f.properties, ...properties }, geometry: { ...f.geometry, coordinates } });
const feedIdNear = (feed, at) => {
  let best = null;
  for (const s of feed.stations.values()) for (const p of s.points ?? []) {
    const d = distM(at, p);
    if (!best || d < best.d) best = { id: s.id, d };
  }
  return best?.id ?? null;
};
const withMeta = (data, meta) => ({ ...data, meta });
const metaGtfs = (data, gtfs) => withMeta(data, { ...data.meta, sources: { ...data.meta?.sources, gtfs } });

export const TRUTH_PLANTS = [
  {
    id: 'truth-dropped-station', about: 'a served station taken off a line',
    apply: (data) => {
      const line = plantLine(data); if (!line) return null;
      const at = middleStation(line);
      return { ...data, stations: data.stations.filter((f) => f !== at) };
    },
  },
  {
    id: 'truth-extra-station', about: 'a station a line does not serve, given to the line',
    apply: (data) => {
      const line = plantLine(data); if (!line) return null;
      const at = middleStation(line);
      const numeric = data.stations.map((f) => Number(f.properties.id)).filter(Number.isFinite);
      const id = numeric.length ? Math.max(...numeric) + 99991 : 'planted-extra-station';
      const [lon, lat] = at.geometry.coordinates;
      const extra = cloneFeature(at, { id, name: 'Planted Extra Station', label: 'Planted Extra Station', lines: line.route, served: true }, [lon + 0.4, lat + 0.4]);
      return { ...data, stations: [...data.stations, extra] };
    },
  },
  {
    id: 'truth-unserved-flip', about: 'a served station flipped to unserved',
    apply: (data) => {
      const line = plantLine(data); if (!line) return null;
      const at = middleStation(line);
      return { ...data, stations: data.stations.map((f) => (f === at ? cloneFeature(f, { served: false }) : f)) };
    },
  },
  {
    id: 'truth-wrong-order', about: 'two neighbouring stations joined to each other\'s points',
    apply: (data, feed) => {
      const line = plantLine(data); if (!line) return null;
      // A neighbouring pair on one piece, near the middle of the line.
      let pair = null;
      for (let i = Math.floor(line.along.length / 2) - 1; i >= 0 && !pair; i--) {
        const a = line.along[i], b = line.along[i + 1];
        if (a && b && a.piece === b.piece) pair = [a.f, b.f];
      }
      if (!pair) return null;
      const [fa, fb] = pair;
      const ida = feedIdNear(feed, fa.geometry.coordinates), idb = feedIdNear(feed, fb.geometry.coordinates);
      if (ida == null || idb == null) return null;
      const swappedA = cloneFeature(fa, { id: ida }, fb.geometry.coordinates);
      const swappedB = cloneFeature(fb, { id: idb }, fa.geometry.coordinates);
      return { ...data, stations: data.stations.map((f) => (f === fa ? swappedA : f === fb ? swappedB : f)) };
    },
  },
  {
    id: 'truth-wrong-end', about: 'a line ended at a middle station instead of its end',
    apply: (data) => {
      const line = plantLine(data); if (!line) return null;
      const entry = (data.meta?.rail ?? []).find((r) => r.route === line.route);
      if (!entry?.ends?.length) return null;
      const middle = middleStation(line);
      const name = middle.properties.label || middle.properties.name;
      if (entry.ends.includes(name)) return null;
      const ends = [...entry.ends];
      ends[ends.length - 1] = name;
      return withMeta(data, { ...data.meta, rail: data.meta.rail.map((r) => (r.route === line.route ? { ...r, ends } : r)) });
    },
  },
  {
    id: 'truth-missing-line', about: 'a running rail line taken off the map',
    apply: (data) => {
      const line = plantLine(data); if (!line) return null;
      return { ...data, routes: data.routes.filter((f) => !(f.properties?.mode === 'rail' && String(f.properties.route) === line.route)) };
    },
  },
  {
    id: 'truth-phantom-line', about: 'a rail line drawn that has no trips',
    apply: (data) => {
      const line = plantLine(data); if (!line) return null;
      const src = data.routes.find((f) => f.properties?.mode === 'rail' && String(f.properties.route) === line.route);
      if (!src) return null;
      return { ...data, routes: [...data.routes, cloneFeature(src, { route: unusedCode(data, 'PLANTLINE') })] };
    },
  },
  {
    id: 'truth-stale-feed', about: 'the map built from yesterday\'s feed',
    apply: (data) => (data.meta?.sources?.gtfs ? metaGtfs(data, { ...data.meta.sources.gtfs, sha256: 'planted-stale-feed-sha' }) : null),
  },
  {
    id: 'truth-no-feed-record', about: 'the map data saying nothing about its feed',
    apply: (data) => (data.meta?.sources?.gtfs ? metaGtfs(data, null) : null),
  },
  {
    id: 'truth-drawn-dropped-station', about: 'a station missing from the finest drawing',
    apply: (data) => {
      const line = plantLine(data); if (!line) return null;
      const finest = finestSheet(data);
      const at = middleStation(line);
      const features = data.sheets[finest].filter((f) => !(f.properties?.kind === 'station' && String(f.properties.id) === String(at.properties.id)));
      return features.length === data.sheets[finest].length ? null : { ...data, sheets: { ...data.sheets, [finest]: features } };
    },
  },
  {
    id: 'truth-bus-missing', about: 'every bus route taken out of the finest drawing',
    apply: (data) => {
      const finest = finestSheet(data);
      const busKinds = ['bus', 'bus-pair', 'bus-label', 'bus-stack'];
      const features = data.sheets[finest].map((f) => (busKinds.includes(f.properties?.kind) ? cloneFeature(f, { routes: '' }) : f));
      return { ...data, sheets: { ...data.sheets, [finest]: features } };
    },
  },
  {
    id: 'truth-bus-phantom', about: 'a bus route drawn that has no trips',
    apply: (data) => {
      const finest = finestSheet(data);
      const src = data.sheets[finest].find((f) => f.properties?.kind === 'bus');
      if (!src) return null;
      const phantom = cloneFeature(src, { routes: unusedCode(data, 'PLANTBUS') });
      return { ...data, sheets: { ...data.sheets, [finest]: [...data.sheets[finest], phantom] } };
    },
  },
];

async function colourFamily() {
  const { allTables } = await import('../detect/colour-close.mjs');
  return (await allTables()).flatMap((t) => t.findings);
}

async function shapeFamily() {
  const { runShape } = await import('../shape.mjs');
  const r = await runShape({ log: (s) => console.error(s) });
  return Object.values(r.drawings).flatMap((d) => d.findings);
}

async function relationsFamily() {
  const { runRelations } = await import('../relations.mjs');
  const r = await runRelations({ log: (s) => console.error(s) });
  return Object.values(r.drawings).flatMap((d) => d.findings);
}

async function steadyFamily() {
  const { runSteady } = await import('../steady.mjs');
  return (await runSteady({ log: (s) => console.error(s), cacheDir: FEED_CACHE })).findings;
}

export const RUNNERS = { truth: truthFamily, colour: colourFamily, shape: shapeFamily, relations: relationsFamily, steady: steadyFamily };

/** The planted-fault cases: one real-data run with a fault put in, and the same run clean. Returns { id: { planted, clean } }. */
export async function plantRun() {
  const out = {};
  // A rail line missing from one drawing between two that have it.
  {
    const { thingsOf } = await import('./steady-things.mjs');
    const { steadyPresence } = await import('../detect/steady-presence.mjs');
    const { STEADY_CONFIG } = await import('./steady-config.mjs');
    const { DRAWINGS } = await import('../../../public/js/sheets/style.js');
    const sheets = [];
    for (const d of DRAWINGS) sheets.push({ id: String(d.id), features: JSON.parse(await readFile(path.join(DATA, `sheet-${d.id}.geojson`), 'utf8')).features });
    const plan = JSON.parse(await readFile(path.join(DATA, 'lettering-plan.json'), 'utf8'));
    const run = (list) => steadyPresence({ ...thingsOf({ sheets: list, plan }), cfg: { ...STEADY_CONFIG, triageNote: {} } }).findings;
    const at = sheets.findIndex((s) => String(s.id) === '2');
    const planted = sheets.map((s, i) => (i === at ? { ...s, features: s.features.filter((f) => !(f.properties.kind === 'rail' && f.properties.route === 'A')) } : s));
    out['rail-gone-from-a-drawing'] = { planted: run(planted).map((f) => ({ ...f, family: 'plants' })), clean: run(sheets).map((f) => ({ ...f, family: 'plants' })) };
  }
  // Two rail lines drawn in one colour.
  {
    const { colourClose } = await import('../detect/colour-close.mjs');
    const { drawingLines } = await import('./style-lines.mjs');
    const { toHex } = await import('./colour.mjs');
    const [d] = await drawingLines({ theme: 'light', geometry: false, only: ['2'] });
    const rails = d.lines.filter((l) => l.cls === 'rail');
    const [a, b] = [rails.find((l) => l.id === 'B'), rails.find((l) => l.id === 'T')];
    if (!a || !b) throw new Error('plant: rail lines B and T are not in the style');
    const go = (lines) => colourClose({ drawing: '2', theme: 'light', ground: toHex(d.ground), lines: lines.map((l) => ({ ...l, color: toHex(l.color), opacity: l.opacity })), meets: null }).findings.map((f) => ({ ...f, family: 'plants' }));
    out['two-rail-lines-one-colour'] = { planted: go(d.lines.map((l) => (l === b ? { ...l, color: a.color } : l))), clean: go(d.lines) };
  }
  // The truth family (#592): one planted wrong fact per truth rule, in a copy
  // of the shipped data, against the clean data as the control.
  {
    const { truth } = await import('../truth.mjs');
    const { feed, data, today, published } = await loadTruthInputs();
    const clean = truth({ feed, data, today, published }).map((f) => ({ ...f, family: 'plants' }));
    for (const plant of TRUTH_PLANTS) {
      const mutated = plant.apply(data, feed);
      if (!mutated) continue;
      out[plant.id] = { planted: markPlant(truth({ feed, data: mutated, today, published }), clean, plant.id).map((f) => ({ ...f, family: 'plants' })), clean };
    }
  }
  // A rail bundle on the real sheets: one line's order across it reversed in the middle of a shared
  // stretch (bundle-flip), and a line given the other side of a partner before it leaves (bundle-join).
  // The drawing is the finest that has such a bundle and raises neither kind clean; nothing here names
  // a route, a slot or a place: they come from the sheet's own features.
  {
    const { buildDrawn } = await import('./shape-ctx.mjs');
    const { makeProj } = await import('./shape-geo.mjs');
    const { detectBundle } = await import('../detect/bundle.mjs');
    const { RELATION_CONFIG } = await import('./relation-config.mjs');
    const { SHAPE_CONFIG } = await import('./shape-config.mjs');
    const { bands, loadTruth } = await import('../shape.mjs');
    const cfg = { ...SHAPE_CONFIG, relation: RELATION_CONFIG };
    const { lat0 } = await loadTruth({ feed: false });
    const proj = makeProj(lat0);
    const key = (p) => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;
    const family = (f) => ({ ...f, family: 'plants' });
    const found = {};
    const wanted = () => ['bundle-flip', 'bundle-join', 'bundle-gap'].filter((k) => !found[k]);
    for (const b of [...bands()].reverse()) { // finest first: the bundle's order is clearest there
      if (!wanted().length) break;
      const features = JSON.parse(await readFile(path.join(DATA, `sheet-${b.id}.geojson`), 'utf8')).features;
      const rails = features.filter((f) => f.properties.kind === 'rail' && f.properties.slot != null);
      const ctx = buildDrawn({ id: String(b.id), features, proj, zoom: b.top, lat0, cfg });
      const clean = detectBundle(ctx, {}).findings;
      if (clean.length) continue; // a kind already raised on the clean drawing: no honest plant there
      const run = (list) => { const c = buildDrawn({ id: String(b.id), features: list, proj, zoom: b.top, lat0, cfg }); return detectBundle(c, {}).findings; };
      // Flip: two routes share points with different slots; split one in the middle and put its second
      // half on the far side of the other.
      const pairs = [];
      for (let i = 0; i < rails.length; i++) for (let j = i + 1; j < rails.length; j++) {
        const a = rails[i], c = rails[j];
        if (a.properties.route === c.properties.route || a.properties.slot === c.properties.slot) continue;
        const set = new Set(c.geometry.coordinates.map(key));
        let near = 0;
        for (const p of a.geometry.coordinates) if (set.has(key(p))) near++;
        if (near > 30) pairs.push({ a, c, near });
      }
      pairs.sort((x, y) => y.near - x.near);
      for (const { a, c } of pairs.slice(0, 6)) {
        if (found['bundle-flip']) break;
        const co = a.geometry.coordinates, k = Math.floor(co.length / 2);
        const planted = features.filter((f) => f !== a).concat([
          { ...a, geometry: { type: 'LineString', coordinates: co.slice(0, k + 1) } },
          { ...a, properties: { ...a.properties, slot: c.properties.slot + (c.properties.slot - a.properties.slot) }, geometry: { type: 'LineString', coordinates: co.slice(k) } },
        ]);
        const got = run(planted).filter((f) => f.kind === 'bundle-flip');
        if (got.length) found['bundle-flip'] = { planted: got.map(family), clean: clean.filter((f) => f.kind === 'bundle-flip').map(family) };
      }
      // Join: a route's feature end lies on a partner's line; give the leaving line the other side of it.
      const grid = new Map();
      for (const f of rails) for (const q of f.geometry.coordinates) {
        const k = key(q);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(f);
      }
      const ends = [];
      for (const a of rails) {
        const co = a.geometry.coordinates;
        for (const at of [0, co.length - 1]) {
          const p = co[at];
          for (const c of grid.get(key(p)) ?? []) if (c.properties.route !== a.properties.route && c.properties.slot !== a.properties.slot) ends.push({ a, c });
        }
      }
      for (const { a, c } of ends.slice(0, 10)) {
        if (found['bundle-join']) break;
        const planted = features.map((f) => (f === a ? { ...f, properties: { ...f.properties, slot: c.properties.slot + (c.properties.slot - a.properties.slot) } } : f));
        const got = run(planted).filter((f) => f.kind === 'bundle-join');
        if (got.length) found['bundle-join'] = { planted: got.map(family), clean: clean.filter((f) => f.kind === 'bundle-join').map(family) };
      }
      // Gap (#159): one route's whole shared feature moved half a pitch toward its partner, so the
      // two run half a pitch apart (ink overlapping) instead of one pitch (the designed gap).
      for (const { a, c } of pairs.slice(0, 6)) {
        if (found['bundle-gap']) break;
        for (const sgn of [1, -1]) {
          const planted = features.map((f) => (f === a ? { ...f, properties: { ...f.properties, slot: c.properties.slot + sgn * 0.5 } } : f));
          const got = run(planted).filter((f) => f.kind === 'bundle-gap');
          if (got.length) { found['bundle-gap'] = { planted: got.map(family), clean: clean.filter((f) => f.kind === 'bundle-gap').map(family) }; break; }
        }
      }
    }
    Object.assign(out, found);
  }
  // shape-direction: one route's real street directions turned on drawing 1, so the drawn line is
  // judged against a street running the wrong way. Nothing names a route or a place: both come from
  // the sheet. The finding carries evidence.plant so its pin matches the plant, not a real fault.
  {
    const { buildDrawn } = await import('./shape-ctx.mjs');
    const { makeProj } = await import('./shape-geo.mjs');
    const { detectDirection } = await import('../detect/shape-direction.mjs');
    const { SHAPE_CONFIG } = await import('./shape-config.mjs');
    const { bands, loadTruth } = await import('../shape.mjs');
    const b = bands().find((x) => String(x.id) === '1');
    const features = JSON.parse(await readFile(path.join(DATA, `sheet-${b.id}.geojson`), 'utf8')).features;
    const { lat0, truth } = await loadTruth({ feed: false });
    const ctx = buildDrawn({ id: String(b.id), features, proj: makeProj(lat0), zoom: b.top, lat0, cfg: SHAPE_CONFIG });
    const family = (f) => ({ ...f, family: 'plants' });
    const place = (f) => `${f.drawing}|${Math.round(f.view.lat * 1e4)},${Math.round(f.view.lon * 1e4)}`;
    const clean = detectDirection(ctx, truth).findings.filter((f) => f.kind === 'shape-direction');
    const cleanPlaces = new Set(clean.map(place));
    const drawn = new Map();
    for (const l of ctx.lines) if (l.kind === 'bus') for (const r of l.routes) drawn.set(r, (drawn.get(r) ?? 0) + l.samples.length);
    const routes = [...drawn].sort((a, c) => c[1] - a[1]).map(([r]) => r);
    for (const route of routes.slice(0, 6)) {
      const segs = new Set();
      for (const list of truth.index.grid.values()) for (const s of list) if (s.tag.route === route) segs.add(s);
      if (segs.size < 20) continue;
      const before = new Map([...segs].map((s) => [s, s.dir]));
      for (const s of segs) s.dir = (s.dir + 25 * Math.PI / 180) % Math.PI;
      const got = detectDirection(ctx, truth).findings.filter((f) => f.kind === 'shape-direction' && !cleanPlaces.has(place(f)));
      for (const [s, dir] of before) s.dir = dir;
      if (got.length) { out['wrong-street-direction'] = { planted: got.map((f) => family({ ...f, evidence: { ...f.evidence, plant: 'wrong-street-direction' } })), clean: clean.map(family) }; break; }
    }
  }
  // #114 generality experiments (2026-12-15): one seeded fault per class that lacked
  // unpointed proof, each scored by the whole-model detector that already exists for
  // it against a clean control on the same data. No new detector: where none exists
  // (G hierarchy, B3/B4, K) there is deliberately no plant here — see
  // qa/detector-generality-114.md. Candidates are derived from the data, never named.
  {
    const { thingsOf } = await import('./steady-things.mjs');
    const { steadyPresence } = await import('../detect/steady-presence.mjs');
    const { STEADY_CONFIG } = await import('./steady-config.mjs');
    const { DRAWINGS } = await import('../../../public/js/sheets/style.js');
    const sheets = [];
    for (const d of DRAWINGS) sheets.push({ id: String(d.id), features: JSON.parse(await readFile(path.join(DATA, `sheet-${d.id}.geojson`), 'utf8')).features });
    const plan = JSON.parse(await readFile(path.join(DATA, 'lettering-plan.json'), 'utf8'));
    const runWith = (list, planObj) => steadyPresence({ ...thingsOf({ sheets: list, plan: planObj }), cfg: { ...STEADY_CONFIG, triageNote: {} } }).findings;
    const cleanAll = runWith(sheets, plan);
    const fam = (f) => ({ ...f, family: 'plants' });
    const mid = sheets.findIndex((s) => String(s.id) === '2');
    // E (letters): a route number present before and after drawing 2, removed from it.
    {
      const things = thingsOf({ sheets, plan }).things;
      const cand = [...things.number.entries()].find(([, t]) => t.present.has('2') && sheets.some((s, i) => i < mid && t.present.has(String(s.id))) && sheets.some((s, i) => i > mid && t.present.has(String(s.id))));
      if (cand) {
        const [route] = cand;
        const planted = sheets.map((s, i) => (i === mid ? { ...s, features: s.features.filter((f) => !(f.properties.kind === 'letter' && String(f.properties.route) === route)) } : s));
        const got = runWith(planted, plan).filter((f) => f.target === `number:${route}`);
        out['letter-gone-from-a-drawing'] = { planted: got.map(fam), clean: cleanAll.filter((f) => f.target === `number:${route}`).map(fam) };
      }
    }
    // I (labels): a station name the plan stops on >=3 sheets incl. drawing 2, unstopped there.
    {
      const things = thingsOf({ sheets, plan }).things;
      const cand = [...things.name.entries()].find(([, t]) => t.present.has('2') && t.present.size >= 3);
      if (cand) {
        const [station] = cand;
        const mutPlan = { ...plan, labels: plan.labels.map((l) => (l.kind === 'station-name' && String(l.key).split(':')[1] === station ? { ...l, stops: (l.stops ?? []).filter((s) => String(s.sheet) !== '2') } : l)) };
        const got = runWith(sheets, mutPlan).filter((f) => f.target === `name:${station}`);
        out['station-name-gone-from-a-drawing'] = { planted: got.map(fam), clean: cleanAll.filter((f) => f.target === `name:${station}`).map(fam) };
      }
    }
  }
  // F2 (colour): a rail line recoloured to its ground in one drawing/theme.
  {
    const { colourGround } = await import('../detect/colour-ground.mjs');
    const { drawingLines } = await import('./style-lines.mjs');
    const { toHex } = await import('./colour.mjs');
    const [d] = await drawingLines({ theme: 'light', geometry: false, only: ['2'] });
    const rails = d.lines.filter((l) => l.cls === 'rail');
    if (rails.length) {
      const groundHex = toHex(d.ground);
      const go = (lines) => colourGround({ theme: 'light', drawings: [{ drawing: '2', lines: lines.map((l) => ({ id: l.id, rail: l.cls === 'rail', color: l.color, casing: l.casing ?? null, width: 2, alpha: l.opacity ?? 1 })), marks: [], grounds: [{ role: 'map', hex: groundHex }] }] }).findings.map((f) => ({ ...f, family: 'plants' }));
      const cleanAll = go(d.lines);
      // A victim the clean run does not already flag: setting it to the ground must be a new finding.
      const victim = rails.find((l) => !cleanAll.some((f) => String(f.target).startsWith(`${l.id}~`)));
      if (victim) {
        const plantedLines = d.lines.map((l) => (l === victim ? { ...l, color: d.ground, casing: null } : l));
        out['rail-colour-set-to-ground'] = { planted: go(plantedLines).filter((f) => String(f.target).startsWith(`${victim.id}~`)), clean: cleanAll.filter((f) => String(f.target).startsWith(`${victim.id}~`)) };
      }
    }
  }
  // A (hook/stray) and H (fragment/loop): shape detectors over one whole drawing,
  // planted vs clean on the same drawing. A kind already raised clean is not scored.
  {
    const { buildDrawn } = await import('./shape-ctx.mjs');
    const { makeProj } = await import('./shape-geo.mjs');
    const { detectRail } = await import('../detect/shape-rail.mjs');
    const { detectLoop } = await import('../detect/shape-loop.mjs');
    const { detectKept } = await import('../detect/shape-kept.mjs');
    const { SHAPE_CONFIG } = await import('./shape-config.mjs');
    const { RELATION_CONFIG } = await import('./relation-config.mjs');
    const { bands, loadTruth } = await import('../shape.mjs');
    const { lat0, truth } = await loadTruth({ feed: false });
    const shapeCfg = { ...SHAPE_CONFIG, relation: RELATION_CONFIG };
    const proj = makeProj(lat0);
    const fam = (f) => ({ ...f, family: 'plants' });
    const off = (p, dLon, dLat) => [p[0] + dLon, p[1] + dLat];
    for (const b of [...bands()].reverse()) {
      if (out['rail-end-hook'] && out['rail-stray-piece'] && out['bus-closed-loop'] && out['bus-middle-removed']) break;
      const features = JSON.parse(await readFile(path.join(DATA, `sheet-${b.id}.geojson`), 'utf8')).features;
      const ctxOf = (list) => buildDrawn({ id: String(b.id), features: list, proj, zoom: b.top, lat0, cfg: shapeCfg });
      const cleanRail = detectRail(ctxOf(features), truth).findings;
      if (cleanRail.length) continue;
      const rails = features.filter((f) => f.properties.kind === 'rail' && f.geometry.type === 'LineString' && f.geometry.coordinates.length > 8);
      const buses = features.filter((f) => f.properties?.kind === 'bus' && f.geometry.type === 'LineString' && f.geometry.coordinates.length > 20);
      if (!rails.length || !buses.length) continue;
      const cleanLoop = detectLoop(ctxOf(features), truth).findings;
      const cleanKept = detectKept(ctxOf(features), truth).findings;
      // A-hook: barb bent sideways off a rail end.
      if (!out['rail-end-hook']) {
        const src = rails[0], co = src.geometry.coordinates, end = co[co.length - 1], prev = co[co.length - 2];
        const tip = off(end, -(prev[0] - end[0]) * 0.5 + 0.004, -(prev[1] - end[1]) * 0.5);
        const planted = features.map((f) => (f === src ? { ...f, geometry: { type: 'LineString', coordinates: [...co, tip] } } : f));
        const got = detectRail(ctxOf(planted), truth).findings;
        out['rail-end-hook'] = { planted: got.map(fam), clean: cleanRail.map(fam) };
      }
      // A-stray: a short rail piece floating beside a real rail line.
      if (!out['rail-stray-piece']) {
        const src = rails[0], co = src.geometry.coordinates, k = Math.floor(co.length / 2);
        const seg = co.slice(k, k + 10).map((p) => off(p, 0.01, 0.005));
        const planted = [...features, { ...src, geometry: { type: 'LineString', coordinates: seg } }];
        const got = detectRail(ctxOf(planted), truth).findings;
        out['rail-stray-piece'] = { planted: got.map(fam), clean: cleanRail.map(fam) };
      }
      // H6 loop: a small closed square drawn as a bus line where no street closes.
      if (!out['bus-closed-loop'] && !cleanLoop.length) {
        const src = buses[0], co = src.geometry.coordinates, c = co[Math.floor(co.length / 2)], s = 0.0015;
        const square = [c, off(c, s, 0), off(c, s, s), off(c, 0, s), c];
        const planted = [...features, { ...src, geometry: { type: 'LineString', coordinates: square } }];
        const got = detectLoop(ctxOf(planted), truth).findings;
        out['bus-closed-loop'] = { planted: got.map(fam), clean: cleanLoop.map(fam) };
      }
      // H5 fragment: the middle of a long bus line removed, leaving two pieces.
      if (!out['bus-middle-removed']) {
        const src = buses[0], co = src.geometry.coordinates, k = Math.floor(co.length / 2), w = Math.max(2, Math.floor(co.length / 10));
        const planted = features.filter((f) => f !== src).concat([
          { ...src, geometry: { type: 'LineString', coordinates: co.slice(0, k - w) } },
          { ...src, geometry: { type: 'LineString', coordinates: co.slice(k + w) } },
        ]);
        const got = detectKept(ctxOf(planted), truth).findings;
        out['bus-middle-removed'] = { planted: got.map(fam), clean: cleanKept.map(fam) };
      }
    }
  }
  return out;
}
