// The no-browser suite's own parts (qa/screen/data-checks.mjs): scoring the data pins, the baseline difference,
// the summary, and a family that fails. Small saved findings; no full run, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { diffBaseline, faultKeys, fits, markPlant, normalise, reportMarkdown, scoreDataPins, summarise } from '../qa/screen/lib/data-score.mjs';
import { runFamilies } from '../qa/screen/data-checks.mjs';

const f = (kind, drawing, target, severity = 'fault', extra = {}) => ({ kind, drawing, theme: null, target, severity, text: `${kind} ${target}`, ...extra });
const saved = [
  ...normalise('shape', [f('shape-direction', '1', 'Downtown A'), f('shape-direction', '1.5', 'Downtown A'), f('shape-direction', '3', 'Elsewhere', 'note')]),
  ...normalise('truth', [f('truth-line', null, 'line D')]),
];
const pins = [
  { id: 'dir-1', family: 'shape', match: { kind: 'shape-direction', drawing: '1', target: 'downtown' } },
  { id: 'dir-2-absent', family: 'shape', expect: 'absent', match: { kind: 'shape-direction', drawing: '2' } },
  { id: 'd-line', family: 'truth', match: { kind: 'truth-line', target: 'line D' } },
];

test('normalise: a key per family, kind, drawing, theme and target; repeats merge and count', () => {
  const r = normalise('colour', [f('colour-close', '0', 'A~B', 'note'), f('colour-close', '0', 'A~B', 'fault'), f('colour-close', '0', 'C~D')]);
  assert.equal(r.length, 2);
  assert.equal(r[0].key, 'colour|colour-close|0|-|A~B');
  assert.equal(r[0].count, 2);
  assert.equal(r[0].severity, 'fault', 'a fault among the repeats makes the finding a fault');
});

test('pins: found, missed, and a fault raised where a pin says not here', () => {
  const ran = new Set(['shape', 'truth']);
  let s = scoreDataPins({ pins, findings: saved, ran });
  assert.deepEqual(s.rows.map((r) => r.result), ['found', 'clean', 'found']);
  assert.equal(s.summary.ok, true);
  // the checker stops finding the D line: a miss
  s = scoreDataPins({ pins, findings: saved.filter((x) => x.family !== 'truth'), ran });
  assert.equal(s.rows[2].result, 'missed');
  assert.equal(s.summary.missed, 1);
  assert.equal(s.summary.ok, false);
  // a fault at drawing 2, where the pin says there is none
  s = scoreDataPins({ pins, findings: [...saved, ...normalise('shape', [f('shape-direction', '2', 'Downtown A')])], ran });
  assert.equal(s.rows[1].result, 'raised');
  assert.equal(s.summary.raised, 1);
  assert.equal(s.summary.ok, false);
  // a note at drawing 2 is not a fault raised
  s = scoreDataPins({ pins, findings: [...saved, ...normalise('shape', [f('shape-direction', '2', 'x', 'note')])], ran });
  assert.equal(s.rows[1].result, 'clean');
});

test('pins: a family that was not run or failed is not run, not missed', () => {
  const s = scoreDataPins({ pins, findings: saved, ran: new Set(['shape']), failed: [] });
  assert.equal(s.rows[2].result, 'not run');
  assert.equal(s.summary.notRun, 1);
  const t = scoreDataPins({ pins, findings: saved, ran: new Set(['shape', 'truth']), failed: ['truth'] });
  assert.equal(t.rows[2].result, 'not run');
});

test('pins: a plant counts only if found in the planted run and not in the clean one', () => {
  const pin = { id: 'p', family: 'plants', plant: 'x', match: { kind: 'colour-close', measure: { path: 'normal', lt: 1 } } };
  const hit = f('colour-close', '2', 'B~T', 'note', { measure: { normal: 0 } });
  const near = f('colour-close', '2', 'B~T', 'note', { measure: { normal: 5.8 } });
  const run = (plants) => scoreDataPins({ pins: [pin], findings: [], plants, ran: new Set(['plants']) }).rows[0].result;
  assert.equal(run({ x: { planted: [hit], clean: [near] } }), 'found');
  assert.equal(run({ x: { planted: [near], clean: [near] } }), 'missed');
  assert.match(run({ x: { planted: [hit], clean: [hit] } }), /^missed/);
});

