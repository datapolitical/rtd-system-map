// Rail lines, ends, marks and bus numbers: the pure measures (qa/screen/lines.mjs) on drawn pictures, and the detectors on made-up records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeImage, setPx } from '../qa/screen/pixels.mjs';
import { resample, shapeOf, traceGuide, measureRail, measureEnds, inkUnion, numberAngle, numbersByClass, markLineDistance, dataShape, L } from '../qa/screen/lines.mjs';
import { colourMask } from '../qa/screen/pixels.mjs';
import { CONFIG } from '../qa/screen/config.mjs';
import { endDetached, lineWobble, lineGap, markCovered, markOffLine, numberRotated, numberSparse } from '../qa/screen/detect/lines.mjs';
import { differences } from '../qa/screen/arrival.mjs';
import { PLANTS } from '../qa/screen/plant.mjs';

const DPR = 3, W = 200, H = 120; // css px
const RED = [255, 0, 0];
/** A flat-colour picture with a line (css px polyline) of width `wd` css px drawn by stamping discs. */
function draw(path, wd = 3, skip = () => false) {
  const img = makeImage(W * DPR, H * DPR);
  for (const p of resample(path, 0.25)) {
    if (skip(p)) continue;
    const r = (wd / 2) * DPR;
    for (let dy = -Math.ceil(r); dy <= r; dy++) for (let dx = -Math.ceil(r); dx <= r; dx++) {
      if (dx * dx + dy * dy <= r * r) { const x = Math.round(p.x * DPR + dx), y = Math.round(p.y * DPR + dy); if (x >= 0 && y >= 0 && x < img.w && y < img.h) setPx(img, x, y, RED); }
    }
  }
  return img;
}
const size = { w: W, h: H, dpr: DPR };
const straight = [[10, 60], [190, 60]];
const arc = Array.from({ length: 91 }, (_, i) => { const a = (i / 90) * Math.PI * 0.6; return [30 + 120 * Math.sin(a), 100 - 80 * (1 - Math.cos(a))]; });
const zig = (() => { const out = []; for (let x = 10; x <= 190; x += 3) out.push([x, 60 + (Math.round((x - 10) / 3) % 2 ? 3 : -3)]); return out; })();

test('resample walks a polyline at a fixed step', () => {
  const r = resample([[0, 0], [10, 0], [10, 10]], 1);
  assert.equal(r.length, 21);
  assert.deepEqual([r[10].x, r[10].y, r[15].x, r[15].y], [10, 0, 10, 5]);
});

test('shapeOf: a straight line and a clean curve score near 0, a zig-zag scores high', () => {
  const norm = (pts) => resample(pts, 1).map((p) => ({ x: p.x, y: p.y, s: p.s }));
  const s = shapeOf(norm(straight)), c = shapeOf(norm(arc)), z = shapeOf(norm(zig));
  assert.equal(s.altLen, 0); assert.ok(Math.max(...s.devs) < 0.01);
  assert.equal(c.altLen, 0); assert.ok(Math.max(...c.devs) < 0.5, `curve ${Math.max(...c.devs)}`);
  assert.ok(z.altLen / z.len > 0.2, `zigzag share ${z.altLen / z.len}`);
  assert.ok(Math.max(...z.devs) > 1.5);
  // One sharp corner is not a wobble: the heading turns once.
  const corner = shapeOf(norm([[10, 100], [100, 100], [100, 10]]));
  assert.equal(corner.altLen, 0);
});

test('traceGuide finds the centre and width of the ink, offset from its guide, and the break', () => {
  const img = draw([[10, 60], [190, 64]], 3, (p) => p.x > 90 && p.x < 100);
  const mask = colourMask(img, RED);
  const guide = [[10, 62], [190, 66]]; // 2 px off: the ink is still found
  const t = traceGuide(mask, img.w, img.h, DPR, guide);
  const ink = t.filter((q) => q.ink);
  assert.ok(ink.length > 150);
  const mid = ink[40];
  assert.ok(Math.abs(mid.width - 3) < 0.6, `width ${mid.width}`);
  assert.ok(Math.abs(mid.c + 2) < 0.6, `centre offset ${mid.c}`);
  const gap = t.filter((q) => !q.ink && !q.off);
  assert.ok(gap.length >= 6 && gap.length <= 12, `gap samples ${gap.length}`);
});

