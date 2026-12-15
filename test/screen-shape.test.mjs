// The shape checks on made-up streets (qa/screen/shape.mjs): each planted fault is found, and
// the clean version of the same scene raises nothing of that kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDrawn, buildTruth } from '../qa/screen/lib/shape-ctx.mjs';
import { makeProj } from '../qa/screen/lib/shape-geo.mjs';
import { SHAPE_CONFIG } from '../qa/screen/lib/shape-config.mjs';
import { detectDirection } from '../qa/screen/detect/shape-direction.mjs';
import { detectJoin, detectSide, truthJunctions } from '../qa/screen/detect/shape-join.mjs';
import { detectJump } from '../qa/screen/detect/shape-jump.mjs';
import { detectRail } from '../qa/screen/detect/shape-rail.mjs';
import { detectKept } from '../qa/screen/detect/shape-kept.mjs';

const LAT0 = 40;
const proj = makeProj(LAT0);
const [OX, OY] = proj.xy([-105, 40]);
/** Metres east and north of a made-up origin, as lon/lat. */
const ll = (pts) => pts.map(([x, y]) => proj.ll([OX + x, OY + y]));
const line = (kind, routes, pts, extra = {}) => ({ type: 'Feature', properties: { kind, routes, route: routes, cls: 'c15', ...extra }, geometry: { type: 'LineString', coordinates: ll(pts) } });
const truthOf = (routes, marks = []) => buildTruth({ lat0: LAT0, routes: routes.map(([route, mode, pts, wk = 15]) => ({ route, mode, wk, lines: Array.isArray(pts[0][0]) ? pts.map(ll) : [ll(pts)] })), marks: marks.map((m) => ({ ...m, p: ll([m.at])[0] })) });
const drawnOf = (features, zoom, id = 't') => buildDrawn({ id, features, proj, zoom, lat0: LAT0 });
const kinds = (r) => r.findings.map((f) => f.kind);

test('a drawn line turned off the real streets is shape-direction; drawn along them it is not', () => {
  // The real streets: a grid 120 m apart, east-west and north-south, all one route's.
  const grid = [];
  for (let k = 0; k <= 60; k++) grid.push([[0, k * 120], [7200, k * 120]], [[k * 120, 0], [k * 120, 7200]]);
  const truth = truthOf([['A', 'bus', grid]]);
  // Bad: six straight lines at 30 degrees across it (never more than half a block from a street).
  const slant = [0, 1, 2, 3, 4, 5].map((k) => line('bus', 'A', [[0, k * 1200 - 3000 + 0], [7200, k * 1200 - 3000 + 7200 * Math.tan(Math.PI / 6)]]));
  const bad = detectDirection(drawnOf(slant, 12), truth);
  assert.ok(kinds(bad).includes('shape-direction'), 'the 30 degree lines are found');
  // Clean: six lines along the east-west streets.
  const along = [1, 11, 21, 31, 41, 51].map((k) => line('bus', 'A', [[0, k * 120], [7200, k * 120]]));
  const clean = detectDirection(drawnOf(along, 12), truth);
  assert.deepEqual(kinds(clean).filter((k) => k === 'shape-direction'), []);
  const [wBad, wClean] = [bad.windows, clean.windows].map((ws) => Math.max(...ws.map((w) => w.resemblance)));
  assert.ok(wBad < wClean, `resemblance falls when the pattern is wrong (${wBad.toFixed(2)} against ${wClean.toFixed(2)})`);
});

test('a line moved off its street is shape-off; on the street it is not', () => {
  const truth = truthOf([['A', 'bus', [[0, 0], [12000, 0]]]]);
  const moved = detectDirection(drawnOf([line('bus', 'A', [[0, 900], [12000, 900]])], 12), truth);
  assert.ok(kinds(moved).includes('shape-off'));
  const home = detectDirection(drawnOf([line('bus', 'A', [[0, 10], [12000, 10]])], 12), truth);
  assert.ok(!kinds(home).includes('shape-off'));
});