test('pins: a plant can name itself in the finding evidence, so it does not match a real fault of the same kind', () => {
  const pin = { id: 'p', family: 'plants', plant: 'x', match: { kind: 'shape-direction', severity: 'fault', evidence: { plant: 'x' } } };
  const marked = f('shape-direction', '1', null, 'fault', { evidence: { plant: 'x' } });
  const real = f('shape-direction', '1', null, 'fault');
  const run = (plants) => scoreDataPins({ pins: [pin], findings: [], plants, ran: new Set(['plants']) }).rows[0].result;
  assert.equal(run({ x: { planted: [marked], clean: [real] } }), 'found');
  assert.equal(run({ x: { planted: [real], clean: [real] } }), 'missed');
  assert.ok(fits({ evidence: { plant: 'x' } }, marked));
  assert.ok(!fits({ evidence: { plant: 'x' } }, real));
});

test('a plant marks only what it added, so a clean fault of the same kind stays out of its pin', () => {
  const shared = { ...f('truth-bus', '4', 'route 131'), key: 'truth-bus|4|route 131' };
  const own = { ...f('truth-bus', '4', 'route 400'), key: 'truth-bus|4|route 400', evidence: { win: [1, 2] } };
  const marked = markPlant([shared, own], [shared], 'truth-bus-missing');
  assert.equal(marked[0].evidence, undefined, 'the clean run has it too, so it is not the plant\'s');
  assert.deepEqual(marked[1].evidence, { win: [1, 2], plant: 'truth-bus-missing' });
});

test('fits: kind, drawing, theme, severity, a target pattern and a measure condition', () => {
  const x = f('colour-ground', '0', 'A~river', 'fault', { theme: 'light', measure: { ratio: 1.54 } });
  assert.ok(fits({ kind: 'colour-ground', theme: 'light', severity: 'fault', target: '^A~', measure: { path: 'ratio', lt: 3 } }, x));
  assert.ok(!fits({ theme: 'dark' }, x));
  assert.ok(!fits({ measure: { path: 'ratio', gt: 3 } }, x));
  assert.ok(!fits({ measure: { path: 'missing', lt: 3 } }, x));
});

test('baseline: new faults and gone faults; notes are not in the baseline', () => {
  const keys = faultKeys(saved);
  assert.equal(keys.length, 3, 'two faults in shape and one in truth; the note is left out');
  const baseline = { keys };
  const ran = new Set(['shape', 'truth']);
  assert.deepEqual(diffBaseline({ findings: saved, baseline, ran }), { new: [], gone: [], notCompared: [] });
  const now = [...saved.filter((x) => x.target !== 'line D'), ...normalise('shape', [f('shape-direction', '2', 'New one')])];
  const d = diffBaseline({ findings: now, baseline, ran });
  assert.deepEqual(d.new.map((x) => x.key), ['shape|shape-direction|2|-|New one']);
  assert.deepEqual(d.gone, ['truth|truth-line|-|-|line D']);
  // a note that becomes a fault is new; a fault that falls to a note is gone
  const flipped = saved.map((x) => (x.target === 'Elsewhere' ? { ...x, severity: 'fault' } : x.target === 'Downtown A' && x.drawing === '1' ? { ...x, severity: 'note' } : x));
  const g = diffBaseline({ findings: flipped, baseline, ran });
  assert.equal(g.new.length, 1);
  assert.equal(g.gone.length, 1);
});

test('baseline: a family that failed or was not run is not compared, so its faults are not called gone', () => {
  const baseline = { keys: faultKeys(saved) };
  const none = saved.filter((x) => x.family !== 'truth');
  const d = diffBaseline({ findings: none, baseline, ran: new Set(['shape', 'truth']), failed: ['truth'] });
  assert.deepEqual(d.gone, []);
  assert.deepEqual(d.notCompared, ['truth']);
  assert.deepEqual(diffBaseline({ findings: none, baseline, ran: new Set(['shape']) }).gone, []);
});

