// GET /snapshot on the Live relay object: the same frame a new socket's first message carries, over plain
// HTTP, so a page can draw vehicles while its WebSocket is still connecting. Read-only, 404 when stale.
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
  assert.equal(r.alarmsSet(), 0, 'reading a snapshot never starts polling');
});

test('/snapshot is a 404 when nothing has been polled yet or the state is old; only GET reaches it', async () => {
  const none = await get(await room({ seq: 0, at: 0, vehicles: null, alerts: null, alertsAt: 0, problem: null }), '?all=1');
  assert.equal(none.status, 404);
  const old = await get(await room(stateAt(Date.now() - 10 * 60_000)), '?all=1');
  assert.equal(old.status, 404);
  const post = await (await room(stateAt(Date.now()))).fetch(new Request('https://live-room.internal/snapshot', { method: 'POST' }));
  assert.equal(post.status, 404);
});
