import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directionSummary, representativeDates, tierOf } from '../scripts/lib/gtfs.mjs';

const day = (fields) => ({ trips: 6, middayDepartures: 0, headway: null, morning: false, evening: false, ...fields });

test('headways set the tier', () => {
  assert.equal(tierOf(day({ headway: 10, middayDepartures: 36 })), 'frequent');
  assert.equal(tierOf(day({ headway: 30, middayDepartures: 12 })), 'every30');
  assert.equal(tierOf(day({ headway: 60, middayDepartures: 6 })), 'hourly');
  assert.equal(tierOf(day({ headway: 90, middayDepartures: 4 })), 'infrequent');
});

test('no midday trips, but both rush periods, is rush hours only', () => {
  assert.equal(tierOf(day({ morning: true, evening: true })), 'peak');
});

test('no midday trips and only early-morning trips is a few trips, not rush hours', () => {
  // For example, five trips between about 4 and 6am.
  assert.equal(tierOf(day({ trips: 5, morning: true })), 'limited');
});

test('one midday trip is infrequent, and no trips at all is none', () => {
  assert.equal(tierOf(day({ middayDepartures: 1 })), 'infrequent');
  assert.equal(tierOf(day({ trips: 0 })), 'none');
  assert.equal(tierOf(undefined), 'none');
});

// Departures from 9am with these gaps between them, in minutes.
const departures = (gaps) => gaps.reduce((times, g) => [...times, times.at(-1) + g * 60], [9 * 3600 + 60]);
const tierAt = (gaps) => tierOf({ trips: gaps.length + 1, ...directionSummary(departures(gaps)) });

test('buses bunched in pairs are not frequent', () => {
  // Two hourly patterns 7 minutes apart: the median gap is 7, but a rider
  // usually waits most of an hour.
  const pairs = [7, 53, 7, 53, 7, 53, 7, 53, 7, 53, 7];
  // 12 departures over 307 minutes: about every 28.
  assert.equal(directionSummary(departures(pairs)).headway, 28);
  assert.equal(tierAt(pairs), 'every30');
});

test('a timetable alternating a short and a long gap reads as its average, not the longer gap', () => {
  // JUMP on Sunday (#333): two buses an hour, 25 and 35 minutes apart. The
  // median gap is 35 (odd count), which crossed the 30-minute tier's edge;
  // a rider's interval is the average, 30.
  const alternating = [35, 25, 35, 25, 35, 25, 35, 25, 35, 25, 35];
  assert.equal(directionSummary(departures(alternating)).headway, 30);
  assert.equal(tierAt(alternating), 'every30');
});

test('a timetable drifting a minute or two keeps its headway', () => {
  const drift = [30, 29, 31, 33, 30, 29, 31, 33, 30, 29, 31];
  assert.equal(directionSummary(departures(drift)).headway, 30);
  assert.equal(tierAt(drift), 'every30');
});

test('a schedule published ahead of time does not become the typical day before it starts', () => {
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
  // Most of the next eight weeks belong to the next schedule, but it hasn't started.
  const dates = representativeDates(text, new Date('2026-12-08T12:00:00Z'));
  assert.deepEqual(Object.values(dates).map((d) => d.services), [['NOW_WK'], ['NOW_SA'], ['NOW_SU']]);
  // Once it starts, it is the one shown.
  const after = representativeDates(text, new Date('2027-01-04T12:00:00Z'));
  assert.deepEqual(Object.values(after).map((d) => d.services), [['NEXT_WK'], ['NEXT_SA'], ['NEXT_SU']]);
});

test('a build in the last days of a schedule never draws the next one early, for any kind of day (#357)', () => {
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
  // Builds after the last Sunday (2026-12-27) and on the last Saturday of the
  // current schedule: the first date of some kinds falls in the next period,
  // and that must not make the next schedule the typical day early.
  for (const buildDay of ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-02']) {
    const dates = representativeDates(text, new Date(`${buildDay}T12:00:00Z`));
    assert.deepEqual(Object.values(dates).map((d) => d.services), [['NOW_WK'], ['NOW_SA'], ['NOW_SU']], `build on ${buildDay}`);
    for (const d of Object.values(dates)) assert.ok(d.date <= '2027-01-02', `build on ${buildDay}: ${d.date} is in the next period`);
  }
  // On the start date itself the new schedule is the typical day, all kinds.
  const onTheDay = representativeDates(text, new Date('2027-01-03T12:00:00Z'));
  assert.deepEqual(Object.values(onTheDay).map((d) => d.services), [['NEXT_WK'], ['NEXT_SA'], ['NEXT_SU']]);
});

