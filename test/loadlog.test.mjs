import test from 'node:test';
import assert from 'node:assert/strict';
import { KEEP, MAX_BYTES, MAX_FILES, addRun, asJson, formatAll, formatRun, makeRun, parseRuns, pathOf, readyFromMark } from '../public/js/loadlog.js';

const seen = (n = 3, extra = {}) => ({
  at: '2026-11-28T12:00Z', ready: 4200, paint: 800, nav: { responseEnd: 300, domInteractive: 500 },
  resources: Array.from({ length: n }, (_, i) => ({ name: `https://example.test/data/f${i}.json?token=secret`, startTime: i * 10, responseEnd: 100 + i * 20, transferSize: 2048 })),
  net: { type: '4g', downlink: 1.5, rtt: 300, saveData: false }, screen: '390×664 @3x', theme: 'dark', repeat: false, agent: 'UA', build: 'abc1234', ...extra,
});

test('the ready time is the page\'s rtd:load mark, for a module started after the event (#1131)', () => {
  const marks = [{ name: 'rtd:main', startTime: 500 }, { name: 'rtd:load', startTime: 2200 }];
  assert.equal(readyFromMark(marks, 2300), 2200);
  assert.equal(readyFromMark([], 2300), 2300, 'without the mark it falls back to now');
  assert.equal(readyFromMark(undefined, 2300), 2300);
});

test('addRun keeps the newest five, newest first', () => {
  let list = [];
  for (let i = 1; i <= 8; i++) list = addRun(list, { v: 1, ready: i });
  assert.equal(list.length, KEEP);
  assert.deepEqual(list.map((r) => r.ready), [8, 7, 6, 5, 4]);
  assert.deepEqual(addRun(null, { v: 1 }), [{ v: 1 }]);
});

test('a run drops query strings and addresses, and holds no personal fields', () => {
  assert.equal(pathOf('https://example.test/data/a.json?x=1#y'), 'example.test/data/a.json');
  assert.equal(pathOf('/data/a.json?x=1'), '/data/a.json');
  const run = makeRun(seen());
  assert.ok(!JSON.stringify(run).includes('secret'));
  assert.deepEqual(Object.keys(run).sort(), ['agent', 'at', 'build', 'files', 'marks', 'net', 'ready', 'repeat', 'requests', 'screen', 'stages', 'start', 'sw', 'theme', 'v']);
});

test('a run stays small however many requests there were', () => {
  const run = makeRun(seen(500, { ready: 1e6 }));
  assert.equal(run.requests.n, 500);
  assert.ok(run.files.length <= MAX_FILES);
  assert.ok(JSON.stringify(run).length <= MAX_BYTES);
  const long = makeRun(seen(500, { ready: 1e6, agent: 'x'.repeat(100), resources: Array.from({ length: 500 }, (_, i) => ({ name: `/${'p'.repeat(400)}${i}`, startTime: 0, responseEnd: 10 + i })) }));
  assert.ok(JSON.stringify(long).length <= MAX_BYTES);
});

test('requests that finished after the map was ready are left out', () => {
  const run = makeRun(seen(3, { ready: 130 }));
  assert.equal(run.requests.n, 2);
});

test('saved-copy count includes browser cache and all 34 Cache Storage responses, beyond the file list', () => {
  const sample = seen(34);
  sample.resources = sample.resources.map((e) => ({ ...e, transferSize: 0, deliveryType: 'cache-storage' }));
  sample.resources.push({ ...sample.resources[0], deliveryType: 'cache' });
  const run = makeRun(sample);
  assert.equal(run.start.cached, 35);
  assert.equal(run.files.length, MAX_FILES);
  assert.match(formatRun(run), /from saved copy: 35/);
});

test('Safari worker responses count without deliveryType; an empty deliveryType also uses timing', () => {
  for (const delivery of [{}, { deliveryType: '' }]) {
    const sample = seen(34);
    sample.resources = sample.resources.map((e) => ({ ...e, ...delivery, workerStart: 10, transferSize: 0 }));
    assert.equal(makeRun(sample).start.cached, 34);
  }
});

test('worker involvement alone does not count a network response as a saved copy', () => {
  const sample = seen(3);
  sample.resources = sample.resources.map((e) => ({ ...e, workerStart: 10, deliveryType: '' }));
  const run = makeRun(sample);
  assert.equal(run.start.cached, 0);
  assert.match(formatRun(run), /from saved copy: 0/);
});

test('browser-cache body sizes work without deliveryType or a service worker', () => {
  for (const size of ['encodedBodySize', 'decodedBodySize']) {
    const sample = seen(1);
    sample.resources[0] = { ...sample.resources[0], transferSize: 0, workerStart: 0, [size]: 2048 };
    assert.equal(makeRun(sample).start.cached, 1);
  }
});

