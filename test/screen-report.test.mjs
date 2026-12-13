import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { orderKinds, foundBy, liveLink, buildReport } from '../qa/screen/report.mjs';

const f = (kind, key, severity = 'note', extra = {}) => ({ kind, key, severity, text: `s ${key}`, measure: { a: 1 }, rule: 'R1', crop: 'crops/x.png', link: '/?theme=dark#12/39.7/-105', ...extra });

test('kinds with faults come first, then new findings, findings inside a kind: faults then new', () => {
  const list = [f('b', 'b1'), f('a', 'a1'), f('a', 'a2'), f('c', 'c1', 'fault'), f('c', 'c2', 'note'), f('b', 'b2')];
  const k = orderKinds(list, new Set(['b2']));
  assert.deepEqual(k.map((x) => x.kind), ['c', 'b', 'a']);
  assert.deepEqual(k[0].list.map((x) => x.key), ['c1', 'c2']);
  assert.deepEqual(k[1].list.map((x) => x.key), ['b2', 'b1']);
});

test('who found it, and the live link takes its origin from the environment, never the file', () => {
  assert.equal(foundBy(f('a', 'k')), 'rule R1');
  assert.match(foundBy(f('a', 'k', 'note', { source: 'model', model: 'sonnet' })), /a model \(sonnet\)/);
  assert.match(foundBy(f('a', 'k', 'note', { read: { typed: 'Eastlake', outcome: 'exact' } })), /read the name as "Eastlake"/);
  assert.equal(liveLink(f('a', 'k'), 'https://example.test/'), 'https://example.test/?theme=dark#12/39.7/-105');
  assert.equal(liveLink(f('a', 'k')), '/?theme=dark#12/39.7/-105');
});

test('a run with no captures is an error page, not an empty report', async () => {
  const dir = await mkdtemp(`${tmpdir()}/rep-`);
  let r = await buildReport(dir);
  assert.equal(r.error, true); assert.match(r.html, /No report/);
  await writeFile(`${dir}/findings.json`, JSON.stringify({ summary: { total: 0, faults: 0 }, findings: [] }));
  await writeFile(`${dir}/summary.json`, JSON.stringify({ views: [] }));
  r = await buildReport(dir);
  assert.equal(r.error, true); assert.match(r.html, /captured no views/);
});

test('a report holds the numbers, the fold for notes, and one review item per kind', async () => {
  const dir = await mkdtemp(`${tmpdir()}/rep-`);
  const findings = [f('a', 'a1', 'fault'), f('a', 'a2'), f('b', 'b1')];
  await writeFile(`${dir}/findings.json`, JSON.stringify({ summary: { total: 3, faults: 1 }, changes: { new: ['a1'], gone: [], still: [] }, findings }));
  await writeFile(`${dir}/summary.json`, JSON.stringify({ set: 'grid', views: [{ theme: 'dark', seconds: 60 }, { theme: 'light', seconds: 60 }] }));
  const r = await buildReport(dir, { rates: { a: { real: 0.12, n: 25, wording: '23 of 25 misdescribe' } }, calls: { calls: 4, input: 10, output: 5 } });
  assert.equal(r.error, false);
  assert.match(r.html, /2 views, dark and light, 2 min/); assert.match(r.html, /4 model calls/);
  assert.match(r.html, /<details><summary>1 note/); assert.match(r.html, /12% real \(3 of 25\)/);
  assert.doesNotMatch(r.html, /https?:\/\/(?!www\.w3)/);
  assert.deepEqual(r.review.items.map((i) => i.id), ['a', 'b']);
  assert.equal(r.review.items[0].findings.length, 2);
});