test('a weekday-only service ending early does not cut Saturday or Sunday short (#357 review)', () => {
  const calendar = [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'WK,1,1,1,1,1,0,0,20261213,20270327',
    'SA,0,0,0,0,0,1,0,20261213,20270327',
    'SU,0,0,0,0,0,0,1,20261213,20270327',
    'EXTRA_WK,1,1,1,1,1,0,0,20261213,20261216',
  ].join('\n');
  const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  const dates = representativeDates(text, new Date('2026-12-14T12:00:00Z'));
  assert.deepEqual(dates.saturday.services, ['SA']);
  assert.deepEqual(dates.sunday.services, ['SU']);
  assert.deepEqual(dates.weekday.services, ['WK'], 'the same-kind extra ending early must not make its pattern the typical weekday');
  assert.ok(dates.saturday.date >= '2026-12-19');
});

test('a same-kind extra service ending early does not steal or abort its kind (#357 re-review)', () => {
  const head = 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';
  const satCalendar = [
    head,
    'WK,1,1,1,1,1,0,0,20261213,20270327',
    'SA,0,0,0,0,0,1,0,20261213,20270327',
    'SU,0,0,0,0,0,0,1,20261213,20270327',
    'EXTRA_SA,0,0,0,0,0,1,0,20261206,20261216',
  ].join('\n');
  const satText = { 'calendar.txt': satCalendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  assert.deepEqual(representativeDates(satText, new Date('2026-12-14T12:00:00Z')).saturday.services, ['SA']);

  const sunCalendar = [
    head,
    'WK,1,1,1,1,1,0,0,20261213,20270327',
    'SA,0,0,0,0,0,1,0,20261213,20270327',
    'SU,0,0,0,0,0,0,1,20261213,20270327',
    'EXTRA_SU,0,0,0,0,0,0,1,20261213,20261216',
  ].join('\n');
  const sunDates = 'service_id,date,exception_type\nSU,20261213,2';
  const sunText = { 'calendar.txt': sunCalendar, 'calendar_dates.txt': sunDates };
  assert.deepEqual(representativeDates(sunText, new Date('2026-12-14T12:00:00Z')).sunday.services, ['SU']);
});

test('a kind whose service has ended is taken from just before the build, never from the next period (#357 re-review)', () => {
  const calendar = [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
    'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
    'NOW_SU,0,0,0,0,0,0,1,20260927,20261220',
    'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
    'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
    'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
  ].join('\n');
  const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  const dates = representativeDates(text, new Date('2026-12-28T12:00:00Z'));
  assert.deepEqual(dates.sunday.services, ['NOW_SU']);
  assert.equal(dates.sunday.date, '2026-12-20');
  // Building on the missing kind's own weekday must not return an empty set.
  const onSunday = representativeDates(text, new Date('2026-12-27T12:00:00Z'));
  assert.deepEqual(onSunday.sunday.services, ['NOW_SU']);
  assert.equal(onSunday.sunday.date, '2026-12-20');
});

test('a kind whose service ended more than eight weeks ago is still found in its period (#357 confirmatory)', () => {
  const calendar = [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'NOW_WK,1,1,1,1,1,0,0,20260927,20270102',
    'NOW_SA,0,0,0,0,0,1,0,20260927,20270102',
    'NOW_SU,0,0,0,0,0,0,1,20260927,20261018',
    'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
    'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
    'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
  ].join('\n');
  const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  const dates = representativeDates(text, new Date('2026-12-14T12:00:00Z'));
  assert.deepEqual(dates.sunday.services, ['NOW_SU']);
  assert.equal(dates.sunday.date, '2026-10-18');
});

test('a sole late-starting extra neither shrinks nor stretches the period (#357 confirmatory)', () => {
  const head = 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date';
  const base = [
    'WK,1,1,1,1,1,0,0,20261213,20270102',
    'SA,0,0,0,0,0,1,0,20261213,20270102',
    'SU,0,0,0,0,0,0,1,20261213,20270102',
    'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
    'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
    'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
  ];
  const shortExtra = [head, ...base, 'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227'].join('\n');
  const shortText = { 'calendar.txt': shortExtra, 'calendar_dates.txt': 'service_id,date,exception_type' };
  assert.deepEqual(representativeDates(shortText, new Date('2026-12-21T12:00:00Z')).weekday.services, ['WK']);

  const longSpan = [head, ...base, 'SU_LONG,0,0,0,0,0,0,1,20261220,20270327'].join('\n');
  const longText = { 'calendar.txt': longSpan, 'calendar_dates.txt': 'service_id,date,exception_type' };
  const dates = representativeDates(longText, new Date('2026-12-21T12:00:00Z'));
  assert.deepEqual(dates.sunday.services, ['SU', 'SU_LONG']);
  assert.ok(dates.sunday.date <= '2027-01-02');
});

test('a spanning service tied with the period cohort does not draw the next Sunday early (#357 re-review 5)', () => {
  const calendar = [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'WK,1,1,1,1,1,0,0,20261213,20270102',
    'SA_CARRY,0,0,0,0,0,1,0,20260927,20270102',
    'SU_LONG,0,0,0,0,0,0,1,20261213,20270327',
    'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
    'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
    'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
  ].join('\n');
  const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  for (const buildDay of ['2026-12-14', '2026-12-21', '2026-12-28']) {
    const dates = representativeDates(text, new Date(`${buildDay}T12:00:00Z`));
    assert.deepEqual(dates.sunday.services, ['SU_LONG'], `build on ${buildDay}`);
    assert.ok(dates.sunday.date <= '2027-01-02', `build on ${buildDay}: ${dates.sunday.date}`);
  }
});

test('a sole late extra tied with a diminished cohort does not shrink the weekday bound (#357 re-review 5)', () => {
  const calendar = [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'WK_CARRY,1,1,1,1,1,0,0,20260927,20270102',
    'SA,0,0,0,0,0,1,0,20261213,20261219',
    'SU,0,0,0,0,0,0,1,20261213,20270102',
    'EXTRA_WK,1,1,1,1,1,0,0,20261220,20261227',
    'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
    'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
    'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
  ].join('\n');
  const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  const dates = representativeDates(text, new Date('2026-12-21T12:00:00Z'));
  assert.deepEqual(dates.weekday.services, ['WK_CARRY']);
});

test('staggered period ends with a spanning Sunday abort nothing and draw nothing early (#357 re-review 6)', () => {
  const calendar = [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'WK,1,1,1,1,1,0,0,20261213,20261218',
    'SA,0,0,0,0,0,1,0,20261213,20261219',
    'SU,0,0,0,0,0,0,1,20261213,20270102',
    'SU_LONG,0,0,0,0,0,0,1,20261220,20270327',
    'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
    'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
    'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
  ].join('\n');
  const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  const early = representativeDates(text, new Date('2026-12-14T12:00:00Z'));
  assert.deepEqual(early.saturday.services, ['SA']);
  for (const buildDay of ['2026-12-20', '2026-12-21', '2026-12-28']) {
    const dates = representativeDates(text, new Date(`${buildDay}T12:00:00Z`));
    assert.ok(!dates.sunday.services.includes('NEXT_SU'), `build on ${buildDay}`);
    assert.ok(dates.sunday.date <= '2027-01-02', `build on ${buildDay}: ${dates.sunday.date}`);
  }
});

test('the backward pick stays in the current period when a carry-over service spans both (#357 re-review)', () => {
  const calendar = [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'WK_OLD,1,1,1,1,1,0,0,20260927,20261219',
    'SA_OLD,0,0,0,0,0,1,0,20260927,20261219',
    'WK_NEW,1,1,1,1,1,0,0,20261220,20270102',
    'SA_NEW,0,0,0,0,0,1,0,20261220,20270102',
    'SU_CARRY,0,0,0,0,0,0,1,20260927,20270327',
    'SU_OLD,0,0,0,0,0,0,1,20260927,20261219',
    'SU_NEW,0,0,0,0,0,0,1,20261220,20270102',
    'NEXT_WK,1,1,1,1,1,0,0,20270103,20270327',
    'NEXT_SA,0,0,0,0,0,1,0,20270103,20270327',
    'NEXT_SU,0,0,0,0,0,0,1,20270103,20270327',
  ].join('\n');
  const text = { 'calendar.txt': calendar, 'calendar_dates.txt': 'service_id,date,exception_type' };
  const dates = representativeDates(text, new Date('2026-12-30T12:00:00Z'));
  assert.deepEqual(dates.sunday.services, ['SU_CARRY', 'SU_NEW']);
});
