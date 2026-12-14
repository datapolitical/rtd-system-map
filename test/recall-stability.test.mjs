// The stability tier (qa/recall/stability.mjs): each kind catches its
// deliberately induced fault and its clean control raises nothing, and each
// real stability find in the ledger is reproduced. Plain Node: no browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARRIVAL, DRAWING_GAP, FLICKER, LABEL_PAN, LOST_TAP,
  drawingGaps, labelPan, lostTaps, runStability, stabilitySummary,
} from '../qa/recall/stability.mjs';
import { flickers } from '../qa/screen/phone/flicker.mjs';
import { differences } from '../qa/screen/arrival.mjs';

const SIZE = { w: 402, h: 654 };
const label = (text, box, extra = {}) => ({ cls: 'name', text, box, px: 400, stable: true, ...extra });

test('flicker: the recorded name gone at one step is caught, the recorded steady series is not', () => {
  assert.equal(flickers(FLICKER.clean.steps, FLICKER.clean.size).length, 0);
  const f = flickers(FLICKER.planted.steps, FLICKER.planted.size);
  assert.equal(f.length, 1);
  assert.equal(f[0].key, 'name|1.0|Alameda');
  assert.deepEqual(f[0].goneAt, [14.4]);
});

test('flicker: a synthetic shown-gone-shown name is caught with the zoom it went missing at', () => {
  const step = (zoom, keys) => ({ zoom, drawing: 3, lat: 39.7, lon: -105, items: keys.map((k) => ({ key: k, cls: 'name', text: k, lon: -105, lat: 39.7 })) });
  const clean = [step(12.0, ['X', 'Y']), step(12.1, ['X', 'Y']), step(12.2, ['X', 'Y']), step(12.3, ['X', 'Y'])];
  const planted = [step(12.0, ['X', 'Y']), step(12.1, ['X']), step(12.2, ['X', 'Y']), step(12.3, ['X', 'Y'])];
  assert.equal(flickers(clean, SIZE).length, 0);
  const f = flickers(planted, SIZE);
  assert.equal(f.length, 1);
  assert.equal(f[0].key, 'Y');
  assert.deepEqual(f[0].goneAt, [12.1]);
});

test('arrival-differs: the recorded hidden link label is caught, the recorded clean pair is not', () => {
  assert.equal(differences(ARRIVAL.clean.move, ARRIVAL.clean.link).length, 0);
  const d = differences(ARRIVAL.planted.move, ARRIVAL.planted.link);
  assert.deepEqual(d.map((x) => `${x.kind}:${x.text ?? x.id}:${x.side}`).sort(), ['label:Alameda:move only']);
});

test('arrival-differs: a synthetic moved-vs-linked pair is caught on both sides, identical records are not', () => {
  const screen = ({ labels = [], marks = [] } = {}) => ({ labels, marks });
  const mark = (id, box) => ({ cls: 'station', id, box, ink: 1 });
  const clean = {
    move: screen({ labels: [label('Alameda', [40, 100, 60, 10])], marks: [mark(1, [20, 100, 8, 8])] }),
    link: screen({ labels: [label('Alameda', [40, 100, 60, 10])], marks: [mark(1, [20, 100, 8, 8])] }),
  };
  const planted = {
    move: screen({ labels: [label('Alameda', [40, 100, 60, 10]), label('Evans', [120, 200, 40, 10])], marks: [mark(1, [20, 100, 8, 8])] }),
    link: screen({ labels: [label('Alameda', [40, 100, 60, 10])], marks: [mark(1, [20, 100, 8, 8]), mark(2, [300, 300, 8, 8])] }),
  };
  assert.equal(differences(clean.move, clean.link).length, 0);
  assert.deepEqual(differences(planted.move, planted.link).map((x) => `${x.kind}:${x.text ?? x.id}:${x.side}`).sort(), ['label:Evans:move only', 'mark:2:link only']);
});

