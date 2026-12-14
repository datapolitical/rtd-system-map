import test from 'node:test';
import assert from 'node:assert/strict';
import { EFFECT, alertKind, alertFeatures, alertBefore, belowLabels, belowSheetLabels, isElevatorOutage, routeMidpoint, safeHttps, stoppedRoutes } from '../public/js/live-alerts.js';

const routes = new Map([['E', { mode: 'rail', name: 'E Line' }], ['0', { mode: 'bus', name: 'Broadway' }]]);
const routeFeatures = [
  { properties: { route: 'E' }, geometry: { type: 'LineString', coordinates: [[-105, 39.7], [-104.9, 39.8], [-104.8, 39.9]] } },
  { properties: { route: '0' }, geometry: { type: 'LineString', coordinates: [[-105, 39.7], [-104.9, 39.75]] } },
];
const stops = new Map([['42', [-105.01, 39.71]]]);
const stations = new Map([['251', { at: [-104.97, 39.78], name: '48th Ave Station' }]]);
const env = { routes, routeFeatures, stops, stations, aliases: { '101E': 'E' } };
const alert = (o) => ({ id: '1', routes: [], stops: [], trips: [], cause: null, effect: null, header: '', description: '', url: '', ...o });

test('only service-changing effects draw on a route', () => {
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.DETOUR })), 'route');
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.SIGNIFICANT_DELAYS })), 'route');
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.NO_SERVICE })), 'route');
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.ADDITIONAL_SERVICE })), null);
  assert.equal(alertKind(alert({ routes: ['E'], effect: null })), null);
  assert.equal(alertKind(alert({ routes: ['E'], effect: EFFECT.OTHER_EFFECT })), null);
});

test('closed stops win over route marks; unknown routes and stops are skipped', () => {
  assert.equal(alertKind(alert({ routes: ['E'], stops: ['42'], effect: EFFECT.NO_SERVICE })), 'closed');
  assert.equal(alertKind(alert({ stops: ['42'], effect: EFFECT.DETOUR, header: 'Stop 42 closed for construction' })), 'closed', 'RTD files some closures as detours; its headline says so');
  for (const effect of [EFFECT.DETOUR, EFFECT.SIGNIFICANT_DELAYS, EFFECT.REDUCED_SERVICE, EFFECT.MODIFIED_SERVICE]) assert.equal(alertKind(alert({ stops: ['42'], effect, header: 'Buses detour near this stop' })), null, 'a stop-level non-closure is not a red X');
  assert.equal(alertKind(alert({ routes: ['E'], stops: ['42'], effect: EFFECT.DETOUR, header: 'Route E detour' })), 'route');
  const fc = alertFeatures({ list: [
    alert({ routes: ['101E'], routeOnly: ['101E'], effect: EFFECT.NO_SERVICE, header: 'No service' }),
    alert({ id: '2', routes: ['ZZZ'], effect: EFFECT.DETOUR }),
    alert({ id: '3', stops: ['999'], effect: EFFECT.NO_SERVICE }),
    alert({ id: '4', stops: ['251'], effect: EFFECT.NO_SERVICE, header: 'Station closed' }),
  ] }, env);
  assert.equal(fc.features.length, 2);
  assert.equal(fc.features[0].properties.route, 'E');
  assert.equal(fc.features[0].properties.stopAll, true);
  assert.ok(Math.abs(fc.features[0].geometry.coordinates[0] - -104.9) < 1e-3 && Math.abs(fc.features[0].geometry.coordinates[1] - 39.8) < 1e-3, 'halfway along the line');
  assert.equal(fc.features[1].properties.kind, 'closed');
  assert.deepEqual(stoppedRoutes(fc), ['E']);
});

test('an elevator outage in RTD text marks its station, whatever the effect', () => {
  const a = alert({ stops: ['251'], effect: EFFECT.OTHER_EFFECT, header: 'Elevator outage', description: 'The elevator at the station is out of service.' });
  assert.equal(alertKind(a), 'elevator');
  const fc = alertFeatures({ list: [a] }, env);
  assert.equal(fc.features[0].properties.kind, 'elevator');
  assert.equal(fc.features[0].properties.name, '48th Ave Station');
});

