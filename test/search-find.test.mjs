// Search's matching and ordering (public/js/search/find.js; DESIGN.md, "Search"), on a small
// made-up network shaped like RTD's built data. And that search stays apart from the sheets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { buildIndex, find, shortList, describe, result, metres, placeKind, wordsOf, SHOWN } from '../public/js/search/find.js';

const point = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });
const directory = {
  routes: [
    { route: 'A', name: 'Union Station to Denver Airport Station', mode: 'rail', tier: 'frequent', color: '#57C1E9', wk: 15, bbox: [-105, 39.75, -104.67, 39.85], goes: [{ name: 'Union Station' }, { name: 'Denver Airport' }] },
    { route: 'E', name: 'Union Station to RidgeGate Parkway Station', mode: 'rail', tier: 'frequent', color: '#552683', wk: 15, goes: [{ name: 'Union Station' }, { name: 'RidgeGate' }] },
    { route: '15', name: 'East Colfax', mode: 'bus', tier: 'frequent', wk: 15, goes: [{ name: 'Union Station' }, { name: 'Aurora' }] },
    { route: '15L', name: 'East Colfax Limited', mode: 'bus', tier: 'frequent', wk: 10, goes: [{ name: 'Union Station' }, { name: 'Aurora Metro Center Station' }] },
    { route: '153', name: 'Chambers Road', mode: 'bus', tier: 'every30', wk: 30, goes: [] },
    { route: 'Bound', code: 'BOND', name: '30th Street', mode: 'bus', tier: 'frequent', wk: 15, goes: [] },
    { route: '1', name: 'West 1st Avenue', mode: 'bus', tier: 'every30', wk: 30, goes: [] },
    { route: 'AB', name: 'Boulder / Denver Airport', mode: 'bus', tier: 'hourly', wk: 60, goes: [{ name: 'Downtown Boulder Station' }, { name: 'Denver Airport' }] },
    { route: 'RX', name: 'Brighton Express', mode: 'bus', tier: 'peak', wk: null, goes: [] },
    // A family RTD draws as one line: the timetable codes riders meet (228A, FF1) are its aliases.
    { route: '228', name: 'Lafayette / Louisville / Broomfield', mode: 'bus', tier: 'every30', wk: 30, aliases: ['228A', '228F'], goes: [] },
    { route: 'FF', name: 'Flatiron Flyer', mode: 'bus', tier: 'frequent', wk: 15, aliases: ['FF1', 'FF2'], goes: [] },
  ],
  stations: [
    { id: 89, name: 'Union Station', label: 'Union Station', at: [-105.0007, 39.7536], served: true, lines: 'A E', buses: '15 15L', parking: 0 },
    { id: 7, name: 'Peoria Station', label: 'Peoria', at: [-104.8468, 39.7702], served: true, lines: 'A', buses: '153', parking: 550 },
    { id: 69, name: '16th Street / California Station', label: '16th Street / California', at: [-104.9923, 39.745], served: false, lines: '', buses: '15', parking: 0 },
  ],
};
const facilities = { features: [
  point([-104.8469, 39.7703], { id: 7, name: 'Peoria Station', class: 'LRT', spaces: 550 }), // the station's own
  point([-105.1, 39.6], { id: 23, name: 'Ken Caryl / C-470', class: 'PNR', spaces: 268 }),
  point([-104.95, 39.72], { id: 40, name: 'Cherry Creek', class: 'TS', spaces: 0 }),
] };
const stops = { features: [
  point([-104.98, 39.74], { id: '12345', name: 'Colfax Ave & Pearl St', routes: '15, 15L', lines: '15 15L', heading: 'Eastbound' }),
  point([-104.981, 39.7401], { id: '12346', name: 'Colfax Ave & Pearl St', routes: '15', lines: '15', heading: 'Westbound' }),
  point([-105.1002, 39.6001], { id: '20001', name: 'Ken Caryl PnR Gate A', routes: '1', lines: '1', heading: 'Northbound' }),
  point([-105.0007, 39.7536], { id: '30001', name: 'Union Station Track 1', routes: 'A', lines: 'A', heading: 'Eastbound', platform: 1 }),
] };
const index = buildIndex({ directory, facilities, stops });
const top = (q) => shortList(find(index, q));
const names = (q) => top(q).flatMap(([, list]) => list.map((x) => describe(x).main));
// The landmarks RTD's search layer names, drawn from the base map (#965).
const landmarks = { features: [
  point([-104.98, 39.7402], { name: 'Coors Field', address: 'Blake St @ 20th St' }),
  point([-104.99, 39.737], { name: 'Denver Art Museum', address: '100 W 14th Ave' }),
  point([-105.0, 39.75], { name: 'Downtown Aquarium', address: '700 Water St' }),
] };
const withLandmarks = buildIndex({ directory, facilities, stops, landmarks });
const topPlace = (q) => shortList(find(withLandmarks, q));
// The downtown area search derives from the basemap's own district names (#1007): the
// shared word of "Upper Downtown" and "Lower Downtown", named with the city around it.
const downtown = { features: [
  point([-104.996, 39.749], { name: 'Downtown Denver', city: 'Denver', area: true, aliases: ['Downtown', 'Upper Downtown', 'Lower Downtown'] }),
] };
const withDowntown = buildIndex({ directory, facilities, stops, landmarks, areas: downtown });
const topDowntown = (q) => shortList(find(withDowntown, q));

