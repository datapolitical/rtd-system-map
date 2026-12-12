// The nightly run: grouping and keys, the issue step against a fake `gh`, and the guarantee that no model is reachable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupFindings, groupKey } from './nightly.mjs';
import { apply, listIssues, plan, titleOf } from './issues.mjs';
import { FakeGh } from './lib/fake-gh.mjs';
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
const night = (findings, day, extra = {}) => ({ version: 1, made: `2026-12-${day}T08:30:00Z`, run: { url: `${RUN}${day}` }, summary: { failed: [] , ...extra }, groups: groupFindings(findings, { baselineKeys: new Set(extra.baseline ?? []) }) });
const fresh = () => new FakeGh();
const tonight = (fake, n, label = NIGHTLY.label) => { const issues = listIssues(fake.gh); const p = plan({ nightly: n, issues }); apply(p.actions, fake.gh, { label }); return p; };
const creates = (p) => p.actions.filter((a) => a.type === 'create' && !a.standing);
const standingIssue = (fake) => fake.issues.filter((i) => i.title === NIGHTLY.standingTitle);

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

test('open: a new group gets one issue, labelled, found by its marker, with a plain title and the evidence', () => {
  const fake = fresh(), n = night(many(1), '01');
  const p = tonight(fake, n);
  assert.equal(creates(p).length, 1);
  const i = fake.issues[0];
  assert.deepEqual(i.labels, [{ name: 'found by checks' }]);
  assert.match(i.title, /^Two lines too close in colour: T0$/);
  assert.match(i.body, /<!-- screen-check key=[0-9a-f]{12} family=colour count=2 /);
  assert.match(i.body, /Worst place: drawing 0, dark theme/);
  assert.match(i.body, /ratio 1 against ratio 3/);
  assert.match(i.body, /Decision it breaks: Decision 2026-11-01/);
  assert.match(i.body, new RegExp(`${RUN}01`));
  assert.equal(standingIssue(fake).length, 0, 'nothing to list');
});

test('a group no decision covers says so', () => {
  const n = night([finding({ kind: 'shape-jump', rule: 'SHAPE', family: 'shape', target: '39.1,-104.1' })], '01');
  assert.match(plan({ nightly: n, issues: [] }).actions[0].body, /No decision covers this\./);
  assert.match(plan({ nightly: n, issues: [] }).actions[0].title, /^A line jumps sideways: near 39\.1,-104\.1$/);
});

test('cap: at most 5 new issues a night; the rest go in the standing list, and stay there', () => {
  const fake = fresh(), f = many(8), n1 = night(f, '01');
  const p = tonight(fake, n1);
  assert.equal(creates(p).length, 5);
  assert.equal(fake.issues.filter((i) => i.title !== NIGHTLY.standingTitle).length, 5);
  const st = standingIssue(fake);
  assert.equal(st.length, 1);
  assert.equal((st[0].body.match(/- \[ \]/g) ?? []).length, 3);
  // the worst five got issues: rank is by the ratio here (lower is worse), so just check the next night opens none and keeps the list
  const p2 = tonight(fake, night(f, '02'));
  assert.equal(creates(p2).length, 0, 'groups already listed are not new again');
  assert.equal(standingIssue(fake).length, 1);
});

test('standing list: baselined groups are listed, not filed; the one issue is edited in place', () => {
  const fake = fresh(), f = many(4);
  const base = f.map((x) => x.key);
  const p = tonight(fake, night(f, '01', { baseline: base }));
  assert.equal(creates(p).length, 0);
  assert.equal(fake.issues.length, 1);
  assert.equal((fake.issues[0].body.match(/<!-- g:/g) ?? []).length, 4);
  const num = fake.issues[0].number;
  tonight(fake, night(f.slice(0, 6), '02', { baseline: base })); // one group gone
  assert.equal(fake.issues.length, 1, 'edited, not a second issue');
  assert.equal(fake.issues[0].number, num);
  assert.equal((fake.issues[0].body.match(/<!-- g:/g) ?? []).length, 3);
  assert.equal(fake.comments.length, 0, 'no comment a night');
});

test('still there: no comment while the numbers hold; a comment when the count moves by the margin', () => {
  const fake = fresh(), f = many(1);
  tonight(fake, night(f, '01'));
  tonight(fake, night(f, '02')); tonight(fake, night(f, '03'));
  assert.equal(fake.comments.length, 0);
  const bigger = [...f, ...Array.from({ length: 6 }, (_, i) => finding({ target: 'T0', drawing: String(i + 1) }))];
  tonight(fake, night(bigger, '04'));
  assert.equal(fake.comments.length, 1);
  assert.match(fake.comments[0].body, /Still there tonight: 8 instances/);
  assert.equal(fake.issues.length, 1);
});

