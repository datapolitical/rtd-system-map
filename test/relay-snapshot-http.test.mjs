// GET /snapshot on the Live relay object: the same frame a new socket's first message carries, over plain
// HTTP, so a page can draw vehicles while its WebSocket is still connecting. With nobody watching it starts one poll.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const vehicle = (n) => [`v${n}`, 'A', `t${n}`, 0, -104.99, 39.74, 90, 1000 + n, null, 's1', 1, 3];
const stateAt = (at, count = 40) => ({ seq: 7, at, vehicles: { at, list: Array.from({ length: count }, (_, i) => vehicle(i)) }, alerts: null, alertsAt: 0, problem: null });

async function room(state) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  let alarmSet = 0;
  const storage = { get: async (key) => (key === 'state' || key.includes('state') ? state : undefined), setAlarm: async () => { alarmSet++; }, getAlarm: async () => null };
  const r = new LiveRoom({ storage, getWebSockets: () => [] }, {});
  r._derivedReady = true;
  r.alarmsSet = () => alarmSet;
  return r;
}
const get = (r, query = '') => r.fetch(new Request(`https://live-room.internal/snapshot${query}`));

test('/snapshot returns the first-message frame: gzip bytes with gz=1, JSON without, seq and at inside', async () => {
  const r = await room(stateAt(Date.now()));
  const plain = await get(r, '?all=1');
  assert.equal(plain.status, 200);
  assert.equal(plain.headers.get('cache-control'), 'no-store');
  assert.match(plain.headers.get('content-type'), /json/);
  const message = JSON.parse(await plain.text());
  assert.equal(message.kind, 'snapshot');
  assert.equal(message.seq, 7);
  assert.equal(plain.headers.get('x-snapshot-seq'), '7');

  const zipped = await get(r, '?gz=1&all=1');
  assert.equal(zipped.headers.get('content-type'), 'application/octet-stream');
  const bytes = await zipped.arrayBuffer();
  const unzipped = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  assert.deepEqual(JSON.parse(unzipped), message, 'the gzip frame holds exactly the JSON message');
  assert.equal(r.alarmsSet(), 0, 'reading a current snapshot starts no poll');
});

test('/snapshot is a 404 when nothing has been polled yet or the state is old; only GET reaches it', async () => {
  const none = await get(await room({ seq: 0, at: 0, vehicles: null, alerts: null, alertsAt: 0, problem: null }), '?all=1');
  assert.equal(none.status, 404);
  const old = await get(await room(stateAt(Date.now() - 10 * 60_000)), '?all=1');
  assert.equal(old.status, 404, 'the poll it started did not finish in time');
  const post = await (await room(stateAt(Date.now()))).fetch(new Request('https://live-room.internal/snapshot', { method: 'POST' }));
  assert.equal(post.status, 404);
});

// A room whose storage really stores, and whose alarm the test runs by hand.
async function sleeping(age, vehicles) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const store = new Map([['state', stateAt(Date.now() - age)]]);
  const alarms = [];
  let sockets = [];
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, setAlarm: async (at) => { alarms.push(at); }, getAlarm: async () => null };
  const r = new LiveRoom({ storage, getWebSockets: (tag) => (tag === 'viewer' ? sockets : []) }, {});
  let polls = 0;
  r.vehicles = async () => { polls++; return vehicles(); };
  r.fetchFeed = async () => { throw new Error('no feed in this test'); };
  r.refreshDerived = async () => { r._derivedReady = true; };
  r.trackAlert = async () => {};
  return { r, alarms, polls: () => polls };
}
const fresh = () => ({ at: Date.now(), list: Array.from({ length: 40 }, (_, i) => vehicle(i + 100)) });
const turn = () => new Promise((resolve) => setTimeout(resolve, 5));

test('with nobody watching, /snapshot starts one poll, waits for it and answers with fresh vehicles; then polling stops', async () => {
  const { r, alarms, polls } = await sleeping(10 * 60_000, fresh);
  const answers = [get(r, '?all=1'), get(r, '?all=1')];
  await turn();
  assert.equal(alarms.length, 1, 'two requests at once start one poll');
  await r.alarm();
  for (const answer of await Promise.all(answers)) {
    assert.equal(answer.status, 200);
    const message = JSON.parse(await answer.text());
    assert.ok(Date.now() - message.at < 5_000);
    assert.equal(message.vehicles.list[0][0], 'v100');
  }
  assert.equal(polls(), 1);
  const set = alarms.length;
  await r.alarm();
  assert.equal(polls(), 1, 'no viewer came: the next alarm does not poll');
  assert.equal(alarms.length, set, 'and does not set another');
});

test('a snapshot under a minute old is answered at once, with a poll started behind it', async () => {
  const { r, alarms } = await sleeping(40_000, fresh);
  const answer = await get(r, '?all=1');
  assert.equal(answer.status, 200);
  assert.equal(JSON.parse(await answer.text()).seq, 7);
  assert.equal(alarms.length, 1);
});

test('while RTD fails, repeated /snapshot requests start one poll, not one each', async () => {
  const { r, alarms, polls } = await sleeping(10 * 60_000, () => { throw new Error('RTD down'); });
  const first = get(r);
  await turn();
  await r.alarm();
  assert.equal((await first).status, 404);
  const started = polls();
  const set = alarms.length;
  assert.equal((await get(r)).status, 404);
  assert.equal(alarms.length, set);
  assert.equal(polls(), started);
});
