// The Live relay keeps polling with nobody connected (POLL_IDLE_SECONDS in live/wrangler.toml; DESIGN.md, "Live data"):
// idle cycles at the setting's interval, 10 s once a page connects, a failed cycle never the last one, no Pushover alert
// from a cycle nobody watched, a first frame that is current and needs no wait after any idle spell, and the same when the
// object was dropped from memory between polls. With the setting 0 or missing the relay is what it was.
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

function fakeSocket(tags = null, att = null) {
  return {
    sent: [], att, tags, closed: [], gone: false,
    send(m) { if (this.gone) throw new Error('socket closed'); this.sent.push(m); },
    serializeAttachment(a) { if (this.gone) throw new Error('socket closed'); this.att = a; },
    deserializeAttachment() { return this.att; },
    close(code, reason) { this.closed.push([code, reason]); },
  };
}
let pair = null;
globalThis.WebSocketPair = function WebSocketPair() { pair = [{}, fakeSocket()]; return pair; };

const nowS = () => Math.floor(Date.now() / 1000);
const vehicle = (n, at) => [`v${n}`, 'A', `t${n}`, 0, -104.99, 39.74, 90, at, null, 's1', 1, 3];
const stateAged = (ageMs) => ({ seq: 7, at: Date.now() - ageMs, vehicles: { at: nowS() - Math.round(ageMs / 1000), list: Array.from({ length: 40 }, (_, i) => vehicle(i, nowS() - Math.round(ageMs / 1000))) }, alerts: null, alertsAt: 0, problem: null });
// Each poll's vehicles are a second newer than the last, so each one is a change worth a seq.
const freshVehicles = (poll) => ({ at: nowS() + poll, list: Array.from({ length: 40 }, (_, i) => vehicle(i + 100, nowS() + poll)) });
const turn = () => new Promise((resolve) => setTimeout(resolve, 5));
const within = (ms, target) => assert.ok(Math.abs(ms - target) < 1_000, `${ms} ms, expected about ${target}`);
async function quietly(fn) {
  const log = console.log;
  console.log = () => {};
  try { return await fn(); } finally { console.log = log; }
}

const IDLE = { POLL_IDLE_SECONDS: '30' };

// One relay object over `store` (a new one over the same store is the object after it was dropped from memory).
// `live`: the real vehicle choice, feed fetches and alert tracking, for the tests that watch the network; else stubs.
async function relay({ env = IDLE, ageMs = 5_000, vehicles = freshVehicles, store = null, live = false } = {}) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  store ??= new Map([['state', stateAged(ageMs)]]);
  let alarm = null;
  const sockets = [];
  const storage = {
    get: async (k) => store.get(k),
    put: async (k, v) => { if (storage.failPut?.(k)) throw new Error('storage failed'); store.set(k, v); },
    setAlarm: async (at) => { alarm = at; },
    getAlarm: async () => alarm,
  };
  const ctx = { storage, acceptWebSocket: (s, tags) => { s.tags = tags; sockets.push(s); }, getWebSockets: (tag) => sockets.filter((s) => !tag || s.tags.includes(tag)), getTags: (s) => s.tags };
  const r = new LiveRoom(ctx, env);
  const counts = { polls: 0, recorded: [], derived: 0, alerts: 0 };
  if (!live) {
    r.vehicles = async (record) => { counts.polls++; counts.recorded.push(record); return vehicles(counts.polls); };
    r.fetchFeed = async () => { throw new Error('no feed in this test'); };
    r.trackAlert = async () => { counts.alerts++; };
  }
  r.refreshDerived = async () => { counts.derived++; r._derivedReady = true; };
  r._derivedReady = true;
  const addViewer = () => { const s = fakeSocket(['viewer'], { gz: false, all: false, seq: 7 }); sockets.push(s); return s; };
  const addCard = () => { const s = fakeSocket(['card'], { stops: ['s1'] }); sockets.push(s); return s; };
  return { r, store, storage, sockets, counts, alarmAt: () => alarm, addViewer, addCard };
}