test('an exact route number comes first, before routes that only start with it', () => {
  const [[group, list]] = top('15');
  assert.equal(group, 'routes');
  assert.deepEqual(list.map((x) => x.e.r.route), ['15', '15L', '153']);
});

test('a letter finds the rail line, and "a line" does too', () => {
  assert.equal(top('a')[0][1][0].e.r.route, 'A');
  assert.equal(top('A line')[0][1][0].e.r.route, 'A');
  assert.equal(describe(top('a')[0][1][0]).main, 'A Line');
});

test('trains come before buses on a tie', () => {
  // "union" is in the name of both rail lines and in no bus route's own name.
  const routes = find(index, 'union').routes.map((x) => x.e.r.route);
  assert.deepEqual(routes.slice(0, 2), ['A', 'E']);
});

test('a route is found by name, and by RTD\'s map code for it', () => {
  assert.deepEqual(top('colfax')[0][1].map((x) => x.e.r.route), ['15', '15L']); // the shorter name first
  assert.equal(top('bond')[0][1][0].e.r.route, 'Bound');
});

// #696: a rider holding a timetable printed with a variant code (228A, FF1) must find the
// grouped route RTD draws it as, first -- not "Nothing matches".
test('a published variant code finds its grouped route first (#696)', () => {
  for (const [q, route] of [['228A', '228'], ['228f', '228'], ['FF1', 'FF'], ['ff2', 'FF'], ['228A Lafayette', '228']]) {
    const groups = top(q);
    assert.equal(groups[0][0], 'routes', `${q}: routes lead`);
    assert.equal(groups[0][1][0].e.r.route, route, `${q}: the ${route} route leads`);
    assert.equal(find(index, q).routes[0].exact, true, `${q}: an exact code, not a fuzzy match`);
  }
  // A code RTD does not publish finds no route.
  assert.equal(find(index, 'FF9').routes.length, 0);
});

test('a row found by its variant code says so, and hands that code to the map (#696)', () => {
  assert.deepEqual(describe(find(index, '228A').routes[0]), {
    main: 'Lafayette / Louisville / Broomfield',
    sub: '228A · Every 30 min',
    label: 'Route 228, Lafayette / Louisville / Broomfield, 228A, Every 30 min',
    mark: { kind: 'bus', text: '228', color: null },
  });
  // The grouped code itself says nothing extra.
  assert.equal(describe(find(index, '228').routes[0]).sub, 'Every 30 min');
  const hit = result(find(index, 'FF1').routes[0], index);
  assert.deepEqual([hit.kind, hit.route, hit.via], ['route', 'FF', 'FF1']);
});

