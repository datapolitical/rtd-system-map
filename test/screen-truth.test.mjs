// The truth check (qa/screen/truth.mjs) on a made-up feed and made-up map data:
// a clean map passes and each planted fault is found. No RTD names or numbers here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFeed, datesFrom, serviceDays } from '../qa/screen/lib/feed.mjs';
import { truth } from '../qa/screen/truth.mjs';

const TODAY = '20300110';
const at = (i) => [20 + i * 0.01, 10]; // about a kilometre apart
const names = ['Alpha', 'Bravo', 'Charlie', 'Delta'];

// One rail line "X" over four stations (one trip short-turns), a second "Y", one bus route "B1".
function feedTexts({ end = '20301231', swap = false } = {}) {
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
  trip('RX', 0, swap ? ['c0', 'c2', 'c1', 'c3'] : ['c0', 'c1', 'c2', 'c3'], 3);
  trip('RX', 0, ['c0', 'c1'], 1);
  trip('RX', 1, ['c3', 'c2', 'c1', 'c0'], 3);
  trip('RY', 0, ['c1', 'c2'], 2);
  trip('RY', 1, ['c2', 'c1'], 2); // both ways: an ordinary line (a one-way line on other lines' stops is positioning, decision log 2026-11-01)
  trip('RB', 0, ['b0'], 2);
  return {
    'routes.txt': 'route_id,route_short_name,route_type\nRX,X,0\nRY,Y,0\nRB,B1,3\nRZ,Z,0',
    'trips.txt': trips.join('\n'),
    'stop_times.txt': times.join('\n'),
    'stops.txt': stops.join('\n'),
    'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,1,1,20300101,20301231',
    'calendar_dates.txt': 'service_id,date,exception_type',
    'feed_info.txt': `feed_version,feed_start_date,feed_end_date\nv1,20300101,${end}`,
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
      2: [rail('X', [0, 1, 2, 3]), ...[0, 1, 2, 3].map(sheetStation), bus('B1'), bus('B1'), bus('B1')],
    },
  };
}

const run = (data = mapData(), texts = feedTexts(), published = { version: 'v1', sha256: 'aaa' }) =>
  truth({ feed: buildFeed(texts, { today: TODAY }), data, today: TODAY, published });
const faults = (f) => f.filter((x) => x.severity === 'fault');
const of = (f, kind) => faults(f).filter((x) => x.kind === kind);

test('service days follow the calendar and its exceptions', () => {
  const cal = [{ service_id: 'WK', monday: '1', tuesday: '0', wednesday: '0', thursday: '0', friday: '0', saturday: '0', sunday: '0', start_date: '20300101', end_date: '20301231' }];
  const dates = datesFrom('20300106', 14); // a Sunday on
  assert.equal(serviceDays(cal, [], dates).get('WK'), 2);
  assert.equal(serviceDays(cal, [{ service_id: 'WK', date: '20300107', exception_type: '2' }], dates).get('WK'), 1);
});

test('the feed gives each line its stations and most common pattern, not the short-turn', () => {
  const feed = buildFeed(feedTexts(), { today: TODAY });
  assert.deepEqual([...feed.lines.keys()].sort(), ['X', 'Y', 'Z'].filter((l) => l !== 'Z'));
  assert.deepEqual(feed.lines.get('X').common['0'], ['P0', 'P1', 'P2', 'P3']);
  assert.deepEqual(feed.lines.get('X').common['1'], ['P3', 'P2', 'P1', 'P0']);
  assert.equal(feed.lines.get('X').served.size, 4);
  assert.deepEqual([...feed.bus], ['B1']);
});

test('a clean map has no faults', () => {
  assert.deepEqual(faults(run()), []);
});

test('a station dropped from a line is found', () => {
  const data = mapData();
  data.stations = data.stations.filter((f) => f.properties.id !== 102);
  const f = of(run(data), 'truth-station');
  assert.ok(f.some((x) => x.target.startsWith('line X') && /Charlie/.test(x.text)), JSON.stringify(f));
});

test('a station the line does not serve is found', () => {
  const data = mapData();
  data.stations.push({ ...station(0, 'X'), geometry: { type: 'Point', coordinates: [20.5, 10.5] }, properties: { id: 999, name: 'Nowhere', served: true, lines: 'X' } });
  assert.equal(of(run(data), 'truth-station').length, 1);
});

test('a swapped end station is found', () => {
  const data = mapData();
  data.meta.rail[0].ends = ['Alpha', 'Charlie'];
  const f = of(run(data), 'truth-order');
  assert.equal(f.length, 2); // Delta missing as an end, Charlie extra
});

test('stations out of order along the line are found', () => {
  // the trips call at the stations in a different order from the track on the map
  const f = of(run(mapData(), feedTexts({ swap: true })), 'truth-order');
  assert.ok(f.some((x) => x.target === 'line X / order'), JSON.stringify(f));
});

test('an extra line, and a line missing from the map, are found', () => {
  const data = mapData();
  data.routes.push(rail('W', [0, 1]));
  data.routes = data.routes.filter((f) => f.properties.route !== 'Y');
  const f = of(run(data), 'truth-line');
  assert.deepEqual(f.map((x) => x.target).sort(), ['line W', 'line Y']);
});

test('a stale feed, and a feed that does not cover today, are found', () => {
  assert.equal(of(run(mapData(), feedTexts(), { version: 'v2', sha256: 'bbb' }), 'truth-feed').length, 1);
  assert.equal(of(run(mapData(), feedTexts({ end: '20300105' })), 'truth-feed').length, 1);
});