test('measureRail: width, wobble, gap between stations, and the build geometry beside the trace', () => {
  const kink = [[10, 60], [70, 60]];
  zig.forEach((p) => kink.push(p));
  const img = draw(zig.concat([[190, 60]]).length ? [[10, 60], [60, 60], ...zig.filter((p) => p[0] > 60 && p[0] < 130), [130, 60], [190, 60]] : []);
  const guide = [[10, 60], [190, 60]];
  const m = measureRail({ R: img, routeColours: { A: '#ff0000' }, dataLines: [{ route: 'A', i: 0, px: guide }], stations: [{ id: 1, lines: 'A', px: [20, 60] }, { id: 2, lines: 'A', px: [180, 60] }], size });
  const a = m.rail[0];
  assert.ok(Math.abs(a.width.median - 3) < 0.6);
  assert.ok(a.trace.maxDev > 1, `stray ${a.trace.maxDev}`);
  assert.equal(a.data.maxDev, 0, 'the geometry as built is straight');
  // The same line with a piece missing: one gap, between the stations.
  const gapped = draw(straight, 3, (p) => p.x > 80 && p.x < 100);
  const g = measureRail({ R: gapped, routeColours: { A: '#ff0000' }, dataLines: [{ route: 'A', i: 0, px: guide }], stations: [{ id: 1, lines: 'A', px: [20, 60] }, { id: 2, lines: 'A', px: [180, 60] }], size }).rail[0];
  assert.equal(g.gaps.length, 1);
  assert.ok(g.gaps[0].betweenStations && Math.abs(g.gaps[0].len - 20) < 4, JSON.stringify(g.gaps));
  // A break past the last station is not between stations.
  const far = measureRail({ R: gapped, routeColours: { A: '#ff0000' }, dataLines: [{ route: 'A', i: 0, px: guide }], stations: [{ id: 1, lines: 'A', px: [20, 60] }, { id: 2, lines: 'A', px: [70, 60] }], size }).rail[0];
  assert.equal(far.gaps[0].betweenStations, false);
});

test('measureEnds: distance from where the ink stops to the badge edge, and whether ground shows', () => {
  const img = draw([[10, 60], [150, 60]]); // ink stops at x = 150; the build's line runs to 170
  const guide = [[10, 60], [170, 60]];
  const I = makeImage(W * DPR, H * DPR);
  const badge = { route: 'A', id: 7, cx: 180, cy: 60, r: 8 };
  for (let y = 0; y < H * DPR; y++) for (let x = 0; x < W * DPR; x++) if (Math.hypot(x / DPR - 180, y / DPR - 60) <= 8) setPx(I, x, y, [200, 200, 0]);
  const stations = [{ id: 7, lines: 'A', px: [170, 60], end: true }];
  const m = measureRail({ R: img, routeColours: { A: '#ff0000' }, dataLines: [{ route: 'A', i: 0, px: guide }], stations, size });
  const ends = measureEnds({ ends: [{ route: 'A', i: 0, px: [170, 60], toward: [169, 60] }], pieces: m.pieces, stations, badges: [badge], markBoxes: new Map(), inkMask: inkUnion(img, I, img.w, img.h), size });
  assert.equal(ends.length, 1);
  assert.ok(Math.abs(ends[0].inkShort - 20) < 1.5, `ink stops ${ends[0].inkShort} px before the build's end`);
  assert.ok(Math.abs(ends[0].toBadge - (30 - 8)) < 1.5, `to badge ${ends[0].toBadge}`);
  assert.ok(ends[0].ground > 0.9);
  // The same line drawn to the badge: gap 0.
  const full = draw([[10, 60], [172, 60]]);
  const m2 = measureRail({ R: full, routeColours: { A: '#ff0000' }, dataLines: [{ route: 'A', i: 0, px: guide }], stations, size });
  const e2 = measureEnds({ ends: [{ route: 'A', i: 0, px: [170, 60], toward: [169, 60] }], pieces: m2.pieces, stations, badges: [badge], markBoxes: new Map(), inkMask: inkUnion(full, I, full.w, full.h), size })[0];
  assert.ok(e2.toBadge < 3 && e2.ground === 0, JSON.stringify(e2));
});

