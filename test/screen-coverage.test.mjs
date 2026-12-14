import test from 'node:test';
import assert from 'node:assert/strict';
import { gridSet, cellAt, allocate, VIEWPORTS } from '../qa/screen/grid.mjs';
import { planCandidates } from '../qa/screen/plan.mjs';
import { coverageFromRun, mergeCoverage, scopeFromRecords } from '../qa/screen/coverage.mjs';
import { labelCovered } from '../qa/screen/detect/label-covered.mjs';
import { CONFIG } from '../qa/screen/config.mjs';

const line = (a, b, kind = 'bus') => ({ type: 'Feature', properties: { kind }, geometry: { type: 'LineString', coordinates: [a, b] } });
const sheet = (n) => ({ features: Array.from({ length: n }, (_, i) => line([-105 + i * 0.01, 39.7], [-105 + i * 0.01 + 0.005, 39.71], i % 5 === 0 ? 'rail' : 'bus')).concat([{ type: 'Feature', properties: { kind: 'station' }, geometry: { type: 'Point', coordinates: [-105, 39.7] } }]) });
const z = { zooms: [8, 10], ids: [0, 1], max: 12 };
const vp = VIEWPORTS['phone-bars'];

const recOf = (v, o = {}) => ({
  id: v.id, set: v.set, theme: v.theme, viewport: v.viewport, drawing: v.drawing,
  camera: { requested: v.camera, actual: v.camera }, size: { w: vp.w, h: vp.h, dpr: vp.dpr },
  marks: [], labels: [{ cls: 'name', text: 'Somewhere', stable: true }], lines: [], ...o,
});

test('coverage record: per drawing and theme, with shares, never-measured cells, seed; merges across seeds', () => {
  const sheets = { 0: sheet(60), 1: sheet(60) };
  const a = gridSet({ sheets, zooms: z, seed: 's1', budget: 6, theme: 'dark' });
  const records = a.views.map((v) => recOf(v, { marks: [{ cls: 'station', id: 1, ink: 1 }] }));
  const cov = coverageFromRun({
    records, sheets, zooms: z, seed: 's1', viewport: 'phone-bars',
    stations: { features: [{ properties: { id: 1 } }, { properties: { id: 2 } }] },
    pins: [{ id: 'p1', drawing: 0, view: { zoom: 8, lat: 39.7, lon: -105 } }],
    history: [],
  });
  assert.equal(cov.seed, 's1');
  assert.equal(cov.drawings.length, 2, 'one record per drawing and theme');
  assert.equal(cov.drawings[0].theme, 'dark');
  const d0 = cov.drawings[0];
  assert.ok(d0.cells.measured > 0);
  assert.ok(d0.cells.total >= d0.cells.measured);
  assert.equal(d0.cells.never, d0.cells.total - d0.cells.measured);
  assert.deepEqual(d0.stations, { total: 2, measured: 1, share: 0.5 });
  assert.equal(d0.labels.drawn, a.views.filter((v) => v.drawing === 0).length);
  assert.equal(d0.labels.measured, d0.labels.drawn);
  assert.ok(d0.measuredCells.length === d0.cells.measured);
  assert.deepEqual(d0.pins, { total: 1, measured: 0, share: 0 }, 'a pin is measured only when its own view was captured');

  const b = gridSet({ sheets, zooms: z, seed: 's2', budget: 6, theme: 'dark' });
  const cov2 = coverageFromRun({ records: b.views.map((v) => recOf(v)), sheets, zooms: z, seed: 's2', viewport: 'phone-bars', stations: { features: [] }, pins: [], history: [] });
  const merged = mergeCoverage([cov, cov2]);
  const m0 = merged.find((e) => e.drawing === 0 && e.theme === 'dark');
  assert.ok(m0.cells.measured >= d0.cells.measured, 'the union never shrinks');
  assert.ok(m0.seeds.includes('s1') && m0.seeds.includes('s2'));
  assert.equal(m0.cells.never, m0.cells.total - m0.cells.measured);
});

test('priority: pins and pre-check candidates first, then station/end cells, then the seeded remainder', () => {
  const sheets = { 0: sheet(60), 1: sheet(60) };
  const pins = [{ id: 'p1', drawing: 0, view: { zoom: 8, lat: 39.7, lon: -105 } }];
  const precheck = [{ drawing: 1, zoom: 10, lat: 39.7, lon: -104.5, text: 'a name over a line', kind: 'station-name' }];
  const g = gridSet({ sheets, zooms: z, seed: 's1', budget: 12, pins, precheck, theme: 'dark' });
  assert.equal(g.priority.pins, 1);
  assert.equal(g.priority.precheck, 1);
  assert.ok(g.priority.stationEnd > 0);
  assert.ok(g.views.some((v) => v.id === 'pin-p1'));
  assert.ok(g.views.some((v) => v.id.startsWith('grid-d1-') && v.camera.zoom === 10), 'the pre-check cell is one of the chosen grid views');
  assert.ok(g.views.length <= 12);
  assert.equal(g.views.findIndex((v) => v.id === 'pin-p1') < g.views.findIndex((v) => v.id.startsWith('grid-')), true, 'pins are listed before the seeded grid');
});