test('gone once: one comment, still open; the same night again does not count twice', () => {
  const fake = fresh();
  tonight(fake, night(many(1), '01'));
  const empty = night([], '02');
  tonight(fake, empty);
  assert.equal(fake.comments.length, 1);
  assert.match(fake.comments[0].body, /^Not seen in tonight's run/);
  assert.equal(fake.issues[0].state, 'OPEN');
  tonight(fake, empty); // a second run on the same night
  assert.equal(fake.comments.length, 1); assert.equal(fake.issues[0].state, 'OPEN');
});

test('gone twice running: the issue is closed; the count is kept in the marker; back again opens a new one', () => {
  const fake = fresh();
  tonight(fake, night(many(1), '01'));
  tonight(fake, night([], '02')); tonight(fake, night([], '03'));
  assert.equal(fake.issues[0].state, 'CLOSED');
  assert.match(fake.issues[0].body, /count=2 .*gone=2 .*closed=auto/);
  tonight(fake, night(many(1), '04'));
  assert.equal(fake.issues.length, 2); assert.equal(fake.issues[1].state, 'OPEN');
});

test('gone and back: the count of nights starts again', () => {
  const fake = fresh();
  tonight(fake, night(many(1), '01')); tonight(fake, night([], '02')); tonight(fake, night(many(1), '03'));
  assert.match(fake.issues[0].body, /gone=0/);
  tonight(fake, night([], '04'));
  assert.equal(fake.issues[0].state, 'OPEN');
});

test('a check that did not run tonight does not make its groups gone', () => {
  const fake = fresh();
  tonight(fake, night(many(1), '01'));
  tonight(fake, night([], '02', { failed: ['colour'] }));
  assert.equal(fake.comments.length, 0);
});

test('a person closed it: never reopened or filed again', () => {
  const fake = fresh(), f = many(1);
  tonight(fake, night(f, '01'));
  fake.personClose(1);
  const p = tonight(fake, night(f, '02'));
  assert.equal(p.actions.length, 0);
  assert.equal(fake.issues.length, 1); assert.equal(fake.issues[0].state, 'CLOSED');
});

test('"not a fault": no comment, no new issue, not listed, open or closed', () => {
  const fake = fresh(), f = many(2);
  tonight(fake, night(f, '01'));
  fake.label(1, 'not a fault');
  const bigger = [...f, ...Array.from({ length: 9 }, (_, i) => finding({ target: 'T0', drawing: String(i + 1) }))];
  tonight(fake, night(bigger, '02'));
  assert.equal(fake.comments.length, 0);
  fake.personClose(1);
  tonight(fake, night(bigger, '03'));
  assert.equal(fake.issues.length, 2);
  assert.equal(standingIssue(fake).length, 0);
});

test('a ticked line of the standing list is quiet and stays ticked', () => {
  const fake = fresh(), f = many(3), base = f.map((x) => x.key);
  tonight(fake, night(f, '01', { baseline: base }));
  fake.issues[0].body = fake.issues[0].body.replace('- [ ]', '- [x]');
  tonight(fake, night(f, '02', { baseline: base }));
  assert.equal((fake.issues[0].body.match(/- \[x\]/g) ?? []).length, 1);
  assert.equal(fake.issues.length, 1);
});

test('issue text is about the map only', () => {
  const fake = fresh();
  tonight(fake, night(many(7), '01', { baseline: [] }));
  const text = fake.issues.map((i) => `${i.title}\n${i.body}`).join('\n').replace(/https?:\/\/\S+/g, '');
  assert.doesNotMatch(text, /\b(cost|tokens?|usage|server|machine|account|budget|model|mini|mac)\b/i);
});

test('dry run changes nothing', () => {
  const fake = fresh(), n = night(many(3), '01');
  const log = apply(plan({ nightly: n, issues: [] }).actions, fake.gh, { dry: true });
  assert.equal(log.length, 3); assert.equal(fake.issues.length, 0); assert.equal(fake.calls.length, 0);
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
test('weekly: files model faults only, writes no standing list and leaves the rules\' issues alone', () => {
  const fake = fresh();
  tonight(fake, night(many(1), '01'));
  const w = { ...night([], '02'), groups: weeklyGroups(report) };
  const p = plan({ nightly: w, issues: listIssues(fake.gh), weekly: true });
  apply(p.actions, fake.gh);
  assert.equal(fake.issues.length, 2); assert.equal(fake.issues[0].state, 'OPEN'); assert.equal(fake.comments.length, 0);
  assert.equal(standingIssue(fake).length, 0);
  assert.match(fake.issues[1].title, /^A reader of the map finds a problem/);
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
  const entries = ['nightly.mjs', 'issues.mjs', 'data-checks.mjs'].map((f) => path.join(HERE, f));
  // run.mjs is started as a child process without --weekly; its only way to the models is that flag's dynamic import.
  const run = path.join(HERE, 'run.mjs');
  const runSrc = readFileSync(run, 'utf8');
  const staticOnly = [...runSrc.matchAll(/^import .* from '(\.[^']+)'/gm)].map((m) => path.resolve(HERE, m[1]));
  const files = reach([...entries, ...staticOnly]);
  const bad = [...files].filter((f) => /\/look\//.test(f) || /model\.mjs$/.test(f));
  assert.deepEqual(bad, [], 'the nightly path reaches the model code');
  assert.ok(files.size > 20, 'the walk found the checks');
});
test('no model: the nightly never passes --weekly and the workflow does not call the weekly run', () => {
  assert.ok(!/--weekly|check:screen:weekly|weekly\.mjs/.test(readFileSync(path.join(HERE, 'nightly.mjs'), 'utf8').replace(/\/\/.*$/gm, '')));
  assert.ok(!/--weekly|check:screen:weekly|look\.model|OPENCODE|ANTHROPIC|OPENAI/i.test(readFileSync(path.join(HERE, '../../.github/workflows/checks-nightly.yml'), 'utf8').replace(/^\s*#.*$/gm, '')));
  assert.ok(/--weekly/.test(runSrc()), 'the weekly flag exists, so this test is looking at the right place');
  function runSrc() { return readFileSync(path.join(HERE, 'run.mjs'), 'utf8'); }
});