test('empty and missing alerts draw nothing', () => {
  assert.deepEqual(alertFeatures(null, env).features, []);
  assert.deepEqual(alertFeatures({ list: [] }, env).features, []);
});

const stopped = (list, extra = {}) => stoppedRoutes(alertFeatures({ list }, { ...env, ...extra }));

test('a trip-, stop- or direction-level NO_SERVICE alert does not stop its whole route', () => {
  assert.deepEqual(stopped([alert({ routes: ['E'], routeOnly: [], trips: ['t1'], effect: EFFECT.NO_SERVICE })]), [], 'one trip canceled');
  const fc = alertFeatures({ list: [alert({ routes: ['E'], routeOnly: [], trips: ['t1'], effect: EFFECT.NO_SERVICE })] }, env);
  assert.equal(fc.features.length, 1, 'the route still gets its warning mark');
  assert.equal(fc.features[0].properties.stopAll, false);
  assert.deepEqual(stopped([alert({ routes: ['E'], stops: [], routeOnly: [], effect: EFFECT.NO_SERVICE })]), [], 'direction-level: not route-only');
  assert.deepEqual(stopped([alert({ routes: ['E'], effect: EFFECT.NO_SERVICE })]), [], 'an older payload without routeOnly stops nothing');
  assert.deepEqual(stopped([alert({ routes: ['E', '0'], routeOnly: ['0'], effect: EFFECT.NO_SERVICE })]), ['0'], 'only the route-only one of two');
  assert.deepEqual(stopped([alert({ routes: ['E'], routeOnly: ['E'], effect: EFFECT.DETOUR })]), [], 'a detour is not no service');
});

test('a route-only NO_SERVICE alert stops the route only within its active period', () => {
  const a = (from, to) => alert({ routes: ['E'], routeOnly: ['E'], effect: EFFECT.NO_SERVICE, from, to });
  assert.deepEqual(stopped([a(null, null)], { now: 1000 }), ['E']);
  assert.deepEqual(stopped([a(900, 1100)], { now: 1000 }), ['E']);
  assert.deepEqual(stopped([a(1100, 2000)], { now: 1000 }), [], 'not started yet');
  assert.deepEqual(stopped([a(100, 900)], { now: 1000 }), [], 'already ended');
});

test('a later route-only alert on a marked route still stops it', () => {
  assert.deepEqual(stopped([
    alert({ id: '1', routes: ['E'], routeOnly: [], trips: ['t'], effect: EFFECT.NO_SERVICE }),
    alert({ id: '2', routes: ['E'], routeOnly: ['E'], effect: EFFECT.NO_SERVICE }),
  ]), ['E']);
});

test('mentioning an elevator in free text does not make a closure an elevator badge', () => {
  const closure = alert({ stops: ['251'], effect: EFFECT.NO_SERVICE, header: 'Station closed', description: 'Use the elevator at 49th Ave to reach the other platform.' });
  assert.equal(isElevatorOutage(closure), false);
  assert.equal(alertKind(closure), 'closed');
  assert.equal(alertKind(alert({ stops: ['251'], effect: EFFECT.NO_SERVICE, header: 'Stop closed, use the elevator' })), 'closed');
  assert.equal(alertKind(alert({ stops: ['251'], effect: EFFECT.OTHER_EFFECT, header: 'Elevator out of service at 48th Ave' })), 'elevator');
  // The real shape (Mac job 128): the elevator is named mid-headline, the effect is OTHER.
  assert.equal(alertKind(alert({ stops: ['251'], effect: EFFECT.OTHER_EFFECT, header: 'Pecos Junction Station Elevator unavailable' })), 'elevator');
  assert.equal(alertKind(alert({ stops: ['251'], effect: EFFECT.NO_SERVICE, header: 'Station closed, elevator out' })), 'closed', 'no service on a stop is a closure');
  assert.equal(alertKind(alert({ stops: ['251'], effect: EFFECT.DETOUR, header: 'Use the elevator at 49th Ave' })), null, 'naming an elevator is not saying it is out');
  for (const header of ['Service out between X and Y, use the elevator at Z', 'Trains out of service, elevator at Z open']) assert.equal(isElevatorOutage(alert({ stops: ['251'], effect: EFFECT.DETOUR, header })), false, header);
  assert.equal(isElevatorOutage(alert({ stops: ['251'], effect: EFFECT.OTHER_EFFECT, header: 'Elevator: out of service at 48th Ave' })), true);
});

