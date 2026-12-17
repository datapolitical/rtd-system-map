// The steady checks on made-up data (qa/screen/steady.mjs): for each kind one planted fault that is found
// and its clean twin that raises nothing. No RTD names or numbers.
import { railInk, DRAWINGS, HIGHEST, LETTER_FADE, fadeLetterLayer } from '../public/js/sheets/style.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEADY_CONFIG } from '../qa/screen/lib/steady-config.mjs';
import { sampleZoom } from '../qa/screen/lib/steady-style.mjs';
import { capped, steadyFinding } from '../qa/screen/lib/steady-finding.mjs';
import { thingsOf } from '../qa/screen/lib/steady-things.mjs';
import { steadyPresence } from '../qa/screen/detect/steady-presence.mjs';
import { steadyStyle } from '../qa/screen/detect/steady-style.mjs';
import { colourGround } from '../qa/screen/detect/colour-ground.mjs';
import { truthColour } from '../qa/screen/detect/truth-colour.mjs';
import { feedDoubt, feedDoubtNear } from '../qa/screen/detect/feed-doubt.mjs';

const cfg = { ...STEADY_CONFIG, triageNote: {} }; // planted faults are tested with no triage cap
const pt = (x) => ({ type: 'Point', coordinates: [x, 40] });
const ln = (x) => ({ type: 'LineString', coordinates: [[x, 40], [x + 0.01, 40]] });
const bus = (routes) => ({ type: 'Feature', properties: { kind: 'bus', routes, cls: 'c15' }, geometry: ln(-105) });
const rail = (route) => ({ type: 'Feature', properties: { kind: 'rail', route }, geometry: ln(-105) });
const station = (id) => ({ type: 'Feature', properties: { kind: 'station', id, name: `S${id}`, shape: 'bar' }, geometry: pt(-105) });
const label = (text) => ({ type: 'Feature', properties: { kind: 'bus-label', label: text }, geometry: ln(-105) });
const sheetsOf = (...lists) => lists.map((features, i) => ({ id: ['0', '1', '2', '3'][i], features }));
const planOf = (...entries) => ({ labels: entries.map(([id, text, sheets]) => ({ kind: 'station-name', key: `station-name:${id}:0`, text, stops: sheets.map((s) => ({ sheet: s })) })) });
const kinds = (r, sub) => r.findings.filter((f) => !sub || f.sub === sub);

test('steady-presence: a bus route drawn, gone, drawn again is found; the route that stays is not', () => {
  const planted = thingsOf({ sheets: sheetsOf([bus('7, 9')], [bus('9')], [bus('7, 9')], [bus('7, 9')]) });
  const r = steadyPresence({ ...planted, cfg });
  assert.equal(kinds(r, 'gap').length, 1);
  assert.equal(kinds(r, 'gap')[0].target, 'route:7');
  assert.equal(kinds(r, 'gap')[0].drawing, '1');
  const clean = thingsOf({ sheets: sheetsOf([bus('7, 9')], [bus('7, 9')], [bus('7, 9')], [bus('7, 9')]) });
  assert.deepEqual(steadyPresence({ ...clean, cfg }).findings, []);
});

test('steady-presence: a route that a merged line lists still counts as present; a thing first drawn late is not a gap', () => {
  const t = thingsOf({ sheets: sheetsOf([], [bus('7')], [bus('7, 8, 9')], [bus('7, 8, 9')]) });
  assert.deepEqual(steadyPresence({ ...t, cfg }).findings, []);
});

test('steady-presence: a rail line, a station mark, a station name and a route number are matched by their own identity', () => {
  const planted = thingsOf({
    sheets: sheetsOf([rail('X'), station(5), bus('7'), label('7')], [station(5), bus('7')], [rail('X'), station(5), bus('7'), label('7')], [rail('X'), station(5), bus('7'), label('7')]),
    plan: planOf([5, 'Five', ['0', '2', '3']]),
  });
  const r = steadyPresence({ ...planted, cfg });
  const got = kinds(r, 'gap').map((f) => f.target).sort();
  assert.deepEqual(got, ['name:5', 'number:7', 'rail:X']);
  const clean = thingsOf({
    sheets: sheetsOf(...[0, 1, 2, 3].map(() => [rail('X'), station(5), bus('7'), label('7')])),
    plan: planOf([5, 'Five', ['0', '1', '2', '3']]),
  });
  assert.deepEqual(steadyPresence({ ...clean, cfg }).findings, []);
});

