import test from 'node:test';
import assert from 'node:assert/strict';
import { initGo } from '../public/js/go-view.js';

// A page small enough to read: elements that keep their children, classes, attributes and listeners.
const node = (tag = 'div') => {
  const classes = new Set(), on = {};
  const n = {
    tag, hidden: false, textContent: '', children: [], dataset: {}, style: {}, attrs: {}, offsetHeight: 0, on,
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c) },
    get className() { return [...classes].join(' '); }, set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => classes.add(x)); },
    append(...c) { n.children.push(...c); }, replaceChildren(...c) { n.children = c; n.swaps = (n.swaps ?? 0) + 1; },
    setAttribute(k, v) { n.attrs[k] = v; }, addEventListener(k, f) { (on[k] ??= []).push(f); }, removeEventListener(k, f) { on[k] = (on[k] ?? []).filter((x) => x !== f); },
    all() { return n.children.flatMap((c) => [c, ...c.all()]); },
    querySelectorAll: (sel) => n.all().filter((c) => c.tag === sel),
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

const rig = (loadStops, vehicles = []) => {
  const calls = [], drawn = [];
  const rootClasses = new Set();
  const root = { style: { removeProperty() {}, setProperty() {} }, classList: { add: (...c) => c.forEach((x) => { rootClasses.add(x); calls.push(`root+${x}`); }), remove: (...c) => c.forEach((x) => { rootClasses.delete(x); calls.push(`root-${x}`); }) } };
  const els = { root, line: node('p'), strip: node(), control: node(), finder: node('form') };
  els.line.hidden = true; els.strip.hidden = true;
  // 10 px a 100 m, the rider at the middle of a 375 x 667 screen.
  const project = (at) => ({ x: 187, y: 333 - (at[1] - here[1]) * 111195 / 10 });
  const map = { getZoom: () => 15, getCenter: () => ({ toArray: () => here }), on: (n) => calls.push(`on:${n}`), off: (n) => calls.push(`off:${n}`), easeTo() {}, setPadding() {},
    getContainer: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 667, height: 667, width: 375 }) }), project, unproject: ([x, y]) => ({ lng: x, lat: y }) };
  const live = { go: { fade: (v) => calls.push(`fade:${v}`), quiet: (v) => calls.push(`quiet:${v}`), clear: () => calls.push('clear'), draw: (d) => drawn.push(d), fill: () => '#123456', vehicles: () => vehicles, alerts: () => [] } };
  const locate = { active: false, lastCentre: null, denied: false, start: () => calls.push('locate') };
  const liveCode = { watcher: () => { calls.push('watcher'); return { watch() {}, state: () => null }; }, fresh: () => false, liveFor: () => null };
  const go = initGo({ map, live, locate, loadStops, liveCode, streamUrl: 'wss://x/', els });
  const rows = () => els.strip.querySelectorAll('button');
  return { go, calls, els, drawn, rows, rootClasses };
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

test('Go shows one list, a row a route, and the same vehicles as markers with the first one large', async () => {
  const { go, els, drawn, rows, calls } = rig(async () => ({ features: [] }), [bus('a', '15', 400), bus('b', '15L', 800), bus('c', '15', 1200), bus('d', '16', 1600)]);
  await go.enter();
  assert.equal(els.strip.hidden, false);
  assert.deepEqual(rows().map((b) => b.dataset.route), ['15', '15L', '16'], 'no route twice');
  assert.deepEqual(rows().map((b) => b.attrs['aria-pressed']), ['false', 'false', 'false']);
  const row = rows()[0].children.map((c) => c.textContent);
  assert.deepEqual([row[0], row[1]], ['15', 'Southbound'], 'the badge and which way it is going');
  assert.equal(rows()[0].children[0].style.background, '#123456', 'the badge has its marker\'s colour');
  const marks = drawn.at(-1).features.map((f) => [f.properties.route, f.properties.size]);
  assert.deepEqual(marks, [['15', 13], ['15L', 11], ['16', 11], ['15', 11]], 'every route has its marker before a route has a second');
  assert.ok(calls.includes('quiet:true'), 'the map steps back');
  assert.equal(els.line.classList.contains('sr'), true, 'the sentence stays for screen readers only once the list shows');
  go.exit();
  assert.ok(calls.includes('clear'));
  assert.equal(els.strip.hidden, true);
  assert.equal(els.strip.children.length, 0);
});

test('tapping a row picks the bus being caught: first row, pressed, the large marker; tapping again lets go', async () => {
  const { go, drawn, rows } = rig(async () => ({ features: [] }), [bus('a', '15', 400), bus('b', '15L', 800), bus('d', '16', 1200)]);
  await go.enter();
  rows()[2].on.click[0]();
  assert.deepEqual(rows().map((b) => [b.dataset.route, b.attrs['aria-pressed']]), [['16', 'true'], ['15', 'false'], ['15L', 'false']]);
  assert.deepEqual(drawn.at(-1).features.map((f) => [f.properties.route, f.properties.size]), [['16', 13], ['15', 11], ['15L', 11]]);
  rows()[0].on.click[0]();
  assert.deepEqual(rows().map((b) => [b.dataset.route, b.attrs['aria-pressed']]), [['15', 'false'], ['15L', 'false'], ['16', 'false']]);
  assert.equal(drawn.at(-1).features[0].properties.route, '15');
  go.exit();
});

test('a refresh with nothing new leaves the list alone, and the map quiet', async () => {
  const { go, els, calls } = rig(async () => ({ features: [] }), [bus('a', '15', 300)]);
  await go.enter();
  const swaps = els.strip.swaps, quiets = calls.filter((c) => c === 'quiet:true').length;
  go.update();
  assert.equal(els.strip.swaps, swaps, 'the list is not rebuilt, so a reader keeps their place');
  assert.equal(calls.filter((c) => c === 'quiet:true').length, quiets + 1, 'the quiet map is set again on every refresh');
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
