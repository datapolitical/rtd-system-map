// The no-browser families, each as one function that reads public/data (and the feed) and returns raw findings.
// They run one at a time, each in its own process (qa/screen/data-checks.mjs), so the run's peak memory is the
// largest family's. Nothing about the network is written here; each family reads it from the data.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const FEED_CACHE = path.join(ROOT, 'qa/.scratch/screen/feed');

/** Run order. Plants are scored with the pins and are never counted as map faults. */
export const FAMILIES = ['truth', 'colour', 'shape', 'relations', 'steady'];
export const PLANT_FAMILY = 'plants';

async function truthFamily() {
  const { truth } = await import('../truth.mjs');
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
  return truth({ feed, data, today, published: { version: feed.info.version, sha256: zip.sha256, local: zip.local } });
}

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
    const wanted = () => ['bundle-flip', 'bundle-join'].filter((k) => !found[k]);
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
    }
    Object.assign(out, found);
  }
  return out;
}
