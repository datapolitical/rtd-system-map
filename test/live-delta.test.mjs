import assert from 'node:assert/strict';
import test from 'node:test';
import { applyMessage, deltaMessage, message } from '../public/js/realtime.js';

const row = (id, lon, at) => [id, '15', 't1', null, lon, 39.7, 90, at, null, '', null, 3];
const alerts = (at) => ({ at, list: [{ id: 'a1' }] });
const state = (seq, at, list, al = alerts(100)) => ({ seq, at: at * 1000, vehicles: { at, list }, alerts: al, problem: null });

test('snapshot then deltas equals the full state, incl. removals and alerts-versioning', () => {
  const s1 = state(1, 100, [row('a', -105, 100), row('b', -104, 100), row('c', -103, 100)]);
  const s2 = state(2, 110, [row('a', -105.01, 110), row('c', -103, 100)]); // b gone, a moved, c unchanged
  const s3 = state(3, 120, [row('a', -105.01, 110), row('c', -103.02, 120), row('d', -102, 120)], { at: 120, list: [{ id: 'a1' }, { id: 'a2' }] });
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

test('timestamp-only churn is a seen ping, and alert content (not its timestamp) versions alerts', () => {
  const s1 = state(1, 100, [row('a', -105, 100), row('b', -104, 100)]);
  const s2 = state(2, 110, [row('a', -105, 110), row('b', -104.005, 110)], alerts(999)); // a: time only; alerts same list, newer stamp
  const d = deltaMessage(s1, s2);
  assert.deepEqual(d.changed.map((r) => r[0]), ['b']);
  assert.deepEqual(d.seen, [['a', 110]]);
  assert.ok(!('alerts' in d), 'same alert content is not resent for a new feed timestamp');
  const cur = applyMessage(applyMessage(null, message(s1, 'snapshot')), d);
  assert.deepEqual(Object.fromEntries(cur.vehicles.list.map((r) => [r[0], r]))['a'], row('a', -105, 110), 'seen refreshes the report time only');
  assert.equal(cur.alerts.at, 100, 'page keeps the alerts it has');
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

import { gzipSync } from 'node:zlib';
import { liveFeed } from '../public/js/live-feed.js';

test('a gzipped binary frame is decompressed and applied like a text snapshot (#544 wire compression)', async () => {
  class FakeSocket { constructor() { FakeSocket.last = this; } close() {} }
  const feed = liveFeed('ws://relay.test/stream?gz=1', { Socket: FakeSocket, clock: () => 5000 });
  feed.start();
  const snap = JSON.stringify({ v: 2, kind: 'snapshot', seq: 1, at: 5000, vehicles: { at: 5, list: [row('a', -105, 5)] }, alerts: { at: 5, list: [] }, problem: null });
  FakeSocket.last.onmessage({ data: Uint8Array.from(gzipSync(snap)).buffer });
  // DecompressionStream is async; two ticks are not enough when the full suite runs files in parallel.
  const deadline = Date.now() + 5000;
  while (!feed.state().latest && Date.now() < deadline) await new Promise((r) => setImmediate(r));
  assert.equal(feed.state().latest.vehicles.list.length, 1, 'binary gzip frame decoded to the snapshot');
  assert.equal(feed.state().incompatible, false);
  // a following plain-text tick still works on the same socket
  FakeSocket.last.onmessage({ data: JSON.stringify({ v: 2, kind: 'tick', seq: 1, at: 6000 }) });
  assert.equal(feed.state().latest.seq, 1);
});
