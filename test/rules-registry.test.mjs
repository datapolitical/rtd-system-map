// The rules registry (qa/rules/registry.mjs) against the indexes it must agree with, and rules.md
// against the registry. No browser, no public/data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { AREAS, PRINCIPLES, RULES, renderRules, ruleStates } from '../qa/rules/registry.mjs';
import { blockIn } from '../qa/rules/render.mjs';
import { SQUARED } from '../qa/screen/decision-kinds.mjs';
import { DETECTORS } from '../qa/screen/detect/index.mjs';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const readJson = async (p) => JSON.parse(await readFile(at(p), 'utf8'));

test('every finding kind the checks can raise has a registry row, and no row is for an unknown kind', () => {
  const live = new Set([...Object.keys(SQUARED), ...Object.keys(DETECTORS)]);
  const registered = new Set(RULES.map((r) => r.kind).filter(Boolean));
  for (const k of live) assert.ok(registered.has(k), `live finding kind with no registry row: ${k}`);
  for (const k of registered) assert.ok(live.has(k), `registry row for a kind neither decision-kinds.mjs nor the detector index knows: ${k}`);
});

test('every row is well formed, and a kind\'s rows say one level each', () => {
  const ids = new Set();
  for (const r of RULES) {
    assert.ok(r.id && !ids.has(r.id), `duplicate or empty id: ${r.id}`);
    ids.add(r.id);
    assert.ok(['hard', 'soft'].includes(r.level), `${r.id}: level`);
    assert.ok(PRINCIPLES[r.principle], `${r.id}: principle ${r.principle}`);
    assert.ok(AREAS.some((a) => a.id === r.area), `${r.id}: area ${r.area}`);
    for (const f of ['words', 'consequence']) assert.ok(String(r[f] ?? '').trim(), `${r.id}: ${f} is empty`);
    for (const f of ['words', 'consequence', r.note]) if (f != null) assert.ok(!/[|\n]/.test(f), `${r.id}: a table cell cannot hold "|" or a line break`);
    assert.equal(r.kind === null, r.check === null, `${r.id}: a kind has a check and no kind has none`);
    assert.ok(Array.isArray(r.pins) && Array.isArray(r.plants), `${r.id}: pins and plants are lists`);
  }
  for (const kind of new Set(RULES.map((r) => r.kind).filter(Boolean))) {
    const levels = RULES.filter((r) => r.kind === kind).map((r) => r.level);
    assert.equal(new Set(levels).size, levels.length, `${kind}: two rows at the same level`);
  }
});

test('every row that names a check names a file that really raises its kind', async () => {
  for (const r of RULES) {
    if (!r.check) continue;
    const src = await readFile(at(r.check), 'utf8');
    assert.ok(src.includes(`'${r.kind}'`), `${r.id}: ${r.check} never mentions ${r.kind}`);
  }
});

test('every pin is a known pin and every plant a known plant', async () => {
  const pins = new Set([...(await readJson('qa/screen/pins.json')).pins, ...(await readJson('qa/screen/pins-data.json')).pins].map((p) => p.id));
  const plants = new Set([...(await readFile(at('qa/screen/plant.mjs'), 'utf8')).matchAll(/id: '([^']+)', kind: '/g)].map((m) => m[1]));
  assert.ok(plants.size > 0, 'plant ids were read');
  for (const r of RULES) {
    for (const p of r.pins) assert.ok(pins.has(p), `${r.id}: no pin ${p}`);
    for (const p of r.plants) assert.ok(plants.has(p), `${r.id}: no plant ${p}`);
  }
});

test('rules.md holds the registry\'s table as it is', async () => {
  const md = await readFile(at('qa/rules/rules.md'), 'utf8');
  const block = blockIn(md);
  assert.ok(block != null, 'rules.md has a rules:begin/rules:end block');
  assert.equal(block, renderRules().trim(), 'rules.md is out of date: run node qa/rules/render.mjs --write');
});

test('ruleStates lists every rule as no-check-yet, live or failing', () => {
  const findings = [
    { kind: 'label-covered', severity: 'fault' },
    { kind: 'label-covered', severity: 'note' },
    { kind: 'colour-close', severity: 'note' },
  ];
  const states = new Map(ruleStates(findings, { 'colour-close:note': 2 }).map((s) => [s.id, s]));
  assert.equal(states.size, RULES.length);
  assert.equal(states.get('key-explains-styles').state, 'no-check-yet');
  assert.equal(states.get('label-covered:fault').state, 'failing');
  assert.equal(states.get('label-covered:note').count, 1);
  assert.equal(states.get('colour-close:note').state, 'live', 'at the baseline, not over it');
  assert.equal(states.get('colour-ground:fault').state, 'live');
  const worse = new Map(ruleStates(findings, { 'colour-close:note': 0 }).map((s) => [s.id, s]));
  assert.equal(worse.get('colour-close:note').state, 'failing', 'a soft number over the baseline fails');
  const onlyNote = new Map(ruleStates([{ kind: 'truth-drawn', severity: 'note' }]).map((s) => [s.id, s]));
  assert.equal(onlyNote.get('truth-drawn').state, 'live', 'a note of a hard-only kind is not a fault');
  assert.equal(onlyNote.get('truth-drawn').count, 1);
});