test('markLineDistance, numberAngle, numbersByClass, dataShape', () => {
  const traces = { A: Array.from({ length: 100 }, (_, i) => ({ x: 10 + i, y: 60 })) };
  assert.equal(markLineDistance({ box: [50, 56, 10, 10], lines: 'A B' }, traces, []).d, 1);
  assert.equal(markLineDistance({ box: [50, 56, 10, 10], lines: 'A' }, traces, []).radius, 5);
  assert.equal(markLineDistance({ box: [0, 0, 4, 4], lines: '' }, traces, []), null);
  assert.equal(numberAngle([48, 58, 10, 6], [[0, 60], [100, 60]]), 0);
  assert.equal(numberAngle([48, 58, 10, 6], [[100, 0], [0, 100]]), 45);
  assert.equal(numberAngle([48, 58, 10, 6], [[50, 0], [50, 100]]), 90);
  const by = numbersByClass([{ cls: 'c15', px: [[0, 10], [400, 10]] }, { cls: 'c15', px: [[0, 500], [0, 700]] }, { cls: 'c5', px: [[0, 20], [100, 20]] }], [{ cls: 'c15' }], 402, 654);
  assert.equal(by.c15.len, 600); assert.equal(by.c15.perNumber, 600); assert.equal(by.c5.n, 0);
  assert.equal(dataShape([straight], W, H).maxDev, 0);
});

// ---- detectors on made-up records
const rec = (o = {}) => ({ id: 'v', set: 'grid', theme: 'dark', viewport: 'phone-bars', size: { w: 402, h: 654, dpr: 3 }, camera: { requested: { zoom: 9.7, lat: 39.7, lon: -105 }, actual: { zoom: 9.7, lat: 39.7, lon: -105 } }, drawing: 0, controls: [], labels: [], marks: [], rail: [], ends: [], ...o });
const rail = (o = {}) => ({ route: 'N', trace: { len: 300, wobble: 0, maxDev: 0.4, p95Dev: 0.3 }, data: { wobble: 0, maxDev: 0.3 }, gaps: [], centre: [[[10, 10], [200, 300]]], ...o });

test('end-detached: ground between a line and its badge fires, a line that meets it does not', () => {
  const end = (o = {}) => ({ route: 'N', station: 5, ink: [100, 200], badge: { at: [100, 170], r: 7 }, toBadge: 23, toMark: 0, inkShort: 0, ground: 0.8, ...o });
  assert.equal(endDetached([rec({ ends: [end()] })], CONFIG).length, 1);
  assert.equal(endDetached([rec({ ends: [end({ toBadge: 2, ground: 0 })] })], CONFIG).length, 0);
  assert.equal(endDetached([rec({ ends: [end({ ground: 0.1 })] })], CONFIG).length, 0, 'something else fills the way: not ground');
  assert.equal(endDetached([rec({ ends: [end({ badge: null, toBadge: null })] })], CONFIG).length, 0, 'no badge');
  assert.equal(endDetached([rec({ ends: [end()] })], CONFIG)[0].route, 'N');
});

test('line-wobble: turns back and forth, strays, or ripples beyond the build; clean curves do not fire', () => {
  assert.equal(lineWobble([rec({ rail: [rail()] })], CONFIG).length, 0);
  assert.equal(lineWobble([rec({ rail: [rail({ trace: { len: 300, wobble: 0.3, maxDev: 1, p95Dev: 1 } })] })], CONFIG)[0].level, 'turns');
  const stray = lineWobble([rec({ rail: [rail({ trace: { len: 300, wobble: 0, maxDev: 2.5, p95Dev: 2 }, data: { wobble: 0, maxDev: 2.4 } })] })], CONFIG)[0];
  assert.equal(stray.level, 'stray'); assert.equal(stray.measure.source, 'drawing');
  const ripple = lineWobble([rec({ rail: [rail({ trace: { len: 300, wobble: 0, maxDev: 1.5, p95Dev: 1 }, data: { wobble: 0, maxDev: 0.4 } })] })], CONFIG)[0];
  assert.equal(ripple.level, 'ripple'); assert.equal(ripple.measure.source, 'rendering');
  assert.equal(lineWobble([rec({ rail: [rail({ trace: { len: 20, wobble: 0.9, maxDev: 5, p95Dev: 5 } })] })], CONFIG).length, 0, 'too short to judge');
});

