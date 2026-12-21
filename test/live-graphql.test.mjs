import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SourceError, TILES, chooseVehicles, fetchGraphqlVehicles, makeBackoff, tilesForBounds, vehiclesFromTiles } from '../live/src/graphql.mjs';
import { routeNames } from '../scripts/lib/realtime.mjs';
import { vehicleFeatures } from '../public/js/live-state.js';
import { applyMessage, deltaMessage, emptyState, message, refresh, vehicle, vehiclesFrom, withVehicles } from '../public/js/realtime.js';

const KEY = 'test-key-not-real';
const NOW = 1794063578000; // ms
const gv = (id, routeId, extra = {}) => ({ id, label: id, lat: 39.74, lng: -104.98, bearing: 90.4, timestamp: NOW - 5000, tripId: `trip-${id}`, routeId, directionName: 'North', occupancyStatus: 'ModeratelyFull', headsign: 'x', currentStop: { name: 's' }, ...extra });

test('GraphQL vehicles become the relay vehicle shape: ms timestamps, short route names, occupancy number', () => {
  const { at, list } = vehiclesFromTiles([[gv('1515', 'BOUND'), gv('7', '15')]], NOW);
  assert.equal(at, NOW / 1000 - 5);
  const v = vehicle(list[0]);
  assert.deepEqual(v, { id: '1515', route: 'BOUND', trip: 'trip-1515', direction: null, lon: -104.98, lat: 39.74, bearing: 90, at: NOW / 1000 - 5, occupancy: 2, stop: 's', status: null, stop_sequence: null });
  assert.equal(list[0].length, 14, 'the public feed columns plus the headsign and the direction name');
  assert.equal(list[0][12], 'x');
  assert.equal(list[0][13], 'North', 'GraphQL directionName rides in column 13');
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

test('tilesForBounds covers an expanded synthetic network, tile by tile', () => {
  // Bounds well outside any past hand-drawn grid: every corner and the middle must fall in a tile.
  const tiles = tilesForBounds([-107, 38.5, -103.5, 41]);
  const inside = (lng, lat) => tiles.some((t) => lng >= t.minLng && lng <= t.maxLng && lat >= t.minLat && lat <= t.maxLat);
  for (const [lng, lat] of [[-107, 38.5], [-103.5, 41], [-105.2, 39.75], [-106.9, 40.9], [-103.6, 38.6]]) assert.ok(inside(lng, lat), `${lng},${lat} covered`);
  for (const t of tiles) assert.ok((t.maxLat - t.minLat) * (t.maxLng - t.minLng) <= 1, 'each tile under a square degree');
  assert.ok(TILES.length > 0, 'the build-derived grid is shipped');
  for (const t of TILES) assert.ok((t.maxLat - t.minLat) * (t.maxLng - t.minLng) <= 1);
});

test('the shipped tiles are asked for, exactly four bounds fields each, key only in the header', async () => {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, init });
    return reply([gv(`v${sent.length}`, '15')]);
  };
  const r = await fetchGraphqlVehicles({ key: KEY, fetchImpl, nowMs: NOW });
  assert.equal(sent.length, TILES.length);
  assert.equal(r.list.length, TILES.length);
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
  assert.deepEqual(logs, ['live vehicles: source=graphql count=1', 'live vehicles: graphql route names new=15']);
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

test('BOUND (GraphQL) goes through the route table the build derives from GTFS, to a drawn vehicle', () => {
  const csv = 'route_id,agency_id,route_short_name,route_long_name,route_desc,route_type,route_url\nBOND,RTD,Bound,30th,x,3,https://app.rtd-denver.com/nextride/route/BOUND\n15,RTD,15,East Colfax,x,3,https://app.rtd-denver.com/nextride/route/15\nZZZ,RTD,Off,Off map,x,3,https://app.rtd-denver.com/nextride/route/OFFMAP\n';
  const groupOf = new Map([['BOND', 'Bound'], ['15', '15']]);
  const aliases = routeNames(csv, groupOf);
  assert.deepEqual(aliases, { BOUND: 'Bound' }, 'only names that differ, only routes on the map');
  const { at, list } = vehiclesFromTiles([[gv('1515', 'BOUND'), gv('7', '15'), gv('9', 'MLX')]], NOW);
  const routes = new Map([['Bound', { mode: 'bus' }], ['15', { mode: 'bus' }]]);
  const warned = [];
  const features = vehicleFeatures({ vehicles: { at, list } }, routes, aliases, null, (m) => warned.push(m));
  assert.deepEqual(features.map((f) => f.properties.route).sort(), ['15', 'Bound']);
  assert.deepEqual(warned, ['live: no map route for realtime route name MLX'], 'names only, the unmatched one');
  vehicleFeatures({ vehicles: { at, list } }, routes, aliases, null, (m) => warned.push(m));
  assert.equal(warned.length, 1, 'said once');
});

test('a name another route already uses as its id is never made an alias', () => {
  const csv = 'route_id,route_short_name,route_url\nA,X1,\nX1,X1,\n';
  assert.deepEqual(routeNames(csv, new Map([['A', 'A'], ['X1', 'X1']])), {});
});

test('snapshot time is never more than a minute ahead of the relay clock', () => {
  const r = vehiclesFromTiles([[gv('a', '15', { timestamp: NOW + 3_600_000 }), gv('b', '15')]], NOW);
  assert.equal(r.at, NOW / 1000 + 60);
});

const clock = (t0 = 0) => {
  const c = { t: t0, now: () => c.t };
  return c;
};

test('after a 401 GraphQL is skipped for 5 minutes, then 10, up to 30; the public feed serves meanwhile', async () => {
  const c = clock();
  const backoff = makeBackoff(c.now);
  const logs = [];
  let gql = 0;
  let pub = 0;
  const run = () => chooseVehicles({ key: KEY, backoff, log: (m) => logs.push(m), fetchGraphql: async () => { gql++; throw new SourceError('HTTP 401', 'aurora', 401); }, fetchPublic: async () => { pub++; return { at: 1, list: [] }; } });
  await run();
  assert.equal(gql, 1);
  c.t += 10_000;
  await run();
  c.t += 280_000; // 4:50 later: still blocked
  await run();
  assert.equal([gql, pub].join(), '1,3');
  assert.match(logs[1], /reason=backoff/);
  c.t += 10_000; // 5:00 after the failure
  await run();
  assert.equal(gql, 2);
  c.t += 5 * 60_000 + 1; // 10 minutes is the second wait
  await run();
  assert.equal(gql, 2, 'second wait is 10 minutes');
  c.t += 5 * 60_000;
  await run();
  assert.equal(gql, 3);
  for (let i = 0; i < 5; i++) { c.t += 31 * 60_000; await run(); }
  assert.equal(backoff.fail(), 30 * 60_000, 'capped at 30 minutes');
  assert.ok(logs.every((l) => !l.includes(KEY)));
});

test('a plain tile error or truncation does not start a back-off; a bad reply does; success resets it', async () => {
  const c = clock();
  const backoff = makeBackoff(c.now);
  const pub = async () => ({ at: 1, list: [] });
  await chooseVehicles({ key: KEY, backoff, log() {}, fetchGraphql: async () => { throw new SourceError('truncated', 'aurora'); }, fetchPublic: pub });
  assert.equal(backoff.blocked(), false);
  await chooseVehicles({ key: KEY, backoff, log() {}, fetchGraphql: async () => { throw new SourceError('HTTP 500', 'aurora', 500); }, fetchPublic: pub });
  assert.equal(backoff.blocked(), false);
  await chooseVehicles({ key: KEY, backoff, log() {}, fetchGraphql: async () => { throw new SourceError('bad reply', 'aurora'); }, fetchPublic: pub });
  assert.equal(backoff.blocked(), true);
  c.t += 5 * 60_000;
  await chooseVehicles({ key: KEY, backoff, log() {}, fetchGraphql: async () => ({ at: 1, list: [] }), fetchPublic: pub });
  assert.equal(backoff.blocked(), false);
  assert.equal(backoff.fail(), 5 * 60_000, 'reset to the first wait');
});

test('the first 401 aborts the other tiles still in flight', async () => {
  const aborted = [];
  const fetchImpl = (url, { signal, body }) => {
    const b = JSON.parse(body).variables.bounds;
    if (b.minLat === TILES[0].minLat && b.minLng === TILES[0].minLng) return Promise.resolve({ ok: false, status: 401 });
    return new Promise((_, reject) => signal.addEventListener('abort', () => { aborted.push(b.minLng); reject(Object.assign(new Error('x'), { name: 'AbortError' })); }));
  };
  await assert.rejects(fetchGraphqlVehicles({ key: KEY, fetchImpl, nowMs: NOW }), (e) => e.status === 401 && e.reason === 'HTTP 401');
  assert.equal(aborted.length, TILES.length - 1);
});

test('route names new to this run are logged once, names only', async () => {
  const logs = [];
  const seenRoutes = new Set();
  const fetchGraphql = async () => vehiclesFromTiles([[gv('1', 'BOUND'), gv('2', '15')]], NOW);
  const args = { key: KEY, seenRoutes, log: (m) => logs.push(m), fetchGraphql, fetchPublic: async () => null };
  await chooseVehicles(args);
  await chooseVehicles(args);
  assert.equal(logs.filter((l) => l.includes('route names')).length, 1);
  assert.ok(logs.some((l) => l.endsWith('new=15,BOUND')));
});

test('occupancy: RTD GraphQL names map to the GTFS-RT numbers, in order; an unknown name is null', () => {
  const names = ['Quiet', 'MildlyFull', 'ModeratelyFull', 'VeryFull', 'Crowded', 'Full', 'NotAcceptingPassengers', 'NoDataAvailable', 'NotBoardable'];
  const { list } = vehiclesFromTiles([names.map((n, i) => gv(`o${i}`, '15', { occupancyStatus: n }))], NOW);
  assert.deepEqual(list.map((r) => r[8]), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const odd = vehiclesFromTiles([[gv('x', '15', { occupancyStatus: 'Mystery' }), gv('y', '15', { occupancyStatus: null }), gv('z', '15', { occupancyStatus: 'Empty' })]], NOW).list;
  assert.deepEqual(odd.map((r) => r[8]), [null, null, 0], 'unknown or absent is null; the old spec name still maps');
});

test('no-trip vehicles go in notrip with a null trip and their direction; the trip list is unchanged', () => {
  const r = vehiclesFromTiles([[gv('t1', '15'), gv('d1', '', { tripId: '', routeId: '', directionName: 'South', headsign: '' }), gv('d2', '20', { tripId: null }), gv('far', '', { tripId: '', lat: 0, lng: 0 })]], NOW);
  assert.deepEqual(r.list.map((x) => x[0]), ['t1'], 'the list holds trip vehicles only, exactly as before');
  assert.deepEqual(r.notrip.map((x) => [x[0], x[1], x[2], x[13]]), [['d1', null, null, 'South'], ['d2', '20', null, 'North']]);
  assert.equal(r.notrip[0].length, 14);
  assert.equal(vehiclesFromTiles([[gv('t1', '15')]], NOW).notrip, undefined, 'no notrip key when there are none');
});

test('a vehicle with no trip on one tile and a trip on its neighbour is the trip vehicle, once', () => {
  const r = vehiclesFromTiles([[gv('m', '15', { tripId: '' })], [gv('m', '15')]], NOW);
  assert.deepEqual(r.list.map((x) => x[0]), ['m']);
  assert.equal(r.notrip, undefined);
});

test('fetchGraphqlVehicles with an injected fetch carries no-trip vehicles and directions', async () => {
  const fetchImpl = async () => reply([gv('t1', '15'), gv('d1', '', { tripId: '', routeId: '', directionName: 'West' })]);
  const r = await fetchGraphqlVehicles({ key: KEY, fetchImpl, nowMs: NOW, tiles: TILES.slice(0, 1) });
  assert.equal(r.list.length, 1);
  assert.equal(r.list[0][13], 'North');
  assert.deepEqual(r.notrip.map((x) => [x[0], x[2], x[13]]), [['d1', null, 'West']]);
});

test('the stored/sent state for ordinary pages never holds no-trip rows; ?all=1 pages get them, snapshot and delta', () => {
  const trip = vehiclesFromTiles([[gv('t1', '15'), gv('d1', '', { tripId: '', routeId: '', directionName: 'West' })]], NOW);
  const notrip = trip.notrip;
  const stored = { ...emptyState(), seq: 1, at: NOW, vehicles: { at: trip.at, list: trip.list } }; // the relay strips notrip before storing
  assert.deepEqual(message(stored, 'snapshot').vehicles.list.map((r) => r[0]), ['t1']);
  const all = message(withVehicles(stored, notrip), 'snapshot');
  assert.deepEqual(all.vehicles.list.map((r) => r[0]), ['t1', 'd1']);
  // d1 takes a trip next cycle and t1 ends its trip: both ids flip lists, the all-page tracks it.
  const next2 = vehiclesFromTiles([[gv('t1', '', { tripId: '', routeId: '', lat: 39.75 }), gv('d1', '15', { lat: 39.76 })]], NOW + 10000);
  const nextStored = { ...stored, seq: 2, vehicles: { at: next2.at, list: next2.list } };
  const prevAll = withVehicles(stored, notrip), nextAll = withVehicles(nextStored, next2.notrip);
  const delta = deltaMessage(prevAll, nextAll, { extras: true });
  const applied = applyMessage(applyMessage(null, all), delta);
  assert.deepEqual(applied.vehicles.list.sort((a, b) => (a[0] < b[0] ? -1 : 1)), nextAll.vehicles.list.sort((a, b) => (a[0] < b[0] ? -1 : 1)), 'the all-page ends with exactly the full state');
  const t1 = applied.vehicles.list.find((r) => r[0] === 't1');
  assert.equal(t1[2], null, 'a vehicle that left its trip is no-trip again, not stuck on its old trip');
  assert.equal(applied.vehicles.list.find((r) => r[0] === 'd1')[13], 'North', 'the delta carries the new direction name');
  // The ordinary page's delta keeps its twelve columns and sees only trip vehicles.
  const plain = deltaMessage(stored, nextStored);
  assert.ok(plain.changed.every((e) => e.length === 12));
  assert.deepEqual(plain.changed.map((e) => e[0]), ['d1']);
  assert.deepEqual(plain.gone, ['t1']);
});

test('a no-trip row with no fix time is named in notripUncertain, never in the map\'s own uncertain list', () => {
  const r = vehiclesFromTiles([[gv('a', '15'), gv('p', '15', { tripId: '', timestamp: Date.UTC(2070, 0, 1) })]], NOW);
  assert.equal(r.uncertain, undefined);
  assert.deepEqual(r.notripUncertain, ['p']);
});