function stubFetch(t, { graphqlStatus = 401 } = {}) {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const calls = { pushover: 0, feeds: 0, graphql: 0 };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://api.pushover.net/')) { calls.pushover++; return new Response('{}', { status: 200 }); }
    if (u.startsWith('https://rtd.test/')) { calls.feeds++; return new Response('down', { status: 503 }); }
    calls.graphql++;
    return new Response('{}', { status: graphqlStatus });
  };
  return calls;
}

test('with nobody connected the relay keeps polling: each alarm runs a vehicle cycle and sets the next one an idle interval out', async () => {
  const h = await relay();
  for (const seq of [8, 9, 10]) {
    await h.r.alarm();
    assert.equal((await h.store.get('state')).seq, seq, 'the cycle stored its vehicles');
    within(h.alarmAt() - Date.now(), 30_000);
  }
  assert.equal(h.counts.polls, 3, 'three alarms, three polls, nobody connected');
  assert.deepEqual(h.counts.recorded, [false, false, false], 'idle cycles are not recorded for the alert');
  assert.equal(h.counts.derived, 3, 'route inference and delays are kept current, not dropped');
  assert.equal(h.counts.alerts, 0);
  assert.equal(h.r._derivedReady, true);
});

test('a failed cycle does not end the polling: RTD down, an exception, with and without a page connected', async () => {
  const down = await relay({ vehicles: () => { throw new Error('RTD down'); } });
  await down.r.alarm();
  const stored = await down.store.get('state');
  assert.ok(stored.problem.feeds.includes('vehicles'), 'the failed poll is recorded for the pages');
  within(down.alarmAt() - Date.now(), 30_000);

  const broken = await relay();
  let failures = 1;
  broken.storage.failPut = (k) => k === 'state' && failures-- > 0; // the cycle throws before it sets its own next alarm
  assert.equal(broken.alarmAt(), null);
  await quietly(() => broken.r.alarm()); // does not throw: Cloudflare would retry it, then give up
  assert.equal((await broken.store.get('state')).seq, 7, 'the failed cycle stored nothing');
  within(broken.alarmAt() - Date.now(), 30_000);
  await broken.r.alarm();
  assert.equal((await broken.store.get('state')).seq, 8, 'and the next one ran');

  const watched = await relay();
  watched.addViewer();
  failures = 1;
  watched.storage.failPut = (k) => k === 'state' && failures-- > 0;
  await quietly(() => watched.r.alarm());
  within(watched.alarmAt() - Date.now(), 10_000);
});

test('GraphQL back-off still holds: a rejected key is not asked again by the next cycles', async (t) => {
  const calls = stubFetch(t, { graphqlStatus: 401 });
  const h = await relay({ env: { ...IDLE, FEEDS: 'https://rtd.test/', RTD_GRAPHQL_API_KEY: 'test-key' }, live: true });
  await quietly(() => h.r.alarm());
  const asked = calls.graphql;
  assert.ok(asked >= 1, 'the first cycle asked GraphQL');
  within(h.alarmAt() - Date.now(), 30_000);
  await quietly(async () => { await h.r.alarm(); await h.r.alarm(); });
  assert.equal(calls.graphql, asked, 'the back-off held the next two cycles back');
  assert.ok(calls.feeds >= 3, 'they used the public feed meanwhile');
});

test('idle cycles follow the setting; a page that connects gets 10 s at once, and a card 15 s; when it leaves the interval is the setting again', async () => {
  const h = await relay({ env: { POLL_IDLE_SECONDS: '45' } });
  await h.r.alarm();
  within(h.alarmAt() - Date.now(), 45_000);
  assert.equal((await h.r.connect(false, false, false)).status, 101);
  within(h.alarmAt() - Date.now(), 10_000); // pulled in from 45 s: the stored state is seconds old, and a page is polled every 10 s
  await h.r.alarm();
  within(h.alarmAt() - Date.now(), 10_000);
  h.sockets.length = 0; // the page leaves
  await h.r.alarm();
  within(h.alarmAt() - Date.now(), 45_000);

  const card = await relay();
  card.addCard();
  await card.r.alarm();
  within(card.alarmAt() - Date.now(), 15_000);

  const fast = await relay({ env: { POLL_IDLE_SECONDS: '3' } });
  await fast.r.alarm();
  within(fast.alarmAt() - Date.now(), 10_000); // never faster than a page with Live open
});

