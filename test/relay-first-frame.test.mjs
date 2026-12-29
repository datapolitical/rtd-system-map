// A new socket's first message on the Live relay object. Polling stops when the last viewer leaves, so after a quiet
// spell the stored state is old; the first frame now waits (a little) for one poll instead of opening the page on it,
// and the alarm cannot send the waiting socket a delta ahead of that frame or make it miss one. Also: the object answers
// a close frame that has no status code, which it used to leave unanswered.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

// Node cannot build a 101 Response; the object's answer to a socket upgrade is read through this one.
const NativeResponse = globalThis.Response;
globalThis.Response = class extends NativeResponse {
  constructor(body, init) {
    if (init?.status === 101) {
      super(null, { status: 200 });
      Object.defineProperty(this, 'status', { value: 101 });
      this.webSocket = init.webSocket;
    } else super(body, init);
  }
};

function fakeSocket() {
  return {
    sent: [], att: null, closed: [], gone: false,
    send(m) { if (this.gone) throw new Error('socket closed'); this.sent.push(m); },
    serializeAttachment(a) { if (this.gone) throw new Error('socket closed'); this.att = a; },
    deserializeAttachment() { return this.att; },
    // The runtime refuses to send these codes.
    close(code, reason) { if (code === 1005 || code === 1006) throw new TypeError('Invalid WebSocket close code'); this.closed.push([code, reason]); },
  };
}
let pair = null;
globalThis.WebSocketPair = function WebSocketPair() { pair = [{}, fakeSocket()]; return pair; };

const nowS = () => Math.floor(Date.now() / 1000);
const vehicle = (n, at) => [`v${n}`, 'A', `t${n}`, 0, -104.99, 39.74, 90, at, null, 's1', 1, 3];
const stateAged = (ageMs) => ({ seq: 7, at: Date.now() - ageMs, vehicles: { at: nowS() - Math.round(ageMs / 1000), list: Array.from({ length: 40 }, (_, i) => vehicle(i, nowS() - Math.round(ageMs / 1000))) }, alerts: null, alertsAt: 0, problem: null });
const freshVehicles = () => ({ at: nowS(), list: Array.from({ length: 40 }, (_, i) => vehicle(i + 100, nowS())) });
const turn = () => new Promise((resolve) => setTimeout(resolve, 5));

async function relay(ageMs, vehicles = freshVehicles) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map([['state', stateAged(ageMs)]]);
  const alarms = [];
  const sockets = [];
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, setAlarm: async (at) => { alarms.push(at); }, getAlarm: async () => null };
  const ctx = { storage, acceptWebSocket: (s, tags) => { s.tags = tags; sockets.push(s); }, getWebSockets: (tag) => sockets.filter((s) => !tag || s.tags.includes(tag)), getTags: (s) => s.tags };
  const r = new LiveRoom(ctx, {});
  r.vehicles = async () => vehicles();
  r.fetchFeed = async () => { throw new Error('no feed in this test'); };
  r.refreshDerived = async () => { r._derivedReady = true; };
  r.trackAlert = async () => {};
  r._derivedReady = true;
  return { r, alarms };
}

test('after a quiet spell the first frame waits for one poll and carries the newest vehicles; the alarm sends the waiting socket nothing meanwhile', async () => {
  const { r, alarms } = await relay(10 * 3600_000); // nobody watched for ten hours
  const opening = r.connect(false, false, false);
  await turn();
  const socket = pair[1];
  assert.deepEqual(socket.sent, [], 'nothing goes out while the poll is on its way (it used to be the ten-hour-old state, at once)');
  assert.equal(alarms.length, 1, 'a poll was started');
  await r.alarm();
  const answer = await opening;
  assert.equal(answer.status, 101);
  assert.equal(socket.sent.length, 1, 'one message: the first frame, with no delta ahead of it');
  const first = JSON.parse(socket.sent[0]);
  assert.equal(first.kind, 'snapshot');
  assert.equal(first.seq, 8, 'the state the poll stored');
  assert.ok(nowS() - first.vehicles.at < 5, 'current vehicles');
  assert.equal(first.vehicles.list[0][0], 'v100');
  assert.deepEqual(socket.att, { gz: false, all: false, seq: 8 }, 'its seq is that of the frame it was sent, and it is no longer waiting');
});

