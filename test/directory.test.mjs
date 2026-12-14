import test from 'node:test';
import assert from 'node:assert/strict';
import { directory } from '../scripts/lib/directory.mjs';

// A small network: one rail station, two bus routes whose signs start with
// the same word, far from any station.
const station = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-105, 40] },
  properties: { id: 1, name: '40th / Colorado Station', label: '40th / Colorado', served: true, lines: 'A', returns: null },
};
const bus = (route, name) => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: [[-104.9, 39.7], [-104.8, 39.7]] },
  properties: { route, name, mode: 'bus', tier: 'frequent', wk: 10 },
});
const ends = (...signs) => signs.map((h, k) => ({ headsigns: [h], at: [-104.9 + k * 0.1, 39.7], path: null }));

function build(routes, busEnds) {
  return directory({
    routes,
    stations: [station],
    stops: [],
    facilities: [],
    service: { ends: {}, headsigns: {}, order: {} },
    busEnds,
    lineOf: (code) => code,
    urls: new Map(),
  });
}

test("a sign that starts with the service's name names the place after it", () => {
  const index = build(
    [bus('FreeRide', '16th Street FreeRide'), bus('37', 'Smith Road Industrial')],
    new Map([
      // RTD's old name for the FreeRide, on every sign: not a place.
      ['FreeRide', ends('Free MallRide Civic Center', 'Free MallRide Union Station')],
      // Shared words that are part of a place's name stay.
      ['37', ends('40th & Airport Stn', '40th & Colorado Stn')],
    ]),
  );
  const goes = (route) => index.routes.find((r) => r.route === route).goes.map((g) => g.name);
  assert.deepEqual(goes('FreeRide'), ['Civic Center', 'Union Station']);
  assert.deepEqual(goes('37'), ['40th & Airport Station', '40th & Colorado Station']);
});

// #696: the codes RTD publishes for a route family (its GTFS names, carried on the built
// route features as `gtfs`) are the route entry's aliases, so search can find 228A and FF1.
test('a route entry carries its published variant codes as aliases (#696)', () => {
  const variant = (route, gtfs, extra = {}) => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[-104.9, 39.7], [-104.8, 39.7]] },
    properties: { route, name: `Route ${route}`, mode: 'bus', tier: 'frequent', wk: 10, gtfs, ...extra },
  });
  const index = build(
    [variant('228', '228A 228F'), variant('225', '225 225D 225T'), variant('Bound', 'Bound', { code: 'BOND' }), bus('37', 'Smith Road Industrial')],
    new Map([['228', ends('Lafayette', 'Broomfield')], ['225', ends('Boulder', 'Lafayette')], ['Bound', ends('30th Street', 'Downtown')], ['37', ends('Smith Road', 'Downtown')]]),
  );
  const byRoute = new Map(index.routes.map((r) => [r.route, r]));
  assert.deepEqual(byRoute.get('228').aliases, ['228A', '228F']);
  assert.deepEqual(byRoute.get('225').aliases, ['225D', '225T'], 'the grouped code itself is not repeated');
  assert.equal('aliases' in byRoute.get('Bound'), false, 'the map code stays in `code`, alone');
  assert.equal('aliases' in byRoute.get('37'), false, 'a route with no variants carries none');
});

test("a route's one sign is never cut down", () => {
  const index = build([bus('X', 'Loop')], new Map([['X', ends('Shuttle Downtown')]]));
  assert.deepEqual(index.routes[0].goes.map((g) => g.name), ['Shuttle Downtown']);
});
