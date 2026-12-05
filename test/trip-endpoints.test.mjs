import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tripEndpoints } from '../scripts/lib/gtfs.mjs';
import { supportedBusEnds, termini, toLonLat, toPx, drawSheet } from '../scripts/lib/sheets.mjs';

const text = {
  'trips.txt': 'route_id,trip_id\na,full\na,short\nb,partial\n',
  'stops.txt': 'stop_id,stop_lon,stop_lat\nstart,-105,39.7\nturn,-104.99,39.7\nend,-104.98,39.7\n',
  // Deliberately out of order; the short turn's last stop is an endpoint too.
  'stop_times.txt': 'trip_id,stop_id,stop_sequence\nfull,end,3\nfull,start,1\nshort,turn,2\nshort,start,1\npartial,missing,1\n',
};

test('trip endpoints include both directions and short turns, and omit incomplete routes', () => {
  assert.deepEqual(tripEndpoints(text, (id) => ({ a: 'A', b: 'B' })[id]), { A: [[-105, 39.7], [-104.98, 39.7], [-104.99, 39.7]] });
  assert.deepEqual(tripEndpoints({ ...text, 'stop_times.txt': 'trip_id,stop_id\nfull,start\n' }, () => 'A'), {});
  assert.deepEqual(tripEndpoints({ ...text, 'stop_times.txt': text['stop_times.txt'] + 'short,end,2\n' }, (id) => ({ a: 'A', b: 'B' })[id]), {});
  assert.deepEqual(tripEndpoints({ ...text, 'trips.txt': text['trips.txt'] + 'a,short\n' }, (id) => ({ a: 'A', b: 'B' })[id]), {});
  assert.deepEqual(tripEndpoints({ ...text, 'stop_times.txt': text['stop_times.txt'] + 'short,turn,1.5\n' }, (id) => ({ a: 'A', b: 'B' })[id]), {});
});

test('the frozen Quebec false terminal is suppressed, but a valid short turn and unknown route remain', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/aurora-terminal.json', import.meta.url)));
  const sheet = { zoom: 10 }, point = fixture.coarse[0].geometry.coordinates;
  const end = { at: toPx(point, sheet.zoom), routes: '73 83', cls: 'c15' };
  assert.deepEqual(supportedBusEnds([end], fixture.endpoints, sheet), []);
  const shortTurn = { ...fixture.endpoints, '73': [...fixture.endpoints['73'], point] };
  assert.equal(supportedBusEnds([end], shortTurn, sheet)[0].routes, '73');
  assert.equal(supportedBusEnds([end], { '73': fixture.endpoints['73'] }, sheet)[0].routes, '83');
  assert.equal(supportedBusEnds([end], { '73': fixture.endpoints['73'], '83': [null] }, sheet)[0].routes, '83');
  assert.equal(supportedBusEnds([end], { '73': fixture.endpoints['73'], '83': [[0, 90]] }, sheet)[0].routes, '83');
  assert.deepEqual(supportedBusEnds([end], null, sheet), [end]);
  // A real terminal can be displaced by permitted loop/stop simplification.
  const closeSheet = { zoom: 15 }, at = toPx(point, closeSheet.zoom);
  const offset = toLonLat([at[0] + 120, at[1]], closeSheet.zoom);
  assert.equal(supportedBusEnds([{ ...end, at, routes: '73' }], { '73': [offset] }, closeSheet).length, 1);
});


test('a through stop at a loose end creates the historical mark before endpoint validation', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/aurora-terminal.json', import.meta.url)));
  const sheet = { zoom: 10 }, at = toPx(fixture.coarse[0].geometry.coordinates, sheet.zoom);
  const streets = [{ cls: 'c15', routes: '73 83', path: [[at[0], at[1] - 30], [at[0], at[1]]] }];
  const stops = [{ at, routes: ['73', '83'] }];
  const result = termini(streets, stops, 1);
  assert.equal(result.ends.length, 1, 'a nearby served stop causes the original mark');
  assert.deepEqual(supportedBusEnds(result.ends, fixture.endpoints, sheet), []);
  assert.equal(result.streets.length, 1, 'the street itself remains');
});


test('drawing the frozen through-stop case omits its unsupported ring without deleting its street', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/aurora-terminal.json', import.meta.url)));
  const point = fixture.coarse[0].geometry.coordinates, pixel = toPx(point, 10);
  const all = (features) => ({ type: 'FeatureCollection', features });
  const data = {
    routes: all([]), stations: all([]), terminals: null,
    streets: all([{ type: 'Feature', properties: { mode: 'bus', cls: 'c15', routes: '73 83', n: 2, hw: 15, zoom: 'far' },
      geometry: { type: 'LineString', coordinates: [toLonLat([pixel[0], pixel[1] - 70], 10), point] } }]),
    stops: all([{ type: 'Feature', properties: { lines: '73 83' }, geometry: { type: 'Point', coordinates: point } }]),
  };
  const before = drawSheet(data, 10, { continuous: true }).features;
  const after = drawSheet({ ...data, busTripEnds: fixture.endpoints }, 10, { continuous: true }).features;
  assert.equal(before.filter((f) => f.properties.kind === 'bus-end').length, 1);
  assert.equal(after.filter((f) => f.properties.kind === 'bus-end').length, 0);
  assert.deepEqual(after.filter((f) => f.properties.kind === 'bus'), before.filter((f) => f.properties.kind === 'bus'));
});

test('a recorded short-turn endpoint survives at every drawing zoom', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../qa/cross-zoom/fixtures/aurora-terminal.json', import.meta.url)));
  const endpoint = fixture.endpoints['73'].at(-1);
  for (const zoom of [8.75, 10, 11, 12, 13, 14, 15, 16]) {
    const mark = { at: toPx(endpoint, zoom), routes: '73', cls: 'c15' };
    assert.equal(supportedBusEnds([mark], fixture.endpoints, { zoom }).length, 1, `zoom ${zoom}`);
  }
});
