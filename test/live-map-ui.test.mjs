import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { initLive, GO_FROM, vehicleLayers, drawingBands } from '../public/js/live.js';

// Exercise the controller through its actual button/socket, including map lifecycle events.
// DOM stubs do not stand in for visual or browser accessibility acceptance (Mac captures do).
async function lifecycle(t, indexState = 'available') {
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
  replace('fetch', async (url) => {
    if (!String(url).endsWith('/live-groups.json')) return { ok: true, json: async () => ({ features: [] }) };
    if (indexState === 'offline') throw new Error('Connection failed');
    return { ok: indexState !== 'missing', json: async () => {
      if (indexState === 'unreadable') throw new SyntaxError('Invalid JSON');
      return {};
    } };
  });
  let socket;
  replace('WebSocket', class { constructor() { socket = this; } close() {} });
  class TestMap extends EventEmitter {
    sources = new globalThis.Map(); layers = new globalThis.Map(); images = new globalThis.Map(); updated = 0;
    styleReads = 0; paintWrites = 0;
    isStyleLoaded() { return false; }
    getZoom() { return 15; } isZooming() { return false; }
    hasImage(id) { return this.images.has(id); } addImage(id, pixels) { this.images.set(id, pixels); }
    updateImage(id, pixels) { assert.ok(this.images.has(id)); this.updated++; this.images.set(id, pixels); }
    getSource(id) { return this.sources.get(id); }
    addSource(id, source) { this.sources.set(id, { ...source, setData(data) { this.data = data; } }); }
    getLayer(id) { return this.layers.get(id); }
    addLayer(layer, before) {
      if (!before || !this.layers.has(before)) { this.layers.set(layer.id, layer); return; }
      const rows = [...this.layers];
      this.layers.clear();
      for (const [id, l] of rows) { if (id === before) this.layers.set(layer.id, layer); this.layers.set(id, l); }
    }
    removeLayer(id) { this.layers.delete(id); }
    getStyle() { this.styleReads++; return { layers: [...this.layers.values()] }; }
    setFilter(id, filter) { const l = this.layers.get(id); if (l) l.filter = filter; }
    getLayersOrder() { return [...this.layers.keys()]; }
    moveLayer(id) { const l = this.layers.get(id); this.layers.delete(id); this.layers.set(id, l); }
    setLayoutProperty(id, prop, value) { const l = this.layers.get(id); l.layout = { ...l.layout, [prop]: value }; }
    setLayerZoomRange(id, min, max) { const l = this.layers.get(id); l.minzoom = min; l.maxzoom = max; }
    getPaintProperty(id, prop) { return this.layers.get(id).paint?.[prop]; }
    setPaintProperty(id, prop, value) { this.paintWrites++; const l = this.layers.get(id); l.paint = { ...l.paint, [prop]: value }; }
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
  socket.onmessage({ data: JSON.stringify({ v: 2, kind: 'snapshot', seq: 1, at: at * 1000, vehicles: { at, list: [['v', 'X', 't', 0, -105, 40, 90, at]] } }) });
  assert.equal(status.textContent, 'Loading live positions…', 'a fresh feed does not claim vehicles are drawn before the layer is ready');
  map.emit('idle');
  const source = () => map.getSource('live-vehicles');
  assert.equal(source().data.features.length, 1, 'first idle installs the pending overlay');
  assert.equal(map.layers.size, 13, 'eight vehicle layers (capsules, pointers and dot noses), three Live 2b alert layers and two Go layers (#400, v5)');
  assert.equal(live.styleParts('dark').sources['live-vehicles'].data, source().data, 'theme styles retain the current source data');
  // #485: an ordinary position update must not serialize the entire style (including
  // the large live route expressions), or rewrite any unchanged route paint.
  const styleReads = map.styleReads, paintWrites = map.paintWrites;
  // Compact delta row (#544): lon/lat are micro-degree offsets from the vehicle's last row
  // (lon unchanged: 0; lat 40 -> 40.002: +200), time is an offset from vehiclesAt (0).
  socket.onmessage({ data: JSON.stringify({ v: 2, kind: 'update', seq: 2, at: (at + 1) * 1000, vehiclesAt: at + 1, changed: [['v', 'X', 'next-trip', 0, 0, 200, 90, 0]] }) });
  assert.deepEqual(source().data.features[0].geometry.coordinates, [-105, 40.002], 'the update jumps to its exact reported position');
  assert.equal(source().data.features[0].properties.bearing, 90, 'the reported heading is kept');
  assert.equal(map.paintWrites - paintWrites, 0, 'unchanged status makes no paint writes');
  assert.equal(map.styleReads - styleReads, 0, 'a position update reads no full style');
  // Full accepted-report shape: `t` from 18003a29 (#524), stop/stopSequence from f1231265 (#539).
  assert.deepEqual(live.go.vehicles(), [{ id: 'v', route: 'X', mode: 'rail', at: [-105, 40.002], bearing: 90, trip: 'next-trip', t: at + 1, stop: null, stopSequence: null }], 'Go sees the exact same new report and trip');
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
  // Go's experiment lets names draw underneath markers; every vehicle still draws at its true position.
  const parts = live.styleParts('dark', [{ id: 'l1', type: 'line', metadata: { 'rtd:drawing': 1 } }, { id: 'n1', type: 'symbol', metadata: { 'rtd:drawing': 1 } }]);
  for (const id of ['live-go-pill', 'live-go-tip']) assert.ok(parts.over.some((l) => l.id === id), `${id} draws over the names`);
  assert.ok(!parts.under.some((x) => x.layer.id.startsWith('live-go-')), 'nothing of Go sits behind the names');
  // #467: the rider's dot and halo are the top two layers whenever layers are added (Live's install adds alert marks above them).
  for (const id of ['my-location-halo', 'my-location-dot']) map.layers.set(id, { id, type: 'circle', source: 'my-location' });
  map.layers.delete('live-alert-closed'); // as after a drawing or style change: the mark is added again, above the dot
  live.styleChanged();
  assert.ok(map.getLayer('live-alert-closed'), 'the alert mark is back');
  assert.deepEqual(map.getLayersOrder().slice(-2), ['my-location-halo', 'my-location-dot'], 'the dot and its halo stay on top of every layer');
  // Go's hand-over (#469): from GO_FROM Go's markers draw every vehicle and Live's small marks are off, by zoom range, not by a list of ids.
  assert.equal(map.getLayer('live-go-pill').minzoom, GO_FROM);
  assert.equal(map.getLayer('live-go-pill').layout['icon-ignore-placement'], false, 'Go layer starts with its original empty-layer placement');
  live.go.fade(true);
  assert.equal(map.getLayer('live-go-pill').layout['icon-ignore-placement'], true, 'Go body stops reserving names only while Go is on');
  for (const l of vehicleLayers()) assert.equal(map.getLayer(l.id).layout['icon-ignore-placement'], true, `${l.id} reserves no name space in Go`);
  const goParts = live.styleParts('dark');
  for (const l of goParts.over.filter((l) => l.source === 'live-vehicles' || l.source === 'live-go')) {
    assert.equal(l.layout['icon-allow-overlap'], true, `${l.id} always draws after a Go theme replacement`);
    assert.equal(l.layout['icon-ignore-placement'], true, `${l.id} reserves no name space after a Go theme replacement`);
  }
  live.styleChanged();
  for (const l of vehicleLayers()) assert.equal(map.getLayer(l.id).layout['icon-ignore-placement'], true, `${l.id} keeps Go placement on reinstall`);
  assert.equal(map.getLayer('live-trains').maxzoom, GO_FROM, 'Live\'s capsules end where Go\'s begin');
  assert.equal(map.getLayer('live-bus-dots').maxzoom, vehicleLayers().find((l) => l.id === 'live-bus-dots').maxzoom, 'a layer that ends sooner keeps its end');
  assert.equal(JSON.stringify(map.getLayer('live-buses').filter).includes('"!"'), false, 'no filter on a list of ids');
  live.go.fade(false);
  assert.equal(map.getLayer('live-go-pill').layout['icon-ignore-placement'], false, 'even the empty Go layer restores its exact original placement');
  for (const l of vehicleLayers()) assert.equal(map.getLayer(l.id).layout['icon-ignore-placement'], l.layout['icon-ignore-placement'], `${l.id} restores exact Live placement`);
  for (const l of live.styleParts('light').over.filter((l) => l.source === 'live-vehicles')) {
    assert.equal(l.layout['icon-ignore-placement'], vehicleLayers().find((v) => v.id === l.id).layout['icon-ignore-placement'], `${l.id} retains Live placement in a new style`);
  }
  for (const l of vehicleLayers()) assert.deepEqual([map.getLayer(l.id).minzoom ?? 0, map.getLayer(l.id).maxzoom ?? 24], [l.minzoom ?? 0, l.maxzoom ?? 24], `leaving Go puts ${l.id} back`);
  // #622: each drawing gets a vehicle body copy above its lines and under its labels. The
  // drawing handoff only rewrites sheet layers, so the copies carry their band themselves.
  for (const [n, [lo, hi]] of drawingBands) {
    map.layers.set(`sheet-line-${n}`, { id: `sheet-line-${n}`, type: 'line', metadata: { 'rtd:drawing': n }, minzoom: lo, maxzoom: hi });
    map.layers.set(`name-${n}`, { id: `name-${n}`, type: 'symbol', metadata: { 'rtd:drawing': n }, minzoom: lo, maxzoom: hi, layout: { 'text-field': ['get', 'text'] } });
  }
  live.styleChanged();
  const order = map.getLayersOrder();
  for (const l of vehicleLayers()) {
    const copies = order.filter((id) => id.startsWith(`${l.id}-`));
    assert.ok(copies.length > 0, `${l.id} has per-drawing body copies, not one layer above every name`);
    for (const id of copies) {
      const suffix = id.slice(l.id.length + 1);
      assert.ok(order.indexOf(id) < order.indexOf(`name-${suffix}`), `${id} paints before name-${suffix}: the station name wins`);
    }
  }
  assert.equal(map.getLayer('live-trains'), undefined, 'the old single layer above the names is gone');
  live.go.fade(true);
  assert.equal(map.getLayer('live-trains-2').maxzoom, GO_FROM, 'a copy that spans Go\'s start ends where Go begins');
  live.go.fade(false);
  assert.deepEqual([map.getLayer('live-trains-2').minzoom, map.getLayer('live-trains-2').maxzoom], [12, 13], 'leaving Go restores the copy\'s own band');
  // Go's quiet map (#400): the network's lines step back while Go is on, and come back exactly as they were.
  const faded = ['case', ['boolean', ['feature-state', 'dim'], false], 0.3, 1];
  map.layers.set('sheet-line', { id: 'sheet-line', type: 'line', source: 'sheet-14', paint: { 'line-opacity': faded } });
  map.layers.set('sheet-plain', { id: 'sheet-plain', type: 'line', source: 'routes-bus', paint: {} });
  map.layers.set('other-line', { id: 'other-line', type: 'line', source: 'my-location', paint: { 'line-opacity': 0.8 } });
  const ramp = ['interpolate', ['linear'], ['zoom'], 10, 0.5, 14, 1];
  map.layers.set('sheet-ramp', { id: 'sheet-ramp', type: 'line', source: 'sheet-14', paint: { 'line-opacity': ramp } });
  // #470: RTD's lettered stops (the X, Y, Z squares) step back like the lines; names stay.
  const full = ['case', ['boolean', ['feature-state', 'dim'], false], 0.5, 1];
  for (const id of ['stop-letter-5', 'group-stop-3']) map.layers.set(id, { id, type: 'symbol', source: 'sheet-15', paint: { 'icon-opacity': full, 'text-opacity': full } });
  map.layers.set('street-name-5', { id: 'street-name-5', type: 'symbol', source: 'sheet-15', paint: { 'text-opacity': 1 } });
  live.go.quiet(true);
  live.go.quiet(true); // it must not stack
  assert.deepEqual(map.getPaintProperty('sheet-line', 'line-opacity'), ['*', 0.45, faded]);
  assert.deepEqual(map.getPaintProperty('sheet-plain', 'line-opacity'), ['*', 0.45, 1]);
  assert.deepEqual(map.getPaintProperty('sheet-ramp', 'line-opacity'), ['interpolate', ['linear'], ['zoom'], 10, ['*', 0.45, 0.5], 14, ['*', 0.45, 1]], 'a ramp over zoom stays a ramp: its outputs are scaled');
  assert.equal(map.getPaintProperty('other-line', 'line-opacity'), 0.8, 'only the network\'s own drawing steps back');
  for (const id of ['stop-letter-5', 'group-stop-3']) for (const prop of ['icon-opacity', 'text-opacity']) assert.deepEqual(map.getPaintProperty(id, prop), ['*', 0.45, full], `${id} ${prop} steps back`);
  assert.equal(map.getPaintProperty('street-name-5', 'text-opacity'), 1, 'street and place names stay as they are');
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
  for (const id of ['stop-letter-5', 'group-stop-3']) assert.deepEqual(map.getPaintProperty(id, 'icon-opacity'), full, 'leaving Go restores the lettered stops exactly');
  // #447: in Go an alert mark steps up a little (GO_ALERT_CAP of its original size, still restrained,
  // never overpowering); leaving Go puts Live's quieter values back.
  const alertSize = ['interpolate', ['linear'], ['zoom'], 10, 0.2, 14, 0.45];
  map.layers.set('live-alert-closed', { id: 'live-alert-closed', type: 'symbol', source: 'live-alerts', layout: { 'icon-size': alertSize }, paint: { 'icon-opacity': 0.62 } });
  live.go.quiet(true);
  assert.equal(map.getLayer('live-alert-closed').layout['icon-size'], 0.72 * 0.8, 'Go raises a closed mark a step, still restrained');
  assert.equal(map.getPaintProperty('live-alert-closed', 'icon-opacity'), 0.85, 'Go raises a closed mark toward full colour, not all the way');
  live.go.clear();
  assert.deepEqual(map.getLayer('live-alert-closed').layout['icon-size'], alertSize, 'leaving Go restores the Live size');
  assert.equal(map.getPaintProperty('live-alert-closed', 'icon-opacity'), 0.62, 'leaving Go restores the Live opacity');
  map.layers.delete('live-alert-closed');
  for (const id of ['stop-letter-5', 'group-stop-3', 'street-name-5']) map.layers.delete(id);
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
  assert.deepEqual(live.go.vehicles(), [], 'turning Live off clears the accepted Go reports too');
  assert.equal(label.textContent, 'Live');
  assert.equal(status.textContent, '');
  button.click();
  assert.equal(source().data.features.length, 0, 'a new activation cannot redraw the last session’s snapshot');
  assert.equal(label.textContent, 'Live');
  assert.equal(status.textContent, 'Loading live positions…');
}

test('enabling during tile loading and changing theme restore vehicles with recolored images', (t) => lifecycle(t));
for (const indexState of ['missing', 'unreadable', 'offline']) {
  test(`a ${indexState} Live route index still permits exact positions, updates, theme changes and Live-off cleanup`, (t) => lifecycle(t, indexState));
}

test('QA hooks are not exposed in production, only when ?qa is asked for', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../public/js/live.js', import.meta.url), 'utf8');
  assert.match(src, /searchParams\.has\('qa'\)/, 'the gate is an explicit ?qa ask');
  assert.match(src, /\.\.\.\(qaWanted \? \{ qa \} : \{\}\)/, 'without the ask, no injection API is returned');
});