test('a station\'s whole name leads: the station, then the lines that go there', () => {
  const groups = top('Union Station');
  assert.equal(groups[0][0], 'stations');
  assert.equal(groups[1][0], 'routes');
});

test('a route found only by where it ends goes after the groups that match by name', () => {
  const groups = top('aurora').map(([g]) => g);
  assert.deepEqual(groups, ['routes']);
  const boulder = find(index, 'boulder').routes;
  assert.ok(boulder.find((x) => x.e.r.route === 'AB').score < 3, 'AB is named for Boulder');
});

test('a bus stop is found by name and by its number; a platform is left to its station', () => {
  assert.deepEqual(find(index, 'pearl').stops.map((x) => x.e.id), ['12345', '12346']);
  assert.equal(top('12345')[0][0], 'stops');
  assert.equal(find(index, '12345').stops[0].exact, true);
  assert.deepEqual(find(index, '123').stops.map((x) => x.e.id), ['12345', '12346']);
  assert.equal(find(index, 'track').stops.length, 0);
  // Two digits are a route number, not the start of a stop's.
  assert.equal(find(index, '12').stops.length, 0);
});

test('a Park-n-Ride at a station is the station; the others are found by name', () => {
  assert.deepEqual(index.places.map((x) => x.p.name), ['Ken Caryl / C-470', 'Cherry Creek']);
  assert.deepEqual(names('ken caryl'), ['Ken Caryl / C-470', 'Ken Caryl PnR Gate A']);
  assert.equal(placeKind({ class: 'PNR', spaces: 268 }), 'Park-n-Ride');
  assert.equal(placeKind({ class: 'TS', spaces: 0 }), 'Transit center');
});

// #965: a newcomer types where they want to go. The landmark layer the base map already draws
// is searchable as a place, without a hardcoded list of names.
test('a landmark is a place, found by its own name (#965)', () => {
  assert.deepEqual(topPlace('coors field')[0][1][0].e.p.name, 'Coors Field');
  assert.deepEqual(topPlace('denver art museum')[0][1][0].e.p.name, 'Denver Art Museum');
  // A misspelling still finds it, as it does a station.
  assert.equal(topPlace('coor field')[0][1][0].e.p.name, 'Coors Field');
  assert.deepEqual(describe(find(withLandmarks, 'coors field').places[0]), {
    main: 'Coors Field', sub: 'Landmark · Blake St @ 20th St', label: 'Coors Field, Landmark, Blake St @ 20th St',
    mark: { kind: 'place', text: '★' },
  });
});

test('choosing a landmark moves there and names the nearest station and routes (#965)', () => {
  const hit = result(find(withLandmarks, 'coors field').places[0], withLandmarks);
  assert.equal(hit.kind, 'place');
  assert.deepEqual(hit.at, [-104.98, 39.7402]);
  assert.equal(hit.note, 'Landmark · Blake St @ 20th St');
  assert.match(hit.lead, /^Nearest station 16th Street \/ California, \d/);
  const routes = hit.routes.map((x) => x.route);
  assert.ok(routes.includes('15') && routes.includes('15L'), `routes at the station and the stop (${routes})`);
});

// The match alone places a group in its tier: a place whose name starts with the typing leads a
// station that only has the word later. (With the downtown area in the index, #1007 below, the
// area leads the aquarium.)
test('a place matched from its first word leads a station matched later (#965)', () => {
  const dt = buildIndex({
    directory: { ...directory, stations: [...directory.stations, { id: 99, name: 'Littleton / Downtown Station', label: 'Littleton / Downtown', at: [-105.015, 39.611], served: true, lines: 'C', buses: '' }] },
    landmarks,
  });
  assert.equal(shortList(find(dt, 'downtown'))[0][1][0].e.p.name, 'Downtown Aquarium');
});

