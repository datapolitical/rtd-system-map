// The nightly run: grouping and keys, the findings list (night to night, on a file store), and the guarantee that no model is reachable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupFindings, groupKey, main as nightlyMain } from './nightly.mjs';
import { emptyStore, main as listMain, newMarkdown, night, placeOf, quiet, standingMarkdown, titleOf } from './findings-list.mjs';
import { NIGHTLY } from './nightly-config.mjs';
import { journeyTrusted, weeklyGroups } from './weekly-groups.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = 'https://github.example/o/r/actions/runs/';

const finding = (o = {}) => {
  const f = { kind: 'colour-close', rule: 'COLOUR', family: 'colour', target: 'A~W', drawing: '0', theme: 'dark', severity: 'fault', text: 'Two lines are close.', measure: { ratio: 1.2 }, threshold: { ratio: 3 }, view: { zoom: 8, lat: 39.7, lon: -104.9 }, ...o };
  f.key = `${f.family}|${f.kind}|${f.drawing}|${f.theme}|${f.target}`;
  return f;
};
/** n distinct groups, each as two instances (two themes) so a group is more than one finding. */
const many = (n, o = {}) => Array.from({ length: n }, (_, i) => [finding({ target: `T${i}`, measure: { ratio: 1 + i / 100 }, ...o }), finding({ target: `T${i}`, theme: 'light', ...o })]).flat();
const mk = (findings, day, extra = {}) => ({ version: 1, made: `2026-12-${day}T08:30:00Z`, run: { site: 'https://site.example' }, summary: { failed: [], ...extra }, groups: groupFindings(findings, { baselineKeys: new Set(extra.baseline ?? []) }) });

test('a group joins every drawing, theme and place of one kind, rule and target', () => {
  const g = groupFindings([finding(), finding({ theme: 'light' }), finding({ drawing: '2', view: { zoom: 9, lat: 39.8, lon: -105 } }), finding({ target: 'C~G' }), finding({ severity: 'note', target: 'N1' })]);
  assert.equal(g.length, 2, 'notes are left out');
  const a = g.find((x) => x.target === 'A~W');
  assert.equal(a.count, 3); assert.deepEqual(a.drawings, ['0', '2']); assert.deepEqual(a.themes, ['dark', 'light']); assert.equal(a.places, 2);
  assert.equal(a.decision.outcome, 'breaks'); assert.match(a.decision.cite, /Decision 2026-11-01/);
});

test('the key does not move between two runs over the same input, whatever the order', () => {
  const input = [...many(6), finding({ kind: 'shape-off', family: 'shape', rule: 'SHAPE', target: '39.74000,-104.99000', theme: null })];
  const one = groupFindings(input), two = groupFindings([...input].reverse());
  assert.deepEqual(two.map((g) => [g.key, g.id]), one.map((g) => [g.key, g.id]));
  assert.deepEqual(two.map((g) => g.worst), one.map((g) => g.worst));
  assert.equal(groupKey(input[0]), 'colour-close|COLOUR|T0');
  assert.ok(!/dark|light/.test(one[0].key), 'no theme in the key');
});

