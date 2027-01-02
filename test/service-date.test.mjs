import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDay, representativeDates, ymd } from '../scripts/lib/gtfs.mjs';

const calendar = [
  'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
  'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
  'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
  'NOW_SU,0,0,0,0,0,0,1,20260927,20270102',
  'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
  'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
  'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
].join('\n');
const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
const services = (dates) => Object.values(dates).map((d) => d.services);

test('with no service date the build day is the agency\'s local date, as before', () => {
  // 2027-01-03 03:00 UTC is still the evening of January 2 in Denver.
  const now = new Date('2027-01-03T03:00:00Z');
  assert.equal(ymd(buildDay('America/Denver', undefined, now)), '20270102');
  assert.equal(ymd(buildDay('America/Denver', '', now)), '20270102');
  assert.equal(ymd(buildDay('UTC', undefined, now)), '20270103');
});

test('a service date is that calendar day at midnight UTC, whatever the clock says', () => {
  const day = buildDay('America/Denver', '2027-01-03', new Date('2026-12-20T12:00:00Z'));
  assert.equal(day.toISOString(), '2027-01-03T00:00:00.000Z');
});

test('a service date that is not a real YYYY-MM-DD date is refused, not ignored', () => {
  for (const bad of ['2027-1-3', '20270103', '2027-02-30', '2027-13-01', 'tomorrow', '2027-01-03T00:00:00Z', ' 2027-01-03']) {
    assert.throws(() => buildDay('America/Denver', bad), /RTD_SERVICE_DATE/, bad);
  }
});

test('a build in the last days of a period draws the next one when given its start date (#437)', () => {
  const clock = new Date('2027-01-01T18:00:00Z');
  // On the clock alone it draws the period in effect.
  assert.deepEqual(services(representativeDates(text, buildDay('America/Denver', undefined, clock))), [['NOW_WK'], ['NOW_SA'], ['NOW_SU']]);
  // Given the start date it draws the new period for every kind of day.
  const dates = representativeDates(text, buildDay('America/Denver', '2027-01-03', clock));
  assert.deepEqual(services(dates), [['NEXT_WK'], ['NEXT_SA'], ['NEXT_SU']]);
  for (const d of Object.values(dates)) assert.ok(d.date >= '2027-01-03', `${d.date} is before the new period`);
});
