import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXTRA_FEEDS, lineNameOf, parseExtraFeed } from '../scripts/lib/extra-feeds.mjs';
import { departureTables } from '../scripts/lib/departures.mjs';
import { busStretches } from '../scripts/lib/stretches.mjs';
import { readCsv, tierOf } from '../scripts/lib/gtfs.mjs';

// A small Passio-shaped feed: two HOP directions and one other route.
const text = {
  'feed_info.txt': 'feed_publisher_name,feed_lang,feed_start_date,feed_end_date,feed_version\nPassio,en,20261213,20270113,1',
  'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\n1,Via,https://example.org,America/Denver',
  'calendar.txt': [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'wd,1,1,1,1,1,0,0,20260101,20271231',
    'sa,0,0,0,0,0,1,0,20260101,20271231',
    'su,0,0,0,0,0,0,1,20260101,20271231',
  ].join('\n'),
  'calendar_dates.txt': 'service_id,date,exception_type',
  'frequencies.txt': 'trip_id,start_time,end_time,headway_secs,exact_times\nt1,09:00:00,09:36:00,720,0',
  'routes.txt': [
    'route_id,agency_id,route_short_name,route_long_name,route_type,route_color',
    '6097,1,HOPCW,HOP Clockwise,3,CE5504',
    '6098,1,HOPCCW,HOP Counterclockwise,3,4E0963',
    '6112,1,ELDO,Eldo Shuttle,3,31A354',
  ].join('\n'),
  'stops.txt': [
    'stop_id,stop_name,stop_lat,stop_lon',
    's1,Junction Place & Pearl Street SB,40.022495,-105.251818',
    's2,14th & Pearl,40.017,-105.265',
    's3,Eldo stop,39.9,-105.5',
  ].join('\n'),
  'trips.txt': [
    'route_id,service_id,trip_id,shape_id,direction_id,trip_headsign',
    '6097,wd,t1,sh1,0,Downtown',
    '6098,wd,t3,sh2,0,Downtown',
    '6098,wd,t6,sh2,0,Downtown',
    '6097,su,t5,sh1,0,Downtown',
    '6112,wd,t4,sh3,0,Eldo',
  ].join('\n'),
  'stop_times.txt': [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
    't1,09:00:00,09:00:00,s1,1',
    't1,09:12:00,09:12:00,s2,2',
    't3,09:00:00,09:00:00,s2,1',
    't3,09:12:00,09:12:00,s1,2',
    't6,09:12:00,09:12:00,s2,1',
    't6,09:24:00,09:24:00,s1,2',
    't4,09:00:00,09:00:00,s3,1',
    't5,10:00:00,10:00:00,s1,1',
    't5,10:12:00,10:12:00,s2,2',
  ].join('\n'),
  'shapes.txt': [
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    'sh1,40.01,-105.26,1',
    'sh1,40.02,-105.25,2',
    'sh2,40.02,-105.25,1',
    'sh2,40.01,-105.26,2',
    'sh3,39.9,-105.5,1',
  ].join('\n'),
};

test('parseExtraFeed draws one HOP line from both directions, selected by the feed config', () => {
  const parsed = parseExtraFeed(text, EXTRA_FEEDS[0], new Date('2026-12-14T12:00:00Z'));
  assert.ok(parsed);
  assert.deepEqual(parsed.lines.map((l) => l.route), ['HOP']);
  const [hop] = parsed.lines;
  assert.deepEqual(hop.gtfsRoutes.map((r) => r.route_short_name), ['HOPCW', 'HOPCCW']);
  assert.equal(hop.paths.length, 2);
  assert.deepEqual(hop.stops.map((s) => s.id).sort(), ['hop:s1', 'hop:s2']);
  assert.equal(parsed.lineOf('6097'), 'HOP');
  assert.equal(parsed.lineOf('6112'), null);
  assert.ok(parsed.frequency.get('HOP')?.weekday);
  // Both directions carry direction_id 0 in the feed; normalised, each keeps its own shape and headway.
  assert.equal(parsed.frequency.get('HOP').weekday.headway, 12);
  assert.ok(parsed.frequency.get('HOP')?.sunday);
  assert.ok([...parsed.stopTimes.keys()].some((id) => id.startsWith('t1#')));
});

test('lineNameOf strips direction suffixes and leaves other names alone', () => {
  assert.equal(lineNameOf('HOPCW'), 'HOP');
  assert.equal(lineNameOf('HOPCCW'), 'HOP');
  assert.equal(lineNameOf('STAMPEDE'), 'STAMPEDE');
});

