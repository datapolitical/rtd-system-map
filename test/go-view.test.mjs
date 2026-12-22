import test from 'node:test';
import assert from 'node:assert/strict';
import { initGo } from '../public/js/go-view.js';

// A page small enough to read: elements that keep their children, classes, attributes and listeners.
const node = (tag = 'div') => {
  const classes = new Set(), on = {};
  const n = {
    tag, hidden: false, textContent: '', children: [], dataset: {}, style: {}, attrs: {}, offsetHeight: 0, on,
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, v) => { const want = v === undefined ? !classes.has(c) : !!v; if (want) classes.add(c); else classes.delete(c); return want; } },
    get className() { return [...classes].join(' '); }, set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => classes.add(x)); },
    append(...c) { n.children.push(...c); }, replaceChildren(...c) { n.children = c; n.swaps = (n.swaps ?? 0) + 1; },
    setAttribute(k, v) { n.attrs[k] = v; }, addEventListener(k, f) { (on[k] ??= []).push(f); }, removeEventListener(k, f) { on[k] = (on[k] ?? []).filter((x) => x !== f); },
    all() { return n.children.flatMap((c) => [c, ...c.all()]); },
    querySelectorAll: (sel) => n.all().filter((c) => c.tag === sel),
    querySelector: (sel) => n.all().find((c) => c.tag === sel) ?? null,
    contains: (x) => x === n || n.all().includes(x),
    focus() { globalThis.document.activeElement = n; },
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
  };
  return n;
};
globalThis.document = { activeElement: null, createElement: node };

const here = [-105, 39.7];
const north = (m) => [here[0], here[1] + m / 111195];
const bus = (id, route, m) => ({ id, route, mode: 'bus', at: north(m), bearing: 180, trip: null });

const rig = (loadStops, vehicles = [], opts = {}) => {
  const calls = [], drawn = [];
  const rootClasses = new Set();
  const root = { style: { removeProperty() {}, setProperty() {} }, classList: { add: (...c) => c.forEach((x) => { rootClasses.add(x); calls.push(`root+${x}`); }), remove: (...c) => c.forEach((x) => { rootClasses.delete(x); calls.push(`root-${x}`); }), contains: (x) => rootClasses.has(x) } };
  const pads = [], eases = [], handlers = {};
  let version = opts.version ?? 1, hooks = [];
  const els = { root, line: node('p'), strip: node(), control: node(), finder: node('form') };
  els.line.hidden = true; els.strip.hidden = true;
  // 10 px a 100 m, the rider at the middle of a 375 x 667 screen.
  const project = (at) => ({ x: 187, y: 333 - (at[1] - here[1]) * 111195 / 10 });
  const map = { getZoom: () => opts.zoom ?? 15, getCenter: () => ({ toArray: () => here }), on: (n, f) => { calls.push(`on:${n}`); handlers[n] = f; }, off: (n) => { calls.push(`off:${n}`); delete handlers[n]; }, easeTo: (o) => { calls.push('ease'); eases.push(o); }, setPadding: (p) => pads.push(p),
    getContainer: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 667, height: 667, width: 375 }) }), project, unproject: ([x, y]) => ({ lng: x, lat: y }) };
  const live = { go: { version: () => version, onRefresh: (fn) => { hooks.push(fn); return () => { hooks = hooks.filter((x) => x !== fn); }; }, fade: (v) => calls.push(`fade:${v}`), quiet: (v) => calls.push(`quiet:${v}`), clear: () => calls.push('clear'), draw: (d) => drawn.push(d), fill: () => '#123456', vehicles: () => { if (opts.breaks?.()) throw new Error('style swapping'); return vehicles; }, alerts: () => [], feedAt: () => (typeof opts.feedAt === 'function' ? opts.feedAt() : opts.feedAt === undefined ? Math.floor(Date.now() / 1000) : opts.feedAt), trouble: () => (typeof opts.trouble === 'function' ? opts.trouble() : !!opts.trouble) } };
  const starts = [];
  const locate = { active: false, lastCentre: null, denied: opts.grants === false, start: (x) => { calls.push(x.hold ? 'locate' : 'locate-centre'); starts.push(x); if (opts.grants && x.hold) { locate.active = true; locate.lastCentre = here; } }, off: () => { calls.push('locate-off'); locate.active = false; } };
  const liveCode = { watcher: () => { calls.push('watcher'); return { watch() {}, state: () => null }; }, fresh: () => false, liveFor: () => null };
  const go = initGo({ map, live, locate, loadStops, liveCode, streamUrl: 'wss://x/', els, showList: opts.list ?? false, isOnline: () => opts.online !== false });
  const rows = () => els.strip.querySelectorAll('button');
  return { go, calls, els, drawn, rows, rootClasses, pads, vehicles, locate, starts, eases, handlers, refresh: () => { hooks.forEach((f) => f()); }, feed: () => { version++; hooks.forEach((f) => f()); } };
};

