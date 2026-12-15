// #331 stage 1 (qa/331-place-names/REPORT.md): the basenames plan's centre+side
// baked into the ground's place features, so a later renderer stage can read
// `side` from the tile it already draws. Stage 3 emits a moved centre as the geometry (place_moved + place_lon/lat);
// the style consumes side and moved centres (test/place-planned.test.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { fromVectorTileJs } from '@maplibre/vt-pbf';
import { bakePlaces, tileCoordsFor, tilePointOf } from '../scripts/lib/basemap.mjs';

const EXTENT = 4096;
// z14 tile containing Denver-ish point; build a place feature at a known lon/lat
// by placing it at tile coords derived from tilePointOf inverse is overkill:
// use tile 14/3443/6320 centre-ish point and compute its lon/lat via tilePointOf.
const KEY = '14/3443/6320';
const [tx, ty] = [3443, 6320];
const pt = [2048, 2048];
const centre = tilePointOf(pt, 14, EXTENT, tx, ty);

function tileBytes() {
  const mk = (properties, geom) => ({ type: 1, id: 7, properties, loadGeometry: () => geom });
  const layers = {
    place: {
      name: 'place', version: 2, extent: EXTENT, length: 3,
      feature: (i) => [
        mk({ name: 'Denver', class: 'city', rank: 1 }, [[{ x: pt[0], y: pt[1] }]]),
        mk({ name: 'Aurora', class: 'city', rank: 2 }, [[{ x: pt[0] + 100, y: pt[1] }]]),
        mk({ name: 'Nowhere', class: 'town', rank: 9 }, [[{ x: pt[0] + 200, y: pt[1] }]]),
      ][i],
    },
    waterway: {
      name: 'waterway', version: 2, extent: EXTENT, length: 1,
      feature: () => ({ type: 2, id: 3, properties: { class: 'river' }, loadGeometry: () => [[{ x: 0, y: 0 }, { x: 10, y: 10 }]] }),
    },
  };
  return Buffer.from(fromVectorTileJs({ layers }));
}

const plan = {
  names: [
    // Denver: plan centre moved ~300 m east of the tile point; join by name+point (nearest).
    { cls: 'city', text: 'DENVER', rank: 1, side: 'center', at: [centre[0] + 0.003, centre[1]] },
    { cls: 'city', text: 'AURORA', rank: 2, side: 'left', at: tilePointOf([pt[0] + 100, pt[1]], 14, EXTENT, tx, ty) },
    // A far-away same-named entry must not steal Denver's feature.
    { cls: 'city', text: 'DENVER', rank: 1, side: 'right', at: [centre[0] + 1, centre[1] + 1] },
  ],
};

test('tileCoordsFor is tilePointOf inverse (planned point emit)', () => {
  assert.deepEqual(tileCoordsFor(centre, 14, EXTENT, tx, ty), pt);
});

test('bakePlaces writes side+centre and emits the planned point as geometry for a moved centre', () => {
  const { bytes, baked } = bakePlaces(tileBytes(), KEY, plan);
  assert.equal(baked, 2);
  const tile = new VectorTile(new PbfReader(bytes));
  const places = tile.layers.place;
  const feats = [0, 1, 2].map((i) => places.feature(i));
  assert.equal(feats[0].properties.side, 'center');
  assert.equal(feats[0].properties.place_lon, Math.round((centre[0] + 0.003) * 1e6) / 1e6);
  assert.equal(feats[0].properties.place_lat, Math.round(centre[1] * 1e6) / 1e6);
  assert.equal(feats[1].properties.side, 'left');
  // Unmatched place is left alone.
  assert.equal(feats[2].properties.side, undefined);
  // Planned point emit: the moved centre's geometry is the planned point;
  // the side-only place (at = its own point) keeps its geometry.
  assert.equal(feats[0].properties.place_moved, true);
  assert.deepEqual(feats[0].loadGeometry().map((r) => r.map((q) => ({ x: q.x, y: q.y }))), [[{ x: tileCoordsFor([centre[0] + 0.003, centre[1]], 14, EXTENT, tx, ty)[0], y: pt[1] }]]);
  const src = new VectorTile(new PbfReader(tileBytes())).layers.place;
  assert.deepEqual(feats[1].loadGeometry(), src.feature(1).loadGeometry());
  // Other layers survive the re-encode.
  assert.equal(tile.layers.waterway.feature(0).properties.class, 'river');
  // Original fields kept.
  assert.equal(feats[0].properties.name, 'Denver');
});

test('bakePlaces is a no-op without a plan or a place layer', () => {
  const bytes = tileBytes();
  assert.equal(bakePlaces(bytes, KEY, null).bytes, bytes);
  const noPlace = Buffer.from(fromVectorTileJs({ layers: { waterway: { name: 'waterway', version: 2, extent: EXTENT, length: 1, feature: () => ({ type: 2, properties: { class: 'river' }, loadGeometry: () => [[{ x: 0, y: 0 }, { x: 9, y: 9 }]] }) } } }));
  const r = bakePlaces(noPlace, KEY, plan);
  assert.equal(r.baked, 0);
  assert.equal(r.bytes, noPlace);
});