test('steady-presence: one label for two routes is matched through its routes list, not its text', () => {
  const merged = (text, routes) => ({ type: 'Feature', properties: { kind: 'bus-label', label: text, routes }, geometry: ln(-105) });
  // "7" stands for 7D and 7L at every drawing: no gap, and "7" is not a route anything lists
  const t = thingsOf({ sheets: sheetsOf(...[0, 1, 2, 3].map(() => [bus('7D, 7L'), merged('7', '7D, 7L')])) });
  assert.deepEqual(steadyPresence({ ...t, cfg }).findings, []);
  // 7D's label gone at one drawing between two that have it
  const gone = thingsOf({ sheets: sheetsOf([bus('7D'), merged('7', '7D')], [bus('7D')], [bus('7D'), merged('7', '7D')], [bus('7D'), merged('7', '7D')]) });
  assert.deepEqual(kinds(steadyPresence({ ...gone, cfg }), 'gap').map((f) => f.target), ['number:7D']);
});

test('steady-presence: a thing gone for good is dropped; gone only at the finest drawing is its own rule', () => {
  const t = thingsOf({ sheets: sheetsOf([bus('7, 9')], [bus('7, 9')], [bus('9')], [bus('9')]) });
  const r = steadyPresence({ ...t, cfg });
  assert.equal(kinds(r, 'dropped').length, 1);
  const t2 = thingsOf({ sheets: sheetsOf([bus('7, 9')], [bus('7, 9')], [bus('7, 9')], [bus('9')]) });
  assert.equal(kinds(steadyPresence({ ...t2, cfg }), 'dropped-at-finest').length, 1);
});

test('steady-presence: a line drawn in one theme only is found', () => {
  const dr = (lines) => [{ drawing: '0', lines }];
  const both = { light: dr([{ id: 'a', drawn: true, width: 2, alpha: 1 }]), dark: dr([{ id: 'a', drawn: true, width: 2, alpha: 1 }]) };
  const t = thingsOf({ sheets: sheetsOf([bus('7')]) });
  assert.deepEqual(kinds(steadyPresence({ ...t, themes: both, cfg }), 'theme'), []);
  const missing = { light: both.light, dark: dr([{ id: 'a', drawn: false }]) };
  const r = steadyPresence({ ...t, themes: missing, cfg });
  assert.equal(kinds(r, 'theme').length, 1);
  assert.equal(kinds(r, 'theme')[0].theme, 'dark');
});

const GROUND = [{ role: 'land', hex: '#ffffff' }, { role: 'water', hex: '#d0e0f0' }];
const line = (id, color, width = 4, extra = {}) => ({ id, drawn: true, color, alpha: 1, width, ...extra });
const draw = (drawing, lines, marks = []) => ({ drawing, grounds: GROUND, lines, marks });

test('steady-style: the same line painted another colour at the next drawing is found; unchanged is not', () => {
  const order = ['0', '1'];
  const planted = { light: [draw('0', [line('a', [200, 40, 40])]), draw('1', [line('a', [40, 40, 200])])] };
  const r = steadyStyle({ order, themes: planted, cfg });
  assert.equal(kinds(r, 'colour').length, 1);
  assert.equal(kinds(r, 'colour')[0].drawing, '1');
  const clean = { light: [draw('0', [line('a', [200, 40, 40])]), draw('1', [line('a', [200, 40, 40])])] };
  assert.deepEqual(steadyStyle({ order, themes: clean, cfg }).findings, []);
});

