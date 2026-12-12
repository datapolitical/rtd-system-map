// The no-browser screen runner (qa/screen/data-checks.mjs): pin scoring, the
// baseline difference, and a family that throws. Runs on a small saved
// findings file; no full run, no browser, no feed (docs/evaluation.md).
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffBaseline, faultKeys, runDataChecks, scoreDataPins } from '../qa/screen/data-checks.mjs';

const downtown = [
  { kind: 'shape-direction', drawing: '1', severity: 'fault', target: '39.7469,-104.9940', text: 'downtown off-direction' },
  { kind: 'shape-direction', drawing: '1.5', severity: 'fault', target: '39.7470,-104.9930', text: 'downtown off-direction' },
  { kind: 'shape-direction', drawing: '2', severity: 'fault', target: '39.7700,-105.0500', text: 'elsewhere' },
  { kind: 'truth-line', drawing: null, severity: 'fault', target: 'line D', text: 'Line D has trips but is not on the map.' },
  { kind: 'steady-style', sub: 'colour', drawing: '2', theme: 'light', severity: 'fault', target: 'line:bus-c30-express', text: 'colour change' },
  { kind: 'colour-ground', drawing: '2', theme: 'light', severity: 'fault', target: 'A~land#f5f3ef', text: 'under 3:1' },
  { kind: 'shape-off', drawing: '1', severity: 'note', target: '39.75,-105.00', text: 'a note, not a fault' },
];
const pins = [
  { id: 'd1', kind: 'shape-direction', drawing: '1', at: [39.7469, -104.994], withinKm: 1 },
  { id: 'd15', kind: 'shape-direction', drawing: '1.5', at: [39.7469, -104.994], withinKm: 1 },
  { id: 'd2-absent', kind: 'shape-direction', drawing: '2', at: [39.7469, -104.994], withinKm: 1, expect: 'absent' },
  { id: 'line-d', kind: 'truth-line', targetContains: ['line D'] },
  { id: 'express', kind: 'steady-style', sub: 'colour', drawing: '2', targetContains: ['bus-c30-express'] },
  { id: 'rail-ground', kind: 'colour-ground', theme: 'light', severity: 'fault' },
  { id: 'missing-kind', kind: 'truth-order', targetContains: ['no such thing'] },
];

test('scorer: found, clean where a pin says not here, and missed counted', () => {
  const { summary, rows } = scoreDataPins({ pins, findings: downtown });
  assert.equal(summary.found, 5);
  assert.equal(summary.clean, 1);
  assert.equal(summary.missed, 1);
  assert.deepEqual(summary.missedIds, ['missing-kind']);
  assert.equal(rows.find((r) => r.id === 'd2-absent').result, 'clean');
});

test('scorer: a fault raised where a pin says "not here" is a false alarm', () => {
  const here = [...downtown, { kind: 'shape-direction', drawing: '2', severity: 'fault', target: '39.7469,-104.9940', text: 'downtown again' }];
  const { summary, rows } = scoreDataPins({ pins, findings: here });
  assert.equal(rows.find((r) => r.id === 'd2-absent').result, 'false alarm');
  assert.equal(summary.falseAlarms, 1);
});

test('scorer: planted pins are separate from the real score', () => {
  const withPlant = [...pins, { id: 'plant', kind: 'steady-presence', scope: 'planted', targetContains: ['rail:A'] }];
  assert.equal(scoreDataPins({ pins: withPlant, findings: downtown }).summary.judged, pins.length);
  const planted = scoreDataPins({ pins: withPlant, findings: [...downtown, { kind: 'steady-presence', drawing: '2', severity: 'note', target: 'gap rail:A @2', text: 'gap rail:A' }], includePlanted: true });
  assert.equal(planted.rows.find((r) => r.id === 'plant').result, 'found');
});

test('baseline difference: new and gone fault keys, notes excluded', () => {
  const now = faultKeys(downtown);
  assert.ok(!now.some((k) => k.startsWith('shape-off'))); // the note never enters the baseline
  const before = [...now.filter((k) => !k.startsWith('truth-line')), 'shape-rail|4|gone'];
  const diff = diffBaseline(downtown, before);
  assert.deepEqual(diff.new, now.filter((k) => k.startsWith('truth-line')));
  assert.deepEqual(diff.gone, ['shape-rail|4|gone']);
});

test('runDataChecks: a family that fails is reported and the run still writes its files', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'screen-data-'));
  const pinsFile = path.join(dir, 'pins.json');
  await writeFile(pinsFile, JSON.stringify(pins));
  // An unknown family stands in for one that throws: it is reported failed,
  // the runner survives, scores what it has, and writes its files.
  const res = await runDataChecks({ outDir: path.join(dir, 'out'), families: ['bogus'], pinsFile, baselineFile: path.join(dir, 'baseline.json'), against: false, log: () => {} });
  const saved = JSON.parse(await readFile(path.join(dir, 'out', 'findings.json'), 'utf8'));
  assert.equal(res.summary.families.bogus.status, 'failed');
  assert.equal(res.failedFamilies, 1);
  assert.ok(saved.pins.summary.judged > 0);
  assert.ok(await readFile(path.join(dir, 'out', 'summary.md'), 'utf8'));
});

test('pins-data.json is well-formed and names its sources', async () => {
  const list = JSON.parse(await readFile(new URL('../qa/screen/pins-data.json', import.meta.url), 'utf8'));
  assert.ok(list.length >= 8);
  for (const p of list) { assert.ok(p.id && p.kind && p.source, p.id); assert.ok(p.expect === 'absent' || p.expect === 'found' || !p.expect, p.id); }
  assert.ok(list.some((p) => p.expect === 'absent'));
  assert.ok(list.filter((p) => p.scope === 'planted').length >= 2);
});
