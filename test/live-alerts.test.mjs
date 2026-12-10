import test from 'node:test';
import assert from 'node:assert/strict';
import { EFFECT, alertKind, alertFeatures, stoppedRoutes } from '../public/js/live-alerts.js';

const routes = new Map([['E', { mode: 'rail', name: 'E Line' }], ['0', { mode: 'bus', name: 'Broadway' }]]);
const routeFeatures = [
  { properties: { route: 'E' }, geometry: { type: 'LineString', coordinates: [[-105, 39.7], [-104.9, 39.8], [-104.8, 39.9]] } },
  { properties: { route: '0' }, geometry: { type: 'LineString', coordinates: [[-105, 39.7], [-104.9, 39.75]] } },
];
const stops = new Map([['42', [-105.01, 39.71]]]);
const stations = new Map([['251', { at: [-104.97, 39.78], name: '48th Ave Station' }]]);
const env = { routes, routeFeatures, stops, stations, aliases: { '101E': 'E' } };
const alert = (o) => ({ id: '1', routes: [], stops: [], trips: [], cause: null, effect: null, header: '', description: '', url: '', ...o });

test('only service-changing effects draw on a route', () => {
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.DETOUR })), 'route');
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.SIGNIFICANT_DELAYS })), 'route');
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.NO_SERVICE })), 'route');
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.ADDITIONAL_SERVICE })), null);
  assert.equal(alertKind(alert({ routes: ['E'], effect: null })), null);
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.OTHER_EFFECT })), null);
});

test('closed stops win over route marks; unknown routes and stops are skipped', () => {
  assert.equal(alertKind(alert({ routes: ['E'], stops: ['42'], effect: EFFECT.NO_SERVICE })), 'closed');
  assert.equal(alertKind(alert({ stops: ['42'], effect: EFFECT.DETOUR })), 'closed');
  const fc = alertFeatures({ list: [
    alert({ routes: ['101E'], effect: EFFECT.NO_SERVICE, header: 'No service' }),
    alert({ id: '2', routes: ['ZZZ'], effect: EFFECT.DETOUR }),
    alert({ id: '3', stops: ['999'], effect: EFFECT.NO_SERVICE }),
    alert({ id: '4', stops: ['251'], effect: EFFECT.NO_SERVICE, header: 'Station closed' }),
  ] }, env);
  assert.equal(fc.features.length, 2);
  assert.equal(fc.features[0].properties.route, 'E');
  assert.equal(fc.features[0].properties.stopAll, true);
  assert.deepEqual(fc.features[0].geometry.coordinates, [-104.9, 39.8]);
  assert.equal(fc.features[1].properties.kind, 'closed');
  assert.deepEqual(stoppedRoutes(fc), ['E']);
});

test('an elevator outage in RTD text marks its station, whatever the effect', () => {
  const a = alert({ stops: ['251'], effect: EFFECT.OTHER_EFFECT, header: 'Elevator outage', description: 'The elevator at the station is out of service.' });
  assert.equal(alertKind(a), 'elevator');
  const fc = alertFeatures({ list: [a] }, env);
  assert.equal(fc.features[0].properties.kind, 'elevator');
  assert.equal(fc.features[0].properties.name, '48th Ave Station');
});

test('empty and missing alerts draw nothing', () => {
  assert.deepEqual(alertFeatures(null, env).features, []);
  assert.deepEqual(alertFeatures({ list: [] }, env).features, []);
});