test('leaving Go while the stop list loads leaves nothing running', async () => {
  let release;
  const { go, calls } = rig(() => new Promise((r) => { release = r; }));
  const entering = go.enter();
  go.exit();
  release({ features: [] });
  await entering;
  assert.equal(go.on, false);
  assert.ok(!calls.includes('watcher') && !calls.includes('fade:true') && !calls.includes('quiet:true') && !calls.includes('on:moveend'), calls.join());
});

test('a failed stop list leaves Go off so tapping Go again retries', async () => {
  let n = 0;
  const { go, els } = rig(async () => { if (n++ === 0) throw new Error('down'); return { features: [] }; });
  await go.enter();
  assert.equal(go.on, false);
  assert.match(els.line.textContent, /Tap Go to try again/);
  assert.equal(els.line.classList.contains('sr'), false, 'the failure is on the screen, not only for screen readers');
  await go.enter();
  assert.equal(go.on, true);
  go.exit();
});

test('with the list switched on (#468) Go shows one list, a row a route, and the same vehicles as same-size markers (#535)', async () => {
  const { go, els, drawn, rows, calls } = rig(async () => ({ features: [] }), [bus('a', '15', 400), bus('b', '15L', 800), bus('c', '15', 1200), bus('d', '16', 1600)], { list: true });
  await go.enter();
  assert.equal(els.strip.hidden, false);
  assert.deepEqual(rows().map((b) => b.dataset.route), ['15', '15L', '16'], 'no route twice');
  assert.deepEqual(rows().map((b) => b.attrs['aria-pressed']), ['false', 'false', 'false']);
  const row = rows()[0].children.map((c) => c.textContent);
  assert.deepEqual([row[0], row[1]], ['15', 'Southbound'], 'the badge and which way it is going');
  assert.equal(rows()[0].children[0].style.background, '#123456', 'the badge has its marker\'s colour');
  const marks = drawn.at(-1).features.map((f) => [f.properties.route, f.properties.size]);
  assert.deepEqual(marks, [['15', 12], ['15L', 12], ['16', 12], ['15', 12]], 'every route has its marker before a route has a second, all one size (#535)');
  assert.ok(calls.includes('quiet:true'), 'the map steps back');
  assert.equal(els.line.classList.contains('sr'), true, 'the sentence stays for screen readers only once the list shows');
  go.exit();
  assert.ok(calls.includes('clear'));
  assert.equal(els.strip.hidden, true);
  assert.equal(els.strip.children.length, 0);
});

test('tapping a row picks the bus being caught: first row, pressed; tapping again lets go', async () => {
  const { go, drawn, rows } = rig(async () => ({ features: [] }), [bus('a', '15', 400), bus('b', '15L', 800), bus('d', '16', 1200)], { list: true });
  await go.enter();
  rows()[2].on.click[0]();
  assert.deepEqual(rows().map((b) => [b.dataset.route, b.attrs['aria-pressed']]), [['16', 'true'], ['15', 'false'], ['15L', 'false']]);
  assert.deepEqual(drawn.at(-1).features.map((f) => [f.properties.route, f.properties.size]), [['16', 12], ['15', 12], ['15L', 12]], 'the picked bus is first, still the same pill size (#535)');
  rows()[0].on.click[0]();
  assert.deepEqual(rows().map((b) => [b.dataset.route, b.attrs['aria-pressed']]), [['15', 'false'], ['15L', 'false'], ['16', 'false']]);
  assert.equal(drawn.at(-1).features[0].properties.route, '15');
  go.exit();
});

test('a refresh with nothing new leaves the list alone, and the quiet map is set once, not on every refresh', async () => {
  const { go, els, calls } = rig(async () => ({ features: [] }), [bus('a', '15', 300)], { list: true });
  await go.enter();
  const swaps = els.strip.swaps, quiets = calls.filter((c) => c === 'quiet:true').length;
  go.update();
  assert.equal(els.strip.swaps, swaps, 'the list is not rebuilt, so a reader keeps their place');
  assert.equal(calls.filter((c) => c === 'quiet:true').length, quiets, 'the quiet map is not set again on a refresh (install() does it for a new drawing)');
  go.exit();
});

