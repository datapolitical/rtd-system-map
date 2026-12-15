// Rider-journey harness extractor tests (#333 step 3). Pure functions only:
// the card-row fixtures are transcribed from the real map's cards at
// 390x844 (qa/departures.mjs reads the same rows). Wrong transcriptions
// must fail: a clock an hour out, a tier boundary crossed, the wrong
// route's row picked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clockToHHMM, tierFromPhrase, routeCardLine, nextDepartureFor, stationAnswer, railPathFromRows, parseShareHash, sundayHeadwayFromRows, busRoutesFromCard, spacesFromSearchText, lastTripFromCard, spanMinutes, panelRowWindow, headlineAsRow, panelHeadwayAt, routeOptionIndex, sundayFrequentRoutes, frequentRoutes, middayHeadwayFromHeadline } from '../qa/journeys/extract.mjs';
import { gradeJourney } from '../qa/journeys/tasks.mjs';
import { buildFeed, localParts } from '../qa/journeys/answer-key.mjs';
import { planTask, NOT_GRADABLE_REASONS, simulatedAt, zonedInstant } from '../qa/journeys/harness.mjs';
import { transitLayerIds, assertTransitDrawn } from '../qa/journeys/prototype.mjs';

test('prototype guard fails loudly when no transit layer drew (blank bands)', () => {
  assert.throws(() => assertTransitDrawn(0), /no transit layer drawn in step 1.*build:data/);
  assert.equal(assertTransitDrawn(3), 3);
  assert.deepEqual(transitLayerIds(['ground-0','route-1','roads-1','stop-2']), ['route-1','stop-2']);
});

test('clockToHHMM reads the card clock (am/pm, 12-hour edges)', () => {
  assert.equal(clockToHHMM('10:25am'), '10:25');
  assert.equal(clockToHHMM('9:41pm'), '21:41');
  assert.equal(clockToHHMM('12:15am'), '00:15');
  assert.equal(clockToHHMM('12:15pm'), '12:15');
  assert.equal(clockToHHMM('12:00am'), '00:00');
  assert.equal(clockToHHMM('1:05pm'), '13:05');
});

test('clockToHHMM refuses live-relative times (not a clock a grader can take)', () => {
  assert.equal(clockToHHMM('Now'), null);
  assert.equal(clockToHHMM('4 min'), null);
  assert.equal(clockToHHMM(''), null);
  assert.equal(clockToHHMM(null), null);
});

test('nextDepartureFor takes the named route row, not just the first row', () => {
  const rows = [
    { chip: 'W', headsign: 'Jeffco', times: ['10:07am', '10:22am'] },
    { chip: '51', headsign: 'US36 & Sheridan', times: ['10:25am', '10:55am'] },
  ];
  assert.equal(nextDepartureFor(rows, '51'), '10:25');
  assert.equal(nextDepartureFor(rows, 'W'), '10:07');
  assert.equal(nextDepartureFor(rows, '99'), null, 'a route the card does not show has no departure to read');
});

test('C1-style answer grades right at the card clock and wrong an hour out', () => {
  // Expected 10:25 (37500 s), as the answer key computes it from GTFS.
  const task = { id: 'C1', check: { kind: 'next-departure' }, expected: { seconds: 10 * 3600 + 25 * 60 } };
  const rows = [{ chip: '51', headsign: 'US36 & Sheridan', times: ['10:25am'] }];
  assert.equal(gradeJourney(task, nextDepartureFor(rows, '51')).verdict, 'right');
  const wrongRows = [{ chip: '51', headsign: 'US36 & Sheridan', times: ['11:25am'] }];
  assert.equal(gradeJourney(task, nextDepartureFor(wrongRows, '51')).verdict, 'wrong');
});

test('tierFromPhrase: minutes map at the 15/30/60 boundaries, live wording included', () => {
  assert.equal(tierFromPhrase('Every 15 min').tier, '15-min-or-better');
  assert.equal(tierFromPhrase('Every 15 min now').tier, '15-min-or-better');
  assert.equal(tierFromPhrase('Every 16 min').tier, '30-min-or-better', '16 minutes is not 15-or-better');
  assert.equal(tierFromPhrase('Every 30 min').tier, '30-min-or-better');
  assert.equal(tierFromPhrase('Every 45 min').tier, 'hourly');
  assert.equal(tierFromPhrase('Every 90 min').tier, 'infrequent');
  assert.equal(tierFromPhrase('Not running now').tier, 'none');
  assert.equal(tierFromPhrase('Not running now, starts 5:12am').tier, 'none');
  assert.equal(tierFromPhrase('No more trips today').tier, 'none');
  assert.equal(tierFromPhrase('No weekday service').tier, 'none');
});

