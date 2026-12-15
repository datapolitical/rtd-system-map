// The relation checks on made-up data (qa/screen/relations.mjs): for each kind one planted fault
// that is found, and its clean twin that raises nothing of that kind. No RTD names or numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDrawn, buildTruth } from '../qa/screen/lib/shape-ctx.mjs';
import { makeProj } from '../qa/screen/lib/shape-geo.mjs';
import { relationCfg } from '../qa/screen/relations.mjs';
import { grade } from '../qa/screen/lib/relation-common.mjs';
import { detectLoop } from '../qa/screen/detect/shape-loop.mjs';
import { detectPosition } from '../qa/screen/detect/relation-position.mjs';
import { detectCrossing, railJunctions } from '../qa/screen/detect/relation-crossing.mjs';
import { detectBundle } from '../qa/screen/detect/bundle.mjs';
import { detectTransfer } from '../qa/screen/detect/transfer-false.mjs';
import { detectSpacing } from '../qa/screen/detect/spacing-off.mjs';
import { RELATION_CONFIG } from '../qa/screen/lib/relation-config.mjs';

const LAT0 = 40;
const proj = makeProj(LAT0);
const [OX, OY] = proj.xy([-105, 40]);
const ll = (pts) => pts.map(([x, y]) => proj.ll([OX + x, OY + y]));
const cfg = { ...relationCfg(), relation: { ...RELATION_CONFIG, triageNote: {} } }; // planted faults are tested with no triage cap
const line = (kind, route, pts, extra = {}) => ({ type: 'Feature', properties: { kind, routes: route, route, cls: 'c15', ...extra }, geometry: { type: 'LineString', coordinates: ll(pts) } });
const station = (id, route, [x, y]) => ({ type: 'Feature', properties: { kind: 'station', id, name: `S${id}`, lines: route }, geometry: { type: 'Point', coordinates: ll([[x, y]])[0] } });
const realStation = (id, route, [x, y]) => ({ kind: 'station', id: String(id), p: ll([[x, y]])[0], routes: [route] });
const truthOf = (routes, marks = []) => buildTruth({ lat0: LAT0, routes: routes.map(([route, mode, pts]) => ({ route, mode, wk: 15, lines: [ll(pts)] })), marks });
const drawnOf = (features, zoom = 14) => buildDrawn({ id: 't', features, proj, zoom, lat0: LAT0, cfg });
const sev = (r, kind) => r.findings.filter((f) => f.kind === kind).map((f) => f.severity);

test('grade: under accept nothing, to refuse a note, refuse and over a fault; a kind that failed its triage is capped at a note', () => {
  const g = { accept: 6, refuse: 16 };
  assert.equal(grade(cfg, 'shape-loop', 5, g), null);
  assert.equal(grade(cfg, 'shape-loop', 6, g), 'note');
  assert.equal(grade(cfg, 'shape-loop', 16, g), 'fault');
  const capped = { ...cfg, relation: { ...RELATION_CONFIG, triageNote: { 'shape-loop': 'under 70%' } } };
  assert.equal(grade(capped, 'shape-loop', 40, g), 'note');
});

test('shape-loop: a drawn line that crosses itself where the street does not is found; the straight line and a real loop are not', () => {
  const street = [[0, 0], [600, 0]];
  const truth = truthOf([['A', 'bus', street]]);
  const looped = drawnOf([line('bus', 'A', [[0, 0], [300, 0], [300, 70], [230, 70], [230, -60], [600, -60]])]);
  assert.ok(sev(detectLoop(looped, truth), 'shape-loop').length >= 1, 'the closed shape');
  const straight = drawnOf([line('bus', 'A', street)]);
  assert.deepEqual(detectLoop(straight, truth).findings, []);
  // the same shape drawn, where the streets really make it
  const realLoop = truthOf([['A', 'bus', [[0, 0], [300, 0], [300, 70], [230, 70], [230, -60], [600, -60]]], ['A', 'bus', [[0, 0], [600, 0]]]]);
  assert.deepEqual(detectLoop(looped, realLoop).findings, []);
});