test('open: a new group is reported once, complete, with a plain title', () => {
  const store = emptyStore(), n = mk(many(1), '01');
  const r = night({ input: n, store });
  assert.equal(r.fresh, 1);
  const e = Object.values(store.groups)[0];
  assert.equal(e.state, 'open'); assert.equal(e.listed, 'new'); assert.equal(e.firstSeen, '2026-12-01');
  assert.equal(e.title, 'Two lines too close in colour: T0');
  const md = newMarkdown(store, r.changes, n);
  assert.match(md, /## Two lines too close in colour: T0/);
  assert.match(md, /Worst place: drawing 0, dark theme/);
  assert.match(md, /Measure: ratio 1 against ratio 3/);
  assert.match(md, /It shows in 1 place, drawings 0, dark and light themes; 2 instances/);
  assert.match(md, /Decision it breaks: Decision 2026-11-01|Decision: see the sentence above/);
  assert.match(md, /Picture: /);
  assert.equal(r.standing.length, 0);
});

test('a group no decision covers says so, and a place becomes words', () => {
  const n = mk([finding({ kind: 'shape-jump', rule: 'SHAPE', family: 'shape', target: '39.1,-104.1' })], '01');
  const store = emptyStore(); const r = night({ input: n, store });
  assert.match(newMarkdown(store, r.changes, n), /No decision covers this\./);
  assert.equal(Object.values(store.groups)[0].title, 'A line jumps sideways: near 39.1,-104.1');
});

test('cap: at most 5 new a night; the rest go in the standing list, and stay there', () => {
  const store = emptyStore(), f = many(8);
  const r = night({ input: mk(f, '01'), store });
  assert.equal(r.fresh, 5); assert.equal(r.standing.length, 3);
  assert.equal(Object.values(store.groups).filter((e) => e.listed === 'new').length, 5);
  const r2 = night({ input: mk(f, '02'), store });
  assert.equal(r2.fresh, 0, 'groups already listed are not new again');
  assert.equal(r2.standing.length, 8);
});

test('standing list: baselined groups are listed, not reported; one list, no news a night', () => {
  const store = emptyStore(), f = many(4), base = f.map((x) => x.key);
  const r = night({ input: mk(f, '01', { baseline: base }), store });
  assert.equal(r.fresh, 0); assert.equal(r.standing.length, 4);
  const r2 = night({ input: mk(f.slice(0, 6), '02', { baseline: base }), store }); // one group gone
  assert.equal(r2.standing.length, 4, 'a group gone once is still open'); assert.equal(r2.goneCount, 1);
  assert.equal(Object.keys(store.groups).length, 4);
  assert.match(standingMarkdown(r2.standing, r2.changes), /4 open groups/);
});

/** The 12-22 nightly's not-baselined groups (issue #1179): the 7 already-quiet shape-direction groups and #1173's label-covered one. */
const twelveTwentyTwo = () => {
  const shape = (target) => finding({ kind: 'shape-direction', rule: 'SHAPE', family: 'shape', target, theme: null });
  const targets = ['39.78819,-104.94291', '39.85569,-104.98689', '39.87303,-104.97971', '39.93029,-105.13481', '39.93665,-105.12690', '39.98614,-105.23728', '40.01555,-105.31971'];
  const findings = [...targets.map(shape), finding({ kind: 'label-covered', rule: 'LB-02', target: 'Jefferson CO Govt-Golden#184', drawing: '0' })];
  const quietIds = ['f9ddbaafb404', 'f0a096915878', '9e4139634c94', '9da7c764ec3f', 'ab0832a98ffe', '6e29025e2c18', 'dab3b78dbddd'];
  const all = groupFindings(findings);
  const store = emptyStore();
  for (const g of all) if (quietIds.includes(g.id)) store.groups[g.id] = { id: g.id, key: g.key, kind: g.kind, state: 'quiet', reason: 'by design', place: placeOf(g), text: '' };
  return { findings, quietIds, all, store };
};

test('quiet: the 12-22 pack leaves only #1173 new once the store\'s quiet groups are marked', () => {
  // The ids are the real ones: the 7 quiet groups are the store's (docs/decisions/2026-12-21-screen-nightly-2478.md).
  const { findings, quietIds, all, store } = twelveTwentyTwo();
  assert.deepEqual(all.map((g) => g.id).sort(), [...quietIds, '3c30b3f92381'].sort(), 'the fixture is the real 12-22 groups');
  const pack = groupFindings(findings, { store });
  assert.equal(pack.filter((g) => g.quiet).length, 7);
  assert.deepEqual(pack.filter((g) => !g.baselined && !g.quiet).map((g) => g.id), ['3c30b3f92381'], 'only #1173 is new');
  const list = night({ input: mk(findings, '22'), store });
  assert.equal(list.fresh, 1);
  assert.deepEqual(list.changes.new.map((n) => n.id), ['3c30b3f92381'], 'the findings list agrees');
});

test('from-pack: a made pack re-summarised with the store counts its quiet groups apart', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'nightly-')), packDir = path.join(dir, 'pack');
  mkdirSync(packDir, { recursive: true });
  const { findings, all, store } = twelveTwentyTwo();
  writeFileSync(path.join(packDir, 'nightly.json'), JSON.stringify({ version: 1, made: '2026-12-22T08:30:00Z', run: { site: 'https://site.example' }, summary: { groups: all.length, baselined: 0, notBaselined: all.length }, groups: all }));
  const storeFile = path.join(dir, 'findings.json');
  writeFileSync(storeFile, JSON.stringify(store));
  const out = path.join(dir, 'out'), log = console.log, lines = [];
  console.log = (...a) => lines.push(a.join(' '));
  try {
    assert.equal(await nightlyMain(['--from-pack', packDir, '--store', storeFile, '--out', out]), 0);
  } finally { console.log = log; }
  assert.match(lines[1], /8 groups \(0 in the baseline, 7 quiet\)/);
  const sum = JSON.parse(readFileSync(path.join(out, 'pack', 'summary.json'), 'utf8'));
  assert.equal(sum.groups, 8); assert.equal(sum.quiet, 7); assert.equal(sum.notBaselined, 1);
  const doc = JSON.parse(readFileSync(path.join(out, 'pack', 'nightly.json'), 'utf8'));
  assert.deepEqual(doc.groups.filter((g) => !g.baselined && !g.quiet).map((g) => g.id), ['3c30b3f92381']);
  assert.equal(doc.made, '2026-12-22T08:30:00Z', 'the pack keeps when its checks ran');
  assert.ok(doc.summarised, 'and says when it was re-summarised');
});