test('a drawing that drops stations gives one finding: fault if finest or an end is dropped, else a note', () => {
  const only = (f) => f.filter((x) => x.kind === 'truth-drawn');
  const pad = (data) => data.sheets[2].push(...Array.from({ length: 6 }, () => bus('B1'))); // keep sheet 2 the finest
  const drop = (data, id, mapId) => { data.sheets[id] = data.sheets[id].filter((f) => f.properties.id !== mapId); };
  // finest drawing (2) drops a middle station of X and Y's neighbour: one finding, a fault, counts in the text
  let data = mapData();
  pad(data);
  drop(data, '2', 102); drop(data, '2', 101);
  let f = only(run(data));
  assert.equal(f.length, 1);
  assert.equal(f[0].key, 'truth-drawn|2|drawing 2');
  assert.equal(f[0].severity, 'fault');
  assert.equal(f[0].measure.dropped, 2);
  assert.match(f[0].text, /2 station/);
  assert.deepEqual(f[0].evidence.byLine.X.map((s) => s.mapId).sort(), [101, 102]);
  // a coarser drawing (1) dropping only middle stations: a note
  data = mapData();
  pad(data);
  data.sheets[1] = data.sheets[1].filter((x) => x.properties.route !== 'Y'); // only X, whose middle stations are not ends
  drop(data, '1', 101);
  f = only(run(data));
  assert.equal(f.length, 1);
  assert.equal(f[0].drawing, '1');
  assert.equal(f[0].severity, 'note');
  // a coarser drawing dropping an end station of its line: a fault
  data = mapData();
  pad(data);
  drop(data, '1', 103);
  f = only(run(data));
  assert.equal(f.length, 1);
  assert.equal(f[0].severity, 'fault');
  assert.equal(f[0].measure.endStations, 1);
});

test('a bus route missing from the finest drawing, and one drawn but not in the feed, are found', () => {
  const data = mapData();
  data.sheets[2] = data.sheets[2].filter((f) => f.properties.kind !== 'bus');
  data.sheets[2].push(bus('Q9'), ...Array.from({ length: 5 }, () => bus('Q9'))); // sheet 2 stays the finest
  const f = of(run(data), 'truth-bus');
  assert.deepEqual(f.map((x) => x.target).sort(), ['route B1', 'route Q9']);
});

test('a family of routes drawn under one code counts for its members', () => {
  const texts = feedTexts();
  texts['routes.txt'] += '\nRC,B2,3';
  texts['trips.txt'] += '\nRC,WK,tb,0';
  texts['stop_times.txt'] += '\ntb,08:00:00,08:00:00,b0,1';
  const data = mapData();
  data.routes.find((f) => f.properties.mode === 'bus').properties.gtfs = 'B1 B2';
  assert.deepEqual(of(run(data, texts), 'truth-bus'), []);
});

test('an extra-feed route drawn with trips there (HOP) is not phantom, a route with trips nowhere still is', () => {
  const data = mapData();
  data.meta.extras = [{ route: 'HOP', agency: 'City of Boulder', operator: 'Via Mobility Services', service: 'City of Boulder HOP' }];
  data.meta.sources.hop = { drawn: ['HOP'], start: '20300101', end: '20300131' };
  data.sheets[2].push(bus('HOP'), bus('Q9'));
  // sheet 2 must stay finest; pad with extra bus features as in the test above
  data.sheets[2].push(...Array.from({ length: 5 }, () => bus('Q9')));
  const f = of(run(data), 'truth-bus');
  assert.deepEqual(f.map((x) => x.target), ['route Q9']);
});

test('the truth window is the build window: service starting after it is not a missing route, service inside it is', () => {
  const texts = feedTexts();
  // A bus route whose service starts on the day after the build window ends.
  const after = datesFrom(TODAY, 8).at(-1);
  texts['calendar.txt'] += `\nLATE,1,1,1,1,1,1,1,${after},20301231`;
  texts['routes.txt'] += '\nRL,L1,3';
  texts['trips.txt'] += '\nRL,LATE,tl,0';
  texts['stop_times.txt'] += '\ntl,08:00:00,08:00:00,b0,1';
  const data = mapData();
  // L1 is drawn nowhere, but its trips are all after the window: not reported.
  let f = of(run(data, texts), 'truth-bus');
  assert.ok(!f.some((x) => x.target === 'route L1'), JSON.stringify(f));
  // B1 runs inside the window and the finest drawing loses it: still reported.
  data.sheets[2] = data.sheets[2].filter((x) => x.properties.kind !== 'bus');
  data.sheets[2].push(...Array.from({ length: 5 }, () => bus('Q9')));
  f = of(run(data, texts), 'truth-bus');
  assert.ok(f.some((x) => x.target === 'route B1'), JSON.stringify(f));
});

test('findings have the shared shape', () => {
  const data = mapData();
  data.stations = data.stations.filter((f) => f.properties.id !== 102);
  for (const x of run(data)) {
    assert.match(x.rule, /^TR-0\d$/);
    assert.equal(x.key, `${x.kind}|${x.drawing ?? '-'}|${x.target}`);
    assert.ok(['fault', 'note'].includes(x.severity));
    assert.equal(x.theme, null);
    assert.equal(typeof x.text, 'string');
  }
});
