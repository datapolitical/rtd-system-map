import test from 'node:test';
import assert from 'node:assert/strict';
import { routeTiers, patternTimes, nowPhrase, nextLineStart, applyLiveNow, clearLiveNow, forgetLiveNow, idleWidth, onStoppedAll, setStoppedAll, expand, createTierHold } from '../public/js/live-now.js';
import { clock } from '../public/js/panel/departures.js';
import { sheetStyle, STATE } from '../public/js/sheets/style.js';
import { evaluate } from '../public/js/evaluate.js';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { setLivePhrases, livePhrase, onLivePhrases } from '../public/js/live-phrases.js';
import { pickCard } from '../public/js/sheets/pick.js';

// 2026-12-07 is a Monday. Synthetic feed tables in the build's departures shape.
const index = (exceptions = []) => ({
  tz: 'America/Denver',
  services: {
    WK: { days: '1111100', from: '20260101', to: '20261231' },
    SU: { days: '0000001', from: '20260101', to: '20261231' },
  },
  exceptions,
  patterns: [
    ['15', '15', 'Downtown', 'WK'],
    ['15', '15', 'Ruby', 'WK'],
    ['A', 'A', 'Airport', 'WK'],
    ['99', '99', 'Peak only', 'WK'],
    ['15', '15', 'Downtown', 'SU'],
  ],
});
const every = (from, to, step) => { const out = []; for (let t = from; t <= to; t += step) out.push(t); return out; };
const byPattern = new Map([
  [0, every(360, 1500, 15)],
  [1, every(361, 1501, 15)],
  [2, every(300, 1620, 60)],
  [3, [300, 360]],
  [4, every(600, 1200, 60)],
]);
const now = { date: '20261207', minutes: 21 * 60 }; // 9pm Monday

test('an empty Live names when the next line that is not running starts', () => {
  const tiers = new Map([
    ['A', { running: true, wait: 15, next: 300 }],
    ['15', { running: false, next: 420 }],
    ['99', { running: false, next: 480 }],
    ['7', { running: false, next: null }],
  ]);
  assert.equal(nextLineStart(tiers), '7:00am', 'the soonest idle line, said as a time');
  assert.equal(nextLineStart(new Map([['A', { running: true, next: 300 }]])), null, 'every line running: nothing to promise');
  assert.equal(nextLineStart(new Map([['7', { running: false, next: null }]])), null, 'no next trip: nothing to name');
  assert.equal(nextLineStart(null), null);
});

test('tiers at 9pm: running waits, and an idle route says when it starts', () => {
  const tiers = routeTiers(index(), byPattern, now, { stopped: new Set() });
  assert.equal(tiers.get('15').cls, 'c15');
  assert.equal(tiers.get('15').wait, 15);
  assert.equal(nowPhrase(tiers.get('15')), 'Every 15 min now');
  assert.equal(tiers.get('A').running, true);
  assert.equal(tiers.get('99').running, false);
  assert.equal(nowPhrase(tiers.get('99')), 'Not running now, starts tomorrow at 5:00am');
});

test('not running means nothing leaves within the hour, even inside the 90-minute window (#12)', () => {
  // One route whose next departure is 70 minutes out (inside the 90-minute tier window,
  // outside the hour), hourly after that; one whose next bus is 59 minutes out.
  const idx = index();
  idx.patterns.push(['70', '70', 'Late', 'WK'], ['59', '59', 'Soonish', 'WK'], ['60', '60', 'AnHour', 'WK']);
  const pats = new Map(byPattern);
  pats.set(5, [now.minutes + 70, now.minutes + 190, now.minutes + 310]);
  pats.set(6, [now.minutes + 59, now.minutes + 119]);
  pats.set(7, [now.minutes + 60, now.minutes + 120]);
  const tiers = routeTiers(idx, pats, now, { stopped: new Set() });
  assert.equal(tiers.get('70').running, false, 'a departure 70 minutes out is not running now, so it draws as a hairline');
  assert.equal(tiers.get('70').cls, 'none');
  assert.equal(tiers.get('70').next, now.minutes + 70);
  assert.match(nowPhrase(tiers.get('70')), /^Not running now, starts /);
  assert.equal(tiers.get('60').running, false, 'exactly an hour away is not running now either');
  assert.equal(tiers.get('59').running, true);
  assert.equal(nowPhrase(tiers.get('59')), 'Every 60 min now');
});

