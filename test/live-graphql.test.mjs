import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SourceError, TILES, chooseVehicles, fetchGraphqlVehicles, vehiclesFromTiles } from '../live/src/graphql.mjs';
import { emptyState, refresh, vehicle, vehiclesFrom } from '../public/js/realtime.js';

const KEY = 'test-key-not-real';
const NOW = 1794063578000; // ms
const gv = (id, routeId, extra = {}) => ({ id, label: id, lat: 39.74, lng: -104.98, bearing: 90.4, timestamp: NOW - 5000, tripId: `trip-${id}`, routeId, directionName: 'North', occupancyStatus: 'FewSeatsAvailable', headsign: 'x', currentStop: { name: 's' }, ...extra });

test('GraphQL vehicles become the relay vehicle shape: ms timestamps, short route names, occupancy number', () => {
  const { at, list } = vehiclesFromTiles([[gv('1515', 'BOUND'), gv('7', '15')]], NOW);
  assert.equal(at, NOW / 1000 - 5);
  const v = vehicle(list[0]);
  assert.deepEqual(v, { id: '1515', route: 'BOUND', trip: 'trip-1515', direction: null, lon: -104.98, lat: 39.74, bearing: 90, at: NOW / 1000 - 5, occupancy: 2, stop: '', status: null });
  assert.equal(list[0].length, 11, 'same columns as the public feed');
});

test('a 2070 timestamp keeps the vehicle at its position and names it uncertain', () => {
  const r = vehiclesFromTiles([[gv('a', '15', { timestamp: Date.UTC(2070, 0, 1) }), gv('b', '15')]], NOW);
  assert.equal(r.list.length, 2);
  assert.deepEqual(r.uncertain, ['a']);
  assert.equal(r.at, NOW / 1000 - 5, 'the 2070 time does not become the snapshot time');
  assert.equal(vehicle(r.list[0]).at, r.at);
  assert.equal(vehicle(r.list[0]).lat, 39.74);
});

test('an *LX tripper is kept, and a vehicle with no trip (parked) is not; a repeat on a tile edge is kept once', () => {
  const r = vehiclesFromTiles([[gv('m1', 'MLX', { headsign: '', directionName: 'Unknown' }), gv('p', '15', { tripId: '' })], [gv('m1', 'MLX')]], NOW);
  assert.deepEqual(r.list.map((x) => x[0]), ['m1']);
  assert.equal(r.uncertain, undefined);
});

const reply = (vehicles, truncated = false) => ({ ok: true, status: 200, json: async () => ({ data: { vehiclesInBounds: { pollIntervalMs: 10000, truncated, vehicles } } }) });

test('seven tiles are asked for, exactly four bounds fields each, key only in the header', async () => {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, init });
    return reply([gv(`v${sent.length}`, '15')]);
  };
  const r = await fetchGraphqlVehicles({ key: KEY, fetchImpl, nowMs: NOW });
  assert.equal(sent.length, 7);
  assert.equal(r.list.length, 7);
  for (const { init } of sent) {
    assert.deepEqual(Object.keys(JSON.parse(init.body).variables.bounds), ['minLat', 'minLng', 'maxLat', 'maxLng']);
    assert.equal(init.headers['x-api-key'], KEY);
    assert.ok(!init.body.includes(KEY));
  }
  for (const t of TILES) assert.ok((t.maxLat - t.minLat) * (t.maxLng - t.minLng) <= 1);
});

const never = () => assert.fail('the public feed should not be asked');
const publicFeed = { at: 100, list: [['p1', '15', 't', 0, -104.9, 39.7, 0, 100, null, '', null]] };

test('with a key and every tile whole, the cycle is GraphQL only, and logs it', async () => {
  const logs = [];
  const got = await chooseVehicles({ key: KEY, fetchGraphql: () => fetchGraphqlVehicles({ key: KEY, fetchImpl: async () => reply([gv('x', '15')]), nowMs: NOW }), fetchPublic: never, log: (l) => logs.push(l) });
  assert.equal(got.list.length, 1);
  assert.deepEqual(logs, ['live vehicles: source=graphql count=1']);
});

test('no key: the public feed, with no GraphQL call, logged as no-key', async () => {
  const logs = [];
  const got = await chooseVehicles({ key: undefined, fetchGraphql: () => assert.fail('no key, no call'), fetchPublic: async () => publicFeed, log: (l) => logs.push(l) });
  assert.equal(got, publicFeed);
  assert.deepEqual(logs, ['live vehicles: source=public reason=no-key']);
});

for (const [name, fetchImpl, detail] of [
  ['an HTTP error', async () => ({ ok: false, status: 400 }), 'HTTP 400'],
  ['a timeout', async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); }, 'timeout'],
  ['a truncated tile', async () => reply([gv('x', '15')], true), 'truncated'],
  ['a GraphQL error body', async () => ({ ok: true, status: 200, json: async () => ({ errors: [{ message: KEY }] }) }), 'bad reply'],
]) {
  test(`${name} in any tile sends the whole cycle to the public feed, with no key in the log`, async () => {
    const logs = [];
    let n = 0;
    const flaky = (url, init) => (++n === 3 ? fetchImpl() : reply([gv(`v${n}`, '15')]));
    const got = await chooseVehicles({ key: KEY, fetchGraphql: () => fetchGraphqlVehicles({ key: KEY, fetchImpl: flaky, nowMs: NOW }), fetchPublic: async () => publicFeed, log: (l) => logs.push(l) });
    assert.equal(got, publicFeed, 'exactly the public result, nothing from GraphQL mixed in');
    assert.equal(logs.length, 1);
    assert.match(logs[0], /^live vehicles: source=public reason=graphql-failed detail=/);
    assert.ok(logs[0].includes(detail));
    assert.ok(logs[0].includes('(tile '), 'the tile is named');
    assert.ok(!logs[0].includes(KEY));
  });
}

test('through refresh(), a failed GraphQL cycle gives the same state as today\'s public-only poll', async () => {
  const T = 1794063578;
  const feed = { header: { timestamp: T }, entities: [{ id: '1', vehicle: { trip: { trip: 't1', route: '15', direction: 0 }, position: { lat: 39.74, lon: -104.98, bearing: 90 }, timestamp: T - 5, vehicle: { id: '1' } } }] };
  const base = { fetchBytes: async (n) => (n === 'Alerts.pb' ? { header: { timestamp: T }, entities: [] } : feed), decode: (x) => x, now: T * 1000 };
  const today = await refresh(emptyState(), base);
  const publicOnly = () => vehiclesFrom(feed);
  const viaGraphqlFailure = await refresh(emptyState(), { ...base, fetchVehicles: () => chooseVehicles({ key: KEY, fetchGraphql: async () => { throw new SourceError('truncated', 'aurora'); }, fetchPublic: publicOnly, log() {} }) });
  const viaNoKey = await refresh(emptyState(), { ...base, fetchVehicles: () => chooseVehicles({ key: '', fetchGraphql: never, fetchPublic: publicOnly, log() {} }) });
  assert.deepEqual(viaGraphqlFailure, today);
  assert.deepEqual(viaNoKey, today);
});
