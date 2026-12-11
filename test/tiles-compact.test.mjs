// #193: do not send line vertices MapLibre immediately discards. Exercise the real
// cut and protobuf encoder, including points that become equal only in tile units.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import { cutData } from '../scripts/tiles.mjs';
import { TILE_LAYER, TILING, sheetStyle } from '../public/js/sheets/style.js';

const extent = 8192, z = 15;
const at = [-104.99, 39.74];
const end = [at[0] + 0.0005, at[1] + 0.0005];
const feature = (kind, coordinates) => ({ type: 'Feature', id: 42, properties: { kind, routes: 'test-route', n: 2, hw: 12 }, geometry: { type: 'LineString', coordinates } });
const geometry = (f) => f.loadGeometry().map((line) => line.map(({ x, y }) => [x, y]));
const distinct = (line) => line.filter((p, i) => !i || p[0] !== line[i - 1][0] || p[1] !== line[i - 1][1]);
// Invert integer tile coordinates without rounding lon/lat, so the real tiler
// can recover exact diagonal and tile-edge fixtures.
const tileX = Math.floor((at[0] + 180) / 360 * 2 ** z);
const tileY = Math.floor((1 - Math.asinh(Math.tan(at[1] * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);
const fromTile = ([x, y]) => [
  (tileX + x / extent) / 2 ** z * 360 - 180,
  Math.atan(Math.sinh(Math.PI * (1 - 2 * (tileY + y / extent) / 2 ** z))) * 180 / Math.PI,
];

async function compare(t, features, check) {
  const out = await mkdtemp(path.join(os.tmpdir(), 'tiles-compact-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const data = { type: 'FeatureCollection', features };
  const original = structuredClone(data);
  const index = new GeoJSONVT(original, {
    buffer: TILING.buffer * extent / 512, tolerance: TILING.tolerance * extent / 512, extent, maxZoom: z,
    lineMetrics: false, generateId: false, cluster: false, updateable: true, coordinates: 'lngLat', wrap: true,
  });
  await cutData(data, 'drawing', { minzoom: z, maxzoom: z }, out);
  const dir = path.join(out, 'drawing', String(z));
  let count = 0;
  for (const x of await readdir(dir)) for (const name of await readdir(path.join(dir, x))) {
    const before = fromGeojsonVt({ [TILE_LAYER]: index.getTile(z, Number(x), Number(name.slice(0, -4))) }, { version: 2, extent });
    const after = await readFile(path.join(dir, x, name));
    const decode = (bytes) => new VectorTile(new PbfReader(bytes)).layers[TILE_LAYER];
    const a = decode(before), b = decode(after);
    assert.equal(b.length, a.length, 'no feature removed');
    for (let i = 0; i < a.length; i++) {
      assert.deepEqual(b.feature(i).properties, a.feature(i).properties, 'all interaction and style properties retained');
      assert.equal(b.feature(i).id, a.feature(i).id);
      assert.equal(b.feature(i).type, a.feature(i).type);
    }
    check(a, b, before, after);
    count++;
  }
  assert.ok(count > 0, 'the actual encoder wrote tiles');
  assert.deepEqual(data, original, 'source drawing geometry is unchanged');
}

for (const kind of ['bus', 'bus-pair', 'rail', 'route-line']) test(`${kind}: repeated integer vertices cost no tile bytes`, async (t) => {
  // These distinct lon/lat points quantize to the same integer at z15.
  const near = [at[0] + 1e-9, at[1] + 1e-9];
  await compare(t, [feature(kind, [at, at, near, end, end])], (a, b, before, after) => {
    const old = geometry(a.feature(0));
    assert.ok(old[0].length > distinct(old[0]).length, 'the old cut contains the redundant vertices');
    assert.deepEqual(geometry(b.feature(0)), old.map(distinct), 'only consecutive equal integers are removed');
    assert.ok(after.length < before.length, 'less protobuf to download and parse');
  });
});

test('separate label kinds and unknown kinds keep every original vertex', async (t) => {
  await compare(t, ['bus-label', 'bus-street', 'hall-name', 'future-kind'].map((kind) => feature(kind, [at, at, end, end])), (a, b, before, after) => {
    assert.deepEqual(after, Buffer.from(before), 'symbol segmentation and future kinds are unchanged');
  });
});

test('turns, reversals, separate parts, and collapsed lines are retained', async (t) => {
  const middle = [at[0] + 0.00025, at[1] + 0.00025];
  const multipart = { ...feature('rail', []), geometry: { type: 'MultiLineString', coordinates: [[at, middle, end], [end, middle, at]] } };
  await compare(t, [feature('bus', [at, middle, end, middle, at]), multipart, feature('bus', [at, at, at])], (a, b, before, after) => {
    assert.deepEqual(after, Buffer.from(before), 'only duplicates in noncollapsed lines may change');
  });
});

test('multipart strokes trim each part without joining them', async (t) => {
  const parts = [[at, at, end], [end, end, at]];
  await compare(t, [{ ...feature('rail', []), geometry: { type: 'MultiLineString', coordinates: parts } }], (a, b) => {
    assert.equal(geometry(b.feature(0)).length, 2);
    assert.deepEqual(geometry(b.feature(0)), geometry(a.feature(0)).map(distinct));
  });
});

test('points and polygons are byte-identical, even with a stroke kind', async (t) => {
  await compare(t, [
    { ...feature('bus', []), geometry: { type: 'Point', coordinates: at } },
    { ...feature('rail', []), geometry: { type: 'Polygon', coordinates: [[at, at, end, [end[0], at[1]], at]] } },
  ], (a, b, before, after) => assert.deepEqual(after, Buffer.from(before)));
});

test('straight rail interiors are omitted while bus and label segmentation stays intact', async (t) => {
  // Constant latitude becomes an exactly horizontal integer tile path. The
  // middle is redundant geometry, even though all three vertices are distinct.
  const middle = [at[0] + 0.00025, at[1]];
  const last = [at[0] + 0.0005, at[1]];
  await compare(t, ['rail', 'bus', 'bus-pair', 'route-line', 'bus-label'].map((kind) => feature(kind, [at, middle, last])), (a, b, before, after) => {
    const rail = geometry(a.feature(0));
    assert.equal(rail[0].length, 3, 'the old encoder ships the redundant interior');
    assert.deepEqual(geometry(b.feature(0)), [[rail[0][0], rail[0][2]]], 'rail keeps the exact segment endpoints');
    for (let i = 1; i < a.length; i++) assert.deepEqual(geometry(b.feature(i)), geometry(a.feature(i)), 'bus, dash and lettering paths keep their interior vertices');
    assert.ok(after.length < before.length);
  });
});

test('rail compaction preserves a reversal, a bend and a closed path', async (t) => {
  const right = [at[0] + 0.0005, at[1]];
  const top = [right[0], at[1] + 0.0005];
  await compare(t, [feature('rail', [at, right, at]), feature('rail', [at, right, top, at])], (a, b, before, after) => {
    assert.deepEqual(after, Buffer.from(before), 'turning vertices and closure are never omitted');
  });
});

test('an exact diagonal rail chain loses every redundant interior', async (t) => {
  const path = [1000, 2000, 3000, 4000, 4500].map((v) => fromTile([v, v]));
  let fullChain = false;
  await compare(t, [feature('rail', path)], (a, b) => {
    const old = geometry(a.feature(0))[0];
    fullChain ||= old.length === 5;
    assert.deepEqual(geometry(b.feature(0)), [[old[0], old.at(-1)]], 'diagonal endpoints alone describe the same segment');
  });
  assert.ok(fullChain, 'the real encoder saw the full five-point chain');
});

test('rail clipped across tile buffers retains each clipped endpoint', async (t) => {
  const path = [-extent, 0, extent, 2 * extent].map((x) => fromTile([x, 4596]));
  let clipped = 0;
  await compare(t, [feature('rail', path)], (a, b) => {
    const old = geometry(a.feature(0))[0];
    if (old[0][0] === -extent / 2 || old.at(-1)[0] === extent * 1.5) clipped++;
    assert.deepEqual(geometry(b.feature(0)), [[old[0], old.at(-1)]], 'each buffered tile keeps its own exact segment endpoints');
  });
  assert.ok(clipped >= 2, 'the real tiler clipped multiple buffered tiles');
});

test('rail paint stays solid: patterned paint needs a new compaction audit', () => {
  const readsRail = (x) => Array.isArray(x) && (
    (x[0] === '==' && x[1]?.[0] === 'get' && x[1][1] === 'kind' && x[2] === 'rail') || x.some(readsRail));
  for (const theme of ['light', 'dark']) {
    const layers = sheetStyle(theme, [], ['#ffffff', '#000000'], { routeLines: true, continuous: true }).layers.filter((l) => l.type === 'line' && readsRail(l.filter));
    assert.ok(layers.length > 0, 'check actual rail layers from the production style');
    for (const layer of layers) for (const prop of ['line-dasharray', 'line-pattern', 'line-gradient']) {
      assert.equal(layer.paint?.[prop], undefined, `${layer.id} ${prop} requires rechecking segmentation`);
    }
  }
});