test('line-gap: a break between stations fires; one past the last station does not', () => {
  const gap = (o = {}) => ({ at: [100, 100], len: 20, betweenStations: true, ...o });
  assert.equal(lineGap([rec({ rail: [rail({ gaps: [gap()] })] })], CONFIG).length, 1);
  assert.equal(lineGap([rec({ rail: [rail({ gaps: [gap({ betweenStations: false })] })] })], CONFIG).length, 0);
  assert.equal(lineGap([rec({ rail: [rail({ gaps: [gap({ len: 1.5 })] })] })], CONFIG).length, 0);
});

test('mark-covered and mark-off-line', () => {
  const mk = (o = {}) => ({ key: 'station-0|1,1', cls: 'station', id: 3, lines: 'A', box: [10, 10, 9, 9], ink: 1, line: { d: 0.5, route: 'A', radius: 4.5, from: 'ink' }, ...o });
  assert.equal(markCovered([rec({ marks: [mk()] })], CONFIG).length, 0);
  assert.equal(markCovered([rec({ marks: [mk({ ink: 0.8 })] })], CONFIG).length, 1);
  assert.equal(markCovered([rec({ marks: [mk({ ink: 0.2, cls: 'airport-plane' })] })], CONFIG).length, 0, 'only station marks and badges');
  assert.equal(markOffLine([rec({ marks: [mk()] })], CONFIG).length, 0);
  assert.equal(markOffLine([rec({ marks: [mk({ line: { d: 12, route: 'A', radius: 4.5, from: 'ink' } })] })], CONFIG).length, 0, 'near the screen edge: not judged');
  assert.equal(markOffLine([rec({ marks: [mk({ box: [100, 100, 9, 9], line: { d: 12, route: 'A', radius: 4.5, from: 'ink' } })] })], CONFIG).length, 1);
  assert.equal(markCovered([rec({ marks: [mk({ ink: 0.3, box: [0, 100, 5, 9] })] })], CONFIG).length, 0, 'clipped by the edge');
});

test('number-rotated and number-sparse are notes', () => {
  const num = (angle) => ({ cls: 'bus-number', text: '15', box: [10, 10, 12, 8], angle });
  assert.equal(numberRotated([rec({ labels: [num(10), num(30)] })], CONFIG).length, 0);
  const r = numberRotated([rec({ labels: [num(62)] })], CONFIG);
  assert.equal(r.length, 1); assert.equal(r[0].severity, 'note');
  const nums = (byClass) => rec({ numbers: { available: true, byClass } });
  assert.equal(numberSparse([nums({ c15: { len: 1500, n: 1, perNumber: 1500 } })], CONFIG).length, 1);
  assert.equal(numberSparse([nums({ c15: { len: 1500, n: 3, perNumber: 500 } })], CONFIG).length, 0);
  assert.equal(numberSparse([nums({ c15: { len: 300, n: 0, perNumber: null } })], CONFIG).length, 0, 'under one screen of line: nothing owed');
  assert.equal(numberSparse([rec({ numbers: { available: false, byClass: {} } })], CONFIG).length, 0, 'a drawing with no numbers');
  assert.equal(numberSparse([nums({ c15: { len: 1500, n: 1 } })], CONFIG)[0].severity, 'note');
});

test('arrival: a label or mark present one way only is a difference', () => {
  const lab = (text, x) => ({ cls: 'name', text, box: [x, 100, 40, 9], px: 400, stable: true });
  const a = rec({ labels: [lab('Alameda', 10), lab('Evans', 60)], marks: [{ cls: 'station', id: 1, box: [5, 5, 8, 8], ink: 1 }] });
  const b = rec({ labels: [lab('Alameda', 12)], marks: [] });
  const d = differences(a, b);
  assert.deepEqual(d.map((x) => `${x.kind}:${x.text ?? x.id}:${x.side}`).sort(), ['label:Evans:move only', 'mark:1:move only']);
  assert.equal(differences(a, a).length, 0);
});

test('every stage-3 detector has a plant', () => {
  const kinds = new Set(PLANTS.map((p) => p.kind));
  for (const k of ['end-detached', 'line-wobble', 'line-gap', 'mark-covered', 'mark-off-line']) assert.ok(kinds.has(k), k);
});
