import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { initLive } from '../public/js/live.js';

// Exercise the controller through its actual button/socket, including map lifecycle events.
// DOM stubs do not stand in for visual or browser accessibility acceptance (Mac captures do).
test('enabling during tile loading and changing theme restore vehicles with recolored images', async (t) => {
  const saved = new Map();
  let map = null;
  const replace = (name, value) => { saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); Object.defineProperty(globalThis, name, { configurable: true, writable: true, value }); };
  t.after(() => { map?.emit('remove'); for (const [name, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]; } });
  const element = () => {
    const classes = new Set(), listeners = new Map();
    return { textContent: '', disabled: true, setAttribute() {}, querySelector: () => label,
      addEventListener: (name, fn) => listeners.set(name, fn), click: () => listeners.get('click')(),
      classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name), add: (...names) => names.forEach((n) => classes.add(n)), contains: (name) => classes.has(name), remove: (...names) => names.forEach((n) => classes.delete(n)) } };
  };
  const label = element(), button = element(), status = element();
  const context = { scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, fillText() {}, arc() {}, closePath() {}, stroke() {}, fill() {},
    getImageData: () => ({ width: 56, height: 56, data: new Uint8ClampedArray(56 * 56 * 4) }) };
  replace('document', { hidden: false, addEventListener() {}, querySelector: (q) => q === '#live-button' ? button : status, createElement: () => ({ getContext: () => context }) });
  replace('location', { href: 'https://example.com/', protocol: 'https:' });
  replace('matchMedia', () => ({ matches: true }));
  replace('window', { sheetsAll: true }); // main.js sets this at first idle, after the sheets install
  replace('cancelAnimationFrame', () => {});
  replace('fetch', async () => ({ ok: true, json: async () => ({ features: [] }) }));
  let socket;
  replace('WebSocket', class { constructor() { socket = this; } close() {} });
  class TestMap extends EventEmitter {
    sources = new globalThis.Map(); layers = new globalThis.Map(); images = new globalThis.Map(); updated = 0;
    isStyleLoaded() { return false; }
    getZoom() { return 15; } isZooming() { return false; }
    hasImage(id) { return this.images.has(id); } addImage(id, pixels) { this.images.set(id, pixels); }
    updateImage(id, pixels) { assert.ok(this.images.has(id)); this.updated++; this.images.set(id, pixels); }
    getSource(id) { return this.sources.get(id); }
    addSource(id, source) { this.sources.set(id, { ...source, setData(data) { this.data = data; } }); }
    getLayer(id) { return this.layers.get(id); } addLayer(layer) { this.layers.set(layer.id, layer); } removeLayer(id) { this.layers.delete(id); }
    getStyle() { return { layers: [...this.layers.values()] }; }
    setFilter(id, filter) { const l = this.layers.get(id); if (l) l.filter = filter; }
    getLayersOrder() { return [...this.layers.keys()]; }
    getPaintProperty(id, prop) { return this.layers.get(id).paint?.[prop]; }
    setPaintProperty(id, prop, value) { const l = this.layers.get(id); l.paint = { ...l.paint, [prop]: value }; }
  }
  map = new TestMap();
  let theme = 'light';
  const live = initLive(map, { meta: {}, directory: async () => ({ routes: [{ route: 'X', mode: 'rail', color: '#ffcc22' }] }), theme: () => theme });
  assert.equal(button.disabled, false);
  button.click();
  await new Promise(setImmediate);
  assert.equal(map.sources.size, 0, 'tiles still loading');
  // #416: routes are in but install() has not run (style still loading). A style built now
  // (opening sheets install from mapStyle() a frame after 'load') must not be offered Live
  // layers whose sources the map does not have yet: MapLibre throws on a sourceless layer
  // at addLayer and then on every frame, and no vehicles ever draw from a ?mode=live link.
  assert.equal(live.styleParts('light'), null, 'no style parts before the source is installed');
  const at = Math.floor(Date.now() / 1000);
  socket.onmessage({ data: JSON.stringify({ v: 1, kind: 'snapshot', at: at * 1000, vehicles: { at, list: [['v', 'X', 't', 0, -105, 40, 90, at]] } }) });
  assert.equal(status.textContent, 'Loading live positions…', 'a fresh feed does not claim vehicles are drawn before the layer is ready');
  map.emit('idle');
  const source = () => map.getSource('live-vehicles');
  assert.equal(source().data.features.length, 1, 'first idle installs the pending overlay');
  assert.equal(map.layers.size, 13, 'eight vehicle layers (capsules, pointers and dot noses), three Live 2b alert layers and two Go layers (#400, v5)');
  assert.equal(live.styleParts('dark').sources['live-vehicles'].data, source().data, 'theme styles retain the current source data');
  // #424 gate Q4: a copy made before the sheets installed carries a narrow per-drawing band and
  // loses tag placement; re-install (as addOtherSheets triggers) must replace it with the wide copy.
  const alertCopy = map.getLayer('live-alert-routes');
  assert.ok(alertCopy, 'alert routes layer installed');
  const wideMin = alertCopy.minzoom;
  map.layers.set('live-alert-routes', { ...alertCopy, minzoom: 3, maxzoom: 4 });
  live.styleChanged();
  assert.equal(map.getLayer('live-alert-routes').minzoom, wideMin, 'narrow-band copy replaced on re-install');
  assert.equal(map.getLayer('live-alert-routes').maxzoom, alertCopy.maxzoom, 'narrow-band copy replaced on re-install');
  // Stale copies this install did not derive (cold-load `-0` copies) are removed, not left in the stack.
  map.layers.set('live-alert-routes-0', { id: 'live-alert-routes-0', type: 'symbol', source: 'live-alerts' });
  live.styleChanged();
  assert.equal(map.getLayer('live-alert-routes-0'), undefined, 'stale copy removed on re-install');
  // v5: Go's pills and pointers sit ABOVE each drawing's names and badges, and still always draw.
  // A marker body takes part in label placement, so a name that would sit under one yields (drops);
  // the vehicle is never moved or hidden — only text gives way (live.js goLayers).
  const parts = live.styleParts('dark', [{ id: 'l1', type: 'line', metadata: { 'rtd:drawing': 1 } }, { id: 'n1', type: 'symbol', metadata: { 'rtd:drawing': 1 } }]);
  for (const id of ['live-go-pill', 'live-go-tip']) assert.ok(parts.over.some((l) => l.id === id), `${id} draws over the names`);
  assert.ok(!parts.under.some((x) => x.layer.id.startsWith('live-go-')), 'nothing of Go sits behind the names');
  // Go's quiet map (#400): the network's lines step back while Go is on, and come back exactly as they were.
  const faded = ['case', ['boolean', ['feature-state', 'dim'], false], 0.3, 1];
  map.layers.set('sheet-line', { id: 'sheet-line', type: 'line', source: 'sheet-14', paint: { 'line-opacity': faded } });
  map.layers.set('sheet-plain', { id: 'sheet-plain', type: 'line', source: 'routes-bus', paint: {} });
  map.layers.set('other-line', { id: 'other-line', type: 'line', source: 'my-location', paint: { 'line-opacity': 0.8 } });
  const ramp = ['interpolate', ['linear'], ['zoom'], 10, 0.5, 14, 1];
  map.layers.set('sheet-ramp', { id: 'sheet-ramp', type: 'line', source: 'sheet-14', paint: { 'line-opacity': ramp } });
  live.go.quiet(true);
  live.go.quiet(true); // Go sets it on every refresh: it must not stack
  assert.deepEqual(map.getPaintProperty('sheet-line', 'line-opacity'), ['*', 0.45, faded]);
  assert.deepEqual(map.getPaintProperty('sheet-plain', 'line-opacity'), ['*', 0.45, 1]);
  assert.deepEqual(map.getPaintProperty('sheet-ramp', 'line-opacity'), ['interpolate', ['linear'], ['zoom'], 10, ['*', 0.45, 0.5], 14, ['*', 0.45, 1]], 'a ramp over zoom stays a ramp: its outputs are scaled');
  assert.equal(map.getPaintProperty('other-line', 'line-opacity'), 0.8, 'only the network\'s own drawing steps back');
  map.layers.set('sheet-new', { id: 'sheet-new', type: 'line', source: 'sheet-15', paint: {} });
  live.go.quiet(true);
  assert.deepEqual(map.getPaintProperty('sheet-new', 'line-opacity'), ['*', 0.45, 1], 'a drawing that arrives later is quieted at the next refresh');
  // A new style mid-Go (a theme change): the layer is back with its own fresh value, is quieted again, and that fresh value is what comes back.
  const fresh = ['case', ['boolean', ['feature-state', 'dim'], false], 0.2, 0.9];
  map.layers.set('sheet-line', { id: 'sheet-line', type: 'line', source: 'sheet-14', paint: { 'line-opacity': fresh } });
  live.go.quiet(true);
  assert.deepEqual(map.getPaintProperty('sheet-line', 'line-opacity'), ['*', 0.45, fresh]);
  map.layers.set('sheet-line', { id: 'sheet-line', type: 'line', source: 'sheet-14', paint: { 'line-opacity': faded } });
  live.go.quiet(true);
  live.go.clear();
  assert.deepEqual(map.getPaintProperty('sheet-line', 'line-opacity'), faded, 'leaving Go puts each value back');
  assert.equal(map.getPaintProperty('sheet-plain', 'line-opacity') ?? null, null, 'a value that was never set is unset again');
  assert.deepEqual(map.getPaintProperty('sheet-ramp', 'line-opacity'), ramp);
  for (const id of ['sheet-line', 'sheet-plain', 'sheet-ramp', 'other-line', 'sheet-new']) map.layers.delete(id);
  assert.match(label.textContent, /Live, just now/);
  theme = 'dark';
  const updatedBeforeTheme = map.updated;
  map.sources.clear(); map.layers.clear(); // setStyle's diff removes runtime sources/layers, retains images
  live.styleChanged();
  assert.equal(map.layers.size, 13, 'eight vehicle layers (capsules, pointers and dot noses), three Live 2b alert layers and two Go layers (#400, v5)');
  assert.equal(source().data.features.length, 1);
  assert.equal(map.updated - updatedBeforeTheme, 3, 'the three alert badges are refreshed for the new theme (vehicle capsule/dot images are re-made by decorate)');
  button.click();
  assert.equal(source().data.features.length, 0);
  assert.equal(label.textContent, 'Live');
  assert.equal(status.textContent, '');
  button.click();
  assert.equal(source().data.features.length, 0, 'a new activation cannot redraw the last session’s snapshot');
  assert.equal(label.textContent, 'Live');
  assert.equal(status.textContent, 'Loading live positions…');
});

test('QA hooks are not exposed in production, only when ?qa is asked for', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../public/js/live.js', import.meta.url), 'utf8');
  assert.match(src, /searchParams\.has\('qa'\)/, 'the gate is an explicit ?qa ask');
  assert.match(src, /\.\.\.\(qaWanted \? \{ qa \} : \{\}\)/, 'without the ask, no injection API is returned');
});
