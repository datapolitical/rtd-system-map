import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedStatus, hopSummary } from '../scripts/lib/hop.mjs';

// A small Passio-shaped feed: two HOP directions and one other route.
const text = {
  'feed_info.txt': [
    'feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version',
    'Passio Technologies,https://passiotech.com,en,20261213,20270113,20260917',
  ].join('\n'),
  'agency.txt': [
    'agency_id,agency_name,agency_url,agency_email,agency_phone,agency_timezone',
    '4729,Via Mobility Services,https://viacolorado.org,info@ViaColorado.org,303-447-2848,America/Denver',
  ].join('\n'),
  'routes.txt': [
    'route_id,agency_id,route_short_name,route_long_name,route_type,route_color',
    '6097,4729,HOPCW,HOP Clockwise,3,CE5504',
    '6098,4729,HOPCCW,HOP Counterclockwise,3,4E0963',
    '6112,4729,ELDO,Eldo Shuttle,3,31A354',
  ].join('\n'),
  'stops.txt': [
    'stop_id,stop_name,stop_lat,stop_lon',
    's1,Junction Place & Pearl Street SB,40.022495,-105.251818',
    's2,14th & Pearl,40.017,-105.265',
    's3,Eldo stop,39.9,-105.5',
  ].join('\n'),
  'trips.txt': [
    'route_id,service_id,trip_id,shape_id',
    '6097,wd,t1,sh1',
    '6097,wd,t2,sh1',
    '6098,wd,t3,sh2',
    '6112,wd,t4,sh3',
  ].join('\n'),
  'stop_times.txt': [
    'trip_id,stop_id,stop_sequence',
    't1,s1,1',
    't1,s2,2',
    't2,s1,1',
    't3,s2,1',
    't4,s3,1',
  ].join('\n'),
  'shapes.txt': [
    'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    'sh1,40.01,-105.26,1',
    'sh1,40.02,-105.25,2',
    'sh2,40.02,-105.25,1',
    'sh3,39.9,-105.5,1',
  ].join('\n'),
};

test('hopSummary selects the HOP routes by short name, with their own trips, stops and shapes', () => {
  const summary = hopSummary(text, '20261220');
  assert.deepEqual(summary.routes.map((r) => r.short), ['HOPCW', 'HOPCCW']);
  assert.deepEqual(summary.routes.map((r) => r.long), ['HOP Clockwise', 'HOP Counterclockwise']);
  assert.deepEqual(summary.routes.map((r) => r.color), ['CE5504', '4E0963']);
  assert.deepEqual(summary.routes.map((r) => r.trips), [2, 1]);
  assert.deepEqual(summary.routes.map((r) => r.stops), [2, 1]);
  assert.deepEqual(summary.routes.map((r) => r.shapePoints), [2, 1]);
  // The other Via route in the same feed is not a HOP route.
  assert.equal(summary.routes.some((r) => r.short === 'ELDO'), false);
});

test('hopSummary records the agency and the feed window, and no licence where the feed gives none', () => {
  const summary = hopSummary(text, '20261220');
  assert.equal(summary.agency.name, 'Via Mobility Services');
  assert.equal(summary.agency.url, 'https://viacolorado.org');
  assert.equal(summary.publisher, 'Passio Technologies');
  assert.equal(summary.version, '20260917');
  assert.equal(summary.start, '20261213');
  assert.equal(summary.end, '20270113');
  assert.equal(summary.license, null);
  assert.equal(summary.status, 'current');
});

test('feedStatus flags an expired rolling window and one that has not started', () => {
  const window = { start: '20261213', end: '20270113' };
  assert.equal(feedStatus(window, '20261213'), 'current');
  assert.equal(feedStatus(window, '20270113'), 'current');
  assert.equal(feedStatus(window, '20270114'), 'expired');
  assert.equal(feedStatus(window, '20261212'), 'not-yet-started');
  assert.equal(feedStatus({}, '20261220'), 'unknown');
});

test('hopSummary status follows the feed window, so a stale copy is not read as current', () => {
  assert.equal(hopSummary(text, '20270114').status, 'expired');
});