test('held-out proof: a fault in a cell seed A does not measure is caught when seed B measures it; same seed reproduces', () => {
  const sheets = { 0: sheet(80) };
  const a = gridSet({ sheets, zooms: z, seed: 'held-a', budget: 6 });
  const seen = (v) => `${v.drawing}|${v.camera.zoom}|${v.camera.lat}|${v.camera.lon}`;
  const aSeen = new Set(a.views.map(seen));
  let b = null, held = null;
  for (const seed of ['held-b', 'held-c', 'held-d', 'held-e']) {
    b = gridSet({ sheets, zooms: z, seed, budget: 6 });
    held = b.views.find((v) => !aSeen.has(seen(v)));
    if (held) break;
  }
  assert.ok(held, 'a rotating seed reaches a cell the first seed did not');
  const cfg = { ...CONFIG, plan: {}, stations: {} };
  assert.equal(labelCovered(a.views.map((v) => recOf(v)), cfg).length, 0, 'seed A never saw the fault');
  const fault = recOf(held, { labels: [{ cls: 'name', text: 'Somewhere', id: 7, stable: true, box: [100, 200, 50, 9], px: 400, ink: 0.4, covered: 0.8, coveredPx: 0.3, faint: 0, under: [], cut: null, mark: null }] });
  assert.equal(labelCovered([fault], cfg).length, 1, 'seed B measures it and the detector catches it');
  assert.deepEqual(gridSet({ sheets, zooms: z, seed: 'held-a', budget: 6 }).views, a.views, 'the same seed reproduces the views');
});

test('pre-check: every label box against the lines at its zoom; a box on a line is a candidate, a clear one is not', () => {
  const sheets = { 0: sheet(40) };
  const stop = (anchor) => ({ sheet: 0, zoom: 8, anchor, room: [30, 10], angle: 0, size: 11, text: 'Somewhere' });
  const plan = { labels: [
    { id: 'station-name:7:0#1', kind: 'station-name', text: 'Somewhere', stops: [stop([-105, 39.7])] },
    { id: 'station-name:8:0#1', kind: 'station-name', text: 'Elsewhere', stops: [stop([-106.5, 40.2])] },
  ] };
  const r = planCandidates({ sheets, plan, zooms: z, viewport: 'phone-bars' });
  assert.equal(r.summary.stops, 2, 'both labels are examined');
  assert.equal(r.candidates.length, 1);
  assert.equal(r.candidates[0].labels[0].text, 'Somewhere');
  assert.ok(r.candidates[0].hits > 0);
  assert.equal(planCandidates({ sheets: { 0: { features: [] } }, plan, zooms: z, viewport: 'phone-bars' }).candidates.length, 0);
});

test('summary denominators: measured vs drawn per label kind, never a whole-network claim', () => {
  const records = [
    { labels: [{ cls: 'name', stable: true }, { cls: 'name', stable: false }, { cls: 'letter', stable: true }], marks: [{ cls: 'station', ink: 1 }], lines: [] },
    { labels: [{ cls: 'name', stable: true }], marks: [], lines: [] },
  ];
  const s = scopeFromRecords(records);
  assert.deepEqual(s.labels.name, { drawn: 3, measured: 2 });
  assert.deepEqual(s.labels.letter, { drawn: 1, measured: 1 });
  assert.equal(s.views, 2);
  assert.equal(s.wholeNetwork, false);
  assert.match(s.note, /sample/);
});

test('cellAt is the lattice cell of a point, and its centre lands back in the same cell', () => {
  const c = cellAt(-105, 39.7, 10, vp);
  assert.deepEqual(cellAt(c.lon, c.lat, 10, vp), c);
});

test('allocate with fewer views than groups gives them to the smallest groups first', () => {
  assert.deepEqual(allocate([5, 8, 14, 100], 2), [1, 1, 0, 0]);
  assert.deepEqual(allocate([5, 8, 14, 100], 20), [5, 5, 5, 5]);
  assert.deepEqual(allocate([2, 100, 100], 10), [2, 4, 4]);
});

test('a pin counts in the theme that measured it, not in the other', () => {
  const pin = { id: 'p1', drawing: 0, view: { zoom: 8, lat: 39.7, lon: -105 } };
  const at = (cam) => ({ drawing: 0, viewport: 'phone-bars', camera: { requested: cam, actual: cam }, marks: [], labels: [], lines: [] });
  const cov = coverageFromRun({
    records: [
      { ...at(pin.view), id: 'pin-p1', theme: 'dark' },
      { ...at({ zoom: 8, lat: 39.75, lon: -105 }), id: 'grid-a', theme: 'light' },
    ],
    sheets: { 0: sheet(5) }, zooms: z, seed: 's', pins: [pin], stations: { features: [] },
  });
  assert.equal(cov.drawings.find((e) => e.theme === 'dark').pins.measured, 1);
  assert.equal(cov.drawings.find((e) => e.theme === 'light').pins.measured, 0);
  assert.equal(cov.pins.measured, 1);
});

test('labels have a plan denominator: a stop in a measured cell counts, one outside does not', () => {
  const sheets = { 0: sheet(60) }, a = gridSet({ sheets, zooms: z, seed: 's1', budget: 3, theme: 'dark' }), v = a.views[0];
  const records = a.views.map((q) => recOf(q));
  const stop = (lon, lat, zoom) => ({ sheet: 0, zoom, anchor: [lon, lat], room: [20, 8], angle: 0 });
  const plan = { labels: [
    { id: 'station-name:7:0#1', kind: 'station-name', text: 'In', stops: [stop(v.camera.lon, v.camera.lat, v.camera.zoom)] },
    { id: 'station-name:8:0#1', kind: 'station-name', text: 'Out', stops: [stop(-106.5, 40.2, v.camera.zoom)] },
  ] };
  const cov = coverageFromRun({ records, sheets, zooms: z, plan, seed: 's1', stations: { features: [] }, pins: [] });
  const e = cov.drawings.find((x) => x.drawing === 0);
  assert.equal(e.labels.planned, 2);
  assert.equal(e.labels.measuredPlanned, 1);
  assert.equal(e.labels.share, 0.5);
});