test('tierFromPhrase leaves unmappable wording raw for the grader, never invents a tier', () => {
  assert.equal(tierFromPhrase('Rush hours only').tier, null);
  assert.equal(tierFromPhrase('A few trips a day').minutes, null);
  assert.equal(tierFromPhrase('').tier, null);
});

test('C4-style composite: map tiers grade right, swapped tiers grade wrong', () => {
  const task = {
    id: 'C4',
    check: { kind: 'composite', parts: [{ kind: 'headway-tier', from: 'tier' }, { kind: 'headway-tier', from: 'middayTier' }] },
    expected: { tier: '15-min-or-better', middayTier: '15-min-or-better' },
  };
  const right = { tier: tierFromPhrase('Every 15 min now').tier, middayTier: tierFromPhrase('Every 15 min').tier };
  assert.equal(gradeJourney(task, right).verdict, 'right');
  const swapped = { tier: tierFromPhrase('Every 45 min now').tier, middayTier: right.middayTier };
  assert.equal(gradeJourney(task, swapped).verdict, 'wrong');
});

test('routeCardLine splits ends from the frequency words', () => {
  assert.deepEqual(routeCardLine('Civic Center – I-25 / Broadway·Every 15 min'), {
    ends: ['Civic Center', 'I-25 / Broadway'], freq: 'Every 15 min', raw: 'Civic Center – I-25 / Broadway·Every 15 min',
  });
  assert.equal(routeCardLine('Union Station – Denver Airport·Every 15 min now').freq, 'Every 15 min now');
  assert.equal(routeCardLine('No separator here').freq, null);
});

test('stationAnswer takes rail lines from chips and ends from departure headsigns', () => {
  const rows = [
    { chip: 'W', headsign: 'Jeffco', times: ['10:07am'] },
    { chip: 'A', headsign: 'Denver Airport', times: ['10:15am'] },
  ];
  const chips = [
    { route: 'A', mode: 'rail' }, { route: 'W', mode: 'rail' }, { route: '15', mode: 'bus' },
  ];
  assert.deepEqual(stationAnswer(rows, chips), { lines: ['A', 'W'], ends: ['Jeffco', 'Denver Airport'] });
});

test('railPathFromRows finds the line to the named destination, not the first train', () => {
  const rows = [
    { chip: 'B', headsign: 'Westminster Station', times: ['10:09am'] },
    { chip: 'A', headsign: 'Union Station', times: ['10:15am'] },
  ];
  assert.deepEqual(railPathFromRows(rows, 'Union Station'), { line: 'A' });
  assert.equal(railPathFromRows(rows, 'Nowhere'), null);
});

test('V1-style rail path grades right for the airport line and wrong for another', () => {
  const task = { id: 'V1', check: { kind: 'rail-path' }, expected: { direct: true, line: 'A' } };
  const rows = [{ chip: 'A', headsign: 'Union Station', times: ['10:12am'] }];
  assert.equal(gradeJourney(task, railPathFromRows(rows, 'Union Station')).verdict, 'right');
  assert.equal(gradeJourney(task, { line: 'B' }).verdict, 'wrong');
});

