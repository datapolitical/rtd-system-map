// A cold LiveRoom (fresh object, no first GTFS-RT cycle) answers a trip request
// from the trip service's own GraphQL fetch, waiting for it, and never from the
// vehicle snapshot. Injected fetch throughout; no key and no network.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const T0 = Date.UTC(2026, 11, 20, 18, 0, 0);
const row = (n) => ({ stopId: `s${n}`, stopName: `Stop ${n}`, stopSequence: n, tripStopStatus: 'Scheduled', predictedArrivalTime: T0 + n, scheduledArrivalTime: T0 + n - 5, lat: 39.7, lng: -104.9 });

test('a cold LiveRoom waits for the trip fetch itself; it needs no first GTFS-RT cycle', async () => {
  const { LiveRoom } = await import('../live/src/worker.mjs');
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { ok: true, status: 200, json: async () => ({ data: { tripTimes: { times: [row(1), row(2)] } } }) };
  };
  try {
    const sent = [];
    const socket = { send: (text) => sent.push(JSON.parse(text)) };
    // No stored state, no alarm, no connect(): the object is as cold as it gets.
    const room = new LiveRoom({ storage: {} }, { RTD_GRAPHQL_API_KEY: 'not-a-real-key' });
    const started = Date.now();
    await room.webSocketMessage(socket, JSON.stringify({ type: 'trip', tripId: 't1' }));
    const waited = Date.now() - started;
    assert.equal(calls, 1, 'one trip fetch, not a vehicle cycle');
    assert.ok(waited >= 90, `waited for the fetch (${waited} ms)`);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].type, 'trip');
    assert.equal(sent[0].stops.length, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
});