test('steady-style: width order that flips, or a widest class that changes, is found; a tie is not', () => {
  const order = ['0', '1'];
  const planted = { light: [draw('0', [line('a', [0, 0, 0], 6), line('b', [0, 0, 0], 3)]), draw('1', [line('a', [0, 0, 0], 3), line('b', [0, 0, 0], 6)])] };
  const r = steadyStyle({ order, themes: planted, cfg });
  assert.equal(kinds(r, 'order').length, 1);
  assert.equal(kinds(r, 'widest').length, 1);
  const tie = { light: [draw('0', [line('a', [0, 0, 0], 6), line('b', [0, 0, 0], 3)]), draw('1', [line('a', [0, 0, 0], 8), line('b', [0, 0, 0], 8)])] };
  assert.deepEqual(steadyStyle({ order, themes: tie, cfg }).findings, []);
});

test('steady-style: two lines that stand out in one order in one theme and the other order in the other are found', () => {
  const order = ['0'];
  const planted = {
    light: [draw('0', [line('bus-c5', [220, 220, 220]), line('bus-c60', [30, 30, 30])])],
    dark: [draw('0', [line('bus-c5', [30, 30, 30]), line('bus-c60', [220, 220, 220])])],
  };
  // both themes here share the white land of draw(); a on white is 1.3:1 and b 17:1 in the first, the reverse in the second
  assert.equal(kinds(steadyStyle({ order, themes: planted, cfg }), 'theme').length, 1);
  // lightness inverted by a dark theme's palette, stands out the same way against its own ground: nothing
  const inverted = {
    light: [draw('0', [line('bus-c5', [200, 200, 200]), line('bus-c60', [30, 30, 30])])],
    dark: [{ ...draw('0', [line('bus-c5', [60, 60, 60]), line('bus-c60', [230, 230, 230])]), grounds: [{ role: 'land', hex: '#000000' }] }],
  };
  assert.deepEqual(kinds(steadyStyle({ order, themes: inverted, cfg }), 'theme'), []);
  const clean = {
    light: [draw('0', [line('bus-c5', [220, 220, 220]), line('bus-c60', [30, 30, 30])])],
    dark: [draw('0', [line('bus-c5', [230, 230, 230]), line('bus-c60', [40, 40, 40])])],
  };
  // two rail lines have no order that means anything
  const rails = {
    light: [draw('0', [line('a', [220, 220, 220], 4, { rail: true }), line('b', [30, 30, 30], 4, { rail: true })])],
    dark: [draw('0', [line('a', [30, 30, 30], 4, { rail: true }), line('b', [220, 220, 220], 4, { rail: true })])],
  };
  assert.deepEqual(kinds(steadyStyle({ order, themes: rails, cfg }), 'theme'), []);
  assert.deepEqual(steadyStyle({ order, themes: clean, cfg }).findings, []);
});

// The style crossfades a letter chip at a drawing edge (style.js LETTER_FADE), so a sample taken in that window
// measures the fade, not the settled map. This pins the sample to the settled zoom: at the finest drawing's
// midpoint (16.3) the chip is at 0.8 and a 3:1 badge reads 2.85-2.99:1; at 16.5 it is 1 and reads 3.77-4.13:1.
const opacityAt = (expr, z) => {
  const stops = expr.slice(3); // ['interpolate', ['linear'], ['zoom'], z0, v0, z1, v1, ...]
  if (z <= stops[0]) return stops[1];
  for (let i = 2; i < stops.length; i += 2) {
    if (z <= stops[i]) return stops[i - 1] + ((stops[i + 1] - stops[i - 1]) * (z - stops[i - 2])) / (stops[i] - stops[i - 2]);
  }
  return stops.at(-1);
};
const chipOpacity = (i, z) => opacityAt(fadeLetterLayer({ id: `letter-chip-${DRAWINGS[i].id}`, paint: {} }, DRAWINGS[i], DRAWINGS[i - 1], DRAWINGS[i + 1]).paint['icon-opacity'], z);
const close = (got, want) => Math.abs(got - want) < 1e-9;