// #1007: "Downtown" means Denver's city centre to a rider, not the aquarium. The area comes
// first from its own alias; the aquarium, which also starts with the word, stays below it.
test('searching Downtown finds downtown Denver first, the aquarium still below it (#1007)', () => {
  for (const q of ['Downtown', 'downtown Denver']) {
    const groups = topDowntown(q);
    assert.equal(groups[0][0], 'places', `${q}: places lead`);
    assert.equal(describe(groups[0][1][0]).main, 'Downtown Denver', `${q}: the downtown area leads`);
  }
  const names = topDowntown('Downtown').flatMap(([, list]) => list.map((x) => describe(x).main));
  const area = names.indexOf('Downtown Denver');
  const aquarium = names.indexOf('Downtown Aquarium');
  assert.equal(area, 0, `the area is the first row (${names.join(', ')})`);
  assert.ok(aquarium > area, `the aquarium is still found lower (${names.join(', ')})`);
  assert.deepEqual(describe(find(withDowntown, 'downtown').places[0]), {
    main: 'Downtown Denver', sub: 'Area · Denver', label: 'Downtown Denver, Area, Denver',
    mark: { kind: 'place', text: '◆' },
  });
});

// #1167: a route's number is not a word of its name. Typing a route's name ("Broadway") must
// find the route by that name at the same strength as a place whose name starts with it, so the
// route leads rather than sitting behind Broadway Marketplace and Broadway & Dartmouth.
test('a route typed by its name leads places of the same name (#1167)', () => {
  const named = buildIndex({
    directory: { routes: [{ route: '0', name: 'Broadway', mode: 'bus', tier: 'frequent', wk: 15, goes: [] }], stations: [] },
    facilities: { features: [] },
    stops: { features: [] },
    landmarks: { features: [
      point([-104.98, 39.74], { name: 'Broadway Marketplace', address: '1 Broadway' }),
      point([-104.99, 39.73], { name: 'Broadway & Dartmouth', address: '2 Broadway' }),
    ] },
  });
  const groups = shortList(find(named, 'Broadway'));
  assert.equal(groups[0][0], 'routes', 'the route named Broadway leads');
  assert.equal(describe(groups[0][1][0]).main, 'Broadway');
  assert.deepEqual(groups.map(([g]) => g), ['routes', 'places'], 'the places are still found below it');
});

test('the list is never longer than eight, and every group that matched keeps a row', () => {
  const many = { ...directory, routes: Array.from({ length: 12 }, (_, i) => ({ route: `9${i}`, name: 'Station Loop', mode: 'bus', tier: 'hourly', wk: 60 })) };
  const big = buildIndex({ directory: { ...many, stations: Array.from({ length: 9 }, (_, i) => ({ id: i, name: `Station ${i}`, label: `Station ${i}`, at: [0, i], served: true, lines: '' })) },
    facilities: { features: Array.from({ length: 5 }, (_, i) => point([50, i], { id: i, name: `Station Lot ${i}`, class: 'PNR', spaces: 10 })) },
    stops: { features: Array.from({ length: 9 }, (_, i) => point([60, i], { id: `5000${i}`, name: 'Station Rd', lines: '90', heading: 'Northbound' })) } });
  const groups = shortList(find(big, 'station'));
  assert.equal(groups.reduce((n, [, list]) => n + list.length, 0), SHOWN);
  assert.deepEqual(groups.map(([g]) => g).sort(), ['places', 'routes', 'stations', 'stops']);
});

test('nothing typed, or nothing found, is an empty list', () => {
  assert.deepEqual(top(''), []);
  assert.deepEqual(top('   '), []);
  assert.deepEqual(top('zzzz'), []);
});

test('accents and case do not matter', () => {
  assert.equal(top('COLFAX')[0][1][0].e.r.route, '15');
  assert.equal(top('Cólfax')[0][1][0].e.r.route, '15');
});