test('the search opens while it has the focus and folds away after; leaving Go takes the listeners with it', async () => {
  const { go, els, rootClasses } = rig(async () => ({ features: [] }));
  await go.enter();
  assert.ok(rootClasses.has('go') && !rootClasses.has('go-search'));
  els.finder.on.focusin[0]();
  assert.ok(rootClasses.has('go-search'));
  els.finder.on.focusout[0]();
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(!rootClasses.has('go-search'));
  els.finder.on.focusin[0]();
  go.exit();
  assert.ok(!rootClasses.has('go') && !rootClasses.has('go-search'));
  assert.equal(els.finder.on.focusin.length + els.finder.on.focusout.length, 0);
});

test('dismissing Go search folds it to the round button and drops the field\'s focus (#976)', async () => {
  const { go, els, rootClasses } = rig(async () => ({ features: [] }));
  await go.enter();
  els.finder.on.focusin[0]();
  assert.ok(rootClasses.has('go-search'));
  const input = node('input');
  let blurred = 0;
  input.blur = () => { blurred++; };
  els.finder.append(input);
  go.dismissSearch();
  assert.equal(blurred, 1, 'the field is blurred, so a phone puts its keyboard away');
  assert.ok(!rootClasses.has('go-search'), 'and the search folds back to its button');
  go.exit();
  go.dismissSearch();
  assert.equal(blurred, 1, 'outside Go there is nothing to dismiss');
});

test('the map padding follows the list as it grows; a marker stays at its vehicle even where the list covers it', async () => {
  const vehicles = [];
  const { go, els, drawn, pads, eases } = rig(async () => ({ features: [] }), vehicles, { list: true, grants: false }); // location denied: Go does not wait for a position
  const rect = (top, bottom) => () => ({ top, bottom, left: 0, right: 375, width: 375, height: bottom - top });
  els.control.getBoundingClientRect = rect(12, 56);
  els.strip.getBoundingClientRect = rect(560, 640); // nothing coming yet: a short list
  await go.enter();
  assert.deepEqual(eases.at(-1).padding, { top: 64, bottom: 115, left: 0, right: 0 }, 'the entry move carries the padding');
  vehicles.push({ id: 'a', route: '16', mode: 'bus', at: north(-700), bearing: 0, trip: null }); // 70 px below the rider, heading up to them: y 403
  els.strip.getBoundingClientRect = rect(414, 640); // its row arrives and the list is taller: the map is clear down to y 406
  go.update();
  assert.deepEqual(pads.at(-1), { top: 64, bottom: 261, left: 0, right: 0 }, 'the map is padded for the list as it is now');
  const [f] = drawn.at(-1).features;
  assert.equal(f.properties.route, '16');
  assert.deepEqual(f.geometry.coordinates, vehicles[0].at, 'its marker stays at its vehicle, not moved up out from under the list');
  const n = pads.length;
  go.update();
  assert.equal(pads.length, n, 'an unchanged list does not pad the map again');
  go.exit();
  assert.deepEqual(pads.at(-1), { top: 0, bottom: 0, left: 0, right: 0 });
});

test('location Go turned on goes off when Go is left; location that was on already stays on', async () => {
  const a = rig(async () => ({ features: [] }), [], { grants: true });
  await a.go.enter();
  assert.equal(a.locate.active, true);
  a.go.exit();
  assert.equal(a.locate.active, false, 'Network and Live are left as they were');
  await a.go.enter();
  assert.equal(a.calls.filter((c) => c === 'locate').length, 2, 'the next tap on Go may turn it on again (it asks once each time)');
  a.go.exit();
  const b = rig(async () => ({ features: [] }), [], { grants: true });
  b.locate.active = true; // the rider had it on before Go
  await b.go.enter();
  b.go.exit();
  assert.equal(b.locate.active, true);
  assert.ok(!b.calls.includes('locate-off'));
});

test('a first refresh that fails leaves Go off, with nothing running, so tapping Go again retries', async () => {
  let broken = true;
  const { go, els, calls, locate } = rig(async () => ({ features: [] }), [], { grants: true, breaks: () => broken });
  await go.enter();
  assert.equal(go.on, false);
  assert.match(els.line.textContent, /Tap Go to try again/);
  assert.equal(calls.filter((c) => c.startsWith('on:')).length, calls.filter((c) => c.startsWith('off:')).length, 'every listener put on the map was taken off');
  assert.ok(calls.includes('clear'));
  assert.equal(locate.active, false);
  broken = false;
  await go.enter();
  assert.equal(go.on, true);
  go.exit();
});

