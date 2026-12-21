// Recall proof for the truth family (#592): every truth plant in
// qa/screen/lib/data-families.mjs, applied to made-up map data, is found by
// qa/screen/truth.mjs under the pin that names it (qa/screen/pins-data.json),
// and the clean data fits no such pin. If a truth rule goes blind, this fails.
// No RTD names or numbers here.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { buildFeed } from '../qa/screen/lib/feed.mjs';
import { TRUTH_PLANTS } from '../qa/screen/lib/data-families.mjs';
import { fits, markPlant, scoreDataPins } from '../qa/screen/lib/data-score.mjs';
import { truth } from '../qa/screen/truth.mjs';

const TODAY = '20300110';
const at = (i) => [20 + i * 0.01, 10];
const names = ['Alpha', 'Bravo', 'Charlie', 'Delta'];

function feedTexts() {
  const stops = ['stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station'];
  names.forEach((n, i) => {
    stops.push(`P${i},${n},${at(i)[1]},${at(i)[0]},1,`);
    stops.push(`c${i},${n} platform,${at(i)[1]},${at(i)[0] + 0.0002},0,P${i}`);
  });
  stops.push(`b0,Bus stop,10.1,20.1,0,`);
  const trips = ['route_id,service_id,trip_id,direction_id'];
  const times = ['trip_id,arrival_time,departure_time,stop_id,stop_sequence'];
  const trip = (route, dir, stopIds, n) => {
    for (let k = 0; k < n; k++) {
      const id = `${route}${dir}${stopIds.join('')}${k}`;
      trips.push(`${route},WK,${id},${dir}`);
      stopIds.forEach((s, i) => times.push(`${id},08:00:00,08:00:00,${s},${i + 1}`));
    }
  };
  trip('RX', 0, ['c0', 'c1', 'c2', 'c3'], 3);
  trip('RX', 1, ['c3', 'c2', 'c1', 'c0'], 3);
  trip('RY', 0, ['c1', 'c2'], 2);
  trip('RY', 1, ['c2', 'c1'], 2);
  trip('RB', 0, ['b0'], 2);
  return {
    'routes.txt': 'route_id,route_short_name,route_type\nRX,X,0\nRY,Y,0\nRB,B1,3',
    'trips.txt': trips.join('\n'),
    'stop_times.txt': times.join('\n'),
    'stops.txt': stops.join('\n'),
    'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,1,1,20300101,20301231',
    'calendar_dates.txt': 'service_id,date,exception_type',
    'feed_info.txt': 'feed_version,feed_start_date,feed_end_date\nv1,20300101,20301231',
  };
}

const station = (i, lines) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at(i) }, properties: { id: 100 + i, name: names[i], label: names[i], served: true, lines } });
const rail = (route, idx) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: idx.map(at) }, properties: { kind: 'rail', route, mode: 'rail', slot: 0 } });
const sheetStation = (i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at(i) }, properties: { kind: 'station', id: 100 + i } });
const bus = (routes) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[20, 10.1], [20.1, 10.1]] }, properties: { kind: 'bus', routes } });

function mapData() {
  return {
    meta: { rail: [{ route: 'X', ends: ['Alpha', 'Delta'] }, { route: 'Y', ends: ['Bravo', 'Charlie'] }], sources: { gtfs: { version: 'v1', sha256: 'aaa' } } },
    stations: [station(0, 'X'), station(1, 'X Y'), station(2, 'X Y'), station(3, 'X')],
    routes: [rail('X', [0, 1, 2, 3]), rail('Y', [1, 2]), { type: 'Feature', geometry: { type: 'LineString', coordinates: [[20, 10.1], [20.1, 10.1]] }, properties: { route: 'B1', mode: 'bus', gtfs: 'B1' } }],
    sheets: {
      1: [rail('X', [0, 1, 2, 3]), rail('Y', [1, 2]), ...[0, 1, 2, 3].map(sheetStation), bus('B1')],
      // sheet 2 is the finest, with room to spare
      2: [rail('X', [0, 1, 2, 3]), ...[0, 1, 2, 3].map(sheetStation), ...Array.from({ length: 8 }, () => bus('B1'))],
    },
  };
}

const feed = buildFeed(feedTexts(), { today: TODAY });
const PUBLISHED = { version: 'v1', sha256: 'aaa' };
const run = (data) => truth({ feed, data, today: TODAY, published: PUBLISHED });
const faultFits = (list, match) => list.filter((f) => f.severity === 'fault' && fits(match, f));

test('every truth plant has a pin, and every planted truth pin has a plant', async () => {
  const { pins } = JSON.parse(await readFile(new URL('../qa/screen/pins-data.json', import.meta.url), 'utf8'));
  const pinPlants = pins.filter((p) => p.plant?.startsWith('truth-')).map((p) => p.plant).sort();
  assert.deepEqual(pinPlants, TRUTH_PLANTS.map((p) => p.id).sort());
  const kinds = new Set(['truth-feed', 'truth-line', 'truth-station', 'truth-order', 'truth-drawn', 'truth-bus']);
  for (const pin of pins.filter((p) => p.plant?.startsWith('truth-'))) assert.ok(kinds.has(pin.match.kind), `${pin.id} matches a truth kind`);
  for (const kind of kinds) assert.ok(pins.some((p) => p.plant?.startsWith('truth-') && p.match.kind === kind), `a pin demands ${kind}`);
});

test('each truth plant is caught on data like the real thing, and the clean control fits nothing', async () => {
  const { pins } = JSON.parse(await readFile(new URL('../qa/screen/pins-data.json', import.meta.url), 'utf8'));
  const data = mapData();
  const clean = run(structuredClone(data));
  assert.deepEqual(clean.filter((f) => f.severity === 'fault'), [], 'the made-up map is clean');
  const plants = {};
  for (const plant of TRUTH_PLANTS) {
    const mutated = plant.apply(structuredClone(data), feed);
    assert.ok(mutated, `${plant.id} can be planted in this data`);
    const pin = pins.find((p) => p.plant === plant.id);
    assert.ok(pin, `${plant.id} has a pin`);
    const planted = markPlant(run(mutated), clean, plant.id).map((f) => ({ ...f, family: 'plants' }));
    const cleanPlants = clean.map((f) => ({ ...f, family: 'plants' }));
    assert.ok(faultFits(planted, pin.match).length, `${plant.id} is caught as ${JSON.stringify(pin.match)}; got ${JSON.stringify(planted.filter((f) => f.severity === 'fault').map((f) => [f.kind, f.target]))}`);
    assert.equal(faultFits(cleanPlants, pin.match).length, 0, `${plant.id} does not fire on the clean control`);
    plants[plant.id] = { planted, clean: cleanPlants };
  }
  const truthPins = pins.filter((p) => p.plant?.startsWith('truth-'));
  const score = scoreDataPins({ pins: truthPins, findings: [], plants, ran: new Set(['plants']) });
  assert.ok(score.summary.ok, JSON.stringify(score.rows));
  assert.equal(score.summary.found, truthPins.length);
});