test('simulated rider time is 10:07 in the feed zone, on a weekday service date in the feed', () => {
  const csv = (header, rows) => [header, ...rows.map((r) => r.join(','))].join('\n') + '\n';
  const feed = buildFeed({
    'agency.txt': csv('agency_id,agency_name,agency_url,agency_timezone', [['A', 'Fixture', 'https://example.invalid', 'America/Denver']]),
    'feed_info.txt': csv('feed_publisher_name,feed_lang,default_lang,feed_start_date,feed_end_date,feed_version', [['F', 'en', 'en', '20260101', '20261231', 'f1']]),
    'calendar.txt': csv('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', [['WD', '1', '1', '1', '1', '1', '0', '0', '20260101', '20261231']]),
    'calendar_dates.txt': csv('agency_id,service_id,date,exception_type', []),
    'routes.txt': csv('route_id,route_short_name,route_long_name,route_type', [['R1', '1', 'One', '3']]),
    'stops.txt': csv('stop_id,stop_code,stop_name,stop_lon,stop_lat,parent_station', [['S1', '', 'Stop One', '-104.99', '39.75', '']]),
    'trips.txt': csv('trip_id,service_id,route_id,trip_headsign,direction_id,shape_id', [['T1', 'WD', 'R1', 'Stop One', '0', 'SH']]),
    'stop_times.txt': csv('trip_id,departure_time,arrival_time,stop_id,stop_sequence,pickup_type', [['T1', '10:15:00', '10:15:00', 'S1', '1', '']]),
    'shapes.txt': csv('shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat', [['SH', '1', '-104.99', '39.75']]),
  });
  // Monday 2026-01-05 10:07 Denver (MST, UTC-7) is 17:07Z — the zone
  // conversion must not return 10:07Z (03:07 Denver).
  const at = zonedInstant(feed, '20260105', 607);
  assert.equal(at.toISOString(), '2026-01-05T17:07:00.000Z');
  assert.equal(localParts(feed, at).seconds, 607 * 60);
  // From Sunday night Denver, the simulated time is the next weekday morning.
  const sim = simulatedAt(feed, new Date('2026-01-05T06:52:00Z')); // Sun 23:52 Denver
  assert.deepEqual([localParts(feed, sim).ymd, localParts(feed, sim).seconds], ['20260105', 607 * 60]);
});

test('parseShareHash reads a share link view and refuses junk', () => {
  assert.deepEqual(parseShareHash('#14/39.75000/-104.99000'), { zoom: 14, centre: [-104.99, 39.75], mode: 'network' });
  assert.deepEqual(parseShareHash('#14/39.75/-104.99?mode=live'), { zoom: 14, centre: [-104.99, 39.75], mode: 'live' });
  assert.equal(parseShareHash('#14/91/-104.99'), null, 'latitude off the world');
  assert.equal(parseShareHash(''), null);
  assert.equal(parseShareHash('#abc'), null);
});

test('R3 url-roundtrip grades the reopened camera, a moved view fails', () => {
  const task = { id: 'R3', check: { kind: 'url-roundtrip' }, expected: { view: { centre: [-104.99, 39.75], zoom: 14 } } };
  assert.equal(gradeJourney(task, { centre: [-104.99001, 39.75001], zoom: 14 }).verdict, 'right');
  assert.equal(gradeJourney(task, { centre: [-104.95, 39.75], zoom: 14 }).verdict, 'wrong', 'a centre kilometres away is not the shared view');
  assert.equal(gradeJourney(task, { centre: [-104.99, 39.75], zoom: 10 }).verdict, 'wrong', 'the whole-district zoom is not the shared view');
  assert.equal(gradeJourney(task, null).verdict, 'unanswered');
});

test('harness plan: start-small tasks get drivers, A1-A3 are not-gradable with reasons', () => {
  for (const id of ['C1', 'C2', 'C4', 'V1', 'V2', 'R3']) {
    assert.ok(planTask({ id }).driver, `${id} needs a driver`);
  }
  for (const id of ['A1', 'A2', 'A3']) {
    const plan = planTask({ id, gradedBy: 'harness', check: { kind: 'harness-a11y' } });
    assert.equal(plan.driver, null, `${id} must not be fake-driven`);
    assert.equal(plan.notGradable, NOT_GRADABLE_REASONS[id] ? true : false, `${id} needs its reason`);
    assert.match(plan.reason, /not-gradable|not driven|VoiceOver|round-trip|device/i);
  }
  // A task kind with no driver yet is not-gradable too, never a silent pass.
  const z9 = planTask({ id: 'Z9', check: { kind: 'headway-tier' } });
  assert.equal(z9.driver, null);
  assert.ok(z9.reason.length > 10);
});

test('Run 3 drivers: P2 P4 R4 V3 V4 planned; every task now has a driver or is not-gradable by kind', () => {
  for (const id of ['P2', 'P4', 'R4', 'V3', 'V4']) {
    assert.ok(planTask({ id }).driver, `${id} needs a driver`);
  }
  for (const id of ['R1', 'R2']) {
    assert.ok(planTask({ id }).driver, `${id} is driven now`);
    assert.equal(NOT_GRADABLE_REASONS[id], undefined, `${id} must not keep a not-gradable reason`);
  }
});