test('what a row says: the kind, the number, how often', () => {
  assert.deepEqual(describe(find(index, '15L').routes[0]), { main: 'East Colfax Limited', sub: 'Every 10 min', label: 'Route 15L, East Colfax Limited, Every 10 min', mark: { kind: 'bus', text: '15L', color: null } });
  assert.equal(describe(find(index, 'rx').routes[0]).sub, 'Rush hours only');
  assert.equal(describe(find(index, 'a').routes[0]).sub, 'Union Station to Denver Airport · Every 15 min');
  assert.equal(describe(find(index, 'peoria').stations[0]).sub, 'Rail station · A');
  assert.equal(describe(find(index, 'california').stations[0]).sub, 'Rail station · No trains this week');
  assert.equal(describe(find(index, 'ken').places[0]).sub, 'Park-n-Ride · 268 parking spaces');
  assert.equal(describe(find(index, 'pearl').stops[0]).label, 'Colfax Ave & Pearl St, Stop 12345, Eastbound');
});

test('what choosing hands to the map: where it is and what its card says', () => {
  const route = result(find(index, 'a').routes[0], index);
  assert.deepEqual([route.kind, route.mode, route.route, route.bbox], ['route', 'rail', 'A', [-105, 39.75, -104.67, 39.85]]);
  const station = result(find(index, 'peoria').stations[0], index);
  assert.deepEqual(station.at, [-104.8468, 39.7702]);
  assert.equal(station.note, 'Rail station · 550 parking spaces');
  assert.deepEqual(station.routes, [{ mode: 'rail', route: 'A', color: '#57C1E9' }, { mode: 'bus', route: '153' }]);
  const stop = result(find(index, '12345').stops[0], index);
  assert.deepEqual([stop.note, stop.at], ['Bus stop 12345 · Eastbound', [-104.98, 39.74]]);
  assert.deepEqual(stop.routes, [{ mode: 'bus', route: '15' }, { mode: 'bus', route: '15L' }]);
  // A Park-n-Ride's routes are those at stops within a five-minute walk.
  const place = result(find(index, 'ken').places[0], index);
  assert.deepEqual(place.routes, [{ mode: 'bus', route: '1' }]);
  assert.equal(place.lead, 'Routes at stops within a five-minute walk');
  assert.equal(result(find(index, 'cherry').places[0], index).lead, '');
});

test('the index works while its files are still loading', () => {
  assert.deepEqual(shortList(find(buildIndex(), 'union')), []);
  const early = buildIndex({ directory });
  assert.equal(shortList(find(early, 'union station'))[0][0], 'stations');
});

test('metres between two points', () => {
  assert.ok(Math.abs(metres([-105, 39.75], [-105, 39.759]) - 1000) < 5);
});

// #445: misspellings and phone shorthand still find their place, ranked below the exact spelling.
test('misspellings and shorthand find their place (#445)', () => {
  assert.equal(top('Unon Station')[0][0], 'stations');
  assert.equal(top('union stn')[0][1][0].e.s.label, 'Union Station');
  assert.deepEqual(top('colfx')[0][1].map((x) => x.e.r.route), ['15', '15L']);
  assert.ok(top('lightrail')[0][1].every((x) => x.e.r.mode === 'rail'));
  // A word far from every name still finds nothing.
  assert.deepEqual(shortList(find(index, 'zzzzqq')), []);
});

// #1209: a swapped pair of letters ("Unino" for "Union") is one slip, not two, so it is
// forgiven like a missing or wrong letter in a word of four or more.
test('two letters typed the other way round are one slip (#1209)', () => {
  assert.equal(top('Unino Station')[0][0], 'stations');
  assert.equal(top('Unino Station')[0][1][0].e.s.label, 'Union Station');
  assert.equal(top('Poeria')[0][0], 'stations');
  assert.equal(top('Poeria')[0][1][0].e.s.label, 'Peoria');
});

