// Rider-journey harness extractor tests (#333 step 3). Pure functions only:
// the card-row fixtures are transcribed from the real map's cards at
// 390x844 (qa/departures.mjs reads the same rows). Wrong transcriptions
// must fail: a clock an hour out, a tier boundary crossed, the wrong
// route's row picked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clockToHHMM, tierFromPhrase, routeCardLine, nextDepartureFor, stationAnswer, railPathFromRows, parseShareHash, sundayHeadwayFromRows, busRoutesFromCard, spacesFromSearchText, lastTripFromCard, middayHeadwayFromHeadline, frequentRoutes } from '../qa/journeys/extract.mjs';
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
  const p3 = planTask({ id: 'P3', check: { kind: 'headway-tier' } });
  assert.equal(p3.driver, null);
  assert.ok(p3.reason.length > 10);
});

test('Run 3 drivers: P2 P4 R4 V3 V4 planned; P1 P3 R1 stay not-gradable with task-specific reasons', () => {
  for (const id of ['P2', 'P4', 'R4', 'V3', 'V4']) {
    assert.ok(planTask({ id }).driver, `${id} needs a driver`);
  }
  for (const id of ['P1', 'P3', 'R1']) {
    const plan = planTask({ id });
    assert.equal(plan.driver, null, `${id} must not be fake-driven`);
    assert.equal(plan.reason, NOT_GRADABLE_REASONS[id], `${id} needs its own reason, not the generic one`);
    assert.match(plan.reason, /not-gradable/);
  }
});

test('R2 now has a driver: a route at 16 min is not 15-or-better, and a missing or invented line fails', () => {
  assert.ok(planTask({ id: 'R2' }).driver, 'R2 is driven now that the station card lists its lines and each route card states its midday figure');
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