test('the setting 0, missing or not a number is today: nothing polls with nobody there, and nothing is kept', async () => {
  for (const env of [{}, { POLL_IDLE_SECONDS: '0' }, { POLL_IDLE_SECONDS: '' }, { POLL_IDLE_SECONDS: 'off' }, { POLL_IDLE_SECONDS: '-5' }]) {
    const h = await relay({ env });
    await h.r.alarm();
    assert.equal(h.counts.polls, 0, JSON.stringify(env));
    assert.equal(h.alarmAt(), null, 'no next alarm');
    assert.equal((await h.store.get('state')).seq, 7);
    assert.equal(h.counts.derived, 0);

    const card = await relay({ env });
    card.addCard();
    await card.r.alarm();
    assert.equal(card.counts.polls, 0, 'a card alone never polled vehicles');
    within(card.alarmAt() - Date.now(), 15_000);

    const watched = await relay({ env });
    watched.addViewer();
    await watched.r.alarm();
    assert.equal(watched.counts.polls, 1);
    assert.notEqual(watched.counts.recorded[0], false, 'a cycle with a page open is recorded for the alert');
    assert.equal(watched.counts.alerts, 1);
    within(watched.alarmAt() - Date.now(), 10_000);
    assert.equal(watched.store.has('derived'), false, 'nothing extra is stored');

    const failing = await relay({ env });
    failing.addViewer();
    failing.storage.failPut = (k) => k === 'state';
    await assert.rejects(failing.r.alarm(), /storage failed/, 'an exception still reaches Cloudflare, as it did');
  }
});

test('with the setting off an open onto a 25 s old state waits for a poll, as before', async () => {
  const h = await relay({ env: {}, ageMs: 25_000 });
  const opening = h.r.connect(false, false, false);
  await turn();
  const socket = pair[1];
  assert.deepEqual(socket.sent, [], 'nothing goes out while the poll is on its way');
  await h.r.alarm();
  assert.equal((await opening).status, 101);
  assert.equal(socket.sent.length, 1);
  assert.equal(JSON.parse(socket.sent[0]).seq, 8, 'the frame is the state the poll stored');
});

test('with idle polling on, an open onto a 25 s old state gets its frame at once, and the fresh update follows with no gap', async () => {
  const h = await relay({ ageMs: 25_000 });
  const started = Date.now();
  assert.equal((await h.r.connect(false, false, false)).status, 101);
  assert.ok(Date.now() - started < 500, 'no wait');
  const socket = pair[1];
  assert.equal(socket.sent.length, 1);
  const first = JSON.parse(socket.sent[0]);
  assert.deepEqual([first.kind, first.seq], ['snapshot', 7], 'the stored state, at once');
  assert.ok(h.alarmAt() <= Date.now() + 50, 'a poll was started right away');
  assert.deepEqual(socket.att, { gz: false, all: false, seq: 7 });
  await h.r.alarm();
  assert.equal(socket.sent.length, 2);
  const update = JSON.parse(socket.sent[1]);
  assert.deepEqual([update.kind, update.seq], ['update', 8], 'the next seq, nothing in between');
  assert.ok(update.at > first.at, 'fresher than the frame');

  const edge = await relay({ ageMs: 44_000 }); // an idle interval and the margin
  const t0 = Date.now();
  await edge.r.connect(false, false, false);
  assert.ok(Date.now() - t0 < 500);
  assert.equal(JSON.parse(pair[1].sent[0]).seq, 7);
});

test('with idle polling on, a state older than the interval and its margin still waits for a poll first', async () => {
  const h = await relay({ ageMs: 50_000 });
  const opening = h.r.connect(false, false, false);
  await turn();
  const socket = pair[1];
  assert.deepEqual(socket.sent, [], 'nothing goes out ahead of the poll');
  await h.r.alarm();
  await opening;
  assert.equal(socket.sent.length, 1, 'one message: the first frame, no delta ahead of it');
  assert.equal(JSON.parse(socket.sent[0]).seq, 8);
});