test('every vehicle of the feed has a Go marker at any zoom, off screen too: zoom is the layers\' business, not code', async () => {
  const vs = [bus('a', '15', 400), { ...bus('b', '20', 900), bearing: 0 }, bus('far', '30', 40000)]; // b is heading away; far is well off any screen
  for (const zoom of [15, 10]) {
    const r = rig(async () => ({ features: [] }), vs, { zoom });
    await r.go.enter();
    assert.deepEqual(r.drawn.at(-1).features.map((f) => [f.properties.route, !!f.properties.rest]), [['15', false], ['20', true], ['30', true]], `z${zoom}`);
    r.go.exit();
  }
});

test('panning and zooming run nothing of Go\'s: only the stop of a move is heard, and it draws nothing when nothing changed (#469)', async () => {
  const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)]);
  await r.go.enter();
  assert.deepEqual(Object.keys(r.handlers).sort(), ['moveend', 'movestart'], 'no move, zoom or render listener');
  const n = r.drawn.length;
  r.handlers.movestart({ originalEvent: {} });
  r.handlers.moveend();
  assert.equal(r.drawn.length, n, 'a pan draws nothing');
  r.feed();
  assert.equal(r.drawn.length, n + 1, 'a feed update draws once, from Live\'s refresh');
  r.feed();
  assert.equal(r.drawn.length, n + 2);
  r.go.exit();
  assert.deepEqual(Object.keys(r.handlers), [], 'leaving takes the listeners with it');
});

test('entering Go is one camera move: centre, zoom and padding together, with location on and with it off (#469)', async () => {
  for (const grants of [true, false]) {
    const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)], { grants, zoom: 10 });
    await r.go.enter();
    const moves = r.starts.filter((x) => !x.hold).length + r.eases.length;
    assert.equal(moves, 1, `location ${grants ? 'on' : 'off'}`);
    const move = grants ? r.starts.find((x) => !x.hold) : r.eases[0];
    assert.ok(move.zoom >= 13 && move.zoom <= 14.5, 'it carries the opening zoom (fitted to the nearest vehicles, never further out than z13)');
    assert.equal(move.padding.top, 8, 'and the padding, known before it starts');
    if (grants) assert.ok(r.starts[0].hold, 'the rider is asked first, without moving the camera');
    r.feed(); r.feed();
    assert.equal(r.starts.filter((x) => !x.hold).length + r.eases.length, 1, 'later updates never move the camera');
    r.go.exit();
  }
});

test('#522: a fix that arrives after the entry wait (slow first grant) still centres and zooms on the rider, through locate', async () => {
  // grants unset: locate stays inactive with no fix and no denial — the prompt
  // is still unanswered when Go's entry wait runs out.
  const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)], { zoom: 10 });
  const realNow = Date.now;
  try {
    await r.go.enter();
    assert.equal(r.eases.length + r.starts.filter((x) => !x.hold).length, 0, 'no camera move while the rider position is pending');
    Date.now = () => realNow() + 10000; // past ENTRY_WAIT_MS, as on iOS when the rider answers the prompt slowly
    r.feed(); // entryStep times out and commits
    const armed = r.starts.filter((x) => !x.hold);
    assert.equal(armed.length, 1, 'the entry move is handed to locate, so its late fix centres on the rider');
    assert.ok(armed[0].zoom >= 13 && armed[0].zoom <= 14.5, 'and carries Go\'s zoom');
    assert.equal(r.eases.length, 0, 'not spent on a plain move to the map centre');
    // the late fix arriving: locate (holding cleared by that start) centres on it
    r.locate.active = true; r.locate.lastCentre = here;
    r.locate.start(armed[0]);
    assert.equal(r.starts.filter((x) => !x.hold).length, 2, 'locate re-centres on the rider once the fix lands');
  } finally { Date.now = realNow; }
  r.go.exit();
});

test('the move waits for the first vehicles, and only so long (#469)', async () => {
  const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)], { version: 0, grants: true });
  await r.go.enter();
  const moves = () => r.starts.filter((x) => !x.hold).length + r.eases.length; // with location on, the move goes through locate
  assert.equal(moves(), 0, 'no vehicles yet: not moved');
  r.feed();
  assert.equal(moves(), 1, 'the first update lets it go');
  r.go.exit();
});

test('offline, Go says so instead of a count (#1019, #1020)', async () => {
  const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)], { online: false, grants: false });
  try {
    await r.go.enter();
    assert.match(r.els.line.textContent, /You’re offline/);
    assert.doesNotMatch(r.els.line.textContent, /heading this way|nothing/);
    assert.equal(r.els.line.classList.contains('sr'), false, 'said on the screen, not only announced');
    assert.equal(r.drawn.at(-1).features[0].properties.stale, true, 'its markers are not drawn as live');
  } finally { r.go.exit(); }
});