test('unavailable or masked cache evidence makes the total unknown, even in a partially known run', () => {
  for (const facts of [{}, { deliveryType: '' }, { deliveryType: '', transferSize: 0, workerStart: 0, encodedBodySize: 0, decodedBodySize: 0 }]) {
    const sample = seen(2);
    sample.resources[0] = { ...sample.resources[0], deliveryType: 'cache' };
    sample.resources[1] = { name: 'https://other.test/masked', startTime: 10, responseEnd: 120, ...facts };
    const run = makeRun(sample);
    assert.equal(run.start.cached, null);
    assert.match(formatRun(run), /from saved copy: unknown/);
    assert.doesNotMatch(formatRun(run), /from saved copy: 0/);
  }
});

test('saved-copy count uses the same ready cutoff as the request total', () => {
  const sample = seen(3, { ready: 130 });
  sample.resources = sample.resources.map((e) => ({ ...e, deliveryType: 'cache-storage', transferSize: 0 }));
  const run = makeRun(sample);
  assert.equal(run.requests.n, 2);
  assert.equal(run.start.cached, 2);
  assert.equal(makeRun(seen(0)).start.cached, 0);
});

test('slowest requests come first', () => {
  const run = makeRun(seen(4));
  assert.equal(run.files[0].f, 'example.test/data/f3.json');
});

test('the text export names the stages, connection, screen, theme and build', () => {
  const text = formatRun(makeRun(seen()), 'Last load');
  for (const part of ['Last load: 2026-11-28T12:00Z (first visit)', 'Map ready: 4.2 s', 'First paint 800 ms', 'page arrived 300 ms', 'first sheet drawn 4200 ms', '4g, 1.5 Mbit/s, 300 ms round trip', '390×664 @3x, dark theme', 'Build: abc1234']) assert.ok(text.includes(part), part);
});

test('missing facts read as dashes, not as errors', () => {
  const text = formatRun(makeRun({ at: null, ready: NaN, resources: [] }));
  assert.ok(text.includes('Map ready: –'));
  assert.ok(text.includes('Connection: not reported'));
  assert.ok(text.includes('Build: unknown'));
});

test('formatAll lists every run, or says there are none; json round-trips', () => {
  assert.match(formatAll([]), /No loads recorded/);
  const runs = [makeRun(seen()), makeRun(seen(2))];
  const text = formatAll(runs);
  assert.ok(text.includes('Last load:') && text.includes('Load 2 back:'));
  assert.deepEqual(parseRuns(asJson(runs)), runs);
});

test('parseRuns survives junk in storage', () => {
  for (const bad of [null, '', 'not json', '{"a":1}', '[1,null,{"v":2}]']) assert.deepEqual(parseRuns(bad), []);
  assert.equal(parseRuns(JSON.stringify(Array.from({ length: 9 }, () => ({ v: 1 })))).length, KEEP);
});

// ---- the long press (iOS Safari: #286) ----
import { longPress, HOLD_MS, SLOP } from '../public/js/loadlog.js';

function rig() {
  const h = {};
  const el = { addEventListener: (t, f) => { (h[t] ??= []).push(f); } };
  const timers = new Map();
  let id = 0;
  const opened = [];
  longPress(el, () => opened.push(1), { setTimer: (f, ms) => { timers.set(++id, { f, ms }); return id; }, clearTimer: (i) => timers.delete(i) });
  const fire = (t, e = {}) => { const ev = { target: { closest: () => null }, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...e }; (h[t] ?? []).forEach((f) => f(ev)); return ev; };
  const touch = (x, y) => ({ touches: [{ clientX: x, clientY: y }] });
  const hold = () => { for (const [i, t] of [...timers]) { timers.delete(i); t.f(); } };
  return { fire, touch, hold, timers, opened };
}
const onLink = { target: { closest: (s) => (s.split(',').map((x) => x.trim()).includes('a') ? {} : null) } };
const onButton = { target: { closest: (s) => (s.split(',').map((x) => x.trim()).includes('button') ? {} : null) } };

test('a touch hold opens the sheet after the delay and blocks the selection', () => {
  const r = rig();
  const ev = r.fire('touchstart', r.touch(10, 10));
  assert.ok(ev.defaultPrevented);
  assert.equal([...r.timers.values()][0].ms, HOLD_MS);
  assert.equal(r.opened.length, 0);
  r.hold();
  assert.equal(r.opened.length, 1);
});