test('quiet: a store entry under another id is honoured by its key or its place', () => {
  const f = many(1)[0], g = groupFindings([f])[0];
  const byKey = emptyStore();
  byKey.groups.deadbeef = { id: 'deadbeef', key: g.key, kind: g.kind, state: 'quiet', reason: 'by key' };
  assert.equal(groupFindings([f], { store: byKey })[0].quiet, true);
  const byPlace = emptyStore();
  byPlace.groups.beefdead = { id: 'beefdead', key: 'other|key|x', kind: g.kind, state: 'quiet', reason: 'by place', place: placeOf(g) };
  assert.equal(groupFindings([f], { store: byPlace })[0].quiet, true);
});

test('still there: no change while the numbers hold; one when the count moves by the margin', () => {
  const store = emptyStore(), f = many(1);
  night({ input: mk(f, '01'), store });
  for (const d of ['02', '03']) { const r = night({ input: mk(f, d), store }); assert.equal(r.changes.moved.length, 0); }
  const bigger = [...f, ...Array.from({ length: 6 }, (_, i) => finding({ target: 'T0', drawing: String(i + 1) }))];
  const r = night({ input: mk(bigger, '04'), store });
  assert.equal(r.changes.moved.length, 1); assert.equal(r.changes.moved[0].now.count, 8); assert.equal(r.fresh, 0);
});

test('gone once: noted, still open; the same night again does not count twice', () => {
  const store = emptyStore();
  night({ input: mk(many(1), '01'), store });
  const empty = mk([], '02');
  const r = night({ input: empty, store });
  assert.equal(r.changes.gone.length, 1); assert.equal(Object.values(store.groups)[0].state, 'open');
  const again = night({ input: empty, store });
  assert.equal(again.changes.gone.length, 0); assert.equal(Object.values(store.groups)[0].gone, 1);
});

test('gone twice running: closed, its last count kept; back again it is new', () => {
  const store = emptyStore();
  night({ input: mk(many(1), '01'), store });
  night({ input: mk([], '02'), store });
  const r = night({ input: mk([], '03'), store });
  const e = Object.values(store.groups)[0];
  assert.equal(e.state, 'closed'); assert.equal(e.count, 2); assert.equal(r.changes.closed.length, 1); assert.equal(r.goneCount, 1);
  const back = night({ input: mk(many(1), '04'), store });
  assert.equal(back.fresh, 1); assert.equal(Object.values(store.groups)[0].state, 'open');
});

test('gone and back: the count of nights starts again', () => {
  const store = emptyStore();
  night({ input: mk(many(1), '01'), store }); night({ input: mk([], '02'), store });
  const r = night({ input: mk(many(1), '03'), store });
  assert.equal(r.changes.back.length, 1); assert.equal(Object.values(store.groups)[0].gone, 0);
  night({ input: mk([], '04'), store });
  assert.equal(Object.values(store.groups)[0].state, 'open');
});

test('a check that did not run tonight does not make its groups gone', () => {
  const store = emptyStore();
  night({ input: mk(many(1), '01'), store });
  const r = night({ input: mk([], '02', { failed: ['colour'] }), store });
  assert.equal(r.goneCount, 0);
});

test('quiet: never reported again, however the group changes, and never closed or counted', () => {
  const store = emptyStore(), f = many(2);
  night({ input: mk(f, '01'), store });
  const id = Object.values(store.groups)[0].id;
  assert.ok(quiet(store, id, 'the label is under a bus by design'));
  assert.equal(quiet(store, 'no such key', 'x'), null);
  const bigger = [...f, ...Array.from({ length: 9 }, (_, i) => finding({ target: 'T0', drawing: String(i + 1) }))];
  const r = night({ input: mk(bigger, '02'), store });
  assert.equal(r.changes.moved.length, 0); assert.equal(r.fresh, 0);
  night({ input: mk([], '03'), store }); night({ input: mk([], '04'), store });
  const e = store.groups[id];
  assert.equal(e.state, 'quiet'); assert.equal(e.reason, 'the label is under a bus by design');
  const again = night({ input: mk(f, '05'), store });
  assert.ok(!again.changes.new.some((n) => n.id === id)); assert.ok(!again.standing.some((x) => x.id === id));
});

