// Trains that share a number (A, B and N run 1, 2, 3; G and R run 21 to 25) each keep their own row: the id is the number, a "~",
// and five characters of RTD's vehicle id, the same in every source. Bus ids are what they always were.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { applyMessage, deltaMessage, plainNumber, trainRowId, vehiclesFrom } from '../public/js/realtime.js';
import { enrichStopsFromPublic, vehiclesFromTiles } from '../live/src/graphql.mjs';
import { compareProbe } from '../live/src/batch.mjs';
import { nerdVehicles } from '../live/src/nerd.mjs';
import { delayFor } from '../live/src/derived.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }', shortCircuit: true } : next(spec, ctx)),
});

const NOW = 1_800_000_000_000, TS = NOW / 1000 - 8;
// One vehicle as each source describes it: [vehicle id, label, route short name, GTFS route id, trip, lat].
const A2 = ['20261230_A_A_2', '2', 'A', 'A', 'TA2', 39.7], B2 = ['20261230_113B_113B_2', '2', 'B', '113B', 'TB2', 39.71], N2 = ['20261230_117N_117N_2', '2', 'N', '117N', 'TN2', 39.72];
const G21 = ['20261230_113G_113G_21', '21', 'G', '113G', 'TG21', 39.73], R21 = ['20261230_107R_21', '21', 'R', '107R', 'TR21', 39.74];
const BUS = ['6533', '6533', '92', '92', 'TB', 39.75];
const gql = ([id, label, route, , trip, lat]) => ({ id, label, lat, lng: -104.9, timestamp: TS * 1000, tripId: trip, routeId: route, bearing: 90, currentStop: { id: `stop-${trip}` } });
const nerd = ([id, label, , gtfsRoute, trip, lat]) => ({ vehicle_id: id, label, lat, lon: -104.9, timestamp: TS, trip_id: trip, route_id: gtfsRoute, bearing: 90, stop_id: `stop-${trip}` });
const entity = ([id, label, , gtfsRoute, trip, lat]) => ({ id, vehicle: { trip: { trip, route: gtfsRoute }, position: { lat, lon: -104.9, bearing: 90 }, timestamp: TS, vehicle: { id, label }, stop: `stop-${trip}` } });
const names = (id) => ({ '113B': 'B', '117N': 'N', '113G': 'G', '107R': 'R' })[id] ?? id;
const ids = (out) => out.list.map((r) => r[0]);

test('trains that share a number all stay, each with its own id, and the number a rider sees is still the number', () => {
  const out = vehiclesFromTiles([[A2, B2, N2, G21, R21].map(gql)], NOW);
  assert.equal(out.list.length, 5);
  assert.equal(new Set(ids(out)).size, 5);
  assert.deepEqual(out.list.map((r) => [plainNumber(r[0]), r[1]]), [['2', 'A'], ['2', 'B'], ['2', 'N'], ['21', 'G'], ['21', 'R']]);
  assert.match(out.list[0][0], /^2~[0-9a-z]{5}$/);
});

test('bus ids are exactly what they were: the fleet number, also when the vehicle id is something else', () => {
  assert.equal(trainRowId('6533', '6533'), null);
  assert.equal(trainRowId('b9c1f0e2-0000-4a4a-9f9f-123456789abc', '6533'), null);
  assert.equal(trainRowId('6533', ''), null);
  const out = vehiclesFromTiles([[gql(BUS), { ...gql(BUS), id: 'guid-1', label: '7001', tripId: 'T7', lat: 39.8 }, { ...gql(BUS), id: '7002', label: '', tripId: 'T8', lat: 39.9 }]], NOW);
  assert.deepEqual(ids(out), ['6533', '7001', '7002']);
  assert.deepEqual(ids(vehiclesFrom({ header: { timestamp: 1 }, entities: [entity(BUS)] })), ['6533']);
});

test('a train on two tiles\' edge is kept once', () => {
  const out = vehiclesFromTiles([[gql(A2), gql(B2)], [gql(A2), gql(N2)]], NOW);
  assert.equal(out.list.length, 3);
});

