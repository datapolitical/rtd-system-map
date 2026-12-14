// The operating catalogue and coverage matrix against the files they cite.
// No browser, no public/data, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { RULES } from '../qa/rules/registry.mjs';
import { COMMANDS, TIERS } from '../qa/operate/catalog.mjs';
import {
  CATEGORIES,
  FAULT_GROUPS,
  GAPS,
  buildMatrix,
  categoryOf,
  loadEvidence,
  renderCommands,
  renderMatrix,
  validate,
} from '../qa/operate/coverage.mjs';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const read = (p) => readFile(at(p), 'utf8');

const ev = await loadEvidence();
const matrix = await buildMatrix(ev);

test('the catalogue and matrix are internally consistent', () => {
  assert.deepEqual(validate(matrix, ev), []);
});

test('every registry rule is in exactly one starting category', () => {
  assert.equal(matrix.rules.length, RULES.length);
  const counts = new Map();
  for (const r of matrix.rules) {
    assert.ok(CATEGORIES.some((c) => c.id === r.category), `${r.id}: unknown category ${r.category}`);
    counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
  }
  for (const c of CATEGORIES) assert.ok((counts.get(c.id) ?? 0) > 0, `category ${c.id} is empty`);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  assert.equal(total, RULES.length, 'a rule is counted in two categories');
});

test('categoryOf is total and stable for every rule', () => {
  for (const r of RULES) assert.ok(CATEGORIES.some((c) => c.id === categoryOf(r)), r.id);
});

test('every A-K group names real registry rules', () => {
  const ids = new Set(RULES.map((r) => r.id));
  for (const g of FAULT_GROUPS) {
    assert.ok(g.kinds.length, `${g.id}: no kinds`);
    for (const k of g.kinds) assert.ok(ids.has(k), `${g.id}: no rule ${k}`);
  }
});

test('every named gap carries a rider consequence, a why, and a tracker or its reason', () => {
  for (const g of GAPS) {
    assert.ok(g.consequence?.trim(), `${g.id}: consequence`);
    assert.ok(g.why?.trim(), `${g.id}: why`);
    assert.ok(g.categories.length, `${g.id}: categories`);
    if (g.track === null) assert.ok(g.trackNote?.trim(), `${g.id}: no tracker and no reason`);
  }
  const ids = GAPS.map((g) => g.id);
  for (const required of ['live-pixels', 'judgment']) assert.ok(ids.includes(required), `missing gap ${required}`);
});

test('every catalogued command exists in package.json and matches its text', async () => {
  const pkg = JSON.parse(await read('package.json'));
  for (const c of COMMANDS) {
    assert.ok(TIERS[c.tier], `${c.id}: tier ${c.tier}`);
    assert.ok(c.script in pkg.scripts, `${c.id}: package.json has no script ${c.script}`);
    const expected = c.script === 'test' ? 'npm test' : `npm run ${c.script}`;
    assert.ok(c.command.includes(expected), `${c.id}: command does not name ${c.script}`);
  }
});

test('the committed pages are the ones the code renders', async () => {
  assert.equal(await read('qa/operate/COVERAGE.md'), renderMatrix(matrix), 'COVERAGE.md is stale: run npm run check:operate -- --write');
  assert.equal(await read('qa/operate/COMMANDS.md'), renderCommands(), 'COMMANDS.md is stale: run npm run check:operate -- --write');
});

test('the evidence behind the counts is present', () => {
  assert.ok(ev.pins.length > 0, 'screen pins');
  assert.ok(ev.dataPins.length > 0, 'data pins');
  assert.ok(ev.plants.length > 0, 'browser plants');
  assert.ok(ev.baselineData.count > 0, 'data baseline');
  assert.ok(matrix.evidence.fingerprint.length >= 8);
});