test('a tier is held about ten minutes at the edges of the day before a line changes (#12)', () => {
  const hold = createTierHold();
  const run = (wait, cls) => new Map([['15', { running: true, cls, wait, next: 1300 }]]);
  const idle = new Map([['15', { running: false, cls: 'none', wait: null, next: 1600 }]]);
  assert.equal(hold.apply(run(15, 'c15'), 1000).get('15').cls, 'c15', 'the first tiers are adopted at once');
  // Service ends: the drawn tier holds instead of flapping to a hairline at once.
  assert.equal(hold.apply(idle, 1001).get('15').running, true);
  assert.equal(hold.apply(idle, 1009).get('15').running, true);
  assert.equal(hold.apply(idle, 1010).get('15').running, true, 'nine minutes held is not yet ten');
  assert.equal(hold.apply(idle, 1011).get('15').running, false, 'the new tier has held ten minutes: the line changes');
  // A flip back and forth inside the hold never changes the drawing, and restarts the clock.
  const h2 = createTierHold();
  h2.apply(run(15, 'c15'), 2000);
  h2.apply(idle, 2005);
  h2.apply(run(15, 'c15'), 2008);
  assert.equal(h2.apply(idle, 2014).get('15').running, true, 'the flip back restarted the ten minutes');
  assert.equal(h2.apply(idle, 2023).get('15').running, true);
  assert.equal(h2.apply(idle, 2024).get('15').running, false);
  // Same tier, fresher wait: passes through at once. A stopped line never waits, and
  // neither does a line whose alert-stop has lifted: no ten minutes of wrong "not running".
  const h3 = createTierHold();
  h3.apply(run(15, 'c15'), 3000);
  assert.equal(h3.apply(run(14, 'c15'), 3001).get('15').wait, 14);
  assert.equal(h3.apply(new Map([['15', { running: false, cls: 'none', wait: null, next: 3200, stopped: true }]]), 3002).get('15').running, false);
  assert.equal(h3.apply(run(15, 'c15'), 3003).get('15').running, true, 'resuming after an alert-stop applies at once');
  h3.reset();
  assert.equal(h3.apply(run(30, 'c30'), 4000).get('15').cls, 'c30', 'reset forgets the held tiers');
});

test('the feed calendar rules: a holiday exception swaps in Sunday service', () => {
  const holiday = routeTiers(index([['20261207', 'WK', 2], ['20261207', 'SU', 1]]), byPattern, now, { stopped: new Set() });
  // Sunday's 15 ends at 1200 (8pm): nothing in the 9pm window, and Tuesday's weekday trip is next.
  assert.equal(holiday.get('15').running, false);
  assert.equal(nowPhrase(holiday.get('15')), 'Not running now, starts tomorrow at 6:00am');
});

test('an idle route names the day of its next trip, not just a clock time (#1176)', () => {
  // At 9pm Monday 99's next weekday trip is tomorrow morning, so a bare "5:00am" would
  // read as today's (already past) or as tomorrow when it is days away on a holiday.
  const weekday = routeTiers(index(), byPattern, now, { stopped: new Set() });
  assert.equal(nowPhrase(weekday.get('99')), 'Not running now, starts tomorrow at 5:00am');
  // Past a week the weekday name would repeat, so the phrase counts days instead.
  const idx = index();
  idx.patterns.push(['S1', 'S1', 'Sunday only', 'SU'], ['S2', 'S2', 'Sunday only', 'SU']);
  const pats = new Map(byPattern);
  pats.set(5, [600, 660]); // 10:00 and 11:00, every Sunday
  pats.set(6, [600, 660]);
  const sundayNight = { date: '20261206', minutes: 21 * 60 };
  const week = routeTiers(idx, pats, sundayNight, { stopped: new Set() });
  assert.equal(nowPhrase(week.get('S1')), 'Not running now, starts in 7 days at 10:00am');
  // Within the week it names the day (Wednesday night, next Sunday is four days out).
  const midweek = routeTiers(idx, pats, { date: '20261209', minutes: 21 * 60 }, { stopped: new Set() });
  assert.equal(nowPhrase(midweek.get('S2')), 'Not running now, starts Sunday at 10:00am');
});