test('a train has the same id from GraphQL, rtdnerd.com and the public feed', () => {
  const trains = [A2, B2, N2, G21, R21];
  const fromGraphql = ids(vehiclesFromTiles([trains.map(gql)], NOW));
  const fromNerd = ids(nerdVehicles({ as_of: TS, vehicles: trains.map(nerd) }, { nowMs: NOW, routeName: names }));
  const fromPublic = ids(vehiclesFrom({ header: { timestamp: TS }, entities: trains.map(entity) }));
  assert.deepEqual(fromNerd, fromGraphql);
  assert.deepEqual(fromPublic, fromGraphql);
});

test('a train keeps its id as another train with its number comes and goes, and when it has no trip', () => {
  const idOf = (list, vid) => list.list.find((r) => r[1] === vid)[0];
  const alone = vehiclesFromTiles([[gql(A2)]], NOW);
  const withB = vehiclesFromTiles([[gql(B2), gql(A2)]], NOW);
  const withBN = vehiclesFromTiles([[gql(N2), gql(B2), gql(A2)]], NOW);
  assert.equal(idOf(alone, 'A'), idOf(withB, 'A'));
  assert.equal(idOf(withB, 'A'), idOf(withBN, 'A'));
  const between = vehiclesFromTiles([[{ ...gql(A2), tripId: null, routeId: null }, gql(B2)]], NOW);
  assert.equal(between.notrip[0][0], idOf(alone, 'A'), 'between trips it is the same train, by the same id');
  assert.equal(between.list.length, 1);
});

test('updates remove and add the right train when same-number trains come and go', () => {
  const state = (seq, trains) => ({ seq, at: seq, vehicles: { at: TS, ...vehiclesFromTiles([trains.map(gql)], NOW) }, alerts: null, problem: null });
  const s1 = state(1, [A2, B2]), s2 = state(2, [A2, N2]), s3 = state(3, [A2, B2, N2]);
  const idOf = (s, route) => s.vehicles.list.find((r) => r[1] === route)[0];
  const d12 = deltaMessage(s1, s2);
  assert.deepEqual(d12.gone, [idOf(s1, 'B')]);
  assert.deepEqual(d12.changed.map((c) => c[0]), [idOf(s2, 'N')]);
  const back = applyMessage(applyMessage(s1, d12), deltaMessage(s2, s3));
  assert.deepEqual(back.vehicles.list.map((r) => r[0]).sort(), s3.vehicles.list.map((r) => r[0]).sort());
  assert.equal(back.vehicles.list.length, 3);
});

test('stop enrichment gives each same-number train its own stop, not the other\'s', () => {
  const primary = vehiclesFromTiles([[A2, B2].map((t) => ({ ...gql(t), currentStop: { name: 'name only' } }))], NOW);
  const pub = vehiclesFrom({ header: { timestamp: TS }, entities: [B2, A2].map(entity) });
  enrichStopsFromPublic(primary, pub);
  const stopOf = (route) => primary.list.find((r) => r[1] === route)[9];
  assert.equal(stopOf('A'), 'stop-TA2');
  assert.equal(stopOf('B'), 'stop-TB2');
});

test('a TripUpdate delay is for the train whose number it names, found by the number, not the row id', () => {
  const [row] = vehiclesFromTiles([[gql(G21)]], NOW).list;
  const delays = new Map([['TG21', { sec: 120, label: '21' }], ['TG99', { sec: 60, label: '99' }]]);
  assert.equal(delayFor(delays, row[0], 'TG21'), 120);
  assert.equal(delayFor(delays, row[0], 'TG99'), null);
});

test('the batch probe reads a train under the id its row carries', () => {
  const [row] = vehiclesFromTiles([[gql(G21)]], NOW).list;
  const held = new Map([[row[0], TS]]);
  const probe = [{ id: G21[0], label: '21', timestamp: (TS + 11) * 1000 }];
  assert.deepEqual(compareProbe(probe, held), { matched: 1, changed: 1 });
});
