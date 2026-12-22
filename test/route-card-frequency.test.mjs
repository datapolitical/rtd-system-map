// A route card's peak figures come from the stop busiest in that window, never
// from a stop the midday figure happens to put first, and a tie between busiest
// stops takes the least frequent of them (scripts/lib/gtfs.mjs routeFrequency;
// DESIGN.md, "Frequency and schedules"; #1210).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routeFrequency } from '../scripts/lib/gtfs.mjs';

const csv = (rows) => rows.map((r) => r.join(',')).join('\n');

function feed() {
  return {
    'calendar.txt': csv([
      ['service_id', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'start_date', 'end_date'],
      ['WK', 1, 1, 1, 1, 1, 0, 0, '20260101', '20261231'],
    ]),
    'trips.txt': csv([
      ['route_id', 'service_id', 'trip_id', 'direction_id'],
      ...['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'].map((id) => ['R', 'WK', id, '0']),
      ...['c1', 'c2', 'c3', 'd1', 'd2', 'd3'].map((id) => ['Q', 'WK', id, '0']),
    ]),
    // A and B tie in the morning, 3 departures each: A every 20 minutes, B every 40.
    // A has six midday trips, B one, so A is the midday stop and is listed first.
    'stop_times.txt': csv([
      ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence', 'pickup_type'],
      ['a1', '06:00:00', '06:00:00', 'A', '1', '0'],
      ['a2', '06:20:00', '06:20:00', 'A', '1', '0'],
      ['a3', '06:40:00', '06:40:00', 'A', '1', '0'],
      ['b1', '06:00:00', '06:00:00', 'B', '1', '0'],
      ['b2', '06:40:00', '06:40:00', 'B', '1', '0'],
      ['b3', '07:20:00', '07:20:00', 'B', '1', '0'],
      ...['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((id, k) => [id, `0${9 + k}:00:00`, `0${9 + k}:00:00`, 'A', '1', '0']),
      ['m7', '09:30:00', '09:30:00', 'B', '1', '0'],
      // Q's two stops tie at midday: C every 30 minutes (listed first), D every 60.
      ['c1', '09:00:00', '09:00:00', 'C', '1', '0'],
      ['c2', '09:30:00', '09:30:00', 'C', '1', '0'],
      ['c3', '10:00:00', '10:00:00', 'C', '1', '0'],
      ['d1', '09:00:00', '09:00:00', 'D', '1', '0'],
      ['d2', '10:00:00', '10:00:00', 'D', '1', '0'],
      ['d3', '11:00:00', '11:00:00', 'D', '1', '0'],
    ]),
  };
}

test('a peak figure is read at the stop busiest in that window, and a tie takes the least frequent', () => {
  const frequency = routeFrequency(feed(), { weekday: { date: '2026-12-22', services: ['WK'] } });
  const weekday = frequency.get('R').weekday;
  assert.equal(weekday.headway, 60, 'the midday figure is still read at the midday stop');
  assert.deepEqual(weekday.windows.am, { headway: 40, oneWay: false, departures: 3 }, 'B, the worse of the tied morning stops, sets it');
  assert.equal(frequency.get('Q').weekday.headway, 60, 'a midday tie also takes the worse stop, not the first listed');
});