test('a route whose alert stops all service draws as not running (the hook)', () => {
  setStoppedAll(['A']);
  try {
    const tiers = routeTiers(index(), byPattern, now);
    assert.equal(tiers.get('A').running, false);
    assert.equal(tiers.get('A').stopped, true);
    assert.equal(nowPhrase(tiers.get('A')), 'Not running now');
  } finally { setStoppedAll([]); }
});

test('patternTimes keeps one series per pattern, unexpanded gaps in', () => {
  const files = [{ s1: { d: [[0, [600, 60, 60]]] }, s2: { d: [[0, [480, 60, 60]]] } }];
  assert.deepEqual(patternTimes(files).get(0), [480, 540, 600]);
  assert.deepEqual(expand([480, 60, 60]), [480, 540, 600]);
});

test('a second apply (the minute roll) restores and recaptures without throwing', () => {
  const layers = [{ id: 'rail-2', type: 'line', paint: { 'line-width': 5 }, filter: ['==', ['get', 'kind'], 'rail'] }];
  const map = {
    getStyle: () => ({ layers }), getLayer: (id) => layers.find((l) => l.id === id),
    setPaintProperty(id, prop, value) { if (value === undefined) throw new TypeError('undefined paint'); layers.find((x) => x.id === id).paint[prop] = value; },
    setFilter(id, filter) { layers.find((x) => x.id === id).filter = filter; },
  };
  const modes = new Map([['A', 'rail']]);
  applyLiveNow(map, new Map([['A', { running: false }]]), modes);
  applyLiveNow(map, new Map([['A', { running: true }]]), modes); // must not throw, tiers update
  assert.equal(layers[0].paint['line-width'][0], 'case');
  clearLiveNow(map);
  assert.equal(layers[0].paint['line-width'], 5);
  assert.equal(layers[0].paint['line-opacity'], 1);
});

test('apply then clear restores the static map exactly (Live-off parity)', () => {
  const busWidth = ['match', ['get', 'cls'], 'c30', 2, 'c60', 1.4, 1.4];
  const letterFilter = ['==', ['get', 'kind'], 'letter'];
  const layers = [
    { id: 'bus-2', type: 'line', paint: { 'line-width': busWidth }, filter: ['==', ['get', 'kind'], 'bus'] },
    { id: 'rail-2', type: 'line', paint: { 'line-width': 5 }, filter: ['==', ['get', 'kind'], 'rail'] },
    { id: 'letter-2', type: 'symbol', paint: {}, filter: letterFilter },
  ];
  const map = {
    getStyle: () => ({ layers }),
    getLayer: (id) => layers.find((l) => l.id === id),
    setPaintProperty(id, prop, value) { const l = layers.find((x) => x.id === id); if (value === undefined || (l.type !== 'line' && prop.startsWith('line-'))) throw new TypeError("Cannot read properties of undefined (reading 'value')"); l.paint[prop] = value; },
    setFilter(id, filter) { layers.find((x) => x.id === id).filter = filter; },
  };
  const tiers = routeTiers(index(), byPattern, now, { stopped: new Set(['A']) });
  applyLiveNow(map, tiers, new Map([['A', 'rail'], ['15', 'bus'], ['99', 'bus']]));
  assert.equal(layers[1].paint['line-width'][0], 'case');
  assert.notDeepEqual(layers[2].filter, letterFilter);
  clearLiveNow(map);
  assert.deepEqual(layers[0].paint['line-width'], busWidth);
  // Unset at capture: restored to the spec default (MapLibre throws on undefined).
  assert.equal(layers[0].paint['line-opacity'], 1);
  assert.equal(layers[1].paint['line-width'], 5);
  assert.deepEqual(layers[2].filter, letterFilter);
});