test('quiet by the full key too, for a standing group', () => {
  const store = emptyStore(), f = many(3), base = f.map((x) => x.key);
  night({ input: mk(f, '01', { baseline: base }), store });
  const key = Object.values(store.groups)[0].key;
  assert.ok(quiet(store, key, 'by design'));
  assert.equal(night({ input: mk(f, '02', { baseline: base }), store }).standing.length, 2);
});

test('quiet: an id-less target covers the named one at the same place and control', () => {
  const store = emptyStore(), at = { zoom: 12.85, lat: 39.7628, lon: -104.999 };
  const opts = { kind: 'label-under-control', rule: 'UI-01', drawing: '2', theme: 'dark', view: at, link: '/?theme=dark#12.85/39.76280/-104.99900', measure: { hidden: 0.4, control: '#credit' } };
  night({ input: mk([finding({ ...opts, target: 'name:?@39.74,-105.00' })], '01'), store });
  const e = Object.values(store.groups)[0];
  delete e.place; // a store written before places: the place is read from its text
  assert.ok(quiet(store, e.id, 'transient under a fixed control'));
  const named = mk([finding({ ...opts, target: '10th / Osage#66' })], '02').groups[0];
  const r = night({ input: mk([finding({ ...opts, target: '10th / Osage#66' })], '02'), store });
  assert.equal(r.fresh, 0, 'not new');
  assert.equal(store.groups[named.id].state, 'quiet');
  assert.equal(store.groups[named.id].reason, 'transient under a fixed control');
});

test('quiet at a place does not cover another control or another camera', () => {
  const store = emptyStore(), at = { zoom: 12.85, lat: 39.7628, lon: -104.999 };
  const opts = { kind: 'label-under-control', rule: 'UI-01', drawing: '2', theme: 'dark', view: at, measure: { hidden: 0.4, control: '#credit' } };
  night({ input: mk([finding({ ...opts, target: 'name:?@39.74,-105.00' })], '01'), store });
  quiet(store, Object.values(store.groups)[0].id, 'by design');
  assert.equal(night({ input: mk([finding({ ...opts, measure: { hidden: 0.4, control: '#steps' }, target: 'X#1' })], '02'), store }).fresh, 1, 'another control');
  const far = { ...at, lat: 39.8 };
  assert.equal(night({ input: mk([finding({ ...opts, view: far, target: 'Y#2' })], '03'), store }).fresh, 1, 'another camera');
});

test('quiet: an entry stored under another id is still honoured by its key', () => {
  const store = emptyStore();
  store.groups.deadbeef = { id: 'deadbeef', key: 'colour-close|COLOUR|T0', kind: 'colour-close', state: 'quiet', reason: 'by design', text: '' };
  assert.equal(night({ input: mk(many(1), '01'), store }).fresh, 0);
});

test('the file store and the command line: two runs, then 0 new; --quiet and --list', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'findings-'));
  const input = path.join(dir, 'nightly.json'), storeFile = path.join(dir, 'store', 'list.json');
  writeFileSync(input, JSON.stringify(mk(many(8), '01')));
  const lines = [];
  const log = console.log; console.log = (...a) => lines.push(a.join(' '));
  try {
    assert.equal(await listMain(['--input', input, '--store', storeFile]), 0);
    assert.equal(await listMain(['--input', input, '--store', storeFile]), 0);
    assert.equal(await listMain(['--store', storeFile, '--quiet', Object.keys(JSON.parse(readFileSync(storeFile, 'utf8')).groups)[0]]), 64, '--quiet needs a reason');
    assert.equal(await listMain(['--store', storeFile, '--quiet', Object.keys(JSON.parse(readFileSync(storeFile, 'utf8')).groups)[0], '--reason', 'by design']), 0);
    assert.equal(await listMain(['--store', storeFile, '--list']), 0);
  } finally { console.log = log; }
  assert.equal(lines[0], '5 new, 0 gone, 3 standing');
  assert.equal(lines[1], '0 new, 0 gone, 8 standing');
  assert.match(lines.at(-1), /8 groups: 7 open, 0 closed, 1 quiet/);
  assert.match(readFileSync(path.join(dir, 'new.md'), 'utf8'), /None\./);
  assert.equal(JSON.parse(readFileSync(path.join(dir, 'changes.json'), 'utf8')).standing, 8);
  assert.ok(!/gh |github/i.test(readFileSync(path.join(HERE, 'findings-list.mjs'), 'utf8').replace(/\/\/.*$/gm, '')), 'no gh and no GitHub');
});

