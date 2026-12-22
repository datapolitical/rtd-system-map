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
// The opening frame's own set (#587 bundle): our static graph (main.js and what it
// imports statically — style, fit, view, drawing-handoff, zoomin, keepout, route-ends,
// route-stops, startup, color, lang, and the pmtiles loader, #967) as one minified
// bundle, plus MapLibre, which stays external (it derives its worker URL from its own
// location). The sources stay the tested modules; scripts/bundle-first.mjs packs them
// and publish-check fails a stale bundle.
const FIRST_FRAME = [
  '/vendor/maplibre-gl.mjs',
  '/js/sheets/first.js',
];

test('the preload list holds only what the first frame draws', () => {
  for (const pathName of DEFERRED) {
    assert.ok(!preloads.includes(pathName), `${pathName} is not preloaded`);
  }
  for (const pathName of FIRST_FRAME) {
    assert.ok(preloads.includes(pathName), `${pathName} is preloaded`);
  }
});

test('maplibre downloads first; the early work that can wait for it starts after it (#587, #589)', () => {
  // On a slow link every early byte shares the same bandwidth: maplibre-gl.mjs
  // (300 KB) starts fifth but finishes last, after the font, glyph/tile fetches,
  // css and data preloads ahead of it, so rtd:main (which waits for the module
  // graph) lands near 4 s. Measured on the 1.6 Mbps/150 ms/4x-CPU profile
  // (qa/587-load/measure.mjs), priority hints alone did not move it: the bytes
  // had to not start until maplibre was in. So maplibre is preloaded first and
  // high with main.js/style.js, and everything the first frame needs only after
  // the map can run (glyphs, tiles, css, loadlog, the UI font, the meta/sheets
  // preloads) starts when maplibre has downloaded — still before its first use,
  // which is the map's first frame or later. Glyphs fetch at low priority; the
  // opening tiles at normal (default) priority (qa/589-fix: low regressed
  // Typical ready +267 ms); the chrome swaps to Overpass only after the gate
  // (font-display: swap, the .fonts-ready class).
  const link = (href) => html.match(new RegExp(`<link[^>]*href="${href.replaceAll('/', '\\/')}"[^>]*>`))?.[0] ?? '';
  const order = preloads.map((p) => html.indexOf(`href="${p}"`));
  const mlAt = preloads.indexOf('/vendor/maplibre-gl.mjs');
  assert.ok(mlAt >= 0, 'maplibre is preloaded');
  assert.equal(order[mlAt], Math.min(...order), 'maplibre is the first preload in the page');
  // #967: both preloads are the first bytes of the head, before the inline scripts, so the
  // preload scanner starts them at once instead of after those scripts run.
  assert.ok(html.indexOf('href="/vendor/maplibre-gl.mjs"') < html.indexOf('<script'), 'maplibre is preloaded before the first inline script');
  assert.ok(html.indexOf('href="/js/sheets/first.js"') < html.indexOf('<script'), 'first.js is preloaded before the first inline script');
  for (const href of ['/vendor/maplibre-gl.mjs', '/js/sheets/first.js']) {
    assert.match(link(href), /fetchpriority="high"/, `${href} preload is high priority (the module graph cannot run without it)`);
  }
  for (const href of ['/data/meta.json', '/data/sheets.json', '/vendor/overpass-latin.woff2']) {
    assert.ok(!preloads.includes(href), `${href} is not preloaded ahead of maplibre`);
  }
  assert.match(link('/vendor/maplibre-gl.css'), /rel="preload"[^>]*as="style"/, 'maplibre css is preloaded, not applied, in the head');
  assert.match(link('/vendor/maplibre-gl.css'), /fetchpriority="low"/, 'the css preload is low priority, not ahead of maplibre');
  assert.match(html, /if \(css\) css\.rel = 'stylesheet'/, 'the preloaded css becomes the stylesheet when maplibre lands (one fetch, #1131)');
  assert.doesNotMatch(html, /css\.disabled/, 'clearing disabled is not how it is enabled (it fetched the css twice, #1131)');
  assert.match(html, /window\.maplibreLoaded = new Promise/, 'the gate is defined in the head');
  assert.match(html, /e\.name\.endsWith\('\/vendor\/maplibre-gl\.mjs'\)/, 'the gate resolves on maplibre downloading (not on the bundle: first.js lands long before maplibre, and opening the gate then lets glyphs/tiles steal its bandwidth — measured +540 ms, #587)');
  assert.match(html, /window\.maplibreLoaded\.then\(\(\) => \{[^}]*fonts-ready/, 'the UI font class is added when maplibre lands');
  assert.match(html, /html\.fonts-ready body \{ font-family: Overpass/, 'the chrome is in Overpass only after the gate');
  assert(
    (html.match(/fetch\(path, \{ priority: 'low' \}\)/g) || []).length >= 1,
    'the glyph early fetch in the head is low priority',
  );
  // Tiles: the packed ranges are read inside the same gate (their paths come from
  // #poster there), at normal (default) priority — never low (which regressed
  // Typical ready, qa/589-fix) and never ahead of the gate. The stamped ranges
  // themselves start at rtd:map-made, from main.js, at 'high': started at the gate
  // they took the pipe from modules main.js still needed (+0.9 s to map-made for a
  // 1.2 s shorter sheet chain, post-main profile).
  assert.match(html, /maplibreLoaded \?\? Promise\.resolve\(\)\)\.then\(\(\) => \{[\s\S]*?stampedRanges/, 'the packed tile warm-up runs inside the gate');
  assert.match(html, /\(url, range, priority = 'default'\)/, 'the packed tile range fetch is normal priority unless asked otherwise');
  assert.match(html, /rangeFetch\(`\/tiles\/\$\{file\}`, `bytes=\$\{start\}-\$\{end\}`, 'high'\)/, 'stamped opening ranges are high priority');
  assert.match(html, /window\.__startEarlyTiles = startDirect/, 'the stamped ranges are exposed for main.js to start');
  assert.match(main, /performance\.mark\('rtd:map-made'\);\s*\/\/[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*window\.__startEarlyTiles\?\.\(\);/, 'main.js starts the stamped ranges at rtd:map-made');
  assert.match(html, /early\[path\] = fetch\(path, \{ priority: 'default' \}\)/, 'the loose tile fetch is normal priority, not low');
  assert.match(html, /font-display: swap/, 'the UI font swaps in, it does not block');
  assert.match(html, /import\('\/js\/loadlog\.js'\)/, 'loadlog loads dynamically, not as a head script');
  assert.doesNotMatch(html, /<script type="module" src="\/js\/loadlog\.js">/, 'loadlog is not a parser-time script');
  assert.match(html, /addEventListener\('sheetsready', startLoadlog/, 'loadlog starts at the first drawn sheet, not before it (#1131)');
  assert.doesNotMatch(html, /maplibreLoaded[\s\S]{0,200}loadlog/, 'loadlog does not ride the maplibre gate (its lang.js import came before the map was ready, #1131)');
  assert.doesNotMatch(html, /^import \{[^}]*\} from '\/js\/sheets\/startup\.js';/m, 'startup.js is not a static import of the boot module (#1131)');
  assert.match(html, /import\('\/js\/sheets\/startup\.js'\)/, 'startup.js loads on the failure path that uses it (#1131)');
  assert.match(html, /fetch\(`\$\{site\}\/data\/programs\.json`, \{ priority: 'low' \}\)/, 'the shader warm-up fetch is low priority');
  assert.doesNotMatch(html, /startWarm/, 'the shader warm-up is not deferred to ready: it compiles for the map\'s first draw (#1131 review, the 280 ms iPhone benefit, 2026-11-26)');
  assert.match(html, /new Worker\(URL\.createObjectURL\(new Blob\(\[`\(\$\{warm\}\)/, 'the shader warm-up worker starts at once, in parallel with the first draw');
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
  const nextAt = main.indexOf('function slotScores(', fnAt);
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

// The first-frame bundle (#587): index.html runs js/sheets/first.js, packed from the
// sources by scripts/bundle-first.mjs. A stale bundle would ship older code than the
// sources beside it, so rebuild in memory and demand byte identity (the same check
// scripts/publish-check.mjs runs at deploy). Dynamic imports must survive as runtime
// imports of the source files (deferred loading, above), and MapLibre must stay
// external or its worker URL breaks (the #587 prototype: worker 404, map never settled).
test('the first-frame bundle is fresh, keeps deferred imports dynamic, and leaves maplibre external (#587)', async () => {
  const [{ bundleFirst }, committed] = await Promise.all([
    import('../scripts/bundle-first.mjs'),
    fs.promises.readFile(path.join(PUBLIC, 'js/sheets/first.js'), 'utf8'),
  ]);
  assert.equal(committed, await bundleFirst(), 'first.js is the current bundle of the sources (run node scripts/bundle-first.mjs)');
  assert.ok(committed.length < 200000, 'the bundle is minified (the unbundled graph is ~230 KB raw)');
  assert.match(committed, /vendor\/maplibre-gl\.mjs/, 'maplibre stays an external import (its worker URL derives from its own location)');
  for (const frag of ['"./pick.js"', '"./say.js"', '"../locate.js"', '"./key.js"', '"./key-slot.js"', '"./faults.js"']) {
    assert.ok(committed.includes(`import(${frag})`), `${frag} is still a dynamic import in the bundle`);
  }
  // #967: the pmtiles loader is needed before the map is made, so it is packed into the
  // first-frame bundle instead of costing a serial module chain after main.js.
  assert.ok(!committed.includes('import("./pmtiles.js")'), 'the pmtiles loader is not a runtime import');
  assert.match(committed, /PMTiles/, 'the pmtiles loader is packed into the bundle');
  assert.doesNotMatch(committed, /maplibre-gl-worker/, 'maplibre code (and its worker derivation) is not packed in');
});
