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

test('flicker: the induced shown-gone-shown name is caught, the steady series is not', () => {
  assert.equal(flickers(FLICKER.clean, SIZE).length, 0);
  const f = flickers(FLICKER.planted, SIZE);
  assert.equal(f.length, 1);
  assert.equal(f[0].key, 'Y');
  assert.deepEqual(f[0].goneAt, [12.1]);
});

test('arrival-differs: the moved-vs-linked pair is caught, identical records are not', () => {
  assert.equal(differences(ARRIVAL.clean.move, ARRIVAL.clean.link).length, 0);
  const d = differences(ARRIVAL.planted.move, ARRIVAL.planted.link);
  assert.deepEqual(d.map((x) => `${x.kind}:${x.text ?? x.id}:${x.side}`).sort(), ['label:Evans:move only', 'mark:2:link only']);
});

test('label-pan: a label that flips after the pan is caught, the same labels shifted by the pan are not', () => {
  assert.equal(labelPan(LABEL_PAN.clean.before, LABEL_PAN.clean.after).length, 0);
  const f = labelPan(LABEL_PAN.planted.before, LABEL_PAN.planted.after);
  assert.equal(f.length, 1);
  assert.equal(f[0].target, 'name:Alameda');
});

test('label-pan: a label that vanishes or changes its words inside the shared area is caught', () => {
  const before = { labels: [{ cls: 'name', text: 'Alameda', box: [200, 100, 60, 10], px: 400, stable: true }] };
  assert.equal(labelPan(before, { labels: [] }).length, 1, 'gone');
  assert.equal(labelPan(before, { labels: [{ cls: 'name', text: 'Alameda Station', box: [100, 100, 100, 10], px: 400, stable: true }] }).length, 2, 'renamed: gone and appeared');
  const edge = { labels: [{ cls: 'name', text: 'Alameda', box: [10, 100, 60, 10], px: 400, stable: true }] };
  assert.equal(labelPan(edge, { labels: [] }).length, 0, 'outside the shared area: not judged');
});

test('drawing-gap: ground with no transit is caught and a run of three is a stall, clean frames are not', () => {
  assert.equal(drawingGaps(DRAWING_GAP.clean).length, 0);
  const f = drawingGaps(DRAWING_GAP.planted);
  assert.equal(f.length, 1);
  assert.equal(f[0].measure.frames, 3);
  assert.equal(f[0].measure.stall, true);
});

test('lost-tap: a tap that repeats the step before it is caught, increasing steps are not', () => {
  assert.equal(lostTaps(LOST_TAP.clean).length, 0);
  const f = lostTaps(LOST_TAP.planted);
  assert.equal(f.length, 2);
  assert.deepEqual(f.map((x) => x.measure.tap), [2, 3]);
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
});
