// #539: first snapshot must carry next stop (+sequence); arrow on first render, no prior poll.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enrichStopsFromPublic, vehiclesFromTiles } from '../live/src/graphql.mjs';
import { vehicleSnapshot } from '../public/js/live-state.js';
import { vehicle, vehiclesFrom } from '../public/js/realtime.js';

const NOW = 1794063578000;
test('public feed vehicles carry stop_id and stop_sequence', () => {
  const feed = { header: { timestamp: NOW / 1000 }, entities: [{ id: 'e1', vehicle: { vehicle: { id: '1515' }, trip: { route: '15', trip: 't1' }, position: { lon: -104.99, lat: 39.75 }, timestamp: NOW / 1000, stop: '14800', stop_sequence: 12, status: 2 } }] };
  const v = vehicle(vehiclesFrom(feed).list[0]);
  assert.equal(v.stop, '14800'); assert.equal(v.stop_sequence, 12);
});

test('enrichment fills GraphQL stop from public feed by fleet id, positions untouched', () => {
  const gql = vehiclesFromTiles([[{ id: 'x', label: '1515', lat: 39.75, lng: -104.99, bearing: null, timestamp: NOW - 5000, tripId: 't1', routeId: '15', currentStop: { name: '' } }]], NOW);
  const pub = { list: [['1515', '15', 't1', 1, -104.98, 39.76, 90, NOW / 1000, null, '14800', 2, 12]] };
  enrichStopsFromPublic(gql, pub);
  const v = vehicle(gql.list[0]);
  assert.equal(v.stop, '14800'); assert.equal(v.stop_sequence, 12); assert.equal(v.lon, -104.99);
});

test('first render (no prior position, no feed bearing) points arrow at next stop by id', () => {
  const list = [['1515', '15', 't1', 1, -104.99, 39.75, null, NOW / 1000, null, '14800', 2, 12]];
  const routes = new Map([['15', { mode: 'bus' }]]);
  const stops = { byId: new Map([['14800', [-104.99, 39.76]]]), byName: new Map() };
  const { features, vehicles } = vehicleSnapshot({ vehicles: { at: NOW / 1000, list } }, routes, {}, null, () => {}, stops, null);
  assert.equal(features[0].properties.headingKnown, true);
  assert.equal(features[0].properties.bearing, 0); // due north to next stop
  assert.equal(vehicles[0].stop, '14800'); assert.equal(vehicles[0].stopSequence, 12);
});

test('unknown next stop = no arrow, never invented', () => {
  const list = [['1515', '15', 't1', 1, -104.99, 39.75, null, NOW / 1000, null, '', null, null]];
  const routes = new Map([['15', { mode: 'bus' }]]);
  const { features } = vehicleSnapshot({ vehicles: { at: NOW / 1000, list } }, routes, {}, null, () => {}, { byId: new Map(), byName: new Map() }, null);
  assert.equal(features[0].properties.headingKnown, false);
});

import { enrichSequenceFromTripUpdates } from '../live/src/graphql.mjs';
test('stop_sequence filled from TripUpdates for the vehicle trip+stop', () => {
  const list = [['1515','15','t1',1,-104.99,39.75,null,NOW/1000,null,'14800',2,null]];
  enrichSequenceFromTripUpdates({list}, { entities: [{ trip_update: { trip: { trip: 't1' }, stops: [{ stop: '14800', sequence: 12 }] } }] });
  assert.equal(list[0][11], 12);
});
