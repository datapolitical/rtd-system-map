// The relay's GraphQL back-off (a rejected key or a bad reply: 5 minutes, doubling to 30; DESIGN.md, "Vehicle positions:
// GraphQL first") survives the object being dropped from memory. With idle polling on the object is dropped between
// polls, and a back-off kept only in memory would be forgotten each time: a rejected key would be tried every idle
// interval all night. The back-off is stored when it is set or cleared, and read back when the object starts.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const KEY = 'graphql-backoff';
const nowS = () => Math.floor(Date.now() / 1000);
const stateAged = (ageMs) => ({ seq: 7, at: Date.now() - ageMs, vehicles: { at: nowS(), list: [['v1', 'A', 't1', 0, -104.99, 39.74, 90, nowS(), null, 's1', 1, 3]] }, alerts: null, alertsAt: 0, problem: null });
const ENV = { POLL_IDLE_SECONDS: '30', FEEDS: 'https://rtd.test/', RTD_GRAPHQL_API_KEY: 'test-key' };

async function quietly(fn) {
  const log = console.log;
  console.log = () => {};
  try { return await fn(); } finally { console.log = log; }
}

// One relay object over `store`; a new one over the same store is the object after it was dropped from memory.
async function relay({ store = new Map([['state', stateAged(5_000)]]) } = {}) {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const puts = [], deletes = [];
  const storage = {
    get: async (k) => store.get(k),
    put: async (k, v) => { puts.push(k); store.set(k, v); },
    delete: async (k) => { deletes.push(k); return store.delete(k); },
    setAlarm: async () => {},
    getAlarm: async () => null,
  };
  const r = new LiveRoom({ storage, getWebSockets: () => [], getTags: () => [], acceptWebSocket() {} }, ENV);
  r.refreshDerived = async () => { r._derivedReady = true; };
  r._derivedReady = true;
  return { r, store, puts, deletes };
}

// RTD's GraphQL answers 401 (a rejected key); the public feed is down too, which does not matter here.
function stubFetch(t) {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const calls = { graphql: 0, feeds: 0 };
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('https://rtd.test/')) { calls.feeds++; return new Response('down', { status: 503 }); }
    calls.graphql++;
    return new Response('{}', { status: 401 });
  };
  return calls;
}

test('a back-off set before the object is dropped from memory still blocks GraphQL afterwards, and the public feed serves meanwhile', async (t) => {
  const calls = stubFetch(t);
  const first = await relay();
  await quietly(async () => { for (let i = 0; i < 3; i++) await first.r.alarm(); });
  const asked = calls.graphql;
  assert.ok(asked >= 1, 'the first cycle asked GraphQL, which refused');
  const kept = first.store.get(KEY);
  assert.ok(kept, 'the back-off was stored');
  assert.equal(kept.wait, 5 * 60_000);
  assert.ok(kept.until > Date.now() + 4 * 60_000 && kept.until < Date.now() + 5 * 60_000 + 1_000);
  assert.equal(first.puts.filter((k) => k === KEY).length, 1, 'written when it was set, not on every cycle');

  const feeds = calls.feeds;
  const second = await relay({ store: first.store }); // a new object: nothing in memory
  await quietly(async () => { await second.r.alarm(); await second.r.alarm(); });
  assert.equal(calls.graphql, asked, 'GraphQL was not asked again');
  assert.ok(calls.feeds > feeds, 'the public feed served meanwhile');
  assert.equal(second.puts.filter((k) => k === KEY).length, 0, 'and nothing was rewritten');
});

test('a good GraphQL reply clears it: the stored value goes, once', async (t) => {
  stubFetch(t);
  const h = await relay();
  await quietly(() => h.r.alarm());
  assert.ok(h.store.has(KEY));
  h.r.backoff.ok(); // what a successful GraphQL cycle does
  await h.r._backoffWrite;
  assert.equal(h.store.has(KEY), false);
  h.r.backoff.ok(); // nothing left to clear: no write
  await h.r._backoffWrite;
  assert.equal(h.deletes.length, 1);
});

test('it ends on time, and the next wait doubles from the stored one', async (t) => {
  const calls = stubFetch(t);
  const store = new Map([['state', stateAged(5_000)], [KEY, { until: Date.now() + 400, wait: 5 * 60_000, detail: 'HTTP 401' }]]);
  const h = await relay({ store });
  await quietly(() => h.r.alarm());
  assert.equal(calls.graphql, 0, 'still waiting');
  await new Promise((resolve) => setTimeout(resolve, 450));
  await quietly(() => h.r.alarm());
  assert.ok(calls.graphql >= 1, 'asked again once the wait was over');
  assert.equal(h.store.get(KEY).wait, 10 * 60_000);
});

test('a stored value that is junk, or absurdly far in the future, is ignored', async (t) => {
  const calls = stubFetch(t);
  const soon = Date.now() + 60_000;
  const junk = ['junk', 42, null, [], {}, { until: 'soon', wait: 300_000 }, { until: NaN, wait: 300_000 }, { until: soon, wait: -1 }, { until: soon, wait: 0 },
    { until: soon, wait: 3 * 3600_000 }, { until: Date.now() + 3 * 3600_000, wait: 300_000 }, { until: Date.now() + 1e15, wait: 300_000 }, { until: Date.now() - 3 * 3600_000, wait: 300_000 }];
  for (const value of junk) {
    const before = calls.graphql;
    const h = await relay({ store: new Map([['state', stateAged(5_000)], [KEY, value]]) });
    await quietly(() => h.r.alarm());
    assert.ok(calls.graphql > before, `GraphQL was asked: ${JSON.stringify(value)} is ignored`);
  }
});
