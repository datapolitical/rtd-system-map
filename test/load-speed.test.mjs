import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Load speed (Principle 2: every pan, zoom and tap answers at once): modules
// the first frame does not draw must not ride the preload list or the static
// import graph ahead of maplibre/main.js. They load after sheetsready or on
// first use (main.js), so a rider's first frame is not queued behind them.
// These tests fail on the pre-deferral tree: index.html preloaded them and
// main.js imported them statically.
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
const main = fs.readFileSync(path.join(PUBLIC, 'js/sheets/main.js'), 'utf8');
const headers = fs.readFileSync(path.join(PUBLIC, '_headers'), 'utf8');
const preloads = [...html.matchAll(/<link rel="(?:modulepreload|preload)" href="([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));

// Deferred: not needed before the opening sheet is drawn (tap-time words,
// the Key panel, the stop-group key's scoring, faults observation, locate's
// button, and the small modules only they pull in).
const DEFERRED = [
  '/js/live-phrases.js',
  '/js/sheets/address.js',
  '/js/sheets/say.js',
  '/js/sheets/pick.js',
  '/js/sheets/key.js',
  '/js/sheets/key-slot.js',
  '/js/sheets/faults.js',
  '/js/locate.js',
  '/js/often.js',
  '/js/frequency.js',
];
// The opening frame's own set: what mapStyle and the map constructor draw with.
const FIRST_FRAME = [
  '/js/sheets/main.js',
  '/vendor/maplibre-gl.mjs',
  '/js/sheets/style.js',
  '/js/sheets/drawing-handoff.js',
  '/js/sheets/fit.js',
  '/js/sheets/view.js',
  '/js/sheets/keepout.js',
  '/js/sheets/zoomin.js',
  '/js/color.js',
  '/js/route-stops.js',
  '/js/sheets/route-ends.js',
];

test('the preload list holds only what the first frame draws', () => {
  for (const pathName of DEFERRED) {
    assert.ok(!preloads.includes(pathName), `${pathName} is not preloaded`);
  }
  for (const pathName of FIRST_FRAME) {
    assert.ok(preloads.includes(pathName), `${pathName} is preloaded`);
  }
});

test('maplibre first; glyphs/tiles/font wait for it (#589)', () => {
  // On a first visit the opening tiles (207 KB), glyphs (77 KB) and font (39 KB) started
  // at page load and shared one throttled connection with the module graph: at Fast 4G
  // rtd:main waited behind them (qa/589-fix; baseline PR #707 qa/589-measure). Priority
  // hints alone did not move the graph under aggregate throttling (measured, #587), so
  // maplibre/main/style preload first at fetchpriority=high and the early work the first
  // frame needs only after the map can run (glyphs, opening tiles, UI font) starts when
  // maplibre has downloaded — still before its first use (main.js falls back to fetching
  // glyphs/tiles itself if ever asked earlier).
  const link = (href) => html.match(new RegExp(`<link[^>]*href="${href.replaceAll('/', '\\/')}"[^>]*>`))?.[0] ?? '';
  const order = preloads.map((p) => html.indexOf(`href="${p}"`));
  const mlAt = preloads.indexOf('/vendor/maplibre-gl.mjs');
  assert.ok(mlAt >= 0, 'maplibre is preloaded');
  assert.equal(order[mlAt], Math.min(...order), 'maplibre is the first preload in the page');
  for (const href of ['/vendor/maplibre-gl.mjs', '/js/sheets/main.js', '/js/sheets/style.js']) {
    assert.match(link(href), /fetchpriority="high"/, `${href} preload is high priority (the module graph cannot run without it)`);
  }
  assert.ok(!preloads.includes('/vendor/overpass-latin.woff2'), 'the UI font is not preloaded ahead of maplibre');
  assert.match(html, /window\.maplibreLoaded = new Promise/, 'the gate is defined in the head');
  assert.match(html, /e\.name\.endsWith\('\/vendor\/maplibre-gl\.mjs'\)/, 'the gate resolves on maplibre downloading');
  assert.match(html, /maplibreLoaded\.then\(\(\) => \{[^}]*fonts-ready/, 'glyphs and the font class start at the gate');
  assert.match(html, /html\.fonts-ready body \{ font-family: Overpass/, 'the chrome is in Overpass only after the gate');
  assert.match(html, /fetch\(path, \{ priority: 'low' \}\)/, 'the glyph fetches are low priority');
  assert.match(html, /await \(window\.maplibreLoaded/, 'the opening-tile fetch awaits the gate');
  assert.match(html, /fetch\(`\$\{site\}\/data\/programs\.json`, \{ priority: 'low' \}\)/, 'the shader warm-up fetch is low priority');
});

test('main.js loads the deferred modules dynamically, not statically', () => {
  // Static imports of deferred modules would put them back on the critical path.
  for (const name of ['pick.js', 'say.js', 'address.js', 'live-phrases.js', 'locate.js', 'key.js', 'key-slot.js', 'faults.js']) {
    assert.doesNotMatch(main, new RegExp(`^import[^;]*from\\s+'[^']*${name.replace('.', '\\.')}';`, 'm'), `${name} is not a static import`);
  }
  // And each is reached by a dynamic import, so the control still loads on use.
  for (const frag of ["import('./pick.js')", "import('./say.js')", "import('./address.js')", "import('../live-phrases.js')", "import('../locate.js')", "import('./key.js')", "import('./key-slot.js')", "import('./faults.js')"]) {
    assert.ok(main.includes(frag), `${frag} loads it dynamically`);
  }
});

test('deferred loading starts only after the first frame (sheetsready)', () => {
  assert.match(main, /addEventListener\('sheetsready'/, 'a sheetsready listener starts deferred work');
  assert.match(main, /once\('load',[\s\S]*?loadPick\(\)[\s\S]*?loadSay\(\)/, 'the load handler kicks off the deferred loads after rtd:load');
});

test('a failed deferred import clears its cached promise so the next use retries', () => {
  // One transient failure must not poison pick/say/key/etc. for the page's
  // life: every loader routes through retryable(), which nulls the cached
  // promise in a catch before rethrowing.
  assert.match(main, /const retryable = /, 'loaders share the retryable wrapper');
  assert.match(main, /\.catch\(\(e\) => \{ set\(null\); throw e; \}\)/, 'rejection clears the cached promise and rethrows');
  assert.match(main, /faultsPromise = null; throw e/, 'faults import also clears on rejection');
});

test('review fixes: first locate tap replays, key-slot loads before its gate, plane constants are static', () => {
  const style = fs.readFileSync(path.join(PUBLIC, 'js/sheets/style.js'), 'utf8');
  const key = fs.readFileSync(path.join(PUBLIC, 'js/sheets/key.js'), 'utf8');
  // A tap during the locate import must replay once init resolves, not vanish.
  assert.match(main, /locateTapPending = true/, 'the pending locate tap is remembered');
  assert.match(main, /locateView\?\.start\(\)/, 'the pending tap is replayed via start()');
  // placeKey must trigger the key-slot load before keyMarkersLive() (false
  // until keySlotCode lands) can return, and re-place when it arrives.
  const placeKeyAt = main.indexOf('function placeKey()');
  const gateAt = main.indexOf('!keyMarkersLive()', placeKeyAt);
  const triggerAt = main.indexOf('loadKeySlot().then(() => placeKey())', placeKeyAt);
  assert.ok(triggerAt > placeKeyAt && triggerAt < gateAt, 'key-slot load triggers before the keyMarkersLive gate');
  // markImage (the missing-image resolver) must not depend on deferred key.js:
  // the shield/plane constants live in static style.js.
  for (const name of ['EXPRESS_SHIELD', 'AIRPORT_PLANE', 'PLANE_PATH']) {
    assert.match(style, new RegExp(`export const ${name} =`), `${name} is exported from style.js`);
    assert.doesNotMatch(key, new RegExp(`export const ${name} =`), `${name} is not defined in deferred key.js`);
  }
  assert.doesNotMatch(main, /keyCode\?\.(?:EXPRESS_SHIELD|AIRPORT_PLANE|PLANE_PATH)/, 'markImage does not read the marks from deferred keyCode');
});

test('slotSourceEntries binds the key-slot entry builders it calls (#573)', () => {
  // slotSourceEntries() scores where the stop-group key may stand on every
  // settle (placeKey -> slotScores). key-slot.js is deferred behind
  // keySlotCode, so each entry builder it calls must be bound from there —
  // a bare call throws "stationEntries is not defined" and the key never
  // appears at a lettered stop.
  const fnAt = main.indexOf('function slotSourceEntries()');
  assert.ok(fnAt >= 0, 'slotSourceEntries exists');
  const nextAt = main.indexOf('function slotScores()', fnAt);
  const body = main.slice(fnAt, nextAt > fnAt ? nextAt : undefined);
  for (const name of ['stationEntries', 'placeEntries', 'hallEntries', 'landmarkEntries', 'routeEntries']) {
    const bound = new RegExp(`const \\{[^}]*\\b${name}\\b[^}]*\\} = keySlotCode`).test(body);
    const prefixed = body.includes(`keySlotCode.${name}(`);
    assert.ok(bound || prefixed, `${name} is bound from keySlotCode in slotSourceEntries (${name}() is called there)`);
    assert.ok(body.includes(`${name}(`) || body.includes(`keySlotCode.${name}(`), `${name} is still called from slotSourceEntries`);
  }
});

test('no Link header preloads a deferred module past index.html', () => {
  assert.doesNotMatch(headers, /Link:\s*<[^>]*\.(?:js|mjs)>/, 'no JS Link preload in _headers');
  assert.match(headers, /modulepreload/, '_headers names the preload policy');
});

// The dynamic-import promises must resolve to modules that still export what
// main.js calls, so a tap right after first paint works (await the import).
test('deferred modules still export what their callers await', async () => {
  const pick = await import('../public/js/sheets/pick.js');
  assert.equal(typeof pick.pickFrom, 'function');
  assert.equal(typeof pick.pickCard, 'function');
  assert.deepEqual(pick.routeList('0, 1, 15L'), ['0', '1', '15L']);
  const say = await import('../public/js/sheets/say.js');
  assert.equal(say.routeName({ mode: 'rail', route: 'A' }), 'A Line');
  assert.equal(say.routeName({ mode: 'bus', route: '15' }), 'Route 15');
  const address = await import('../public/js/sheets/address.js');
  assert.equal(address.readView('#10/39.7/-105.0')?.zoom, 10);
  const phrases = await import('../public/js/live-phrases.js');
  assert.equal(typeof phrases.onLivePhrases, 'function');
  const locate = await import('../public/js/locate.js');
  assert.equal(typeof locate.initLocate, 'function');
  assert.equal(locate.keyBottomAnchor({ stepsTop: 700, locateTop: 600 }), 600);
  const key = await import('../public/js/sheets/key.js');
  assert.equal(typeof key.keySections, 'function');
  const slot = await import('../public/js/sheets/key-slot.js');
  assert.equal(typeof slot.chooseSlot, 'function');
  const faults = await import('../public/js/sheets/faults.js');
  assert.equal(faults.faultsOff('?faults=off'), true);
});