test('routeMidpoint is on the line at half its length, on one branch', () => {
  const line = (coordinates) => ({ geometry: { type: 'LineString', coordinates } });
  // Vertices bunched at one end: the middle vertex is not the middle of the line.
  const near = (p, x, y) => assert.ok(Math.abs(p[0] - x) < 1e-6 && Math.abs(p[1] - y) < 1e-6, JSON.stringify(p));
  near(routeMidpoint(line([[0, 0], [0.1, 0], [0.2, 0], [4, 0]])), 2, 0);
  const multi = { geometry: { type: 'MultiLineString', coordinates: [[[0, 0], [0, 1]], [[5, 0], [5, 4]], [[9, 9], [9, 9.5]]] } };
  near(routeMidpoint(multi), 5, 2);
  assert.equal(routeMidpoint(null), null);
  assert.equal(routeMidpoint(line([])), null);
});

test('only https links are offered in the popup', () => {
  assert.equal(safeHttps('https://www.rtd-denver.com/alert'), 'https://www.rtd-denver.com/alert');
  for (const bad of ['https://www.rtd-denver.com@evil.example/alert', 'https://user:pw@example.com/x', 'javascript:alert(1)', 'http://rtd-denver.com', 'data:text/html,x', '//evil.example/x', '/relative', '', undefined]) assert.equal(safeHttps(bad), null, String(bad));
});

test('alertBefore: the first place label, else the first symbol, else nothing', () => {
  assert.equal(alertBefore([{ id: 'a', type: 'line' }, { id: 'street', type: 'symbol' }, { id: 'place-x', type: 'symbol' }]), 'place-x');
  assert.equal(alertBefore([{ id: 'a', type: 'line' }, { id: 'street', type: 'symbol' }]), 'street');
  assert.equal(alertBefore([{ id: 'a', type: 'line' }]), undefined);
});

test('popup styles are scoped to the Live alert popup, so other popups look as before', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const selectors = [...html.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) => m[1].split(',')).map((s) => s.trim()).filter((s) => s.includes('maplibregl-popup'));
  assert.ok(selectors.length > 0);
  for (const s of selectors) assert.match(s, /^\.live-alert-box[ .]/, s);
});

test('route alert marks always draw their icon; their tag text yields to names', async () => {
  const { alertLayers } = await import('../public/js/live.js');
  const layer = alertLayers().find((l) => l.id === 'live-alert-routes');
  assert.equal(layer.layout['icon-allow-overlap'], true);
  assert.equal(layer.layout['text-optional'], true);
  assert.equal(layer.layout['text-allow-overlap'], false);
  assert.ok(typeof layer.minzoom === 'number' && layer.minzoom <= 10);
});

test('closed and elevator marks draw above the lines and station pills; only the route mark sits under labels', async () => {
  const { alertLayers, underLabels } = await import('../public/js/live.js');
  assert.deepEqual(alertLayers().filter(underLabels).map((l) => l.id), ['live-alert-routes']);
  assert.deepEqual(alertLayers().filter((l) => !underLabels(l)).map((l) => l.id), ['live-alert-closed', 'live-alert-elevator']);
});

test('a long alert text scrolls inside the popup and its close button is thumb-sized', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.live-alert-popup p \{[^}]*max-height: \d+em;[^}]*overflow-y: auto/);
  assert.match(html, /\.live-alert-box \.maplibregl-popup-close-button \{[^}]*width: 32px; height: 32px/);
});

