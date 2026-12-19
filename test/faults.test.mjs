import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialFaultState, recordReport, validateReport } from '../live/src/faults.mjs';
import { browserFamily, createReporter, faultsOff, isTransitGap, watchMap, watchTiles } from '../public/js/sheets/faults.js';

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

test('browser family and the off switch', () => {
  assert.equal(browserFamily('Mozilla/5.0 Chrome/120'), 'chrome');
  assert.equal(browserFamily('Mozilla/5.0 Version/17 Safari/605'), 'safari');
  assert.equal(browserFamily(''), 'other');
  assert.equal(faultsOff('?faults=off'), true);
  assert.equal(faultsOff('?theme=dark'), false);
});