test('relation-position: a station drawn on the wrong side of its neighbour is found; true positions are not', () => {
  const at = [[0, 0], [800, 0], [1600, 0], [2400, 0], [3200, 0], [4000, 0]];
  const marks = at.map((p, i) => realStation(i + 1, 'R', p));
  const truth = truthOf([['R', 'rail', [[0, 0], [4000, 0]]]], marks);
  const moved = at.map((p, i) => station(i + 1, 'R', i === 2 ? [800, 800] : p));
  const bad = detectPosition(drawnOf(moved), truth);
  assert.ok(sev(bad, 'relation-position').includes('fault'), 'drawn north of its neighbour, really east of it');
  const clean = detectPosition(drawnOf(at.map((p, i) => station(i + 1, 'R', [p[0] + 8, p[1] - 6]))), truth);
  assert.deepEqual(clean.findings, []);
  assert.ok(clean.judged > 0, 'pairs were judged');
});

test('relation-crossing: a crossing the tracks do not have, and a real crossing drawn as none, are found; the true drawing is not', () => {
  // The tracks: P runs east-west; Q runs north-south but 2 km north of P, so they never meet.
  const apart = truthOf([['P', 'rail', [[0, 0], [4000, 0]]], ['Q', 'rail', [[2000, 2000], [2000, 4000]]]]);
  const crossed = drawnOf([line('rail', 'P', [[0, 0], [4000, 0]], { slot: 0 }), line('rail', 'Q', [[2000, 4000], [2000, -1000]], { slot: 0 })]);
  assert.ok(sev(detectCrossing(crossed, apart, railJunctions(apart)), 'relation-crossing').includes('fault'), 'drawn crossing');
  const kept = drawnOf([line('rail', 'P', [[0, 0], [4000, 0]], { slot: 0 }), line('rail', 'Q', [[2000, 2000], [2000, 4000]], { slot: 0 })]);
  assert.deepEqual(detectCrossing(kept, apart, railJunctions(apart)).findings, []);
  // The tracks cross; the drawing stops Q 30 m short of P.
  const real = truthOf([['P', 'rail', [[0, 0], [4000, 0]]], ['Q', 'rail', [[2000, -2000], [2000, 2000]]]]);
  const short = drawnOf([line('rail', 'P', [[0, 0], [4000, 0]], { slot: 0 }), line('rail', 'Q', [[2000, -2000], [2000, -30]], { slot: 0 })]);
  assert.ok(sev(detectCrossing(short, real, railJunctions(real)), 'relation-crossing').length >= 1, 'a real crossing drawn as none');
  const whole = drawnOf([line('rail', 'P', [[0, 0], [4000, 0]], { slot: 0 }), line('rail', 'Q', [[2000, -2000], [2000, 2000]], { slot: 0 })]);
  assert.deepEqual(detectCrossing(whole, real, railJunctions(real)).findings, []);
});

test('bundle-flip: two lines that swap sides along a bundle are found; steady order is not', () => {
  const along = [[0, 0], [4000, 0]];
  const steady = drawnOf([line('rail', 'A', along, { slot: -1 }), line('rail', 'B', along, { slot: 0 }), line('rail', 'C', along, { slot: 1 })]);
  assert.deepEqual(sev(detectBundle(steady, truthOf([])), 'bundle-flip'), []);
  // B starts to the right of A and, at the middle, slides across to A's left.
  const flipped = drawnOf([line('rail', 'A', along, { slot: -1 }), line('rail', 'B', [[0, 0], [2000, 0]], { slot: 0 }), line('rail', 'B', [[2000, 0], [4000, 0]], { slot: -2 }), line('rail', 'C', along, { slot: 1 })]);
  assert.ok(sev(detectBundle(flipped, truthOf([])), 'bundle-flip').length >= 1);
});

test('bundle-join: a line that leaves on the side it is not on is found; leaving from its own side is not', () => {
  // A and B run together east; at x = 2000 B turns off to the north (the left of the way east).
  const A = (slot) => line('rail', 'A', [[0, 0], [4000, 0]], { slot });
  const B = (slot) => line('rail', 'B', [[0, 0], [2000, 0], [2800, 600]], { slot });
  const bad = detectBundle(drawnOf([A(-1), B(1)]), truthOf([])); // B is on the right of A, leaves left: crosses A
  assert.ok(sev(bad, 'bundle-join').length >= 1);
  const ok = detectBundle(drawnOf([A(1), B(-1)]), truthOf([])); // B is on the left, leaves left
  assert.deepEqual(sev(ok, 'bundle-join'), []);
});