test('P1 now has a driver: the most-frequent-row pick is graded, a wrong route or clock fails', () => {
  assert.ok(planTask({ id: 'P1' }).driver, 'P1 is driven now that the stop card states each route\'s frequency');
  const task = {
    id: 'P1',
    check: { kind: 'composite', parts: [{ kind: 'route-list', from: 'route' }, { kind: 'next-departure', from: 'clock' }] },
    expected: { route: ['15'], clock: { clock: '10:12', seconds: 10 * 3600 + 12 * 60 } },
  };
  assert.equal(gradeJourney(task, { route: ['15'], clock: '10:12' }).verdict, 'right');
  // Planted wrong: a less frequent route read as the busiest.
  assert.equal(gradeJourney(task, { route: ['0'], clock: '10:12' }).verdict, 'wrong');
  // Planted wrong: the right route, a clock an hour out.
  assert.equal(gradeJourney(task, { route: ['15'], clock: '11:12' }).verdict, 'wrong');
  // No frequency stated on any row: unanswered, never a silent pass.
  assert.equal(gradeJourney(task, { route: [], clock: null }).verdict, 'unanswered');
});

test('P1 ranking: the smallest stated headway wins, ties keep the card order', () => {
  const rows = [
    { chip: '0', every: tierFromPhrase('every 30 min'), times: ['10:05am'] },
    { chip: '15', every: tierFromPhrase('every 12 min'), times: ['10:12am', '10:24am'] },
    { chip: '6', every: tierFromPhrase('every 15 min'), times: ['10:01am'] },
  ];
  const ranked = rows.filter((r) => r.every.minutes != null).sort((a, b) => a.every.minutes - b.every.minutes);
  assert.equal(ranked[0].chip, '15');
  assert.equal(ranked[0].times.map(clockToHHMM).find(Boolean), '10:12');
  // A row with no frequency is never ranked (it cannot be called busiest).
  assert.equal([...rows, { chip: '99', every: tierFromPhrase('Rush hours only'), times: [] }]
    .filter((r) => r.every.minutes != null).length, 3);
});

test('P3 now has a driver: yes/no at noon and 9 pm is graded, either wrong answer fails', () => {
  assert.ok(planTask({ id: 'P3' }).driver, 'P3 is driven now that each route\'s week panel states its rate by hours');
  const task = {
    id: 'P3',
    check: { kind: 'composite', parts: [{ kind: 'yes-no', from: 'noon' }, { kind: 'yes-no', from: 'evening' }] },
    expected: { noon: false, evening: false },
  };
  assert.equal(gradeJourney(task, { noon: false, evening: false }).verdict, 'right');
  // Planted wrong: a 30-min route called 15-or-better at noon.
  assert.equal(gradeJourney(task, { noon: true, evening: false }).verdict, 'wrong');
  // Planted wrong: the evening answered from the midday row.
  assert.equal(gradeJourney(task, { noon: false, evening: true }).verdict, 'wrong');
  // Nothing read for a window: unanswered, never a silent pass.
  assert.equal(gradeJourney(task, { noon: null, evening: false }).verdict, 'unanswered');
  assert.equal(gradeJourney({ ...task, expected: { noon: true, evening: false } }, { noon: true, evening: false }).verdict, 'right');
});

test('spanMinutes reads a panel label\'s hours, carrying am/pm across the span', () => {
  assert.deepEqual(spanMinutes('9am to 3pm'), { from: 9 * 60, to: 15 * 60 });
  assert.deepEqual(spanMinutes('6 to 9am'), { from: 6 * 60, to: 9 * 60 }, 'the bare 6 takes the span\'s am');
  assert.deepEqual(spanMinutes('7 to 10pm'), { from: 19 * 60, to: 22 * 60 }, 'the bare 7 takes the span\'s pm');
  assert.deepEqual(spanMinutes('7 to 10pm'), { from: 19 * 60, to: 22 * 60 });
  assert.equal(spanMinutes('all day'), null);
});

