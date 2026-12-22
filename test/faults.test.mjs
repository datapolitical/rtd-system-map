import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faultAlert, initialFaultState, recordReport, validateReport } from '../live/src/faults.mjs';
import { OFF_FLAG, browserFamily, createReporter, faultsOff, isTransitGap, requestKind, watchMap, watchTiles } from '../public/js/sheets/faults.js';

const good = (over = {}) => ({
  kind: 'js-error', zoom: 12.3456, centre: [-104.98765, 39.73924], drawing: '2', tiles: { loaded: 10, pending: 2 },
  theme: 'dark', viewport: [390, 844], browser: 'safari', commit: 'abc123', detail: 'TypeError', ms: null, ...over,
});

test('collector accepts a well-formed report and rounds centre and zoom', () => {
  const r = validateReport(good());
  assert.deepEqual(r.centre, [-104.988, 39.739]);
  assert.equal(r.zoom, 12.35);
});

test('collector rejects malformed and oversized-field reports, and drops extra fields', () => {
  assert.equal(validateReport(good({ kind: 'nope' })), null);
  assert.equal(validateReport(good({ centre: [-999, 0] })), null);
  assert.equal(validateReport(good({ zoom: '12' })), null);
  assert.equal(validateReport(good({ commit: 'x'.repeat(65) })), null);
  assert.equal(validateReport(null), null);
  assert.equal(validateReport([good()]), null);
  const r = validateReport(good({ ip: '1.2.3.4', cookies: 'secret' }));
  assert.equal('ip' in r, false);
  assert.equal('cookies' in r, false);
});

test('collector dedupes by kind and build, and alerts on a new kind', () => {
  const state = initialFaultState();
  const first = recordReport(state, validateReport(good()), 1000, 'a');
  assert.equal(first.status, 201);
  assert.ok(first.alert, 'first kind alerts');
  assert.equal(recordReport(state, validateReport(good()), 2000, 'a').status, 200, 'same kind+build deduped');
  assert.equal(state.reports.length, 1);
  const other = recordReport(state, validateReport(good({ kind: 'stall', commit: 'def' })), 3000, 'b');
  assert.equal(other.status, 201);
});

test('collector rate-limits one reporter', () => {
  const state = initialFaultState();
  let statuses = [];
  for (let i = 0; i < 22; i++) statuses.push(recordReport(state, validateReport(good({ commit: `c${i}` })), 1000 + i, 'spammer').status);
  assert.ok(statuses.includes(429));
  assert.equal(recordReport(state, validateReport(good({ commit: 'z' })), 1000, 'someone-else').status, 201);
});

test('collector stays quiet inside the cooldown and alerts again after it', () => {
  const state = initialFaultState();
  assert.ok(recordReport(state, validateReport(good({ commit: 'a' })), 0, 'x').alert);
  const quiet = recordReport(state, validateReport(good({ kind: 'tile-slow', commit: 'b' })), 60_000, 'y');
  assert.equal(quiet.alert, null, 'a second kind inside the hour does not push again');
  const later = recordReport(state, validateReport(good({ kind: 'tile-failed', commit: 'c' })), 3_700_000, 'z');
  assert.ok(later.alert, 'a new kind after the cooldown alerts');
});

test('reporter dedupes by kind, caps per load, and rounds like the collector', () => {
  const sent = [];
  const reporter = createReporter({
    send: (p) => { sent.push(p); return Promise.resolve(); },
    context: () => ({ zoom: 12.3456, centre: [-104.98765, 39.73924], drawing: 2, tilesLoaded: 5, tilesPending: 1, theme: 'light', viewport: [390.7, 844.2], ua: 'Mozilla/5.0 Safari/605', commit: 'abc' }),
  });
  reporter.report('js-error'); reporter.report('js-error');
  reporter.report('stall'); reporter.report('tile-slow'); reporter.report('tile-failed');
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[0].centre, [-104.988, 39.739]);
  assert.equal(sent[0].browser, 'safari');
  assert.deepEqual(sent.map((p) => p.kind), ['js-error', 'stall', 'tile-slow']);
});

test('#304 rule: base drawn but no transit is a gap; no base is not', () => {
  assert.equal(isTransitGap({ base: 3, rail: 0, bus: 0 }), true);
  assert.equal(isTransitGap({ base: 0, rail: 0, bus: 0 }), false);
  assert.equal(isTransitGap({ base: 3, rail: 1, bus: 0 }), false);
});