test('a state stored while the first frame is being built is not missed: the frame is built again from the newest one', async () => {
  const { r } = await relay(5_000); // fresh enough: no wait
  const build = r.snapshotFrame.bind(r);
  let builds = 0;
  r.snapshotFrame = async (...args) => {
    const frame = await build(...args);
    if (++builds === 1) await r.alarm(); // a poll stores seq 8 now, while the frame for seq 7 is made
    return frame;
  };
  const answer = await r.connect(false, false, false);
  assert.equal(answer.status, 101);
  const socket = pair[1];
  assert.equal(socket.sent.length, 1, 'no delta for seq 8 ahead of the frame, and none missed after it');
  const first = JSON.parse(socket.sent[0]);
  assert.deepEqual([first.kind, first.seq], ['snapshot', 8]);
  assert.equal(socket.att.seq, 8);
  assert.equal(builds, 2);
});

test('a state under 15 s old is sent at once, with no wait', async () => {
  const { r } = await relay(5_000);
  const started = Date.now();
  await r.connect(false, false, false);
  assert.ok(Date.now() - started < 500);
  assert.equal(JSON.parse(pair[1].sent[0]).seq, 7);
});

test('while RTD fails the first frame still goes out: the stored vehicles, with the problem the failed poll recorded', async () => {
  const { r } = await relay(10 * 60_000, () => { throw new Error('RTD down'); });
  const opening = r.connect(false, false, false);
  await turn();
  await r.alarm();
  await opening;
  const socket = pair[1];
  assert.equal(socket.sent.length, 1);
  const first = JSON.parse(socket.sent[0]);
  assert.equal(first.kind, 'snapshot');
  assert.ok(first.problem.feeds.includes('vehicles'));
  assert.equal(first.vehicles.list[0][0], 'v0', 'the old vehicles, honestly labelled by their own time');
});

test('a poll that never finishes holds the first frame for 2.5 s, not longer', async () => {
  const { r } = await relay(10 * 60_000);
  const started = Date.now();
  await r.connect(false, false, false); // the alarm is never run
  const waited = Date.now() - started;
  assert.ok(waited >= 2_400 && waited < 4_000, `waited ${waited} ms`);
  assert.equal(pair[1].sent.length, 1);
  assert.equal(JSON.parse(pair[1].sent[0]).seq, 7, 'the stored state is what there is');
});

test('a socket that closes while it waits costs nothing: no throw, nothing sent', async () => {
  const { r } = await relay(10 * 60_000);
  const opening = r.connect(false, false, false);
  await turn();
  pair[1].gone = true;
  await r.alarm();
  assert.equal((await opening).status, 101);
  assert.deepEqual(pair[1].sent, []);
});

test('a card socket is sent no first frame and does not wait', async () => {
  const { r } = await relay(10 * 3600_000);
  const started = Date.now();
  await r.connect(true, false, false);
  assert.ok(Date.now() - started < 500);
  assert.deepEqual(pair[1].sent, []);
});

test('a close with no status code (1005) or 1006 is answered with a normal close; other codes are answered as sent', async () => {
  const { r } = await relay(1_000);
  for (const [code, answered] of [[1005, 1000], [1006, 1000], [1000, 1000], [1001, 1001], [1011, 1011], [4000, 4000]]) {
    const socket = fakeSocket();
    r.webSocketClose(socket, code, 'bye');
    assert.deepEqual(socket.closed, [[answered, 'bye']], `${code} is answered with ${answered}`);
  }
});