// #1163: the data prints an abbreviation as often as the rider types it ("Nat'l Western Ctr",
// "Aurora Metro Center Stn Gate F"): a typed word matches a name word as itself or as what
// either stands for, in both directions, so the name finds itself and its long form too.
test('a name that uses an abbreviation is found as typed and spelled out (#1163)', () => {
  const abbr = buildIndex({
    directory: { routes: [], stations: [{ id: 1, name: "Nat'l Western Ctr Station", label: "Nat'l Western Ctr", at: [-105, 39.75], served: true, lines: 'A', buses: '' }] },
    stops: { features: [point([-105.001, 39.7501], { id: '30001', name: 'Aurora Metro Center Stn Gate F', lines: '15', heading: 'Eastbound' })] },
  });
  assert.equal(find(abbr, "Nat'l Western Ctr").stations[0]?.e.s.label, "Nat'l Western Ctr");
  assert.equal(find(abbr, 'Aurora Metro Center Stn Gate F').stops[0]?.e.id, '30001');
  assert.equal(find(abbr, 'Aurora Metro Center Station Gate F').stops[0]?.e.id, '30001');
});

// #1163: RTD writes the corner in a station's name with a slash ("Commerce City / 72nd Ave")
// while its stops write the same corner with "&": either form typed finds the station.
test('a station named with a slash is found at the corner typed with "&" (#1163)', () => {
  const cornerStation = buildIndex({
    directory: { routes: [], stations: [{ id: 2, name: 'Commerce City / 72nd Ave Station', label: 'Commerce City / 72nd Ave', at: [-104.94, 39.82], served: true, lines: 'N', buses: '' }] },
    stops: { features: [point([-104.9401, 39.8201], { id: '40001', name: 'Commerce City & 72nd Station Gate A', lines: 'N', heading: '' })] },
  });
  for (const q of ['Commerce City & 72nd', 'Commerce City / 72nd', 'Commerce City and 72nd']) {
    assert.equal(find(cornerStation, q).stations[0]?.e.s.label, 'Commerce City / 72nd Ave', q);
  }
});

// #549: a station typed by part of its name must not sit after the lines and buses that match
// the typing worse. Prefix (word-start) matches lead, then substring ones; a route matched by
// its number still leads everything.
test('a station typed by part of its name leads the routes that match it worse (#549)', () => {
  for (const q of ['union', 'unio']) {
    const groups = top(q);
    assert.equal(groups[0][0], 'stations', `${q}: stations lead`);
    assert.equal(groups[0][1][0].e.s.label, 'Union Station');
  }
  // Inside a word ("nion" in "Union") is the tier below a word-start match, but a station
  // matched that way still beats a route matched no better.
  assert.equal(top('nion')[0][0], 'stations');
  assert.equal(top('nion')[0][1][0].e.s.label, 'Union Station');
});

// #966: an intersection typed with "and" (or "&") finds the corner where both streets meet,
// in either order, with St/Ave/Blvd optional -- and never a stop on a different street.
const cornerStops = { features: [
  point([-104.99, 39.74], { id: '1', name: '17th Ave & Broadway', lines: '15', heading: 'Eastbound' }),
  point([-105.27, 40.00], { id: '2', name: '16th and Broadway', lines: 'HOP', heading: '' }),
  point([-104.98, 39.74], { id: '3', name: 'W 13th Ave & Broadway', lines: '15', heading: 'Eastbound' }),
  point([-104.97, 39.74], { id: '4', name: 'Broadway & W 13th Ave', lines: '15', heading: 'Westbound' }),
  point([-104.9, 39.7], { id: '5', name: 'Colorado Blvd & 17th Ave', lines: '15', heading: 'Northbound' }),
  point([-104.98, 39.73], { id: '6', name: 'S Broadway & W Alameda Ave', lines: '15', heading: 'Southbound' }),
  point([-104.97, 39.73], { id: '7', name: 'W Alameda Ave & S Broadway', lines: '15', heading: 'Northbound' }),
  point([-104.98, 39.7405], { id: '8', name: 'Colfax & Broadway Civic Center Station', lines: '15', heading: '' }),
  point([-104.96, 39.74], { id: '9', name: '16th Street & Court Pl', lines: '15', heading: '' }),
] };
const corner = buildIndex({ directory: { routes: [], stations: [] }, facilities: { features: [] }, stops: cornerStops });
const cornerNames = (q) => shortList(find(corner, q)).flatMap(([, list]) => list.map((x) => describe(x).main));