test('panelRowWindow names the day and hours a week row covers, and nothing it does not', () => {
  assert.deepEqual(panelRowWindow('Weekdays, 7 to 10pm'), { day: 'weekday', from: 19 * 60, to: 22 * 60 });
  assert.deepEqual(panelRowWindow('Weekdays, 6 to 9am'), { day: 'weekday', from: 6 * 60, to: 9 * 60 });
  assert.deepEqual(panelRowWindow('Sunday, 9am to 3pm'), { day: 'sunday', from: 9 * 60, to: 15 * 60 });
  assert.deepEqual(panelRowWindow('Saturday'), { day: 'saturday', from: null, to: null });
  assert.equal(panelRowWindow('Every 30 min'), null);
});

test('panelHeadwayAt reads the row covering the asked time, never a neighbouring row', () => {
  const rows = [
    { label: 'Weekdays, 6 to 9am', value: 'Every 15 min' },
    { label: 'Weekdays, 9am to 3pm', value: 'Every 30 min' },
    { label: 'Weekdays, 3 to 6pm', value: 'Every 12 min' },
    { label: 'Weekdays, 7 to 10pm', value: 'Every 45 min' },
    { label: 'Sunday, 9am to 3pm', value: 'Every 30 min' },
  ];
  assert.equal(panelHeadwayAt(rows, 12 * 60).minutes, 30, 'noon is in the 9am to 3pm row');
  assert.equal(panelHeadwayAt(rows, 12 * 60).minutes <= 15, false);
  assert.equal(panelHeadwayAt(rows, 16 * 60 + 30).minutes, 12, '4:30pm is in the 3 to 6pm row');
  assert.equal(panelHeadwayAt(rows, 16 * 60 + 30).minutes <= 15, true);
  assert.equal(panelHeadwayAt(rows, 21 * 60).minutes, 45, '9pm is in the 7 to 10pm row');
  // A time no weekday row covers is not covered: the driver then says unanswered, not no.
  const noonOnly = [{ label: 'Weekdays, 9am to 3pm', value: 'Every 30 min' }];
  assert.deepEqual(panelHeadwayAt(noonOnly, 21 * 60), { minutes: null, raw: '', label: null, covered: false, noService: false });
  // "No service" is covered with no number, and flagged so the driver need not call it a rate.
  const none = panelHeadwayAt([{ label: 'Weekdays, 7 to 10pm', value: 'No service' }], 21 * 60);
  assert.equal(none.covered, true);
  assert.equal(none.minutes, null);
  assert.equal(none.noService, true);
});

test('headlineAsRow turns the panel headline into the row it restates', () => {
  assert.deepEqual(headlineAsRow('Every 30 min weekdays, 9am to 3pm'), { label: 'Weekdays, 9am to 3pm', value: 'Every 30 min' });
  assert.equal(headlineAsRow('Every 30 min'), null, 'no hours named, so it covers no window on its own');
  assert.equal(headlineAsRow(''), null);
});

test('R1 now has a driver: the Sunday network read off every route card', () => {
  assert.ok(planTask({ id: 'R1' }).driver, 'R1 is driven now that each route card states its Sunday frequency');
  // The route result is the route, never a stop or station that shares its number.
  const options = [
    { label: 'Denver Airport Station, Rail station, A' },
    { label: 'Route 16, East Colfax Avenue, Every 15 min' },
    { label: 'Stop 16, West Colfax Avenue' },
  ];
  assert.equal(routeOptionIndex(options, '16'), 1);
  // A rail line is found by its "Line" row.
  assert.equal(routeOptionIndex([{ label: 'A Line, Union Station to Denver Airport' }], 'A'), 0);
  // A variant code the map draws under its family name: the one route row is it.
  assert.equal(routeOptionIndex([{ label: 'Route FF, Flatiron Flyer, Every 30 min' }], 'FF1'), 0);
  // Nothing route-shaped: no honest pick.
  assert.equal(routeOptionIndex([{ label: 'Stop 5, Main Street' }], '5'), -1);
});