test('lines that meet where no routes meet are shape-join; real crossings drawn apart are too', () => {
  // A and B run two kilometres apart and never meet; the drawing joins them with a spur end.
  const truth = truthOf([['A', 'bus', [[0, 0], [6000, 0]]], ['B', 'bus', [[0, 2000], [6000, 2000]]]]);
  const joined = drawnOf([line('bus', 'A', [[0, 0], [3000, 0], [3000, 1990]]), line('bus', 'B', [[0, 2000], [6000, 2000]])], 12);
  const r = detectJoin(joined, truth, truthJunctions(truth, truth.routeSet));
  assert.ok(r.findings.some((f) => f.measure['false-junction']), 'the junction that does not exist');
  const apart = drawnOf([line('bus', 'A', [[0, 0], [6000, 0]]), line('bus', 'B', [[0, 2000], [6000, 2000]])], 12);
  assert.deepEqual(detectJoin(apart, truth, truthJunctions(truth, truth.routeSet)).findings, []);
  // C and D cross in fact; D is drawn ending 100 m short of C (7 px at this zoom, more than the two lines' widths) so they are not joined.
  const cross = truthOf([['C', 'bus', [[0, 0], [4000, 0]]], ['D', 'bus', [[2000, -2000], [2000, 2000]]]]);
  const drawnApart = drawnOf([line('bus', 'C', [[0, 0], [4000, 0]]), line('bus', 'D', [[2020, -2000], [2020, -100]])], 12);
  const a = detectJoin(drawnApart, cross, truthJunctions(cross, cross.routeSet));
  assert.ok(a.findings.some((f) => f.measure['drawn-apart']), 'a real crossing drawn apart');
  const together = drawnOf([line('bus', 'C', [[0, 0], [4000, 0]]), line('bus', 'D', [[2000, -2000], [2000, 2000]])], 12);
  assert.deepEqual(detectJoin(together, cross, truthJunctions(cross, cross.routeSet)).findings, []);
});

test('a stop drawn on the wrong side of its line is shape-side; the right side is not', () => {
  const truth = truthOf([['A', 'bus', [[0, 0], [2000, 0]]]], [{ kind: 'stop', id: 's1', at: [1000, 8], routes: ['A'] }]);
  const stop = (y) => ({ type: 'Feature', properties: { kind: 'stop', id: 's1', routes: 'A' }, geometry: { type: 'Point', coordinates: ll([[1000, y]])[0] } });
  const wrong = detectSide(drawnOf([line('bus', 'A', [[0, 0], [2000, 0]]), stop(-3)], 16), truth);
  assert.ok(kinds(wrong).includes('shape-side'));
  const right = detectSide(drawnOf([line('bus', 'A', [[0, 0], [2000, 0]]), stop(3)], 16), truth);
  assert.deepEqual(right.findings, []);
  assert.equal(right.judged, 1, 'and it was judged, not skipped');
});

test('a route that jumps between two drawings is shape-jump; one that stays is not', () => {
  const lo = drawnOf([line('bus', 'A', [[0, 0], [6000, 0]])], 12, 'lo');
  const jumped = drawnOf([line('bus', 'A', [[0, 150], [6000, 150]])], 12, 'hi'); // 10 px at this zoom
  assert.ok(kinds(detectJump(lo, jumped)).includes('shape-jump'));
  const same = drawnOf([line('bus', 'A', [[0, 15], [6000, 15]])], 12, 'hi'); // 1 px
  assert.deepEqual(detectJump(lo, same).findings, []);
  const split = drawnOf([line('bus', 'A', [[0, 105], [6000, 105]]), line('bus', 'A', [[0, -105], [6000, -105]])], 12, 'hi'); // one road, two carriageways
  assert.deepEqual(detectJump(lo, split).findings, []);
  const gone = drawnOf([line('bus', 'A', [[0, 1500], [6000, 1500]])], 12, 'hi'); // left out here: allowed
  assert.deepEqual(detectJump(lo, gone).findings, []);
});

test('a kinked rail line is shape-rail; a straight one is not', () => {
  const track = [[0, 0], [8000, 0]];
  const truth = truthOf([['R', 'rail', track]]);
  const wobble = [];
  for (let x = 0; x <= 8000; x += 100) wobble.push([x, 30 * Math.sin((x / 400) * 2 * Math.PI)]);
  const bad = detectRail(drawnOf([line('rail', 'R', wobble)], 12), truth);
  assert.ok(kinds(bad).includes('shape-rail'), 'the wobble');
  assert.ok(bad.findings.some((f) => f.measure.bends >= 2));
  const away = detectRail(drawnOf([line('rail', 'R', [[0, 120], [8000, 120]])], 12), truth);
  assert.ok(away.findings.some((f) => f.measure.sidewaysPx > 0), 'a line off the track');
  const ok = detectRail(drawnOf([line('rail', 'R', [[0, 5], [8000, 5]])], 12), truth);
  assert.deepEqual(ok.findings, []);
});

