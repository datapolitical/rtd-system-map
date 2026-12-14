import assert from 'node:assert/strict';
import test from 'node:test';
import { applyMessage, deltaMessage, message } from '../public/js/realtime.js';

const row = (id, lon, at) => [id, '15', 't1', null, lon, 39.7, 90, at, null, '', null, 3];
const alerts = (at) => ({ at, list: [{ id: 'a1' }] });
const state = (seq, at, list, al = alerts(100)) => ({ seq, at: at * 1000, vehicles: { at, list }, alerts: al, problem: null });

test('snapshot then deltas equals the full state, incl. removals and alerts-versioning', () => {
  const s1 = state(1, 100, [row('a', -105, 100), row('b', -104, 100), row('c', -103, 100)]);
  const s2 = state(2, 110, [row('a', -105.01, 110), row('c', -103, 100)]); // b gone, a moved, c unchanged
  const s3 = state(3, 120, [row('a', -105.01, 110), row('c', -103.02, 120), row('d', -102, 120)], alerts(120));
  let cur = applyMessage(null, message(s1, 'snapshot'));
  const d2 = deltaMessage(s1, s2);
  assert.deepEqual(d2.changed.map((r) => r[0]), ['a'], 'only the moved vehicle is sent');
  assert.deepEqual(d2.gone, ['b']);
  assert.ok(!('alerts' in d2), 'unchanged alerts are not resent');
  cur = applyMessage(cur, d2);
  const d3 = deltaMessage(s2, s3);
  assert.ok('alerts' in d3, 'changed alerts ride along once');
  cur = applyMessage(cur, d3);
  const byId = (l) => Object.fromEntries(l.map((r) => [r[0], r]));
  assert.deepEqual(byId(cur.vehicles.list), byId(s3.vehicles.list));
  assert.equal(cur.vehicles.at, 120);
  assert.deepEqual(cur.alerts, s3.alerts);
  assert.equal(cur.seq, 3);
});

test('a seq gap (missed message) cannot be applied: null forces snapshot resync', () => {
  const s1 = state(1, 100, [row('a', -105, 100)]);
  const s3 = state(3, 120, [row('a', -105.02, 120)]);
  const cur = applyMessage(null, message(s1, 'snapshot'));
  assert.equal(applyMessage(cur, deltaMessage(s1, s3)), null, 'gap in seq is rejected');
  assert.equal(applyMessage(null, deltaMessage(s1, s3)), null, 'delta before any snapshot is rejected');
  const healed = applyMessage(cur, message(s3, 'snapshot'));
  assert.deepEqual(healed.vehicles.list, s3.vehicles.list, 'snapshot resyncs to the true state');
});

test('delta bytes are a small fraction of the full update', () => {
  const list1 = Array.from({ length: 600 }, (_, i) => row(`v${i}`, -105 + i / 1000, 100));
  const list2 = list1.map((r, i) => (i % 20 ? r : row(r[0], r[4] + 0.001, 110)));
  const s1 = state(1, 100, list1), s2 = state(2, 110, list2);
  const full = JSON.stringify(message(s2, 'snapshot')).length;
  const delta = JSON.stringify(deltaMessage(s1, s2)).length;
  assert.ok(delta * 5 < full, `delta ${delta}B vs full ${full}B (want >5x smaller)`);
});