test('label-pan: the recorded label hidden after the pan is caught, the recorded clean pan is not', () => {
  assert.equal(labelPan(LABEL_PAN.clean.before, LABEL_PAN.clean.after, { dx: LABEL_PAN.clean.dx }).length, 0);
  const f = labelPan(LABEL_PAN.planted.before, LABEL_PAN.planted.after, { dx: LABEL_PAN.planted.dx });
  assert.equal(f.length, 1);
  assert.equal(f[0].target, 'name:Alameda');
  assert.match(f[0].text, /gone after it/);
});

test('label-pan: a label that vanishes or changes its words inside the shared area is caught', () => {
  const before = { labels: [label('Alameda', [200, 100, 60, 10])] };
  assert.equal(labelPan(before, { labels: [] }).length, 1, 'gone');
  assert.equal(labelPan(before, { labels: [label('Alameda Station', [100, 100, 100, 10])] }).length, 2, 'renamed: gone and appeared');
  const edge = { labels: [label('Alameda', [10, 100, 60, 10])] };
  assert.equal(labelPan(edge, { labels: [] }).length, 0, 'outside the shared area: not judged');
});

test('drawing-gap: the recorded three-frame transit stall is caught and the recorded clean frames are not', () => {
  assert.equal(drawingGaps(DRAWING_GAP.clean.frames).length, 0);
  const f = drawingGaps(DRAWING_GAP.planted.frames);
  assert.equal(f.length, 1);
  assert.equal(f[0].measure.frames, 3);
  assert.equal(f[0].measure.stall, true);
  assert.deepEqual(f[0].measure.zooms, [14.5, 14.7]);
});

test('drawing-gap: a single ground-without-transit frame is caught but is not a stall', () => {
  const f = drawingGaps([{ zoom: 9, ground: 5, rail: 0, bus: 0 }, { zoom: 9.1, ground: 5, rail: 3, bus: 2 }]);
  assert.equal(f.length, 1);
  assert.equal(f[0].measure.frames, 1);
  assert.equal(f[0].measure.stall, false);
});

test('lost-tap: a tap that repeats the step before it is caught, increasing steps are not', () => {
  assert.equal(lostTaps(LOST_TAP.clean).length, 0);
  const f = lostTaps(LOST_TAP.planted);
  assert.equal(f.length, 2);
  assert.deepEqual(f.map((x) => x.measure.tap), [2, 3]);
});

test('each recorded probe names the build it was read from', () => {
  for (const [name, doc] of Object.entries({ flicker: FLICKER, arrival: ARRIVAL, 'label-pan': LABEL_PAN, 'drawing-gap': DRAWING_GAP })) {
    for (const side of ['clean', 'planted']) {
      assert.match(doc[side].commit, /^[0-9a-f]{40}$/, `${name} ${side} commit`);
      assert.match(doc[side].recorded, /^\d{4}-\d{2}-\d{2}$/, `${name} ${side} recorded`);
      assert.ok(doc[side].about?.length > 0, `${name} ${side} about`);
    }
  }
});

test('every stability kind has a scored proof: the induced fault is caught and the clean control raises nothing', () => {
  const run = runStability();
  for (const row of run.rows) {
    assert.equal(row.error, undefined, `${row.id}: ${row.error}`);
    assert.equal(row.clean, 0, `${row.id} clean control raised ${row.clean}`);
    assert.ok(row.planted > 0, `${row.id} induced fault not caught`);
    assert.equal(row.pass, true, row.id);
  }
  assert.ok(run.rows.length >= 5);
  const s = stabilitySummary(run);
  assert.deepEqual(s.planted, { caught: s.planted.total, total: run.rows.length });
  assert.deepEqual(s.clean, { raised: 0, controls: run.rows.length });
  assert.equal(s.pins.covered, s.pins.total);
  assert.ok(s.pins.total >= 4, `${s.pins.total} pins`);
  assert.ok(s.unmeasured.some((u) => u.id === 'interaction-budget'));
  for (const u of s.unmeasured) assert.ok(u.rider?.length > 0, `${u.id} rider consequence`);
});