test('a replaced style is not restored from the old style\'s captures', () => {
  const fake = (width) => {
    const layers = [{ id: 'rail-2', type: 'line', paint: { 'line-width': width }, filter: ['==', ['get', 'kind'], 'rail'] }];
    return { layers, getStyle: () => ({ layers }), getLayer: (id) => layers.find((l) => l.id === id),
      setPaintProperty(id, prop, value) { layers.find((x) => x.id === id).paint[prop] = value; },
      setFilter(id, filter) { layers.find((x) => x.id === id).filter = filter; } };
  };
  const modes = new Map([['A', 'rail']]);
  const tiers = new Map([['A', { running: false }]]);
  const before = fake(5);
  applyLiveNow(before, tiers, modes);
  const after = fake(7); // the new (theme) style's own layers
  forgetLiveNow();
  applyLiveNow(after, tiers, modes);
  clearLiveNow(after);
  assert.equal(after.layers[0].paint['line-width'], 7, 'the new style gets its own width back, not the old style\'s 5');
});

test('onStoppedAll hands back its unsubscribe, and Live code no longer hangs off globalThis', async () => {
  let calls = 0;
  const off = onStoppedAll(() => { calls++; });
  setStoppedAll(['Q']); assert.equal(calls, 1);
  off();
  setStoppedAll([]); assert.equal(calls, 1, 'a removed listener is not called');
  assert.equal(globalThis.__rtdLiveStopAll, undefined);
  assert.equal(globalThis.__rtdLiveNow, undefined);
  const { readFile } = await import('node:fs/promises');
  for (const f of ['live-now.js', 'live.js', 'sheets/pick.js']) assert.doesNotMatch(await readFile(new URL(`../public/js/${f}`, import.meta.url), 'utf8'), /__rtdLive/, f);
});

test('the half-step drawings (rail-1.5) are restyled too, not left drawn', () => {
  const layers = ['rail-1', 'rail-1.5', 'rail-rim-2.5', 'letter-1.5'].map((id) => ({ id, type: id.startsWith('letter') ? 'symbol' : 'line', paint: { 'line-width': 5 }, filter: ['==', ['get', 'kind'], 'x'] }));
  const map = { getStyle: () => ({ layers }), getLayer: (id) => layers.find((l) => l.id === id),
    setPaintProperty(id, prop, value) { layers.find((x) => x.id === id).paint[prop] = value; },
    setFilter(id, filter) { layers.find((x) => x.id === id).filter = filter; } };
  applyLiveNow(map, new Map([['A', { running: false }]]), new Map([['A', 'rail']]));
  assert.equal(JSON.stringify(layers.find((l) => l.id === 'rail-1.5').paint['line-opacity']).includes('"A"'), true);
  assert.equal(JSON.stringify(layers.find((l) => l.id === 'letter-1.5').filter).includes('"A"'), true);
  clearLiveNow(map);
});

test('an idle rail line goes to a hairline under a zoom-curved width too (the styles\' own shape)', async () => {
  const { validateStyleMin } = await import('@maplibre/maplibre-gl-style-spec');
  const curve = ['interpolate', ['linear'], ['zoom'], 10, 3.6, 11, 4];
  const idle = ['in', ['get', 'route'], ['literal', ['A']]];
  const w = idleWidth(curve, idle, 1);
  assert.deepEqual(w.slice(0, 3), ['interpolate', ['linear'], ['zoom']]);
  assert.deepEqual(w[4], ['case', idle, 1, 3.6]);
  assert.deepEqual(w[6], ['case', idle, 1, 4]);
  assert.deepEqual(idleWidth(5, idle, 1), ['case', idle, 1, 5]);
  assert.equal(idleWidth(['+', 1, 2], idle, 1), null);
  const style = { version: 8, sources: { s: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers: [{ id: 'r', type: 'line', source: 's', paint: { 'line-width': w } }] };
  assert.deepEqual(validateStyleMin(style), [], 'MapLibre accepts it');
  const layers = [{ id: 'rail-1.5', type: 'line', paint: { 'line-width': curve }, filter: ['all'] }, { id: 'rail-rim-1.5', type: 'line', paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 7, 12, 7.6] }, filter: ['all'] }];
  const map = { getStyle: () => ({ layers }), getLayer: (id) => layers.find((l) => l.id === id),
    setPaintProperty(id, prop, value) { layers.find((x) => x.id === id).paint[prop] = value; }, setFilter() {} };
  applyLiveNow(map, new Map([['A', { running: false }]]), new Map([['A', 'rail']]));
  assert.equal(JSON.stringify(layers[0].paint['line-width']).includes('"case"'), true);
  assert.equal(JSON.stringify(layers[1].paint['line-width']).includes('2.4'), true);
  clearLiveNow(map);
  assert.deepEqual(layers[0].paint['line-width'], curve);
});