test('the popup scroll box is a labelled, keyboard-focusable region (#546)', async () => {
  const { alertPopupContent } = await import('../public/js/live.js');
  assert.equal(typeof alertPopupContent, 'function', 'the popup content is built by alertPopupContent');
  const fakeEl = () => ({ children: [], attrs: {}, className: '', textContent: '',
    setAttribute(k, v) { this.attrs[k] = v; }, append(...els) { this.children.push(...els); } });
  const prev = globalThis.document;
  globalThis.document = { createElement: () => fakeEl() };
  try {
    const el = alertPopupContent({ header: 'Detour on the E Line', description: 'Long alert text that needs scrolling. '.repeat(4), url: 'https://www.rtd-denver.com/alert' });
    const body = el.children[1];
    assert.equal(body.textContent.startsWith('Long alert text'), true);
    assert.equal(body.tabIndex, 0, 'keyboard users can tab to the scroll box and scroll it with the arrow keys');
    assert.equal(body.attrs.role, 'region');
    assert.equal(body.attrs['aria-label'], 'Alert details', 'a screen reader names the scroll box for what it holds');
    assert.equal(el.children[2].href, 'https://www.rtd-denver.com/alert', 'the https link still follows the text');
    const emptyBody = alertPopupContent({}).children[1];
    assert.notEqual(emptyBody.tabIndex, 0, 'no alert text: no pointless tab stop');
  } finally {
    if (prev === undefined) delete globalThis.document; else globalThis.document = prev;
  }
});

test('the popup scroll box shows a visible focus ring (#546)', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.live-alert-popup p:focus-visible \{[^}]*outline: 2px solid/, 'focused by keyboard, the scroll box draws its ring');
  assert.match(html, /\.live-alert-popup p \{[^}]*overflow-y: auto/, 'the box still scrolls: the ring is on the thing that scrolls');
});

const atZoomValue = (expr, z) => {
  if (typeof expr === 'number') return expr;
  assert.deepEqual(expr.slice(0, 3), ['interpolate', ['linear'], ['zoom']]);
  const stops = expr.slice(3);
  if (z <= stops[0]) return stops[1];
  for (let i = 0; i < stops.length - 2; i += 2) if (z <= stops[i + 2]) return stops[i + 1] + (stops[i + 3] - stops[i + 1]) * (z - stops[i]) / (stops[i + 2] - stops[i]);
  return stops.at(-1);
};

test('a closed and an elevator mark on one stop do not sit on each other', async () => {
  const { alertLayers } = await import('../public/js/live.js');
  for (const z of [10, 14]) {
    const at = (id) => { const l = alertLayers().find((x) => x.id === id).layout; const size = atZoomValue(l['icon-size'], z); return { c: l['icon-offset'].at(-1)[1].map((v) => v * size), r: 10 * size }; }; // badge radius 10px at size 1 (live-places.js HALF)
    const c = at('live-alert-closed'), e = at('live-alert-elevator');
    assert.ok(Math.hypot(c.c[0] - e.c[0], c.c[1] - e.c[1]) >= c.r + e.r, `centres are at least a badge diameter apart at z${z}`);
  }
});

test('alert marks are quieter in Live at every zoom but still drawn (#447)', async () => {
  const { alertLayers, LIVE_ALERT_CAP } = await import('../public/js/live.js');
  for (const { id, layout, paint } of alertLayers()) {
    assert.equal(layout['icon-allow-overlap'], true, `${id} still draws every alert`);
    const sizes = [10, 11, 13, 14].map((z) => atZoomValue(layout['icon-size'], z));
    const opacities = [10, 11, 13, 14].map((z) => atZoomValue(paint['icon-opacity'], z));
    for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] > sizes[i - 1], `${id} grows with zoom`);
    assert.ok(sizes[0] <= sizes[3] * 0.55, `${id} is about half its z14 size at z10`);
    assert.ok(opacities[0] < 0.75 && opacities[3] === LIVE_ALERT_CAP, `${id} stays faded in Live even at z14`);
  }
  const route = alertLayers().find((l) => l.id === 'live-alert-routes');
  assert.ok(atZoomValue(route.layout['text-size'], 10) < atZoomValue(route.layout['text-size'], 14), 'route tag text follows the ramp');
  assert.ok(atZoomValue(route.paint['text-opacity'], 10) < 0.75, 'route tag text fades with its badge');
});

