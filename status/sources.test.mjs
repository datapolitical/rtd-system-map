import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestions, parseUsage, parsePRs, parseReview, parseWorkers, parseMacJobs, undeployed } from './sources.mjs';

test('unanswered questions only, answered ids excluded, newest first', () => {
  const out = parseQuestions([
    { name: 'fake-a', project: 'rtd-system-map', mtime: '2026-01-02T00:00:00Z', questions: [{ id: 'q1', prompt: 'One?' }, { id: 'q2', prompt: 'Two?' }], answers: ['q1'] },
    { name: 'fake-b', project: 'rtd-system-map', mtime: '2026-01-03T00:00:00Z', questions: [{ id: 'q9', prompt: 'Nine?' }], answers: [] },
  ]);
  assert.deepEqual(out.map((o) => o.id), ['q9', 'q2']);
  assert.match(out[0].url, /ask\.html\?q=fake-b/);
});

test('only open rtd-system-map questions: other project, missing project and closed are hidden', () => {
  const batch = (extra) => [{ name: 'fake', mtime: '2026-01-02T00:00:00Z', questions: [{ id: 'q1', prompt: 'One?' }], answers: [], ...extra }];
  assert.deepEqual(parseQuestions(batch({ project: 'rtd-system-map' })).map((o) => o.id), ['q1']);
  assert.deepEqual(parseQuestions(batch({ project: 'kitchen' })), []);
  assert.deepEqual(parseQuestions(batch({})), []);
  assert.deepEqual(parseQuestions(batch({ project: 'rtd-system-map', closed: 'superseded by go-refine' })), []);
  assert.deepEqual(parseQuestions(batch({ project: 'rtd-system-map', closed: '' })).map((o) => o.id), ['q1']);
});

test('usage parser keeps windows, drops email and cost', () => {
  const snap = { generatedAt: '2026-01-01T00:00:00Z', providers: [{
    name: 'FakeClaude', enabled: true,
    identity: { accountEmail: 'fake@example.invalid' }, cost: { todayUSD: 999 },
    windows: [{ label: 'Session', usedPercent: 42, resetAt: '2026-01-01T01:00:00Z' }],
  }] };
  const u = parseUsage(snap);
  assert.equal(u.providers[0].windows[0].used, 42);
  assert.equal(JSON.stringify(u).includes('example.invalid'), false);
  assert.equal(JSON.stringify(u).includes('999'), false);
});

test('review parser reads serious/minor counts from the independent-review comment', () => {
  const r = parseReview([{ body: '## Independent review\n2 serious, 3 minor findings.', createdAt: '2026-01-01T00:00:00Z' }]);
  assert.equal(r.reviewed, true); assert.equal(r.serious, 2); assert.equal(r.minor, 3);
  assert.equal(parseReview([{ body: 'lgtm' }]).reviewed, false);
  const bogus = parseReview([{ body: '## Independent review\nsee live.js:580 minor wording below' }]);
  assert.equal(bogus.minor, null);
  assert.equal(parseReview([{ body: '## Independent review\nno serious findings; minor: 2' }]).serious, 0);
});

test('PR parser: old open sorted, only last-24h merged kept, CI summarised', () => {
  const { open, recentMerged } = parsePRs(
    [{ number: 7, title: 'x', createdAt: '2026-01-01T00:00:00Z', statusCheckRollup: [{ name: 'test', conclusion: 'SUCCESS' }], comments: { nodes: [] } }],
    [{ number: 8, mergedAt: '2026-01-01T12:00:00Z', mergeCommit: { oid: 'abc' }, comments: { nodes: [] } },
     { number: 9, mergedAt: '2025-01-01T00:00:00Z', comments: { nodes: [] } }],
    Date.parse('2026-01-02T00:00:00Z'));
  assert.equal(open[0].ci, 'passing');
  assert.deepEqual(recentMerged.map((p) => p.number), [8]);
});

test('workers: terminated hidden, newest first', () => {
  const w = parseWorkers({ data: [
    { id: 's1', displayName: 'One', status: 'idle', isTerminated: false, updatedAt: '2026-01-01T00:00:00Z' },
    { id: 's2', isTerminated: true, updatedAt: '2026-01-02T00:00:00Z' },
  ] }, Date.parse('2026-01-03T00:00:00Z'));
  assert.deepEqual(w.map((x) => x.id), ['s1']);
});

test('mac jobs: running/queued/recent done and slots', () => {
  const m = parseMacJobs([
    { id: 3, title: 'run', state: 'running', started: 1700000000, port_slot: 0 },
    { id: 2, title: 'wait', state: 'queued', port_slot: null },
    { id: 1, title: 'done', state: 'done', started: 1700000000, finished: 1700000100, result: 'ok\nmore' },
  ]);
  assert.equal(m.slotsUsed, 1); assert.equal(m.queued.length, 1);
  assert.equal(m.recentDone[0].result, 'ok');
});

test('undeployed: PR numbers in commits after deploy, deployed oids excluded', () => {
  const out = undeployed({
    deployCommit: 'dep',
    logs: ['aaa111 fix thing (#42)', 'bbb222 other merge', 'dep000 deployed work (#40)'],
    mergedPRs: [{ number: 43, mergeCommit: 'bbb222' }],
    deployedOids: ['dep000'],
  });
  assert.deepEqual(out, [42, 43]);
});