test('a family that throws is reported failed, and the others still run', async () => {
  const order = [];
  const families = [
    { id: 'one', run: async () => { order.push('one'); return { raw: [f('k', '0', 'a')], peakRssMB: 100 }; } },
    { id: 'two', run: async () => { order.push('two'); throw new Error('the data is missing'); } },
    { id: 'three', run: async () => { order.push('three'); return { raw: [f('k', '0', 'b', 'note')], peakRssMB: 300 }; } },
  ];
  const r = await runFamilies(families);
  assert.deepEqual(order, ['one', 'two', 'three'], 'one at a time, in order');
  assert.equal(r.families.two.status, 'failed');
  assert.match(r.families.two.error, /data is missing/);
  assert.equal(r.families.one.status, 'ok');
  assert.equal(r.findings.length, 2);
  const s = summarise(r.findings, r.families);
  assert.deepEqual(s.failed, ['two']);
  assert.deepEqual(s.peakFamily, { family: 'three', peakRssMB: 300 });
  assert.deepEqual(s.byKind.k, { fault: 1, note: 1 });
  assert.equal(s.families.one.fault, 1);
  const md = reportMarkdown({ summary: s, pins: scoreDataPins({ pins: [], findings: r.findings, ran: new Set(), failed: ['two'] }) });
  assert.match(md, /\| two \| failed \|/);
});

test('a child process that dies is a failed family', async () => {
  const { runInChild } = await import('../qa/screen/data-checks.mjs');
  const r = await runFamilies([{ id: 'nope', run: () => runInChild('not-a-family') }]);
  assert.equal(r.families.nope.status, 'failed');
});

test('the pins file: every pin names a family, a match and where it came from', async () => {
  const { pins } = JSON.parse(await readFile(new URL('../qa/screen/pins-data.json', import.meta.url), 'utf8'));
  const ids = new Set();
  for (const p of pins) {
    assert.ok(p.id && !ids.has(p.id), `unique id: ${p.id}`);
    ids.add(p.id);
    assert.ok(p.family && p.match && p.from && p.found, `${p.id} has family, match, from, found`);
    assert.ok(['found', 'absent', undefined].includes(p.expect), p.id);
  }
});

test('fits: an anchored target pattern matches the target alone', () => {
  assert.ok(fits({ target: '^B~T$' }, f('colour-close', '2', 'B~T', 'note')));
  assert.ok(!fits({ target: '^B~T$' }, f('colour-close', '2', 'B~T2', 'note')));
});

test('scope: which families a change can affect', async () => {
  const { familiesFor, FAMILIES } = await import('../qa/screen/data-scope.mjs');
  assert.deepEqual(familiesFor(['scripts/build-data.mjs']), FAMILIES, 'the build changes everything');
  assert.deepEqual(familiesFor(['public/js/sheets/style.js']), FAMILIES);
  assert.deepEqual(familiesFor(['qa/screen/pins-data.json']), FAMILIES);
  assert.deepEqual(familiesFor(['qa/screen/truth.mjs']), ['truth']);
  assert.deepEqual(familiesFor(['qa/screen/detect/colour-close.mjs']), ['colour']);
  assert.deepEqual(familiesFor(['qa/screen/lib/shape-geo.mjs']), ['shape', 'relations']);
  assert.deepEqual(familiesFor(['qa/screen/lib/style-lines.mjs']), ['colour', 'steady']);
  assert.deepEqual(familiesFor(['qa/screen/notes/steady.md', 'qa/screen/README.md', 'docs/evaluation.md', 'qa/screen/capture.mjs', 'test/screen-data.test.mjs']), [], 'notes, docs and browser stages change none');
  assert.deepEqual(familiesFor(['qa/screen/lib/unknown-helper.mjs']), FAMILIES, 'a code file nobody owns could be imported by any: run all');
});