test('a line mark gets a copy in front of each sheet\'s lines and behind its labels, in that sheet\'s zooms', () => {
  const def = { id: 'live-alert-routes', minzoom: 9.75 };
  const base = [{ id: 'rail-1', type: 'line' }, { id: 'place-1', type: 'symbol', minzoom: 0, maxzoom: 11 }, { id: 'rail-2', type: 'line' }, { id: 'place-2', type: 'symbol', minzoom: 11, maxzoom: 13 }, { id: 'place-3', type: 'symbol', minzoom: 13, maxzoom: 24 }];
  const out = belowLabels(base, def);
  assert.deepEqual(out.map((x) => [x.before, x.layer.id, x.layer.minzoom, x.layer.maxzoom]), [
    ['place-1', 'live-alert-routes-place-1', 9.75, 11], ['place-2', 'live-alert-routes-place-2', 11, 13], ['place-3', 'live-alert-routes-place-3', 13, 24]]);
  assert.deepEqual(belowLabels([{ id: 'a', type: 'symbol' }], def), [{ before: 'a', layer: def }], 'no place labels: the plain layer');
});

test('with drawing metadata a mark goes behind the first label after the drawing\'s last line, so station and landmark names stay on top', () => {
  const d = (n, extra) => ({ metadata: { 'rtd:drawing': n }, ...extra });
  const base = [
    d(1, { id: 'roads-1', type: 'line', minzoom: 0, maxzoom: 11 }), d(1, { id: 'rail-1', type: 'line', minzoom: 0, maxzoom: 11 }), d(1, { id: 'station-name-1', type: 'symbol', minzoom: 0, maxzoom: 11 }), d(1, { id: 'place-1', type: 'symbol', minzoom: 0, maxzoom: 11 }),
    d(2, { id: 'roads-2', type: 'line', minzoom: 11, maxzoom: 24 }), d(2, { id: 'street-name-2', type: 'symbol', minzoom: 11, maxzoom: 24 }), d(2, { id: 'rail-2', type: 'line', minzoom: 11, maxzoom: 24 }), d(2, { id: 'landmark-2', type: 'symbol', minzoom: 11, maxzoom: 24 }),
  ];
  const out = belowLabels(base, { id: 'live-alert-routes', minzoom: 9.75 });
  assert.deepEqual(out.map((x) => [x.before, x.layer.id, x.layer.minzoom, x.layer.maxzoom]), [
    ['station-name-1', 'live-alert-routes-1', 9.75, 11], ['landmark-2', 'live-alert-routes-2', 11, 24]]);
  // Label layers carry no band (0 to 24): the copy takes its drawing's lines' zooms (Mac job 138).
  const wide = base.map((l) => l.type === 'symbol' ? { ...l, minzoom: 0, maxzoom: 24 } : l);
  assert.deepEqual(belowLabels(wide, { id: 'live-alert-routes', minzoom: 9.75 }).map((x) => [x.layer.minzoom, x.layer.maxzoom]), [[9.75, 11], [11, 24]]);
});

test('a drawing whose last shape carries no zoom band still copies in its lines\' band, so copies never stack (#447)', () => {
  const d = (n, extra) => ({ metadata: { 'rtd:drawing': n }, ...extra });
  const base = [
    d(1, { id: 'roads-1', type: 'line', minzoom: 0, maxzoom: 11 }), d(1, { id: 'rail-1', type: 'line', minzoom: 0, maxzoom: 11 }),
    d(1, { id: 'halo-1', type: 'line' }), // a band-less later shape must not widen the copy
    d(1, { id: 'station-name-1', type: 'symbol', minzoom: 0, maxzoom: 11 }),
    d(2, { id: 'roads-2', type: 'line', minzoom: 11, maxzoom: 24 }), d(2, { id: 'halo-2', type: 'line' }),
    d(2, { id: 'station-name-2', type: 'symbol', minzoom: 11, maxzoom: 24 })];
  const out = belowLabels(base, { id: 'live-alert-routes', minzoom: 9.75 });
  assert.deepEqual(out.map((x) => [x.layer.id, x.layer.minzoom, x.layer.maxzoom]),
    [['live-alert-routes-1', 9.75, 11], ['live-alert-routes-2', 11, 24]]);
});

