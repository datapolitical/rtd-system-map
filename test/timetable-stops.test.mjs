import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stopsMissingFromLayer, timetableStopIds, unservedStops } from '../scripts/lib/stops.mjs';

const csv = (rows) => rows.map((r) => r.join(',')).join('\n');

// A tiny feed: route 7 is drawn, route 131 is not. t1 is a weekday trip,
// t2 a Sunday-only one, t3 runs only in the next period.
const text = {
  'stops.txt': csv([
    ['stop_id', 'stop_name', 'stop_lat', 'stop_lon', 'location_type'],
    ['A', 'Depot', '0', '0', '0'],
    ['B', 'Sunday stop', '0', '0.01', '0'],
    ['C', 'Undrawn line stop', '0', '0.02', '0'],
    ['D', 'Dead stop', '0', '0.03', '0'],
    ['E', 'Station entrance', '0', '0.04', '1'],
  ]),
  'trips.txt': csv([
    ['route_id', 'trip_id'],
    ['r7', 't1'],
    ['r7', 't2'],
    ['r131', 't3'],
  ]),
  'stop_times.txt': csv([
    ['trip_id', 'stop_id', 'stop_sequence'],
    ['t1', 'A', '1'],
    ['t2', 'B', '1'],
    ['t3', 'C', '1'],
    ['t3', 'E', '2'],
  ]),
};

test('every stop the timetable calls at counts as served, on any day and any line (#1203)', () => {
  const { known, called } = timetableStopIds(text);
  assert.deepEqual([...known].sort(), ['A', 'B', 'C', 'D', 'E'], 'stops.txt is the known list');
  assert.deepEqual([...called].sort(), ['A', 'B', 'C', 'E'], 'a Sunday-only or next-period call is still a call');
  const stops = ['A', 'D'].map((id) => ({ properties: { id } }));
  assert.deepEqual([...unservedStops(stops, known, called)], ['D'], 'only the stop no trip ever calls at is dropped');
});

test('stops the timetable serves that the layer leaves out are added with their drawn lines (#1203)', () => {
  const layer = [{ properties: { id: 'A' } }];
  const stopTimes = new Map([
    ['t1', { stops: ['A'] }],
    ['t2', { stops: ['B'] }],
    ['t3', { stops: ['C', 'E'] }],
  ]);
  const added = stopsMissingFromLayer(layer, text, stopTimes, { lineOf: (id) => (id === 'r7' ? '7' : null) });
  assert.deepEqual(added.map((f) => f.properties.id), ['B'], 'only the stop on a drawn line, not already listed');
  assert.deepEqual(added[0].properties, { id: 'B', name: 'Sunday stop', routes: '7' });
  assert.deepEqual(added[0].geometry, { type: 'Point', coordinates: [0.01, 0] }, "at the feed's own position");
});
