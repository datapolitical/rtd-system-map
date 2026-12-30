// Drive the actual LiveRoom through a lost client update, including concurrent alarm and client messages.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { applyMessage } from '../public/js/realtime.js';

registerHooks({
  resolve: (spec, ctx, next) => spec === 'cloudflare:workers'
    ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true }
    : next(spec, ctx),
});

const { LiveRoom } = await import('../live/src/worker.mjs');
const frame = (raw) => JSON.parse(typeof raw === 'string' ? raw : gunzipSync(raw));
const report = (type, seq) => JSON.stringify({ type, v: 2, seq });

function harness() {
  let time = Math.floor(Date.now() / 1000);
  const row = (id) => [id, 'R', 't', 0, -104 + time % 100 / 10000, 39.7, 90, time, null, '', null, 3];
  const firstTime = time;
  const fleet = () => ({ at: time, list: time === firstTime ? [row('removed')] : Array.from({ length: 20 }, (_, i) => row('v' + i)) });
  const extra = row('extra');
  extra[2] = null;
  const store = new Map([['state', { seq: 7, at: Date.now(), vehicles: fleet(),
    alerts: null, alertsAt: Date.now(), problem: null }], ['notrip', [extra]]]);
  const sockets = [];
  const ctx = {
    storage: { get: async k => store.get(k), put: async (k, v) => store.set(k, v), setAlarm: async () => {} },
    getWebSockets: tag => sockets.filter(s => s.tag === tag && !s.closed),
    getTags: s => [s.tag],
  };
  const room = new LiveRoom(ctx, {});
  room.vehicles = async () => ({ ...fleet(), notrip: store.get('notrip') });
  room.refreshDerived = async () => {};
  room.trackAlert = async () => {};
  room._derivedReady = true;
  room.routesField = () => ({ routes: { columns: ['id'], rows: [['R']] } });
  async function open(gz = false, all = false) {
    const s = {
      sent: [], tag: 'viewer', att: { pending: true, gz, all },
      serializeAttachment(a) { this.att = structuredClone(a); },
      deserializeAttachment() { return structuredClone(this.att); },
      send(data) { this.sent.push(typeof data === 'string' ? data : structuredClone(data, { transfer: [data.buffer] })); },
      close(code) { this.closed = code; },
      take() { assert.ok(this.sent.length, 'expected a frame'); return frame(this.sent.shift()); },
      ack(seq) { return room.webSocketMessage(this, report('ack', seq)); },
      sync(seq) { return room.webSocketMessage(this, report('sync', seq)); },
    };
    sockets.push(s);
    await room.sendFirstFrame(s, gz, all);
    return s;
  }
  return { room, ctx, store, open, poll: async (advance = true) => { if (advance) time++; await room.alarm(); } };
}

test('reporting a missed removal heals just that viewer on the same socket, then deltas resume', async () => {
  const { open, poll, store } = harness();
  const client = await open(), legacy = await open();
  const initial = applyMessage(null, client.take());
  legacy.take();
  await client.ack(7);
  await poll();
  assert.deepEqual(client.take(), legacy.take(), 'the client loses the first change after the relay sends it');
  await client.sync(initial.seq);
  const repair = client.take();
  assert.equal(repair.kind, 'snapshot');
  assert.equal(repair.seq, 8);
  const healed = applyMessage(initial, repair);
  assert.deepEqual(healed.vehicles, store.get('state').vehicles);
  assert.ok(!healed.vehicles.list.some(row => row[0] === 'removed'));
  assert.equal(legacy.sent.length, 0);
  await client.ack(8);
  await poll();
  const delta = client.take();
  assert.equal(delta.kind, 'update');
  assert.deepEqual(delta, legacy.take());
  assert.deepEqual(applyMessage(healed, delta).vehicles, store.get('state').vehicles);
  assert.deepEqual(legacy.att, { gz: false, all: false, seq: 9 });
});

test('checking a current copy gets a tick, and missing local state forces a full snapshot even at the same seq', async () => {
  const { open, poll } = harness();
  const s = await open();
  const first = s.take();
  await s.sync(first.seq);
  assert.deepEqual(s.take(), { v: 2, kind: 'tick', seq: 7, at: first.at });
  await poll(false);
  assert.equal(s.take().kind, 'tick');
  s.att.syncAt -= 3000;
  await s.sync(null);
  const repair = s.take();
  assert.equal(repair.kind, 'snapshot');
  assert.equal(repair.seq, first.seq);
  assert.deepEqual(repair.vehicles, first.vehicles, 'a newer poll does not refresh the fix time');
  await s.sync(null);
  assert.equal(s.sent.length, 0, 'requests cannot force repeated snapshots in a tight loop');
});

test('a delayed ack does not trigger a resend or permit a patch against an unseen base', async () => {
  const { open, poll } = harness();
  const s = await open();
  s.take();
  await s.ack(7);
  await poll();
  assert.equal(s.take().seq, 8);
  await s.ack(7);
  await s.ack(9);
  await poll();
  assert.equal(s.sent.length, 0, 'no new frame while 8 is outstanding');
  await s.ack(8);
  assert.equal(s.sent.length, 1, 'the delayed ack catches up immediately without another poll');
  const current = s.take();
  assert.deepEqual([current.kind, current.seq], ['snapshot', 9]);
  await s.ack(9);
  await poll();
  assert.equal(s.take().kind, 'update');
});