test('GET /snapshot follows the same rule: a state within the interval and its margin is served at once and a poll starts', async () => {
  const h = await relay({ ageMs: 25_000 });
  const res = await h.r.snapshot(new URL('https://relay.test/snapshot'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-snapshot-seq'), '7');
  assert.ok(h.alarmAt() <= Date.now() + 50, 'a poll was started');

  const slow = await relay({ env: { POLL_IDLE_SECONDS: '120' }, ageMs: 100_000 }); // older than 60 s, within 120 s and the margin
  const t0 = Date.now();
  assert.equal((await slow.r.snapshot(new URL('https://relay.test/snapshot'))).status, 200);
  assert.ok(Date.now() - t0 < 500);
});

test('after the object is dropped from memory the first frame still has the route guesses, delays and route table, with no wait for route inference', async () => {
  const first = await relay();
  first.r.refreshDerived = async () => {
    first.r._inferred = Object.assign(new Map([['v100', ['15', 'Downtown', 'schedule', 't100']]]), { known: new Map([['v101', { route: '20', trip: 't101', headsign: 'Airport', source: 'schedule' }]]) });
    first.r._delays = new Map([['t100', { sec: 120, label: 'v100' }]]);
    first.r._derivedReady = true;
  };
  first.r.inferenceService.routes = () => ({ 15: { name: '15', color: '#336699' } });
  await first.r.alarm(); // an idle cycle: stores its vehicles and what route inference worked out
  assert.ok(first.store.has('derived'), 'kept in storage');
  const state = await first.store.get('state');
  const expected = JSON.parse(await first.r.snapshotFrame(state, false, true));
  assert.equal(expected.vehicles.list[0][14], '15', 'the guess is in the frame built from memory');
  assert.equal(expected.vehicles.list[0][21], 120, 'and the delay');
  assert.ok(expected.routes);

  const second = await relay({ store: first.store }); // a new object, nothing in memory
  second.r._derivedReady = false;
  second.r.refreshDerived = async () => { throw new Error('the first frame must not wait for route inference'); };
  const started = Date.now();
  assert.equal((await second.r.connect(false, false, true)).status, 101);
  assert.ok(Date.now() - started < 500, 'no wait');
  const got = JSON.parse(pair[1].sent[0]);
  assert.equal(got.kind, 'snapshot');
  assert.deepEqual(got.vehicles.list, expected.vehicles.list, 'the same rows, guesses and delays included');
  assert.deepEqual(got.routes, expected.routes, 'and the route table');

  // What was kept is only used while it is current: an old record is worked out again, as a first page always did.
  first.store.set('derived', { ...first.store.get('derived'), at: Date.now() - 120_000 });
  const third = await relay({ store: first.store });
  third.r._derivedReady = false;
  await third.r.connect(false, false, true);
  assert.equal(third.counts.derived, 1);
});

test('no Pushover alert comes from polling with nobody connected; a page that is connected still gets them', async (t) => {
  const calls = stubFetch(t);
  const env = { ...IDLE, FEEDS: 'https://rtd.test/', PUSHOVER_APP_TOKEN: 'test-token', PUSHOVER_USER_KEY: 'test-user' };

  const idle = await relay({ env, live: true });
  await quietly(async () => { for (let i = 0; i < 40; i++) await idle.r.alarm(); }); // 40 cycles on the public feed, which is down
  assert.ok(calls.feeds >= 40, 'the cycles ran');
  assert.equal(calls.pushover, 0, 'nobody was watching: nobody is woken');
  assert.equal(idle.r._alertState, undefined, 'the alert window was never read or fed');
  assert.equal(idle.store.has('alert-state'), false);

  const watched = await relay({ env, live: true });
  watched.addViewer();
  await quietly(async () => { for (let i = 0; i < 30; i++) await watched.r.alarm(); });
  assert.equal(calls.pushover, 1, 'with a page open the same failures send the one push, as before');
});