test('a touch that moves past the slop, lifts early or is cancelled does not open', () => {
  let r = rig(); r.fire('touchstart', r.touch(10, 10)); r.fire('touchmove', r.touch(10 + SLOP + 1, 10)); r.hold(); assert.equal(r.opened.length, 0);
  r = rig(); r.fire('touchstart', r.touch(10, 10)); r.fire('touchmove', r.touch(14, 14)); assert.equal(r.timers.size, 1); // 5.7 px: still a hold
  r.fire('touchend'); r.hold(); assert.equal(r.opened.length, 0);
  r = rig(); r.fire('touchstart', r.touch(10, 10)); r.fire('touchcancel'); r.hold(); assert.equal(r.opened.length, 0);
  r = rig(); r.fire('touchstart', { touches: [{ clientX: 1, clientY: 1 }, { clientX: 5, clientY: 5 }] }); r.hold(); assert.equal(r.opened.length, 0);
});

test('a press on a link starts nothing and is not prevented, so the tap still works', () => {
  const r = rig();
  const ev = r.fire('touchstart', { ...r.touch(10, 10), ...onLink });
  assert.ok(!ev.defaultPrevented);
  assert.equal(r.timers.size, 0);
  const pd = r.fire('pointerdown', { pointerType: 'mouse', clientX: 1, clientY: 1, ...onLink });
  assert.ok(!pd.defaultPrevented);
  assert.equal(r.timers.size, 0);
});

test('a mouse hold opens, and moving or releasing cancels; touch pointer events are ignored', () => {
  let r = rig(); r.fire('pointerdown', { pointerType: 'mouse', clientX: 5, clientY: 5 }); r.hold(); assert.equal(r.opened.length, 1);
  r = rig(); r.fire('pointerdown', { pointerType: 'mouse', clientX: 5, clientY: 5 }); r.fire('pointermove', { pointerType: 'mouse', clientX: 30, clientY: 5 }); r.hold(); assert.equal(r.opened.length, 0);
  r = rig(); r.fire('pointerdown', { pointerType: 'mouse', clientX: 5, clientY: 5 }); r.fire('pointerup', { pointerType: 'mouse' }); r.hold(); assert.equal(r.opened.length, 0);
  r = rig(); r.fire('pointerdown', { pointerType: 'touch', clientX: 5, clientY: 5 }); assert.equal(r.timers.size, 0);
  r = rig(); r.fire('touchstart', r.touch(5, 5)); r.fire('pointercancel', { pointerType: 'touch' }); assert.equal(r.timers.size, 1); // iOS's pointercancel must not end a touch hold
});

test('a press on the Details button starts nothing and is not prevented, so its tap still works', () => {
  const r = rig();
  const ev = r.fire('touchstart', { ...r.touch(10, 10), ...onButton });
  assert.ok(!ev.defaultPrevented);
  assert.equal(r.timers.size, 0);
});

test('the start block says where the time before parsing went, and the export prints it', () => {
  const run = makeRun(seen(3, { nav: { workerStart: 40, fetchStart: 35, requestStart: 1200, responseStart: 1300, responseEnd: 1317, domInteractive: 2905, type: 'navigate' }, hidden: false }));
  assert.deepEqual(run.start, { worker: 40, fetch: 35, request: 1200, response: 1300, activation: null, type: 'navigate', hidden: false, cached: 0 });
  assert.ok(formatRun(run).includes('Start: service worker reached 40 ms, request left 1200 ms, first byte 1300 ms, navigate, hidden before ready: no'));
  const old = { ...run }; delete old.start;
  assert.ok(!formatRun(old).includes('Start:'), 'a run saved before this still prints');
});

test('idle is kept under its own name and the worker timings print (#406)', () => {
  const run = makeRun(seen(3, { ready: 1100, idle: 2100, sw: { boot: 900, first: true, install: 950, activateStart: 980, activateEnd: 1900, stateMs: 12, switched: true, matchMs: 8, hit: true, totalMs: 25 } }));
  assert.equal(run.stages.sheet, 1100);
  assert.equal(run.stages.idle, 2100);
  const text = formatRun(run);
  assert.ok(text.includes('first sheet drawn 1100 ms, map idle 2100 ms'));
  assert.ok(text.includes('Service worker: fetch reached it 900 ms after its script start (just booted)'));
  assert.ok(text.includes('activate 980 ms–1900 ms'));
  assert.ok(text.includes('switched generation'));
  assert.ok(!formatRun(makeRun(seen())).includes('Service worker:'), 'no worker timings, no line');
});

test('the page\'s stage marks are kept and printed, so a phone load can be split into stages', () => {
  const run = makeRun(seen(3, { marks: { main: 120, 'map-made': 340, load: 1500, idle: 1900 } }));
  assert.deepEqual(run.marks, { main: 120, 'map-made': 340, load: 1500, idle: 1900 });
  assert.match(formatRun(run), /Marks: main 120 ms, map-made 340 ms, load 1500 ms, idle 1900 ms/);
  assert.equal(makeRun(seen()).marks, null);
});