test('one bounded recovery after timeout, even on a tick, then close a non-reading client', async () => {
  const { open, poll } = harness();
  const s = await open(), legacy = await open();
  s.take();
  await s.ack(7);
  await poll();
  assert.equal(s.take().seq, 8);
  s.att.sentAt -= 20000;
  await poll(false);
  const retry = s.take();
  assert.deepEqual([retry.kind, retry.seq], ['snapshot', 8]);
  s.att.sentAt -= 20000;
  await poll();
  assert.equal(s.closed, 1011);
  assert.equal(s.sent.length, 0);
  assert.equal(legacy.sent.length, 4);
  assert.ok(!legacy.closed);
});

test('control frames are limited to valid reports from viewers and cannot invent a baseline', async () => {
  const { open, room } = harness();
  const s = await open();
  s.take();
  const original = structuredClone(s.att);
  for (const text of ['{', '{}', '{"type":"sync","seq":7}', '{"type":"sync","v":2}',
    report('sync', 1.5), report('sync', -1), report('ack', null), report('sync', '7'),
    report('sync', 2 ** 54), report('ack', 99), report('ack', 5), report('sync', 7) + ' '.repeat(512),
    new Uint8Array([1]), '{"type":"sync","v":1,"seq":1}']) await room.webSocketMessage(s, text);
  assert.deepEqual(s.att, original);
  s.tag = 'card';
  await s.sync(null);
  await s.ack(7);
  assert.deepEqual(s.att, original);
  assert.equal(s.sent.length, 0);
  s.tag = 'viewer';
  s.att.pending = true;
  await s.sync(null);
  assert.equal(s.sent.length, 0);
});

test('a poll during recovery cannot put a delta ahead of a stale repair, and simultaneous requests coalesce', async () => {
  const { open, room, poll } = harness();
  const s = await open(true, true);
  s.take();
  const build = room.snapshotFrame.bind(room);
  let builds = 0;
  room.snapshotFrame = async (...args) => {
    const bytes = await build(...args);
    if (++builds === 1) await poll();
    return bytes;
  };
  await Promise.all([s.sync(null), s.sync(7), s.ack(7)]);
  assert.equal(s.sent.length, 1);
  assert.ok(s.sent[0] instanceof Uint8Array);
  const repaired = s.take();
  assert.deepEqual([repaired.kind, repaired.seq], ['snapshot', 8]);
  assert.equal(repaired.vehicles.list.find(row => row[0] === 'extra').length, 23);
  assert.equal(repaired.routes.rows[0][0], 'R');
  await s.ack(8);
  await poll();
  assert.equal(s.take().seq, 9);
});

test('two clients recovering from the same poll share encoding but get separate binary frames', async () => {
  const { open, room, poll } = harness();
  const a = await open(true), b = await open(true);
  const build = room.snapshotFrame.bind(room);
  let builds = 0;
  room.snapshotFrame = (...args) => { builds++; return build(...args); };
  for (const s of [a, b]) { s.take(); await s.ack(7); }
  await poll();
  for (const s of [a, b]) { s.take(); s.att.sentAt -= 20000; }
  await poll();
  assert.equal(builds, 1);
  assert.deepEqual(a.take(), b.take());
  assert.equal(room.repairs.size, 0, 'no per-revision frame retained');
});

test('a hibernated viewer keeps its outstanding revision and recovery cannot start RTD calls', async () => {
  const { open, poll, ctx } = harness();
  const s = await open(true, true);
  s.take();
  await s.ack(7);
  await poll();
  const lost = s.take();
  const woke = new LiveRoom(ctx, { POLL_IDLE_SECONDS: '30' });
  let requests = 0;
  woke.refreshDerived = woke.fetchFeed = woke.vehicles = async () => { requests++; };
  await woke.webSocketMessage(s, report('ack', 7));
  assert.equal(s.att.acked, 7);
  assert.equal(s.att.seq, 8);
  await woke.webSocketMessage(s, report('sync', 7));
  assert.equal(requests, 0);
  assert.ok(s.sent[0] instanceof Uint8Array);
  const repaired = s.take();
  assert.equal(repaired.seq, lost.seq);
  assert.equal(repaired.kind, 'snapshot');
  assert.ok(repaired.vehicles.list.some(row => row[0] === 'extra'));
  await woke.webSocketMessage(s, report('ack', 8));
  assert.equal(s.att.acked, 8);
});

test('an acknowledged viewer never gets a delta across a skipped alarm or sequence reset', async () => {
  const { open, poll, store } = harness();
  const s = await open();
  s.take();
  await s.ack(7);
  for (const seq of [11, 1]) {
    store.get('state').seq = seq;
    await poll(false);
    const repair = s.take();
    assert.deepEqual([repair.kind, repair.seq], ['snapshot', seq]);
    await s.ack(seq);
  }
});

test('a failed recovery cannot strand the viewer pending or interfere with another socket', async () => {
  const { open, poll, room } = harness();
  const bad = await open(), good = await open();
  bad.take();
  good.take();
  room.snapshotFrame = async () => { throw new Error('failed compression'); };
  await bad.sync(null);
  assert.equal(bad.closed, 1011);
  assert.equal(room.repairs.size, 0);
  await poll();
  assert.equal(good.take().kind, 'update');
});

test('a periodic full frame also needs an ack, while a late acknowledgement of a tick is harmless', async () => {
  const { open, poll, store } = harness();
  store.get('state').seq = 29;
  const s = await open();
  s.take();
  await s.ack(29);
  await poll(false);
  assert.equal(s.take().kind, 'tick');
  await poll();
  const full = s.take();
  assert.deepEqual([full.kind, full.seq], ['snapshot', 30]);
  await s.ack(29);
  await poll();
  assert.equal(s.sent.length, 0);
  await s.ack(30);
  assert.equal(s.take().seq, 31);
});
