import test from 'node:test';
import assert from 'node:assert/strict';
import { productionDrawing, productionRail, railInk } from '../qa/zoom/production-rail.mjs';
import { toLonLat, toWorld } from '../qa/drawn/mercator.mjs';

test('production rail selects the drawing at each boundary and interpolates ink', () => {
  assert.equal(productionDrawing(10.99).id, 1);
  assert.equal(productionDrawing(11).id, 1.5);
  assert.deepEqual(railInk(12), { width: 4.4, gap: 1.6, pitch: 6 });
  assert.ok(Math.abs(railInk(13).pitch - 6.8) < 1e-10);
  assert.throws(() => productionDrawing(16.1));
});

test('production rail applies signed slot offsets in screen pixels', () => {
  const zoom = 12, origin = toWorld([-105, 40], zoom);
  const point = (x, y) => toLonLat([origin[0] + x, origin[1] + y], zoom);
  const feature = (slot) => ({ properties: { kind: 'rail', route: 'A', slot }, geometry: { type: 'LineString', coordinates: [point(0, 0), point(100, 0)] } });
  const rails = productionRail([feature(-0.5), feature(0.5)], zoom);
  const ys = rails.map((r) => toWorld(r.path[0], zoom)[1] - origin[1]);
  assert.ok(Math.abs(ys[0] + 3) < 1e-6);
  assert.ok(Math.abs(ys[1] - 3) < 1e-6);
  assert.throws(() => productionRail([feature(undefined)], zoom));
});

test('production track reconstruction joins slot pieces but keeps separate runs', async () => {
  const { productionTracks } = await import('../qa/zoom/production-rail.mjs');
  const feature = (route, slot, coordinates) => ({ properties: { kind: 'rail', route, slot }, geometry: { type: 'LineString', coordinates } });
  const p = [[-105, 40], [-104.999, 40], [-104.998, 40], [-104.9, 40]];
  const tracks = productionTracks([feature('A', 0, p.slice(0, 2)), feature('A', 0.5, p.slice(1, 3)), feature('A', 0, p.slice(2, 4)), feature('B', 1, p.slice(0, 2))], 12);
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].pieces.length, 3);
  assert.equal(tracks[1].route, 'B');
  const separate = productionTracks([feature('A', 0, p.slice(0, 2)), feature('A', 0, p.slice(2, 4))], 12);
  assert.deepEqual(separate.map((t) => t.run), [0, 1]);
});

test('bounded shared-track search preserves threshold decisions', async () => {
  const { nearestInGrid, segmentGrid, sharedPairs } = await import('../scripts/lib/widezoom.mjs');
  const grid = segmentGrid([[[0, 0], [100, 0]]]);
  for (const p of [[50, 1], [50, 2], [0, -1], [500, 500]]) {
    assert.equal(nearestInGrid(grid, p, 1.5) <= 1.5, nearestInGrid(grid, p) <= 1.5);
  }
  const center = (y) => Array.from({ length: 30 }, (_, x) => [x, y]);
  const tracks = [{ route: 'A', run: 0, center: center(0) }, { route: 'B', run: 0, center: center(1) }, { route: 'C', run: 0, center: center(4) }];
  assert.deepEqual(sharedPairs({ tracks }).map(({ a, b }) => [a, b]), [['A', 'B']]);
});

test('shared stretches retain separated overlaps while legacy pairs keep the longest', async () => {
  const { sharedStretches, sharedPairs } = await import('../scripts/lib/widezoom.mjs');
  const a = Array.from({ length: 100 }, (_, x) => [x, 0]);
  const b = [...Array.from({ length: 30 }, (_, x) => [x, 0]), ...Array.from({ length: 30 }, (_, x) => [x + 60, 0])];
  // Use a detour to make the two shared portions disconnected.
  b.splice(30, 0, [29, 20], [60, 20]);
  const reference = { tracks: [{ route: 'A', run: 0, center: a }, { route: 'B', run: 0, center: b }] };
  const stretches = sharedStretches(reference);
  assert.equal(stretches.length, 2);
  assert.equal(sharedPairs(reference).length, 1);
  assert.ok(stretches[0].to < stretches[1].from);
});

test('aligns shared tracks in either direction and rejects crossings', async () => {
  const { alignTrackStretch } = await import('../qa/zoom/production-rail.mjs');
  const a = Array.from({ length: 50 }, (_, x) => [x, 0]);
  const b = Array.from({ length: 50 }, (_, x) => [x, 0.5]);
  const forward = alignTrackStretch(a, b, { from: 0, to: 50 });
  const reverse = alignTrackStretch(a, [...b].reverse(), { from: 0, to: 50 });
  assert.equal(forward.length, 50);
  assert.equal(reverse.length, 50);
  assert.ok(forward.every((m) => m.direction === 1));
  assert.ok(reverse.every((m) => m.direction === -1));
  assert.ok(alignTrackStretch(a, Array.from({ length: 50 }, (_, y) => [25, y - 25]), { from: 0, to: 50 }).length < 2);
});