test('passed-in drawing bands win over a runtime style that has lost them, so copies never stack (#447)', () => {
  const d = (n, extra) => ({ metadata: { 'rtd:drawing': n }, ...extra });
  // As the running map serializes them after the handoff: every layer 0-24.
  const base = [1, 2].flatMap((n) => [d(n, { id: `roads-${n}`, type: 'line', minzoom: 0, maxzoom: 24 }), d(n, { id: `place-${n}`, type: 'symbol', minzoom: 0, maxzoom: 24 })]);
  const bands = new Map([[1, [0, 11]], [2, [11, 24]]]);
  const out = belowLabels(base, { id: 'live-alert-routes', minzoom: 9.75 }, bands);
  assert.deepEqual(out.map((x) => [x.layer.id, x.layer.minzoom, x.layer.maxzoom]),
    [['live-alert-routes-1', 9.75, 11], ['live-alert-routes-2', 11, 24]]);
});

test('a vehicle copy goes under every label of its drawing, including a station name before a late letter disc (#622)', () => {
  const d = (n, extra) => ({ metadata: { 'rtd:drawing': n }, ...extra });
  const base = [
    d(2, { id: 'roads-2', type: 'line', minzoom: 12, maxzoom: 13 }),
    d(2, { id: 'name-2', type: 'symbol', minzoom: 12, maxzoom: 13 }),
    d(2, { id: 'letter-disc-2', type: 'circle', minzoom: 12, maxzoom: 13 }), // a label, but a round shape after the name
    d(2, { id: 'letter-2', type: 'symbol', minzoom: 12, maxzoom: 13 }),
  ];
  const out = belowSheetLabels(base, { id: 'live-buses', minzoom: 12 }, new Map([[2, [12, 13]]]));
  assert.deepEqual(out.map((x) => [x.before, x.layer.id, x.layer.minzoom, x.layer.maxzoom]),
    [['name-2', 'live-buses-2', 12, 13]], 'the body is above the lines and below the name, not pushed past it by the disc');
});

test('a layer with its own maxzoom keeps it in every copy behind the labels (train dots stop at 9.75)', async () => {
  const base = [{ id: 'l1', type: 'line', metadata: { 'rtd:drawing': 1 }, minzoom: 8, maxzoom: 24 }, { id: 'n1', type: 'symbol', metadata: { 'rtd:drawing': 1 } }];
  const out = belowLabels(base, { id: 'live-train-dots', minzoom: 0, maxzoom: 9.75 });
  assert.deepEqual(out.map((x) => [x.layer.minzoom, x.layer.maxzoom]), [[8, 9.75]]);
  const { vehicleLayers, goLayers, underLabels } = await import('../public/js/live.js');
  assert.deepEqual(vehicleLayers().map((l) => l.id), ['live-bus-dots', 'live-bus-dot-headings', 'live-bus-tips', 'live-buses', 'live-train-dot-tips', 'live-train-dots', 'live-train-tips', 'live-trains'], 'bus dots carry their heading in one image; capsule pointers under bodies, trains over buses');
  assert.equal([...vehicleLayers(), ...goLayers()].filter(underLabels).length, 0, 'underLabels places alert marks only; vehicle copies get their own below-labels placement (#622)');
});

test('vehicle tip layers build their icon-offset from numeric properties (#475)', async () => {
  const { vehicleLayers, goLayers } = await import('../public/js/live.js');
  const tips = [...vehicleLayers(), ...goLayers()].filter((l) => ['live-bus-tips', 'live-train-tips', 'live-go-tip'].includes(l.id));
  assert.deepEqual(tips.map((l) => l.id), ['live-bus-tips', 'live-train-tips', 'live-go-tip']);
  for (const l of tips) assert.deepEqual(l.layout['icon-offset'], ['array', 'number', 2, ['semiliteral', [['get', 'tipOffX'], ['get', 'tipOffY']]]], `${l.id}: an array property arrives stringified (warns, 0,0) and the array operator only asserts; semiliteral builds [x,y] from the numeric properties`);
});
