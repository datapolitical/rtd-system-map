import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { initLive } from '../public/js/live.js';

// On a restored #live load (the mode arrives in the address before the map's first
// render), Live turns on at once but its heavy data work — the routes.geojson parse
// and every departures file — must not start before the first frame. Starting it at
// once made a return visit's first render wait on parsing files the service worker
// already held (Part of load speed). These tests drive the real button path with
// the window signals a browser provides (sheetsready, requestIdleCallback) and
// watch what fetch is asked for, and when.
async function harness(t, { sheetsReady = false } = {}) {
  const saved = new Map();
  let map = null;
  const replace = (name, value) => { saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); Object.defineProperty(globalThis, name, { configurable: true, writable: true, value }); };
  t.after(() => { map?.emit('remove'); for (const [name, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]; } });

  const element = () => {
    const classes = new Set(), listeners = new Map(), attrs = {};
    return { textContent: '', disabled: true, attrs,
      setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k],
      querySelector: () => label,
      addEventListener: (name, fn) => listeners.set(name, fn), click: () => listeners.get('click')(),
      classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name), add: (...names) => names.forEach((n) => classes.add(n)), contains: (name) => classes.has(name), remove: (...names) => names.forEach((n) => classes.delete(n)) } };
  };
  const label = element(), button = element(), status = element();
  const context = { scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, fillText() {}, arc() {}, closePath() {}, stroke() {}, fill() {},
    getImageData: () => ({ width: 56, height: 56, data: new Uint8ClampedArray(56 * 56 * 4) }) };
  replace('document', { hidden: false, addEventListener() {}, querySelector: (q) => q === '#live-button' ? button : status, createElement: () => ({ getContext: () => context }) });
  replace('location', { href: 'https://example.com/#14/39.7/-105?mode=live', protocol: 'https:' });
  replace('matchMedia', () => ({ matches: true }));

  const readyListeners = new Set();
  let idleCallback = null, idleOptions = null;
  const fakeWindow = {
    sheetsReady, sheetsAll: false,
    addEventListener: (name, fn) => { if (name === 'sheetsready') readyListeners.add(fn); },
    removeEventListener: (name, fn) => { readyListeners.delete(fn); },
    requestIdleCallback: (fn, options) => { idleCallback = fn; idleOptions = options; return 1; },
  };
  replace('window', fakeWindow);
  replace('cancelAnimationFrame', () => {});

  const fetched = [];
  replace('fetch', async (url) => {
    const path = String(url);
    fetched.push(path);
    if (path.includes('departures/index.json')) return { ok: true, json: async () => ({ files: 2, tz: 'America/Denver', patterns: {}, services: {} }) };
    if (path.includes('live-groups.json')) return { ok: true, json: async () => ({}) };
    return { ok: true, json: async () => ({ features: [] }) };
  });
  replace('WebSocket', class { constructor() {} close() {} });

  class TestMap extends EventEmitter {
    isStyleLoaded() { return false; }
    getZoom() { return 15; } isZooming() { return false; }
    hasImage() { return false; }
    getSource() { return undefined; }
    getLayer() { return undefined; }
  }
  map = new TestMap();
  const live = initLive(map, { meta: {}, directory: async () => ({ routes: [{ route: 'X', mode: 'rail', color: '#ffcc22' }], stations: [] }), theme: () => 'light' });
  const heavy = () => fetched.filter((u) => u.includes('routes.geojson') || u.includes('/departures/'));
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
  const fireReady = () => {
    fakeWindow.sheetsReady = true;
    for (const fn of [...readyListeners]) fn();
    readyListeners.clear();
  };
  return { live, button, label, heavy, fetched, flush, fireReady,
    runIdle: () => { const fn = idleCallback; idleCallback = null; fn?.(); },
    idleOptions: () => idleOptions };
}

test('restored Live fetches no routes or departures before the first render, then loads them in idle time', async (t) => {
  const h = await harness(t);
  h.button.click(); // Live on, as the restored address turns it on — before sheetsready
  await h.flush();
  assert.equal(h.button.attrs['aria-pressed'], 'true', 'Live is on at once: only the data work moves');
  assert.deepEqual(h.heavy(), [], 'no routes.geojson or departures fetch before the first render');
  h.fireReady();
  await h.flush();
  assert.deepEqual(h.heavy(), [], 'the parse still waits for idle time after the first render');
  assert.equal(typeof h.idleOptions()?.timeout, 'number', 'the idle wait is bounded, so vehicles are not left waiting on a busy thread');
  h.runIdle();
  await h.flush();
  assert.ok(h.heavy().some((u) => u.includes('routes.geojson')), 'routes load once the first render is on screen');
  assert.ok(h.heavy().some((u) => u.includes('departures/index.json')), 'departures load once the first render is on screen');
});

test('turning Live off before the first render abandons the deferred load', async (t) => {
  const h = await harness(t);
  h.button.click();
  h.button.click(); // off again, before any render
  h.fireReady();
  h.runIdle();
  await h.flush();
  assert.deepEqual(h.heavy(), [], 'a Live that was turned off again never fetches its heavy data');
});

test('Live turned on after the first render loads at once, as before', async (t) => {
  const h = await harness(t, { sheetsReady: true });
  h.button.click();
  await h.flush();
  assert.ok(h.heavy().some((u) => u.includes('routes.geojson')), 'a tap after the map drew does not wait for idle time');
  assert.ok(h.heavy().some((u) => u.includes('departures/index.json')), 'departures load without waiting either');
});