test('track samples retain the slot of their emitted piece', async () => {
  const { productionTracks } = await import('../qa/zoom/production-rail.mjs');
  const zoom = 12, origin = toWorld([-105, 40], zoom);
  const p = (x) => toLonLat([origin[0] + x, origin[1]], zoom);
  const feature = (slot, a, b) => ({ properties: { kind: 'rail', route: 'A', slot }, geometry: { type: 'LineString', coordinates: [p(a), p(b)] } });
  const [track] = productionTracks([feature(-0.5, 0, 30), feature(0.5, 30, 60)], zoom);
  assert.equal(track.slots[10], -0.5);
  assert.equal(track.slots[40], 0.5);
  assert.equal(track.slots.length, track.center.length);
});

test('adjacent candidates retain tapers, reject wider packs and split discontinuities', async () => {
  const { adjacentTrackMatches } = await import('../qa/zoom/production-rail.mjs');
  const a = { slots: Array(70).fill(0) };
  const b = { slots: [...Array(25).fill(1), ...Array(20).fill(2), ...Array(25).fill(0.8)] };
  const matches = Array.from({ length: 70 }, (_, i) => ({ a: i, b: i, direction: 1 }));
  const spans = adjacentTrackMatches(a, b, matches);
  assert.deepEqual(spans.map((s) => s.length), [25, 25]);
  assert.equal(spans[1][0].slotDelta, 0.8);
  assert.deepEqual(adjacentTrackMatches(a, b, matches.slice(0, 19)), []);
});

test('clipped production track range applies its emitted slot at target zoom', async () => {
  const { productionTracks, renderedTrackRange } = await import('../qa/zoom/production-rail.mjs');
  const zoom = 12, origin = toWorld([-105, 40], zoom);
  const p = (x) => toLonLat([origin[0] + x, origin[1]], zoom);
  const feature = { properties: { kind: 'rail', route: 'A', slot: 0.5 }, geometry: { type: 'LineString', coordinates: [p(0), p(100)] } };
  const [track] = productionTracks([feature], zoom);
  const path = renderedTrackRange(track, 20, 80, zoom, zoom).map((p) => toWorld(p, zoom));
  assert.equal(path.length, 2);
  assert.ok(Math.abs(path[0][0] - origin[0] - 20) < 1e-6);
  assert.ok(Math.abs(path[1][0] - origin[0] - 80) < 1e-6);
  assert.ok(path.every((p) => Math.abs(p[1] - origin[1] - 3) < 1e-6));
});

test('production pack candidate preserves a clean gap and exposes a taper', async () => {
  const { productionPackCandidates, renderedPack } = await import('../qa/zoom/production-rail.mjs');
  const { measureGap } = await import('../qa/zoom/rules.mjs');
  const zoom = 12, origin = toWorld([-105, 40], zoom);
  const point = (x) => toLonLat([origin[0] + x, origin[1]], zoom);
  const feature = (route, slot) => ({ properties: { kind: 'rail', route, slot }, geometry: { type: 'LineString', coordinates: [point(0), point(100)] } });
  const gap = (second) => {
    const [candidate] = productionPackCandidates([feature('A', -0.5), feature('B', second)], zoom);
    const pack = renderedPack(candidate, zoom, zoom);
    const result = measureGap(...pack.paths.map((line) => [line.map((p) => toWorld(p, zoom))]), pack.widths[0]);
    return { gap: result.gap, minimum: pack.minimum };
  };
  assert.ok(Math.abs(gap(0.5).gap - gap(0.5).minimum) < 1e-5);
  assert.ok(gap(0.25).gap < gap(0.25).minimum - 1);
});

test('production station bars decode and rotate their icon geometry', async () => {
  const { productionBars } = await import('../qa/zoom/production-rail.mjs');
  const zoom = 12, at = [-105, 40], origin = toWorld(at, zoom);
  const f = { properties: { kind: 'station', shape: 'bar', id: 1, lines: 'A N', mark: 'station-bar-40-24', markOffset: [2, 0], angle: 90 }, geometry: { type: 'Point', coordinates: at } };
  const [bar] = productionBars([f], zoom, zoom);
  const points = bar.path.map((p) => toWorld(p, zoom));
  assert.equal(bar.width, 6);
  assert.deepEqual(bar.routes, ['A', 'N']);
  assert.ok(Math.abs(points[0][1] - origin[1] + 8) < 1e-6);
  assert.ok(Math.abs(points[1][1] - origin[1] - 12) < 1e-6);
});

test('production ends match only bars served by their route', async () => {
  const { productionTracks, productionBars, productionEnds } = await import('../qa/zoom/production-rail.mjs');
  const zoom = 12, origin = toWorld([-105, 40], zoom);
  const p = (x, y) => toLonLat([origin[0] + x, origin[1] + y], zoom);
  const rail = { properties: { kind: 'rail', route: 'A', slot: 0 }, geometry: { type: 'LineString', coordinates: [p(0, 0), p(100, 0)] } };
  const bar = (id, x, lines) => ({ properties: { kind: 'station', shape: 'bar', id, lines, mark: 'station-bar-40-24', markOffset: [0, 0], angle: 90 }, geometry: { type: 'Point', coordinates: p(x, 0) } });
  const ends = productionEnds(productionTracks([rail], zoom), productionBars([bar(1, 0, 'A'), bar(2, 100, 'B')], zoom, zoom), zoom, zoom);
  assert.equal(ends[0].bar, 'bar:1:0');
  assert.equal(ends[1].bar, 'bar:1:0');
  assert.ok(ends[1].distance > 90);
});
