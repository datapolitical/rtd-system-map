// The whole-view rubric judge: held-out-only scoring, cannot-tell never right, floors and a frozen set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROWS, ROW_IDS, FLOORS, cohenKappa, scoreRow, rowPasses, scoreRubric, splitItems, buildViews, rubricStatus } from '../qa/screen/look/rubric.mjs';

test('the ten rubric rows are DESIGN.md\'s judged rows', () => {
  assert.equal(ROWS.length, 10);
  assert.deepEqual(ROW_IDS, ['useful', 'hierarchy', 'association', 'calm', 'across-zooms', 'phone', 'drawn-on-purpose', 'coherence', 'topographicity', 'gorgeous']);
});

test('cohenKappa: perfect agreement is 1, total marginals are undefined, chance is 0', () => {
  assert.equal(cohenKappa([true, false, true, false], [true, false, true, false]).kappa, 1);
  assert.equal(cohenKappa([true, true, true], [true, true, true]).kappa, null);
  assert.equal(cohenKappa([], []).kappa, null);
  const k = cohenKappa([true, true, false, false], [true, false, true, false]);
  assert.equal(k.n, 4); assert.equal(Math.round(k.kappa * 1000) / 1000, 0);
});

test('scoreRow: recall, false alarm, cannot-tell and kappa; cannot tell is never right', () => {
  const human = { a: { calm: 1 }, b: { calm: 1 }, c: { calm: 0 }, d: { calm: 3 }, e: { calm: 2 }, f: { calm: 2 } };
  const model = { a: { calm: 1 }, b: { calm: 1 }, c: { calm: 3 }, d: { calm: 0 }, e: { calm: 2 }, f: { calm: 'cannot tell' } };
  const r = scoreRow(human, model, ['a', 'b', 'c', 'd', 'e', 'f'], 'calm');
  assert.equal(r.examined, 6);
  assert.equal(r.goldFails, 3); assert.equal(r.goldPasses, 3);
  assert.equal(r.caught, 2); assert.equal(r.missed, 1);
  assert.equal(r.recall, 2 / 3);
  assert.equal(r.falseAlarms, 1); assert.equal(r.falseAlarm, 1 / 3);
  assert.equal(r.cannotTell, 1); assert.equal(r.cannotTellRate, 1 / 6);
  assert.equal(r.answered, 5); assert.equal(r.exact, 3);
  assert.equal(Math.round(r.kappa * 1000) / 1000, 0.167);
});

test('scoreRow: a model cannot tell on a gold fault lowers recall and is not right', () => {
  const r = scoreRow({ a: { calm: 1 } }, { a: { calm: 'cannot tell' } }, ['a'], 'calm');
  assert.equal(r.recall, 0); assert.equal(r.caught, 0); assert.equal(r.cannotTell, 1); assert.equal(r.answered, 0);
});

test('scoreRow: a missing model answer is unanswered and counts against the cannot-tell floor', () => {
  const r = scoreRow({ a: { calm: 3 } }, {}, ['a'], 'calm');
  assert.equal(r.unanswered, 1); assert.equal(r.cannotTell, 0); assert.equal(r.cannotTellRate, 1); assert.equal(r.answered, 0);
});

test('scoreRow: an unlabelled view is unmeasured, not agreement', () => {
  const r = scoreRow({ a: { calm: 3 } }, { a: { calm: 3 }, b: { calm: 0 } }, ['a', 'b'], 'calm');
  assert.equal(r.examined, 1); assert.equal(r.n, 2); assert.equal(r.kappa, null);
});

test('rowPasses needs at least three runs, both classes, and every floor', () => {
  const ok = { examined: 22, goldFails: 5, goldPasses: 5, kappa: 0.7, recall: 0.9, falseAlarm: 0.1, cannotTellRate: 0.1 };
  assert.equal(rowPasses([ok, ok, ok]), true);
  assert.equal(rowPasses([ok, ok]), false);
  assert.equal(rowPasses([ok, ok, { ...ok, kappa: 0.59 }]), false);
  assert.equal(rowPasses([ok, ok, { ...ok, recall: 0.84 }]), false);
  assert.equal(rowPasses([ok, ok, { ...ok, falseAlarm: 0.16 }]), false);
  assert.equal(rowPasses([ok, ok, { ...ok, cannotTellRate: 0.26 }]), false);
  assert.equal(rowPasses([ok, ok, { ...ok, goldFails: 0 }]), false);
  assert.equal(FLOORS.runs, 3);
});

test('scoreRubric scores the held-out half only and trusts nothing with fewer than three runs', () => {
  const labels = { train: { calm: 1 }, held: { calm: 1 } };
  const answers = { held: { calm: 1 }, train: { calm: 3 } };
  const one = scoreRubric({ labels, runs: [{ name: 'r1', answers }], heldOut: ['held'] });
  assert.equal(one.rows.calm.perRun[0].examined, 1);
  assert.equal(one.rows.calm.perRun[0].goldFails, 1);
  assert.equal(one.trusted.length, 0);
  // Even a perfect run is not trusted until there are three real runs.
  const perfect = { f: { calm: 1 }, p: { calm: 3 } };
  const both = { f: { calm: 1 }, p: { calm: 3 } };
  const folds = scoreRubric({ labels: both, runs: [1, 2, 3].map((n) => ({ name: `r${n}`, answers: perfect })), heldOut: ['f', 'p'], floors: { ...FLOORS, minItems: 2 } });
  assert.deepEqual(folds.trusted, ['calm']);
});

test('splitItems is deterministic, disjoint and half the set', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ id: `v${i}`, theme: i % 2 ? 'light' : 'dark', kind: 'sample' }));
  const a = splitItems(items), b = splitItems(items);
  assert.deepEqual(a, b);
  assert.equal(a.heldOut.length, 20); assert.equal(a.train.length, 20);
  assert.equal(a.train.some((id) => a.heldOut.includes(id)), false);
});

const fakeStations = Array.from({ length: 20 }, (_, i) => ({
  geometry: { coordinates: [-105 - i * 0.01, 39.5 + i * 0.01] },
  properties: { id: 100 + i, served: true, lines: i === 0 ? 'A B C' : i === 1 ? 'A' : `A ${String.fromCharCode(66 + (i % 5))}`, end: i === 1, hub: false },
}));

test('buildViews: 40 whole views, 20 unique cameras, both themes, the five scales and no duplicate view', () => {
  const items = buildViews({ hub: [-105, 39.7], stations: fakeStations, seed: 'test' });
  assert.equal(items.length, 40);
  const cams = new Set(items.map((it) => `${it.camera.zoom}|${it.camera.lat}|${it.camera.lon}`));
  assert.equal(cams.size, 20);
  assert.equal(items.filter((it) => it.theme === 'dark').length, 20);
  assert.deepEqual([...new Set(items.filter((it) => it.kind === 'hub').map((it) => it.camera.zoom))].sort((a, b) => a - b), [8.75, 10, 12, 14, 16]);
  assert.equal(items.filter((it) => it.kind === 'shared').length, 2);
  assert.equal(items.filter((it) => it.kind === 'terminal').length, 2);
  assert.equal(items.filter((it) => it.kind === 'sample').length, 26);
});

test('rubricStatus: no file means no row may be scored', () => {
  const s = rubricStatus('qa/does-not-exist/');
  assert.deepEqual(s.trusted, []);
  assert.equal(s.calibrated, false);
});