test('the real continuous bus widths are restyled: running streets take their tier width, idle streets a hairline, unknown streets keep theirs', () => {
  // Production shapes, not a fake flat match: sheetStyle continuous wraps the per-class
  // widths in a top-level zoom interpolate (and a case at the overview).
  const style = sheetStyle('dark', [], [], { continuous: true });
  const layers = style.layers;
  const byId = (id) => layers.find((l) => l.id === id);
  const map = {
    getStyle: () => ({ layers }), getLayer: (id) => byId(id),
    setPaintProperty(id, prop, value) { const l = byId(id); if (!l || value === undefined) throw new TypeError(`bad set ${id} ${prop}`); l.paint = { ...l.paint, [prop]: value }; },
    setFilter(id, filter) { const l = byId(id); if (l) l.filter = filter; },
  };
  const state = Object.fromEntries(Object.keys(STATE).map((k) => [k, k === 'busFallbackSheet' ? -1 : '']));
  const widthAt = (id, props, zoom) => evaluate(byId(id).paint['line-width'], { zoom, props, state });
  const tiers = new Map([['15', { running: true, cls: 'c60', wait: 60 }], ['99', { running: false, cls: 'none' }]]);
  const origWidth = (id, props, zoom) => evaluate(JSON.parse(JSON.stringify(style.layers.find((l) => l.id === id).paint['line-width'])), { zoom, props, state });
  applyLiveNow(map, tiers, new Map([['15', 'bus'], ['99', 'bus']]));
  try {
    // A bus-1 street whose base class is c15 (every 15 min) but whose only running route
    // is hourly now must narrow to the c60 width at the drawing's own zooms.
    const running = { routes: ' 15,', cls: 'c15', xcls: 'c15' };
    const idle = { routes: ' 99,', cls: 'c15', xcls: 'c15' };
    const unknown = { routes: ' 77,', cls: 'c15', xcls: 'c15' };
    for (const id of ['bus-1', 'bus-2', 'bus-0']) {
      const zoom = byId(id).minzoom ?? 10;
      assert.notEqual(widthAt(id, running, zoom), widthAt(id, unknown, zoom), `${id}: a running hourly street narrows from its base width`);
      assert.ok(widthAt(id, idle, zoom) <= 1.6 + 1e-9 || widthAt(id, idle, zoom) < widthAt(id, unknown, zoom), `${id}: an idle street goes to a hairline`);
      assert.equal(widthAt(id, unknown, zoom), origWidth(id, unknown, zoom), `${id}: an unknown street keeps its static width`);
    }
    // The overview express/airport branch of the width case (index 2, the slot a
    // conditions-first rewrite would skip): it too takes the live tier / hairline.
    const exRunning = { ...running, express: true }, exIdle = { ...idle, express: true }, exUnknown = { ...unknown, express: true };
    const z0 = byId('bus-0').minzoom ?? 0;
    assert.notEqual(widthAt('bus-0', exRunning, z0), widthAt('bus-0', exUnknown, z0), 'bus-0 express street narrows to its running tier width');
    assert.ok(widthAt('bus-0', exIdle, z0) < widthAt('bus-0', exUnknown, z0), 'bus-0 express street goes to a hairline when idle');
    assert.equal(widthAt('bus-0', exUnknown, z0), origWidth('bus-0', exUnknown, z0), 'bus-0 unknown express street keeps its static width');
    // Part-time-only streets (the peak dashed LX-style layers) are bus streets too: they
    // must fade to a hairline when idle, not keep full contrast under Live (gate job 228).
    for (const id of ['bus-part-time-0', 'bus-limited-0', 'bus-part-time-rim-0']) {
      const z = byId(id).minzoom ?? 0;
      const ptIdle = { routes: ' 99,', cls: 'c15', xcls: 'c15', acls: 'c15', tier: 'peak' };
      const ptUnknown = { routes: ' 77,', cls: 'c15', xcls: 'c15', acls: 'c15', tier: 'peak' };
      assert.ok(widthAt(id, ptIdle, z) < widthAt(id, ptUnknown, z), `${id}: an idle part-time street hairlines under Live`);
      assert.equal(widthAt(id, ptUnknown, z), origWidth(id, ptUnknown, z), `${id}: an unknown part-time street keeps its static width`);
    }
    // The rewritten expressions are still valid MapLibre (zoom only at the top).
    const problems = validateStyleMin({ version: 8, sources: style.sources, layers: layers.filter((l) => l.type === 'line') }).filter((e) => /line-width/.test(String(e.message ?? '')));
    assert.deepEqual(problems, [], 'rewritten bus widths validate');
  } finally { clearLiveNow(map); }
  // Live off: the real production widths are back exactly.
  const fresh = sheetStyle('dark', [], [], { continuous: true });
  assert.deepEqual(byId('bus-1').paint['line-width'], fresh.layers.find((l) => l.id === 'bus-1').paint['line-width']);
});