test('bundle-gap: lines half a pitch apart over a long shared stretch are found; a pitch apart is not (#159)', () => {
  const along = [[0, 0], [4000, 0]];
  const steady = drawnOf([line('rail', 'A', along, { slot: -1 }), line('rail', 'B', along, { slot: 0 })]); // one pitch apart: designed
  assert.deepEqual(sev(detectBundle(steady, truthOf([])), 'bundle-gap'), []);
  const close = drawnOf([line('rail', 'A', along, { slot: -0.5 }), line('rail', 'B', along, { slot: 0 })]); // half a pitch: ink overlaps
  assert.ok(sev(detectBundle(close, truthOf([])), 'bundle-gap').length >= 1);
});

test('transfer-false: a line drawn through a station it does not serve, and a through line drawn broken, are found; clear drawings are not', () => {
  const truth = truthOf([['R1', 'rail', [[0, 0], [4000, 0]]], ['R2', 'rail', [[0, 0], [4000, 0]]]], [realStation(1, 'R1', [2000, 0])]);
  const through = drawnOf([line('rail', 'R1', [[0, 0], [4000, 0]], { slot: 0 }), line('rail', 'R2', [[0, 0], [4000, 0]], { slot: 0 }), station(1, 'R1', [2000, 0])]);
  assert.ok(sev(detectTransfer(through, truth), 'transfer-false').includes('fault'), 'R2 passes through the mark');
  const clear = drawnOf([line('rail', 'R1', [[0, 0], [4000, 0]], { slot: 0 }), line('rail', 'R2', [[0, -400], [4000, -400]], { slot: 0 }), station(1, 'R1', [2000, 0])]);
  assert.deepEqual(sev(detectTransfer(clear, truth), 'transfer-false'), []);
  const broken = drawnOf([line('rail', 'R1', [[0, 0], [2000, 0]], { slot: 0 }), station(1, 'R1', [2000, 0])]);
  assert.ok(sev(detectTransfer(broken, truth), 'transfer-false').includes('fault'), 'R1 goes on in fact');
  const ends = truthOf([['R1', 'rail', [[0, 0], [2000, 0]]]], [realStation(1, 'R1', [2000, 0])]);
  assert.deepEqual(sev(detectTransfer(broken, ends), 'transfer-false'), [], 'the real line ends there too');
});

test('spacing-off: one station drawn far out of step along its line is found; even spacing is not', () => {
  const at = [0, 1000, 2000, 3000, 4000, 5000].map((x) => [x, 0]);
  const truth = truthOf([['R', 'rail', [[0, 0], [5000, 0]]]], at.map((p, i) => realStation(i + 1, 'R', p)));
  const even = detectSpacing(drawnOf(at.map((p, i) => station(i + 1, 'R', [p[0] + 10, p[1]]))), truth);
  assert.deepEqual(even.findings, []);
  assert.ok(even.judged >= 4);
  const bunched = at.map((p, i) => station(i + 1, 'R', i === 3 ? [2400, 0] : p)); // 4th station pulled back toward the 3rd
  const r = detectSpacing(drawnOf(bunched), truth);
  assert.ok(sev(r, 'spacing-off').includes('fault'), '400 m drawn for 1000 m');
});

test('findings have the suite shape', () => {
  const at = [[0, 0], [800, 0], [1600, 0], [2400, 0], [3200, 0], [4000, 0]];
  const truth = truthOf([['R', 'rail', [[0, 0], [4000, 0]]]], at.map((p, i) => realStation(i + 1, 'R', p)));
  const f = detectPosition(drawnOf(at.map((p, i) => station(i + 1, 'R', i === 2 ? [800, 800] : p))), truth).findings[0];
  for (const k of ['kind', 'rule', 'drawing', 'target', 'key', 'severity', 'text', 'measure', 'threshold', 'view', 'evidence', 'crop']) assert.ok(f[k] !== undefined, k);
  assert.equal(f.evidence.rings.length, 2);
  assert.equal(f.evidence.box.length, 4);
});