test('a feed that never connects says so, instead of "nothing heading this way" (#1019)', async () => {
  const realNow = Date.now;
  const r = rig(async () => ({ features: [] }), [], { feedAt: null, grants: false });
  try {
    await r.go.enter();
    assert.match(r.els.line.textContent, /Loading live positions/);
    Date.now = () => realNow() + 10_001;
    r.go.update();
    assert.match(r.els.line.textContent, /Live positions aren’t loading right now/);
    assert.doesNotMatch(r.els.line.textContent, /nothing heading this way/);
    assert.equal(r.els.line.classList.contains('sr'), false, 'the words are on the screen, not only announced');
  } finally { Date.now = realNow; r.go.exit(); }
});

test('after the feed drops Go ages its last positions: markers stay put and faded, no count is claimed (#1019)', async () => {
  const vs = [bus('a', '15', 400), bus('b', '20', 900)];
  const started = Math.floor(Date.now() / 1000);
  const r = rig(async () => ({ features: [] }), vs, { feedAt: () => started, list: true });
  await r.go.enter();
  assert.deepEqual(r.rows().map((b) => b.dataset.route), ['15', '20']);
  assert.ok(r.drawn.at(-1).features.every((f) => f.properties.stale === false));
  const realNow = Date.now;
  try {
    Date.now = () => (started + 300) * 1000;
    r.feed();
    assert.match(r.els.line.textContent, /Live positions last updated 5 min ago/);
    assert.doesNotMatch(r.els.line.textContent, /heading this way/);
    assert.deepEqual(r.rows(), [], 'frozen buses make no list rows');
    const marks = r.drawn.at(-1).features;
    assert.deepEqual(marks.map((f) => f.properties.id), ['a', 'b'], 'none hidden');
    for (const f of marks) {
      assert.equal(f.properties.stale, true);
      assert.deepEqual(f.geometry.coordinates, vs.find((v) => v.id === f.properties.id).at, 'at its true last position');
    }
  } finally { Date.now = realNow; r.go.exit(); }
});

test('a feed that drops right after a snapshot stops Go’s count at once, not after the stale grace (#1142)', async () => {
  const started = Math.floor(Date.now() / 1000);
  let trouble = false;
  const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)], { feedAt: () => started, trouble: () => trouble, grants: false });
  await r.go.enter();
  assert.match(r.els.line.textContent, /1 heading this way/, 'a current snapshot is counted');
  assert.ok(r.drawn.at(-1).features.every((f) => f.properties.stale === false));
  trouble = true;
  r.refresh(); // the socket closed: Live's refresh, the snapshot still fresh by its timestamp
  assert.match(r.els.line.textContent, /aren’t loading\. Showing the last positions/);
  assert.doesNotMatch(r.els.line.textContent, /heading this way/);
  assert.equal(r.els.line.classList.contains('sr'), false, 'said on the screen, not only announced');
  assert.ok(r.drawn.at(-1).features.every((f) => f.properties.stale === true), 'markers read as stale');
  trouble = false;
  r.feed(); // a new snapshot arrived
  assert.match(r.els.line.textContent, /1 heading this way/, 'a current feed counts again');
  r.go.exit();
});

test('a stale feed without the list shows the age line on screen (#1019)', async () => {
  const started = Math.floor(Date.now() / 1000);
  const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)], { feedAt: () => started, grants: false });
  await r.go.enter();
  assert.equal(r.els.line.classList.contains('sr'), true, 'fresh: the sentence is for screen readers, as before');
  const realNow = Date.now;
  try {
    Date.now = () => (started + 300) * 1000;
    r.feed();
    assert.match(r.els.line.textContent, /5 min ago/);
    assert.equal(r.els.line.classList.contains('sr'), false);
  } finally { Date.now = realNow; r.go.exit(); }
});

test('the line ages to stale on Live’s refresh even with no feed update (#1019)', async () => {
  const started = Math.floor(Date.now() / 1000);
  const r = rig(async () => ({ features: [] }), [bus('a', '15', 400)], { feedAt: () => started, grants: false });
  await r.go.enter();
  assert.equal(r.els.line.classList.contains('sr'), true);
  const realNow = Date.now;
  try {
    Date.now = () => (started + 130) * 1000;
    r.refresh(); // Live's 5 s refresh, the feed unchanged
    assert.match(r.els.line.textContent, /2 min ago/);
    assert.equal(r.els.line.classList.contains('sr'), false);
  } finally { Date.now = realNow; r.go.exit(); }
});