test('an intersection finds the corner where both streets meet (#966)', () => {
  for (const [q, streets] of [
    ['17th and Broadway', ['17th', 'broadway']],
    ['13th and Broadway', ['13th', 'broadway']],
    ['Colorado and 17th', ['colorado', '17th']],
    ['Broadway and Alameda', ['broadway', 'alameda']],
    ['Colfax and Broadway', ['colfax', 'broadway']],
    ['Broadway & 17th', ['17th', 'broadway']], // either order
    ['17th Ave and Broadway Blvd', ['17th', 'broadway']], // St/Ave/Blvd optional
    ['Court and 16th', ['court', '16th']], // a street whose name is also a kind ("Court Pl")
  ]) {
    const first = (cornerNames(q)[0] ?? '').toLowerCase();
    for (const street of streets) assert.ok(first.includes(street), `${q}: ${first} names ${street}`);
  }
  // A number matches only itself: 17th is never 16th.
  assert.ok(!cornerNames('17th and Broadway').some((n) => /16th/i.test(n)), '17th is not 16th');
  // No stop at the corner: nothing on another street is presented as the match.
  assert.deepEqual(cornerNames('Broadway and Yarrow'), []);
});

test('no stop at the corner: the nearest stops are offered, and said to be nearest (#966)', () => {
  const near = buildIndex({ directory: { routes: [], stations: [] }, facilities: { features: [] }, stops: { features: [
    point([-105.0000, 39.7400], { id: '11', name: 'Broadway & 20th Ave', lines: '15', heading: 'Northbound' }),
    point([-105.0006, 39.7404], { id: '12', name: '20th Ave & Yarrow St', lines: '15', heading: 'Eastbound' }),
    point([-104.0000, 39.0000], { id: '13', name: 'Broadway & 100th Ave', lines: '15', heading: '' }),
  ] } });
  const list = shortList(find(near, 'Broadway and Yarrow')).flatMap(([, items]) => items);
  assert.ok(list.length > 0, 'the nearest stops are offered');
  for (const item of list) assert.match(describe(item).sub, /^Nearest to broadway and yarrow\b/, `${describe(item).main} is said to be nearest`);
  assert.ok(!list.some((item) => describe(item).main === 'Broadway & 100th Ave'), 'a stop far away is not offered');
});

const HAVE_REAL = ['directory.json', 'facilities.geojson', 'stops.geojson', 'routes.geojson']
  .every((f) => existsSync(new URL(`../public/data/${f}`, import.meta.url)));
const realSkip = HAVE_REAL ? false : 'public/data is not built here';
const readReal = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), 'utf8'));

test('real stations typed by part of their name lead the lines and buses (#549)', { skip: realSkip }, () => {
  const directory = readReal('directory.json');
  const real = buildIndex({ directory, facilities: readReal('facilities.geojson'), stops: readReal('stops.geojson') });
  const quality = (x) => x.quality ?? x.score;
  // Derive the examples from the built data: a station whose label word, cut short, still
  // finds that station first among stations, while a route also matches the typing -- but
  // no better (its match is no stronger, and not a weak ends-only match).
  const examples = [];
  for (const s of directory.stations) {
    for (const w of wordsOf(s.label)) {
      if (!/^[a-z]+$/.test(w) || w.length < 5) continue;
      const q = w.slice(0, Math.max(4, w.length - 2));
      const found = find(real, q);
      if (!found.stations.length || found.stations[0].e.s !== s) continue;
      if (!found.routes.length || found.routes[0].exact) continue;
      if (quality(found.stations[0]) > quality(found.routes[0]) || quality(found.routes[0]) >= 3) continue;
      examples.push([q, s.label]);
      break;
    }
    if (examples.length === 3) break;
  }
  assert.equal(examples.length, 3, 'three real stations typed by part of their name');
  for (const [q, label] of examples) {
    const groups = shortList(find(real, q));
    assert.equal(groups[0][0], 'stations', `${q}: stations lead for ${label}`);
    assert.equal(groups[0][1][0].e.s.label, label);
  }
});