test('R1 Sunday list: 30 is in, 31 is out, no row is out, a duplicate is one line', () => {
  const readings = [
    { route: '15', minutes: 15 },
    { route: '10', minutes: 30 }, // the boundary is "or better"
    { route: '9', minutes: 31 }, // planted wrong: just over the line
    { route: '100', minutes: null, raw: 'No service' },
    { route: '0', minutes: 30 },
    { route: '15', minutes: 15 }, // read twice, listed once
  ];
  assert.deepEqual(sundayFrequentRoutes(readings), ['0', '10', '15']);
  // Planted wrong: dropping a route or inventing one changes the set.
  assert.notDeepEqual(sundayFrequentRoutes(readings), ['0', '10']);
  assert.notDeepEqual(sundayFrequentRoutes(readings), ['0', '9', '10', '15']);
  // A route whose row was "A few trips" can never be taken for frequent.
  assert.deepEqual(sundayFrequentRoutes([{ route: '3', minutes: null, raw: 'A few trips' }]), []);
  // A family drawn as one line can be several GTFS routes: the best Sunday figure counts.
  assert.deepEqual(sundayFrequentRoutes([{ route: 'FF', minutes: 60 }, { route: 'FF', minutes: 30 }]), ['FF'],
    'the 30-minute variant makes FF a 30-minute line');
});

test('R1 planted-wrong control: a route list missing a line, or with an invented one, grades wrong', () => {
  const task = { id: 'R1', check: { kind: 'route-list' }, expected: { routes: ['0', '10', '15'] } };
  assert.equal(gradeJourney(task, ['15', '0', '10']).verdict, 'right', 'order does not matter');
  assert.equal(gradeJourney(task, ['0', '10']).verdict, 'wrong', 'a dropped line is wrong');
  assert.equal(gradeJourney(task, ['0', '10', '15', '9']).verdict, 'wrong', 'an invented line is wrong');
  assert.equal(gradeJourney(task, []).verdict, 'unanswered', 'an empty answer is never right');
});

test('R2 now has a driver: a route at 16 min is not 15-or-better, and a missing or invented line fails', () => {
  assert.ok(planTask({ id: 'R2' }).driver, 'R2 is driven now that a downtown view lists its lines and each route card states its midday figure');
  // The extractor takes the weekday midday figure from the headline, never a weekend or rush row.
  assert.deepEqual(middayHeadwayFromHeadline('Every 15 min weekdays, 9am to 3pm'), { minutes: 15, raw: 'Every 15 min weekdays, 9am to 3pm' });
  assert.deepEqual(middayHeadwayFromHeadline('Every 16 min weekdays, 9am to 3pm'), { minutes: 16, raw: 'Every 16 min weekdays, 9am to 3pm' });
  assert.deepEqual(middayHeadwayFromHeadline('Rush hours only'), { minutes: null, raw: 'Rush hours only' });
  assert.deepEqual(middayHeadwayFromHeadline('No weekday service'), { minutes: null, raw: 'No weekday service' });
  // A 16-minute route is never listed as 15-or-better; a family chip keeps its best figure.
  assert.deepEqual(frequentRoutes([{ route: 'A', minutes: 15 }, { route: '16', minutes: 16 }, { route: 'FF', minutes: 30 }, { route: 'FF', minutes: 10 }]), ['A', 'FF']);
  assert.deepEqual(frequentRoutes([{ route: 'A', minutes: null }]), []);
  // Grading: the exact set is right; a dropped line or an extra line is wrong, never a silent pass.
  const task = { id: 'R2', check: { kind: 'route-list' }, expected: { routes: ['A', 'C', '15'] } };
  assert.equal(gradeJourney(task, ['15', 'A', 'C']).verdict, 'right');
  assert.equal(gradeJourney(task, ['A', 'C']).verdict, 'wrong');
  assert.equal(gradeJourney(task, ['A', 'C', '15', '16']).verdict, 'wrong');
  assert.equal(gradeJourney(task, []).verdict, 'unanswered');
});

test('sundayHeadwayFromRows reads the panel Sunday row, never Saturday or the headline', () => {
  const rows = [
    { label: 'Weekdays, 6 to 9am', value: 'Every 15 min' },
    { label: 'Saturday, 9am to 3pm', value: 'Every 60 min' },
    { label: 'Sunday, 9am to 3pm', value: 'Every 30 min' },
  ];
  assert.deepEqual(sundayHeadwayFromRows(rows), { minutes: 30, raw: 'Every 30 min' });
  assert.deepEqual(sundayHeadwayFromRows([{ label: 'Sunday', value: 'No service' }]), { minutes: null, raw: 'No service' });
  assert.deepEqual(sundayHeadwayFromRows([{ label: 'Sunday', value: 'A few trips' }]), { minutes: null, raw: 'A few trips' });
  assert.deepEqual(sundayHeadwayFromRows([]), { minutes: null, raw: '' });
});