test('an open route card re-says its line when Live turns off (no stale Live wording)', () => {
  const entry = { name: 'East Colfax', tier: 'frequent', wk: 15, goes: [{ name: 'Downtown' }, { name: 'Aurora' }] };
  let heard = 0;
  const off = onLivePhrases(() => { heard++; });
  try {
    setLivePhrases({ '15': 'Every 60 min now' });
    assert.equal(heard, 1, 'main.js hears the change and rebuilds the open card');
    assert.match(pickCard({ mode: 'bus', route: '15' }, entry).line, /Every 60 min now/);
    setLivePhrases(null); // Live off
    assert.equal(heard, 2);
    assert.equal(livePhrase('15'), null);
    const line = pickCard({ mode: 'bus', route: '15' }, entry).line;
    assert.doesNotMatch(line, /now/, 'the rebuilt card says the usual service, not the last Live phrase');
    assert.match(line, /Downtown – Aurora/);
  } finally { off(); setLivePhrases(null); }
});

test('a second apply with the same tiers sets no paint or filter (#485 stall)', () => {
  forgetLiveNow();
  const layers = [
    { id: 'bus-2', type: 'line', paint: { 'line-width': ['match', ['get', 'cls'], 'c30', 2, 'c60', 1.4, 1.4] }, filter: ['==', ['get', 'kind'], 'bus'] },
    { id: 'rail-2', type: 'line', paint: { 'line-width': 5 }, filter: ['==', ['get', 'kind'], 'rail'] },
  ];
  let sets = 0;
  const map = {
    getStyle: () => ({ layers }),
    getLayer: (id) => layers.find((l) => l.id === id),
    getPaintProperty: (id, prop) => layers.find((l) => l.id === id).paint[prop],
    getFilter: (id) => layers.find((l) => l.id === id).filter,
    setPaintProperty(id, prop, value) { sets++; layers.find((l) => l.id === id).paint[prop] = value; },
    setFilter(id, filter) { sets++; layers.find((l) => l.id === id).filter = filter; },
  };
  const modes = new Map([['A', 'rail'], ['B', 'bus']]);
  const tiers = new Map([['A', { running: true, cls: 'c30' }], ['B', { running: false, cls: 'none' }]]);
  applyLiveNow(map, tiers, modes);
  const first = sets;
  assert.ok(first > 0, 'the first apply draws the Live restyle');
  sets = 0;
  applyLiveNow(map, tiers, modes);
  assert.equal(sets, 0, 'an unchanged restyle touches no layer');
  clearLiveNow(map);
  forgetLiveNow();
});