test('tile watcher reports failures and slow tiles, passes results through', async () => {
  const kinds = [];
  const reporter = { report: (kind) => kinds.push(kind) };
  let t = 0;
  const ok = watchTiles(reporter, { now: () => (t += 4000), fetchImpl: async () => ({ ok: true }) });
  await ok('https://x/tiles/sheet-2/1/2/3.pbf');
  const bad = watchTiles(reporter, { now: () => t, fetchImpl: async () => { throw new Error('down'); } });
  await assert.rejects(bad('https://x/tiles/sheet-2/1/2/3.pbf'));
  assert.deepEqual(kinds, ['tile-slow', 'tile-failed']);
});

test('watchMap samples a transit gap on a moving render frame (isMoving, no map.moving)', () => {
  const handlers = {};
  const layers = [
    { id: 'ground-0', type: 'fill', source: 'ground' }, { id: 'roads-0', type: 'line', source: 'ground' },
    { id: 'rail-0', type: 'line', source: 'routes-0' }, { id: 'bus-0', type: 'line', source: 'routes-0' },
  ];
  const map = {
    on: (ev, fn) => { handlers[ev] = fn; },
    getStyle: () => ({ layers }), getLayer: () => true,
    isMoving: () => true, // MapLibre here has no moving()
    queryRenderedFeatures: ({ layers: asked }) => asked.filter((id) => !id.startsWith('rail-') && !id.startsWith('bus-')).map((id) => ({ layer: { id } })),
  };
  const kinds = [];
  const stop = watchMap(map, { report: (k) => kinds.push(k) }, { setIntervalImpl: () => 0, clearIntervalImpl: () => {} });
  handlers.render(); handlers.render();
  assert.deepEqual(kinds, [], 'two frames are not yet the #304 fault');
  handlers.render();
  stop();
  assert.deepEqual(kinds, ['transit-gap']);
});

test('the base count follows the per-drawing ground sources main.js installs', () => {
  const handlers = {};
  // main.js copies the ground source per drawing (`ground-<id>`), so the
  // base test must match the family, not the bare `ground` name.
  const layers = [{ id: 'park', type: 'fill', source: 'ground-1' }, { id: 'rail-1', type: 'line', source: 'routes-1' }];
  const map = {
    on: (ev, fn) => { handlers[ev] = fn; },
    getStyle: () => ({ layers }), getLayer: () => true,
    isMoving: () => true,
    queryRenderedFeatures: ({ layers: asked }) => asked.filter((id) => !id.startsWith('rail-')).map((id) => ({ layer: { id } })),
  };
  const kinds = [];
  watchMap(map, { report: (k) => kinds.push(k) }, { setIntervalImpl: () => 0, clearIntervalImpl: () => {} });
  handlers.render(); handlers.render(); handlers.render();
  assert.deepEqual(kinds, ['transit-gap']);
});