test('busRoutesFromCard takes bus chips only, deduped, never rail lines', () => {
  const chips = [
    { route: 'A', mode: 'rail' }, { route: '15', mode: 'bus' },
    { route: '15', mode: 'bus' }, { route: '0', mode: 'bus' }, { route: 'W', mode: 'rail' },
  ];
  assert.deepEqual(busRoutesFromCard(chips), ['15', '0']);
  assert.deepEqual(busRoutesFromCard([]), []);
});

test('spacesFromSearchText reads the parking-spaces figure a rider sees in search', () => {
  assert.equal(spacesFromSearchText('Park-n-Ride · 1,234 parking spaces'), 1234);
  assert.equal(spacesFromSearchText('Park-n-Ride · 742 parking spaces'), 742);
  assert.equal(spacesFromSearchText('Transit center'), null);
  assert.equal(spacesFromSearchText(''), null);
});

test('lastTripFromCard reads the card line; a planted wrong clock fails the key', () => {
  const right = lastTripFromCard('Last trip tonight: 9 to Downtown, 12:10am (after midnight)');
  assert.equal(right.clock, '00:10');
  assert.equal(right.afterMidnight, true);
  assert.equal(right.none, false);
  const task = { id: 'C3', check: { kind: 'last-departure' }, expected: { seconds: 24 * 3600 + 10 * 60 } };
  assert.equal(gradeJourney(task, { clock: right.clock }).verdict, 'right');
  // Planted wrong: a clock an hour out, and a midnight time taken as noon, both fail.
  assert.equal(gradeJourney(task, { clock: '01:10' }).verdict, 'wrong');
  assert.equal(gradeJourney(task, { clock: '12:10' }).verdict, 'wrong');
  // No line, or "none left", is no answer at all: unanswered, never a pass.
  assert.deepEqual(lastTripFromCard('Next departures, scheduled'), { clock: null, afterMidnight: false, none: false, raw: '' });
  assert.equal(lastTripFromCard('Last trip tonight: none left today.').none, true);
  assert.equal(lastTripFromCard('').clock, null);
});

test('P4-style composite: ends by terminal identity plus Sunday minutes; either part wrong fails', () => {
  const task = {
    id: 'P4',
    check: { kind: 'composite', parts: [{ kind: 'line-ends', from: 'ends' }, { kind: 'headway-minutes', from: 'sundayHeadwayMinutes' }] },
    expected: {
      terminals: [
        { id: 'S1', name: 'Union Station', names: ['Union Station'] },
        { id: 'S2', name: 'Nine Mile Station', names: ['Nine Mile Station', 'Nine Mile'] },
      ],
      sundayHeadwayMinutes: 30,
    },
  };
  assert.equal(gradeJourney(task, { ends: ['Union Station', 'Nine Mile'], sundayHeadwayMinutes: 30 }).verdict, 'right');
  assert.equal(gradeJourney(task, { ends: ['Union Station', 'Nine Mile'], sundayHeadwayMinutes: 60 }).verdict, 'wrong');
  assert.equal(gradeJourney(task, { ends: ['Union Station', 'Downtown'], sundayHeadwayMinutes: 30 }).verdict, 'wrong');
});

test('R4 station-served and P2 no-direct-train answers grade both ways', () => {
  const served = { id: 'R4', check: { kind: 'station-served' }, expected: { served: true } };
  assert.equal(gradeJourney(served, { served: true }).verdict, 'right');
  assert.equal(gradeJourney(served, { served: false }).verdict, 'wrong');
  const noDirect = { id: 'P2', check: { kind: 'rail-path' }, expected: { direct: false, line: null } };
  assert.equal(gradeJourney(noDirect, { direct: false }).verdict, 'right');
  assert.equal(gradeJourney(noDirect, { line: 'A' }).verdict, 'wrong');
});

test('V4 facilities answer grades name and spaces from the search result', () => {
  const task = { id: 'V4', check: { kind: 'facilities' }, expected: { name: 'Example Park-n-Ride', spaces: 742 } };
  assert.equal(gradeJourney(task, { name: 'Example Park-n-Ride', spaces: spacesFromSearchText('Park-n-Ride · 742 parking spaces') }).verdict, 'right');
  assert.equal(gradeJourney(task, { name: 'Example Park-n-Ride', spaces: 700 }).verdict, 'wrong');
});