test('a short rail piece far from any track is shape-rail; short pieces near it are not', () => {
  const truth = truthOf([['R', 'rail', [[0, 0], [8000, 0]]]]);
  // 300 m (~10 px at zoom 12, under the window rule's 16 px run) floating 600 m off the track.
  const stray = detectRail(drawnOf([line('rail', 'R', [[0, 0], [8000, 0]]), line('rail', 'R', [[2000, 600], [2300, 600]])], 12), truth);
  assert.ok(stray.findings.some((f) => f.measure.strayPiece), 'the stray piece');
  const home = detectRail(drawnOf([line('rail', 'R', [[0, 0], [8000, 0]]), line('rail', 'R', [[2000, 5], [2300, 5]])], 12), truth);
  assert.deepEqual(home.findings.filter((f) => f.measure.strayPiece), [], 'a short piece on the track');
  // 150 m off (~10 px at zoom 12, where a px is ~14.6 m): inside the smoothing range the
  // triage judged fine, so not a stray.
  const smoothed = detectRail(drawnOf([line('rail', 'R', [[0, 0], [8000, 0]]), line('rail', 'R', [[2000, 150], [2300, 150]])], 12), truth);
  assert.deepEqual(smoothed.findings.filter((f) => f.measure.strayPiece), [], 'a short piece at smoothing distance');
});

test('a frequent street left out while a quiet one is kept is a shape-kept note', () => {
  const truth = truthOf([['F', 'bus', [[0, 0], [6000, 0]], 10], ['Q', 'bus', [[0, 1500], [6000, 1500]], 60]]);
  const drawn = drawnOf([line('bus', 'Q', [[0, 1500], [6000, 1500]])], 12);
  const r = detectKept(drawn, truth);
  assert.ok(r.findings.length > 0 && r.findings.every((f) => f.severity === 'note'));
  const both = drawnOf([line('bus', 'Q', [[0, 1500], [6000, 1500]]), line('bus', 'F', [[0, 0], [6000, 0]])], 12);
  assert.deepEqual(detectKept(both, truth).findings, []);
});

test('findings have the suite shape', () => {
  const truth = truthOf([['A', 'bus', [[0, 0], [12000, 0]]]]);
  const [f] = detectDirection(drawnOf([line('bus', 'A', [[0, 900], [12000, 900]])], 12, '1.5'), truth).findings;
  assert.equal(f.kind, 'shape-off');
  assert.equal(f.drawing, '1.5');
  assert.equal(f.theme, null);
  assert.equal(f.key, `${f.kind}|1.5|${f.target}`);
  assert.match(f.target, /^-?\d+\.\d+,-?\d+\.\d+$/);
  assert.ok(['fault', 'note'].includes(f.severity) && f.text && f.measure && f.threshold && f.view.zoom === 12 && f.crop.startsWith('pairs/'));
});

test('direction is judged at two window sizes: a small wrong patch in a large right area is found by the small window only', () => {
  const grid = [];
  for (let k = 0; k <= 60; k++) grid.push([[0, k * 120], [7200, k * 120]], [[k * 120, 0], [k * 120, 7200]]);
  const truth = truthOf([['A', 'bus', grid]]);
  // Right: every east-west street along east-west streets across the whole area.
  const right = Array.from({ length: 61 }, (_, k) => line('bus', 'A', [[0, 120 * k], [7200, 120 * k]]));
  // Wrong: a dense patch, 1.2 km across, of six lines at 30 degrees (never far from a street).
  const patch = Array.from({ length: 6 }, (_, k) => line('bus', 'A', [[3000, 3000 + k * 200], [4200, 3000 + k * 200 + 1200 * Math.tan(Math.PI / 6)]]));
  const both = detectDirection(drawnOf([...right, ...patch], 12), truth);
  const found = both.findings.filter((f) => f.kind === 'shape-direction');
  assert.ok(found.length > 0 && found.every((f) => f.measure.size === 'quarter'), 'found, by the quarter-screen window');
  // The same scene judged at the large size alone (the small window switched off) is clean.
  const off = { ...SHAPE_CONFIG, direction: { ...SHAPE_CONFIG.direction, quarter: { ...SHAPE_CONFIG.direction.quarter, shareOver: Infinity } } };
  const big = detectDirection(buildDrawn({ id: 't', features: [...right, ...patch], proj, zoom: 12, lat0: LAT0, cfg: off }), truth);
  assert.deepEqual(big.findings.filter((f) => f.kind === 'shape-direction'), [], 'missed by the large window alone');
  // And the right area alone raises nothing at either size.
  assert.deepEqual(detectDirection(drawnOf(right, 12), truth).findings.filter((f) => f.kind === 'shape-direction'), []);
});