test('steady sample: a drawing is read where its letter-chip crossfade has settled, not inside it', () => {
  const finest = DRAWINGS.length - 1;
  const middle = (i) => (DRAWINGS[i].zoom + (DRAWINGS[i + 1]?.zoom ?? HIGHEST)) / 2;
  // The control: the plain midpoint of the finest drawing lands in the fade, so this is not a test that can only pass.
  assert.ok(close(chipOpacity(finest, middle(finest)), 0.8), `the midpoint z${middle(finest)} is inside the crossfade (opacity ${chipOpacity(finest, middle(finest))})`);
  for (let i = 0; i < DRAWINGS.length; i++) {
    const z = sampleZoom(DRAWINGS[i], DRAWINGS[i + 1], { highest: HIGHEST, fade: LETTER_FADE });
    assert.ok(close(chipOpacity(i, z), 1), `drawing ${DRAWINGS[i].id} is sampled at z${z}, where its letter chip is ${chipOpacity(i, z).toFixed(2)}, not settled`);
  }
});

test('colour-ground: a pale line on a pale ground is under 3:1 and found; a dark line, and a mark whose outline passes, are not', () => {
  const planted = colourGround({ theme: 'light', drawings: [draw('0', [line('pale', [235, 235, 235])])], cfg });
  assert.ok(planted.findings.some((f) => f.target.startsWith('pale~land')));
  assert.ok(planted.findings.every((f) => f.severity === 'note'), 'a bus line is a note');
  const railPale = colourGround({ theme: 'light', drawings: [draw('0', [line('R', [235, 235, 235], 4, { rail: true })])], cfg });
  assert.ok(railPale.findings.every((f) => f.severity === 'fault'), 'a rail line is a fault');
  const dark = colourGround({ theme: 'light', drawings: [draw('0', [line('ink', [20, 30, 60])])], cfg });
  assert.deepEqual(dark.findings, []);
  const mark = colourGround({ theme: 'light', drawings: [draw('0', [], [{ kind: 'station', id: 'st', color: [255, 255, 255], halo: [20, 30, 40], alpha: 1 }])], cfg });
  assert.deepEqual(mark.findings, [], 'a white mark with a dark outline reads against a white ground');
  const noOutline = colourGround({ theme: 'light', drawings: [draw('0', [], [{ kind: 'station', id: 'st', color: [255, 255, 255], halo: null, alpha: 1 }])], cfg });
  assert.ok(noOutline.findings.length >= 1);
});

test('colour-ground: 2.999:1 does not pass and 3:1 does (the ratio is WCAG\'s, on the colour as composited at its opacity)', () => {
  // grey 118 on white is 4.5:1; find a grey just under and over 3:1 against white
  const under = colourGround({ theme: 'light', drawings: [draw('0', [line('g', [150, 150, 150])])], cfg }); // 2.96:1
  assert.ok(under.findings.some((f) => f.target.startsWith('g~land')));
  const over = colourGround({ theme: 'light', drawings: [draw('0', [line('g', [147, 147, 147])])], cfg }); // 3.0x:1
  assert.ok(!over.findings.some((f) => f.target.startsWith('g~land')));
  const faint = colourGround({ theme: 'light', drawings: [draw('0', [line('f', [0, 0, 0], 4, { alpha: 0.2 })])], cfg });
  assert.ok(faint.findings.some((f) => f.target.startsWith('f~land')), 'opacity lowers the contrast as drawn');
});

test('truth-colour: a rail line far from the colour the ink rule gives its feed colour is a note; one nearer another route\'s is a fault; a match is nothing', () => {
  // The drawn colour is judged against the map's own ink rule (decision log 2026-11-01, style.js railInk), so the matches are the rule's colours.
  const feed = { A: 'ff0000', B: '0000ff' };
  const rgb = (c) => railInk('light', `#${c}`).line.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16));
  const [ra, rb] = [rgb(feed.A), rgb(feed.B)];
  const lines = (a, b) => [draw('0', [line('A', a, 4, { rail: true }), line('B', b, 4, { rail: true })])];
  assert.deepEqual(truthColour({ drawings: lines(ra, rb), feed, cfg }).findings, []);
  const far = truthColour({ drawings: lines([ra[0], 160, 160], rb), feed, cfg });
  assert.deepEqual(far.findings.map((f) => [f.target, f.severity]), [['route:A', 'note']]);
  const swapped = truthColour({ drawings: lines(rb, rb), feed, cfg });
  assert.equal(swapped.findings.find((f) => f.target === 'route:A').severity, 'fault');
});