test('watchMap reads live layer gates, filters and tile buckets without getStyle or queryRenderedFeatures', () => {
  const handlers = {};
  const layers = {
    park: { id: 'park', type: 'fill', source: 'ground', minzoom: 0, maxzoom: 24 },
    'roads-0': { id: 'roads-0', type: 'line', source: 'ground', minzoom: 0, maxzoom: 24 },
    'rail-0': { id: 'rail-0', type: 'line', source: 'sheet-0', minzoom: 0, maxzoom: 24, filter: ['==', ['get', 'kind'], 'rail'] },
    'bus-0': { id: 'bus-0', type: 'line', source: 'sheet-0', minzoom: 0, maxzoom: 24, filter: ['==', ['get', 'kind'], 'bus'] },
  };
  const bucket = { isEmpty: () => false };
  const tile = { buckets: { park: bucket, 'roads-0': bucket, 'rail-0': bucket, 'bus-0': bucket } };
  const manager = { getRenderableIds: () => ['t0'], getTileByID: () => tile };
  const style = {
    _layers: layers, _order: Object.keys(layers),
    tileManagers: { ground: manager, 'sheet-0': manager },
  };
  const map = {
    on: (ev, fn) => { handlers[ev] = fn; },
    style,
    getZoom: () => 14,
    isMoving: () => true,
    getStyle: () => { throw new Error('moving frames must not serialize the style'); },
    getLayer: () => true,
    queryRenderedFeatures: () => { throw new Error('moving frames must not query every rendered feature'); },
  };
  const kinds = [];
  const stop = watchMap(map, { report: (k) => kinds.push(k) }, { setIntervalImpl: () => 0, clearIntervalImpl: () => {} });
  for (let i = 0; i < 5; i++) handlers.render();
  assert.deepEqual(kinds, [], 'healthy frames stay quiet');

  // The injected gap removes rail and bus with a false filter; stale tile
  // buckets still exist, so the live filter state must count as no transit.
  layers['rail-0'].filter = ['boolean', false];
  layers['bus-0'].filter = ['boolean', false];
  handlers.render(); handlers.render();
  assert.deepEqual(kinds, [], 'two false-filter frames are not yet sustained');
  handlers.render();
  stop();
  assert.deepEqual(kinds, ['transit-gap']);

  // Style events drop the cached layer lists for the next style.
  layers['rail-0'].filter = ['boolean', false];
  const nextLayers = {
    park: layers.park,
    'rail-0': { ...layers['rail-0'], filter: ['boolean', true] },
    'bus-0': { ...layers['bus-0'], filter: ['boolean', true] },
  };
  const nextTile = { buckets: { 'rail-0': bucket, 'bus-0': bucket } };
  const nextManager = { getRenderableIds: () => ['t1'], getTileByID: () => nextTile };
  style._layers = nextLayers;
  style._order = Object.keys(nextLayers);
  style.tileManagers = { ground: manager, 'sheet-0': nextManager };
  handlers['style.load']();
  const kinds2 = [];
  const stop2 = watchMap(map, { report: (k) => kinds2.push(k) }, { setIntervalImpl: () => 0, clearIntervalImpl: () => {} });
  handlers.render(); handlers.render(); handlers.render();
  stop2();
  assert.deepEqual(kinds2, [], 'the new style has stackable buckets');
});

test('browser family and the off switch', () => {
  assert.equal(browserFamily('Mozilla/5.0 Chrome/120'), 'chrome');
  assert.equal(browserFamily('Mozilla/5.0 Version/17 Safari/605'), 'safari');
  assert.equal(browserFamily(''), 'other');
  assert.equal(faultsOff('?faults=off'), true);
  assert.equal(faultsOff('?theme=dark'), false);
});

test('the checks’ pre-load flag turns reporting off without changing the address', () => {
  // qa/lib/faults.mjs sets window[OFF_FLAG] in an init script; the page reads
  // it by default. The address keeps selecting what the check measures.
  assert.equal(faultsOff('?theme=dark', true), true);
  assert.equal(faultsOff('', true), true);
  assert.equal(faultsOff('?faults=off', false), true);
  assert.equal(faultsOff('?theme=dark', false), false);
});

test('a fetch is named by what it is: tile, data file or other', () => {
  assert.equal(requestKind('https://x/tiles/sheet-2/12/853/1553.pbf'), 'tile');
  assert.equal(requestKind('https://x/tiles/sheet-2.pmtiles'), 'tile');
  assert.equal(requestKind('https://x/data/departures/index.json'), 'data');
  // No server address is named here: the base is a placeholder, the path is what counts.
  assert.equal(requestKind('https://map.invalid/deploy-manifest.json'), 'data');
  assert.equal(requestKind('https://x/live/stream'), 'other');
});

test('a failed data file reports data-failed with the file; a failed tile stays tile-failed', async () => {
  const reports = [];
  const reporter = { report: (kind, extra) => reports.push({ kind, ...extra }) };
  const failing = watchTiles(reporter, { now: () => 0, fetchImpl: async (url) => { throw new TypeError(`blocked ${url}`); } });
  await assert.rejects(failing('https://x/data/departures/index.json?v=2'), /blocked/);
  await assert.rejects(failing('https://x/tiles/sheet-2/12/853/1553.pbf'), /blocked/);
  assert.deepEqual(reports.map((r) => r.kind), ['data-failed', 'tile-failed']);
  assert.equal(reports[0].detail, 'data/departures/index.json', 'the file is named, without its query');
});

test('the alert text names the failed file', () => {
  const report = validateReport(good({ kind: 'data-failed', detail: 'data/departures/index.json' }));
  const alert = faultAlert(report, 8);
  assert.match(alert.message, /Latest: data-failed \(data\/departures\/index\.json\) at zoom 12\.35/);
  const plain = faultAlert(validateReport(good({ kind: 'stall', detail: null })), 1);
  assert.match(plain.message, /Latest: stall at zoom/);
});