test('the E Line on a holiday reads its full-day series, not an early short-turn stop (#1227)', () => {
  // Christmas Day 2026 runs Sunday service (RTD calendar_dates: SU added, WK removed).
  // The E Line's Union Station pattern calls at Evans Station for 13 short-turn trips
  // (4:22am-9:17am) and at the trunk stops for all 68 trips (4:35am-11:55pm). The old
  // earliest-first series was Evans's, so the route read "Not running now" all day even
  // while trains ran every 15 minutes on the holiday (the audit case).
  const idx = index([['20261225', 'WK', 2], ['20261225', 'SU', 1]]);
  idx.patterns.push(['E', 'E', 'Union Station', 'SU']);
  const shortTurn = [262, 273, 287, 300, 314, 331, 467, 498, 521, 524, 530, 551, 557];
  const trunk = every(275, 1430, 15);
  const gaps = (times) => times.map((t, i) => (i ? t - times[i - 1] : t));
  const files = [{ sEvans: { d: [[5, gaps(shortTurn)]] }, sTrunk: { d: [[5, gaps(trunk)]] } }];
  const pats = patternTimes(files);
  assert.deepEqual(pats.get(5), trunk, 'the series with the most trips stands for the pattern');
  const tiers = routeTiers(idx, pats, { date: '20261225', minutes: 13 * 60 }, { stopped: new Set() });
  assert.equal(tiers.get('E').running, true, 'the E Line is running on Christmas Day at 1pm');
  assert.equal(tiers.get('E').wait, 15, 'wait is the real 15-minute holiday frequency');
  assert.equal(nowPhrase(tiers.get('E')), 'Every 15 min now', 'phrase shows the real frequency, not "Not running now"');
});

test('a route whose first trip is 70 minutes away is not running now, even with trips in the window (#1227)', () => {
  // Fix 1 of #1227 would have marked this running just because two trips fall inside the
  // 90-minute window. Running must mean a trip is due within the hour (Principle 1).
  const idx = index();
  idx.patterns.push(['E', 'E', 'E Line', 'WK']);
  const pats = new Map(byPattern);
  pats.set(5, [now.minutes + 70, now.minutes + 85, now.minutes + 100]);
  const tiers = routeTiers(idx, pats, now, { stopped: new Set() });
  assert.equal(tiers.get('E').running, false, 'nothing leaves within the hour, so it is not running');
  assert.equal(tiers.get('E').cls, 'none');
  assert.equal(tiers.get('E').next, now.minutes + 70);
  assert.match(nowPhrase(tiers.get('E')), /^Not running now, starts /);
});

test('a route with only one trip left in the window shows "Last trip" not "Every 61 min" (#1227)', () => {
  // Route has a single trip at 50 minutes in the window, and no more trips after that (end of service).
  // Old code: inWindow.length === 1, after === undefined, waits.push(61) -> "Every 61 min now".
  // Fix: treat as not running with a lastTrip time, phrase says "Last trip 9:50pm".
  const idx = index();
  idx.patterns.push(['L', 'L', 'Last Trip Route', 'WK']);
  const pats = new Map(byPattern);
  pats.set(5, [now.minutes + 50]); // only one trip at 9:50pm, then service ends
  const tiers = routeTiers(idx, pats, now, { stopped: new Set() });
  assert.equal(tiers.get('L').running, false, 'route with only one trip left is not running');
  assert.ok('lastTrip' in tiers.get('L'), 'tier has lastTrip property');
  assert.equal(tiers.get('L').lastTrip, now.minutes + 50, 'lastTrip is the time of the final departure');
  assert.equal(nowPhrase(tiers.get('L')), `Last trip ${clock(now.minutes + 50)}`, 'phrase shows the last trip time');
});