test('severity: a kind named in triageNote is capped at a note, a kind not named keeps its fault', () => {
  assert.equal(capped({ triageNote: { k: 'x' } }, 'k', 'fault'), 'note');
  assert.equal(capped({ triageNote: {} }, 'k', 'fault'), 'fault');
  assert.equal(steadyFinding({ cfg: STEADY_CONFIG, kind: 'feed-doubt', target: 't', text: 'x' }).severity, 'note');
});

// ---- feed-doubt: a tiny feed as text ----
const csv = (head, rows) => `${head}\n${rows.join('\n')}\n`;
const baseTexts = (over = {}) => ({
  'routes.txt': csv('route_id,route_short_name,route_type', ['r1,10,3']),
  'trips.txt': csv('route_id,trip_id,shape_id', ['r1,t1,s1']),
  'stops.txt': csv('stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station', ['a,A,40.0000,-105.0000,0,', 'b,B,40.0000,-104.9900,0,', 'c,C,40.0000,-104.9800,0,']),
  'stop_times.txt': csv('trip_id,arrival_time,departure_time,stop_id,stop_sequence', ['t1,08:00:00,08:00:00,a,1', 't1,08:05:00,08:05:00,b,2', 't1,08:10:00,08:10:00,c,3']),
  'shapes.txt': csv('shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', ['s1,40.0000,-105.0000,1', 's1,40.0000,-104.9800,2']),
  ...over,
});
const rules = (r) => r.items.map((i) => i.rule).sort();

test('feed-doubt: a clean feed raises nothing', () => {
  assert.deepEqual(feedDoubt(baseTexts(), cfg).items, []);
});

test('feed-doubt: a stop 300 m from its shape, two stops 1 m apart, a bus faster than its limit, a long short name', () => {
  const planted = feedDoubt(baseTexts({
    'routes.txt': csv('route_id,route_short_name,route_type', ['r1,1234567890123,3']),
    'stops.txt': csv('stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station', ['a,A,40.0000,-105.0000,0,', 'a2,A2,40.00001,-105.0000,0,', 'b,B,40.0030,-104.9900,0,', 'c,C,40.0000,-104.9800,0,']),
    'stop_times.txt': csv('trip_id,arrival_time,departure_time,stop_id,stop_sequence', ['t1,08:00:00,08:00:00,a,1', 't1,08:00:20,08:00:20,b,2', 't1,08:10:00,08:10:00,c,3']),
  }), cfg);
  assert.deepEqual(rules(planted), ['fast-travel', 'short-name-too-long', 'stop-far-from-shape', 'stops-too-close']);
  const b = planted.items.find((i) => i.rule === 'stop-far-from-shape');
  assert.ok(b.measure.metres > 300 && b.measure.metres < 340);
  assert.ok(planted.items.find((i) => i.rule === 'fast-travel').measure.kmh > 150);
});

test('feed-doubt: the limit depends on the route type: 204 km/h is too fast for a bus (150) and fine for rail (500); 102 km/h is fine for a bus', () => {
  const times = (secs) => ({ 'stop_times.txt': csv('trip_id,arrival_time,departure_time,stop_id,stop_sequence', ['t1,08:00:00,08:00:00,a,1', `t1,08:00:${secs},08:00:${secs},b,2`, 't1,08:10:00,08:10:00,c,3']) });
  assert.deepEqual(rules(feedDoubt(baseTexts(times(30)), cfg)), [], '850 m in 30 s is 102 km/h');
  assert.deepEqual(rules(feedDoubt(baseTexts(times(15)), cfg)), ['fast-travel'], '850 m in 15 s is 204 km/h on a bus');
  const rail = { ...times(15), 'routes.txt': csv('route_id,route_short_name,route_type', ['r1,10,2']) };
  assert.deepEqual(rules(feedDoubt(baseTexts(rail), cfg)), [], 'the same trip on a rail route');
});

test('feed-doubt: feedDoubtNear says whether a place is within reach of a doubtful stop', () => {
  const items = [{ rule: 'stops-too-close', at: [-105, 40], stops: [], measure: {} }];
  assert.equal(feedDoubtNear(items, [-105, 40.0005], 150).length, 1);
  assert.equal(feedDoubtNear(items, [-105, 40.01], 150).length, 0);
});