test('a dry run leaves the store as it was', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'findings-'));
  const input = path.join(dir, 'nightly.json'), storeFile = path.join(dir, 'list.json');
  writeFileSync(input, JSON.stringify(mk(many(2), '01')));
  const log = console.log; console.log = () => {};
  try { await listMain(['--input', input, '--store', storeFile, '--dry-run']); } finally { console.log = log; }
  assert.equal(existsSync(storeFile), false);
});

test('the text is about the map only', () => {
  const store = emptyStore(), n = mk(many(7), '01');
  const r = night({ input: n, store });
  const text = newMarkdown(store, r.changes, n) + standingMarkdown(r.standing, r.changes);
  assert.doesNotMatch(text.replace(/https?:\/\/\S+/g, ''), /\b(cost|tokens?|usage|server|machine|account|budget|model|mini|mac)\b/i);
});

test('titleOf never carries the key', () => {
  assert.ok(!titleOf(groupFindings(many(1))[0]).includes('|'));
});

// ---- the weekly model run ----
const report = { critique: { verified: [{ claim: 'The airport line is hard to tell from the bus lines', view: 'city', verified: true }] }, traceWrong: [{ kind: 'trace-wrong', view: 'mid', theme: 'dark', question: 'Which lines stop at Union Station?', answer: 'A', secondAnswer: 'A', truth: 'A, B, C' }] };
test('weekly: a confirmed critique fix is a group; trace-wrong is held back until the journey questions are trusted', () => {
  assert.deepEqual(weeklyGroups(report).map((g) => g.kind), ['critique-fix']);
  assert.deepEqual(weeklyGroups(report, { trusted: true }).map((g) => g.kind), ['critique-fix', 'trace-wrong']);
  assert.equal(journeyTrusted(readFileSync(path.join(HERE, 'look/models.md'), 'utf8')), false, 'look/models.md says not trusted today');
  assert.equal(journeyTrusted('Journey questions: trusted.'), true);
});
test('weekly: files model faults only, no standing list, and leaves the rules\' groups alone', () => {
  const store = emptyStore();
  night({ input: mk(many(1), '01'), store });
  const w = { ...mk([], '02'), groups: weeklyGroups(report) };
  const r = night({ input: w, store, weekly: true });
  assert.equal(r.fresh, 1); assert.equal(r.goneCount, 0);
  const colour = Object.values(store.groups).find((e) => e.family === 'colour');
  assert.equal(colour.state, 'open'); assert.equal(colour.gone, 0);
  assert.match(Object.values(store.groups).find((e) => e.family === 'model').title, /^A reader of the map finds a problem/);
});

// ---- no model on the nightly path ----
const importsOf = (file) => {
  const src = readFileSync(file, 'utf8');
  return [...src.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)].map((m) => path.resolve(path.dirname(file), m[1]));
};
function reach(entries, { skip = () => false } = {}) {
  const seen = new Set(), todo = [...entries];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f) || !existsSync(f) || skip(f)) continue;
    seen.add(f);
    todo.push(...importsOf(f));
  }
  return seen;
}
test('no model: nothing the nightly path loads can reach look/', () => {
  const entries = ['nightly.mjs', 'findings-list.mjs', 'data-checks.mjs'].map((f) => path.join(HERE, f));
  // run.mjs is started as a child process without --weekly; its only way to the models is that flag's dynamic import.
  const run = path.join(HERE, 'run.mjs');
  const runSrc = readFileSync(run, 'utf8');
  const staticOnly = [...runSrc.matchAll(/^import .* from '(\.[^']+)'/gm)].map((m) => path.resolve(HERE, m[1]));
  const files = reach([...entries, ...staticOnly]);
  const bad = [...files].filter((f) => /\/look\//.test(f) || /model\.mjs$/.test(f));
  assert.deepEqual(bad, [], 'the nightly path reaches the model code');
  assert.ok(files.size > 20, 'the walk found the checks');
});
test('no model: the nightly never passes --weekly, and the Mac brief runs only the nightly commands', () => {
  assert.ok(!/--weekly|check:screen:weekly|weekly\.mjs/.test(readFileSync(path.join(HERE, 'nightly.mjs'), 'utf8').replace(/\/\/.*$/gm, '')));
  const brief = readFileSync(path.join(HERE, 'nightly-job.md'), 'utf8');
  assert.ok(!/check:screen:weekly|--weekly|look\.model/.test(brief), 'the nightly brief never runs the model step');
  assert.ok(/npm run check:nightly/.test(brief));
  assert.ok(/--weekly/.test(readFileSync(path.join(HERE, 'run.mjs'), 'utf8')), 'the weekly flag exists, so this test is looking at the right place');
});