// #696 on the real build: every variant code the built routes publish
// (routes.geojson, `gtfs`: "FF1 FF2 ..." for the FF line) finds its grouped route first.
test('every published variant code on the real build finds its route first (#696)', { skip: realSkip }, () => {
  const directory = readReal('directory.json');
  const real = buildIndex({ directory, facilities: readReal('facilities.geojson'), stops: readReal('stops.geojson'), routeFeatures: readReal('routes.geojson').features });
  const byRoute = new Map(directory.routes.map((r) => [r.route, r]));
  const published = new Map(); // drawn route -> its GTFS codes, from the built routes
  for (const f of readReal('routes.geojson').features) {
    const { route, gtfs } = f.properties;
    if (!route || !gtfs || !byRoute.has(route)) continue;
    published.set(route, new Set([...(published.get(route) ?? []), ...String(gtfs).split(/\s+/).filter(Boolean)]));
  }
  const variants = [...published].flatMap(([route, codes]) => [...codes]
    .filter((c) => c !== route && c !== byRoute.get(route).code)
    .map((code) => [code, route]));
  assert.ok(variants.length > 0, 'the real build publishes variant codes');
  for (const [code, route] of variants) {
    const groups = shortList(find(real, code));
    assert.equal(groups[0]?.[0], 'routes', `${code}: routes lead`);
    assert.equal(groups[0][1][0].e.r.route, route, `${code}: the ${route} route leads`);
  }
});

test('a real route number still finds its route first (#549)', { skip: realSkip }, () => {
  const directory = readReal('directory.json');
  const real = buildIndex({ directory, facilities: readReal('facilities.geojson'), stops: readReal('stops.geojson') });
  // A number of two or more digits that longer route numbers start with, the first such
  // number in the directory -- derived from the built data, not named here.
  const route = directory.routes.find((r) => /^\d{2,}$/.test(r.route)
    && directory.routes.some((o) => o.route.startsWith(r.route) && o.route.length > r.route.length));
  assert.ok(route, 'a route number with longer numbers after it');
  const groups = shortList(find(real, route.route));
  assert.equal(groups[0][0], 'routes');
  assert.equal(groups[0][1][0].e.r.route, route.route);
});

// #965 on the real build: every landmark the base map draws is found by its own name.
test('every real landmark is found by its name (#965)', { skip: realSkip }, () => {
  const directory = readReal('directory.json');
  const landmarks = readReal('landmarks.geojson');
  const real = buildIndex({ directory, facilities: readReal('facilities.geojson'), stops: readReal('stops.geojson'), landmarks });
  assert.ok(landmarks.features.length > 100, 'the real build has landmarks');
  for (const f of landmarks.features) {
    const name = f.properties.name;
    assert.ok(find(real, name).places.some((x) => x.e.p.name === name), `"${name}" is not found as a place`);
  }
});

// Chris, 2026-11-27: search is its own module that never reads sheet state, so the zoomable map
// uses it unchanged. Moving the map is the one function it is handed.
test('search reads nothing of the sheets', () => {
  for (const file of ['../public/js/search/box.js', '../public/js/search/find.js']) {
    const code = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /sheet|step/i, `${file} names the sheets`);
    assert.doesNotMatch(code, /maplibre|\.getLayer|\.setLayoutProperty|querySelector\(['"]#(?:map|card|steps)/, `${file} reaches for the map`);
    for (const [, from] of code.matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.doesNotMatch(from, /sheets\//, `${file} imports ${from}`);
  }
});
