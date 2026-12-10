import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initLocate, accuracyRing, headingCone } from '../public/js/locate.js';

function fakeMap() {
  const sources = new Map(), layers = new Map();
  return {
    sources, layers, centred: null,
    getSource: (id) => sources.get(id),
    addSource(id, s) { sources.set(id, { ...s, setData(d) { this.data = d; } }); },
    removeSource(id) { sources.delete(id); },
    getLayer: (id) => layers.get(id),
    addLayer(l) { layers.set(l.id, l); },
    removeLayer(id) { layers.delete(id); },
    easeTo(o) { this.centred = o; },
    getZoom: () => 12,
  };
}
function fakeButton() {
  const listeners = new Map(), attrs = new Map();
  return {
    title: '', attrs,
    setAttribute(k, v) { attrs.set(k, v); },
    getAttribute(k) { return attrs.get(k); },
    addEventListener(n, f) { listeners.set(n, f); },
    emit(n, e = {}) { listeners.get(n)?.(e); },
    click() { listeners.get('click')?.({}); },
  };
}

test('browser is never asked until the tap, and no location leaves the page', (t) => {
  let asked = 0;
  const fetches = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (...a) => { fetches.push(a); return origFetch?.(...a); };
  t.after(() => { globalThis.fetch = origFetch; });
  const geo = { getCurrentPosition(ok) { asked++; ok({ coords: { longitude: -104.99, latitude: 39.75, accuracy: 25, heading: 90 } }); } };
  const map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  initLocate(map, { button, status, geolocation: geo });
  assert.equal(asked, 0, 'init must not ask');
  assert.equal(map.centred, null, 'init must not centre');
  assert.equal(map.layers.size + map.sources.size, 0, 'no dot before tap (off = unchanged)');
  button.click();
  assert.equal(asked, 1);
  assert.equal(fetches.length, 0, 'no fetch of any kind around locate');
  assert.deepEqual(map.centred, { center: [-104.99, 39.75] });
  assert.equal(button.attrs.get('aria-pressed'), 'true');
  const data = map.getSource('my-location').data;
  assert.equal(data.features.length, 3, 'accuracy, heading, dot');
  assert.ok(data.features[0].geometry.coordinates[0].length > 40, 'accuracy ring drawn');
  // second tap re-centres (asks again)
  button.click();
  assert.equal(asked, 2);
  assert.equal(fetches.length, 0);
});

test('denied permission leaves the map unchanged and says so', () => {
  let asked = 0;
  const geo = { getCurrentPosition(ok, err) { asked++; err({ code: 1 }); } };
  const map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  initLocate(map, { button, status, geolocation: geo });
  const before = map.getZoom();
  button.click();
  assert.equal(asked, 1);
  assert.match(status.textContent, /denied.*map is unchanged/i);
  assert.equal(map.centred, null);
  assert.equal(map.layers.size + map.sources.size, 0);
  assert.equal(map.getZoom(), before);
  assert.equal(button.attrs.get('aria-pressed'), 'false');
});

test('unavailable geolocation says so and changes nothing', () => {
  const map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  initLocate(map, { button, status, geolocation: undefined });
  // initLocate falls back to navigator only when none injected AND button tapped;
  // in node there is no navigator.geolocation, so it must say unavailable.
  button.click();
  assert.match(status.textContent, /not available|unavailable/i);
  assert.equal(map.layers.size + map.sources.size, 0);
});

test('locate code stores nothing and sends nothing; accuracy/heading geometry sane', () => {
  const src = readFileSync(new URL('../public/js/locate.js', import.meta.url), 'utf8');
  for (const bad of [/localStorage/, /sessionStorage/, /fetch\(/, /sendBeacon/, /XMLHttpRequest/, /WebSocket/, /console\./]) {
    assert.doesNotMatch(src, bad, `locate.js must not contain ${bad}`);
  }
  const ring = accuracyRing(-104.99, 39.75, 25);
  assert.equal(ring[0].length, 2);
  for (const [lon, lat] of ring) { assert.ok(Math.abs(lon + 104.99) < 0.001 && Math.abs(lat - 39.75) < 0.001); }
  assert.equal(headingCone(-104.99, 39.75, null, 10), null, 'no heading, no cone');
  assert.ok(headingCone(-104.99, 39.75, 90, 10).length > 3);
  // the page wiring must not ask on load: geolocation appears only via initLocate tap path
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="locate-toggle"/);
  assert.match(html, /env\(safe-area-inset-(left|bottom)\)/);
});