// A loop feed with the two Passio shapes that broke #347's stretches: some
// trips carry no direction_id (the real HOP feed's evening trips do) and
// Saturday runs as frequency templates. The parser normalises both — blank
// directions take the route's majority, templates expand — and everything
// downstream must measure that normalised feed, or the blank trips form a
// phantom direction with no midday service and the whole loop reads
// rush-hours-only ("peak") while the route itself measures frequent.
function loopFeed() {
  const trips = [['route_id', 'service_id', 'trip_id', 'shape_id', 'direction_id']];
  const times = [['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence']];
  const trip = (id, route, service, shape, dir, [from, to], dep) => {
    trips.push([route, service, id, shape, dir]);
    const [h, m] = dep.split(':').map(Number);
    const arr = `${String(h).padStart(2, '0')}:${String(m + 20).padStart(2, '0')}:00`;
    times.push([id, `${dep}:00`, `${dep}:00`, from, 1], [id, arr, arr, to, 2]);
  };
  for (const dep of ['07:00', '09:00', '09:12', '09:24', '09:36']) {
    trip(`cw${dep}`, '6097', 'wd', 'shcw', '0', ['a', 'b'], dep);
    trip(`ccw${dep}`, '6098', 'wd', 'shccw', '1', ['b', 'a'], dep);
  }
  // Evening trips with no direction_id, as Passio publishes them.
  trip('cweve', '6097', 'wd', 'shcw', '', ['a', 'b'], '19:00');
  trip('ccweve', '6098', 'wd', 'shccw', '', ['b', 'a'], '19:00');
  // Saturday runs as one template trip per way, every 12 minutes.
  trip('satcw', '6097', 'sa', 'shcw', '0', ['a', 'b'], '09:00');
  trip('satccw', '6098', 'sa', 'shccw', '1', ['b', 'a'], '09:00');
  for (const dep of ['10:00', '10:20']) {
    trip(`sucw${dep}`, '6097', 'su', 'shcw', '0', ['a', 'b'], dep);
    trip(`succw${dep}`, '6098', 'su', 'shccw', '1', ['b', 'a'], dep);
  }
  const east = ['-105.300', '-105.290', '-105.280', '-105.270', '-105.260', '-105.250'];
  const csv = (rows) => rows.map((r) => r.join(',')).join('\n');
  return {
    'feed_info.txt': 'feed_publisher_name,feed_lang,feed_start_date,feed_end_date,feed_version\nPassio,en,20261213,20270113,1',
    'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\n1,Via,https://example.org,America/Denver',
    'calendar.txt': [
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
      'wd,1,1,1,1,1,0,0,20260101,20271231',
      'sa,0,0,0,0,0,1,0,20260101,20271231',
      'su,0,0,0,0,0,0,1,20260101,20271231',
    ].join('\n'),
    'calendar_dates.txt': 'service_id,date,exception_type',
    'frequencies.txt': 'trip_id,start_time,end_time,headway_secs,exact_times\nsatcw,09:00:00,09:36:00,720,0\nsatccw,09:00:00,09:36:00,720,0',
    'routes.txt': 'route_id,agency_id,route_short_name,route_long_name,route_type,route_color\n6097,1,HOPCW,HOP Clockwise,3,CE5504\n6098,1,HOPCCW,HOP Counterclockwise,3,4E0963',
    'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\na,West End,40,-105.300\nb,East End,40,-105.250',
    'trips.txt': csv(trips),
    'stop_times.txt': csv(times),
    'shapes.txt': [
      'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
      ...east.map((lon, i) => `shcw,40,${lon},${i + 1}`),
      ...[...east].reverse().map((lon, i) => `shccw,40,${lon},${i + 1}`),
    ].join('\n'),
  };
}

test('extra-feed stretches are measured on the normalised feed, not the raw one (#347)', () => {
  const loop = loopFeed();
  const parsed = parseExtraFeed(loop, EXTRA_FEEDS[0], new Date('2026-12-14T12:00:00Z'));
  assert.ok(parsed, 'loop feed parses');
  // The normalised feed the parser measured: no blank directions left, and
  // the Saturday templates expanded to the trips riders see.
  assert.ok(parsed.text, 'parseExtraFeed returns the text it measured');
  const normTrips = readCsv(parsed.text['trips.txt']);
  assert.ok(normTrips.filter((t) => ['6097', '6098'].includes(t.route_id)).every((t) => t.direction_id), 'no blank direction_id remains');
  assert.ok(normTrips.some((t) => t.trip_id === 'satcw#0') && !normTrips.some((t) => t.trip_id === 'satcw'), 'frequency templates expand');

  const freq = parsed.frequency.get('HOP');
  const feature = {
    type: 'Feature',
    geometry: { type: 'MultiLineString', coordinates: parsed.lines[0].paths },
    properties: { route: 'HOP', mode: 'bus', tier: tierOf(freq.weekday), wk: freq.weekday.headway },
  };
  assert.equal(feature.properties.tier, 'frequent');
  const groupOf = (id) => parsed.lineOf(id) ?? id;

  const good = busStretches([feature], parsed.text, parsed.dates, groupOf, { stopTimes: parsed.stopTimes });
  assert.ok(good.features.length, 'stretches drawn');
  for (const f of good.features) {
    assert.equal(f.properties.tier, 'frequent', 'stretch tier');
    assert.equal(f.properties.wk, 12, 'stretch weekday headway');
    assert.equal(f.properties.sa, 12, 'stretch Saturday headway (from the expanded templates)');
  }
  // Control: the raw feed text, as build-data passed it before the fix,
  // measures the same loop as rush-hours-only. If this ever reads frequent,
  // the fixture no longer probes the bug.
  const control = busStretches([structuredClone(feature)], loop, parsed.dates, groupOf, { stopTimes: parsed.stopTimes });
  assert.equal(control.features[0].properties.tier, 'peak', 'raw text measures peak (the #347 bug)');
});

test('departureTables merges a second feed with prefixed stops and services', () => {
  const parsed = parseExtraFeed(text, EXTRA_FEEDS[0], new Date('2026-12-14T12:00:00Z'));
  const tables = departureTables(text, {
    feeds: [
      { text, lineOf: () => 'RTD1', prefix: '' },
      { text, lineOf: (id) => parsed.lineOf(id), prefix: 'hop:' },
    ],
  });
  const stops = tables.files.flatMap((f) => Object.keys(f));
  assert.ok(stops.includes('hop:s1'));
  assert.ok(stops.includes('s1'));
  assert.ok(tables.index.services['hop:wd']);
  assert.ok(tables.index.patterns.some((p) => p[0] === 'HOP'));
  assert.equal(tables.index.tripBase, null);
});
