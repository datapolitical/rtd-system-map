import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// A concise-arrow page.evaluate callback that calls a MapLibre method returns
// whatever that method returns -- and MapLibre methods return the map itself.
// Playwright then serializes the whole map out of the browser on every call
// (measured: a ~1.9 GB browser peak and seconds per move, vs ~0.8 GB and
// <0.4 s when nothing is returned). Give such callbacks a block body so
// nothing is returned: `() => { map.jumpTo(...); }`, not `() => map.jumpTo(...)`.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'test/no-map-serialize.test.mjs';

// MapLibre methods that return the map (setData returns its source).
const MAP_METHODS = [
  'jumpTo', 'easeTo', 'flyTo', 'panBy', 'panTo', 'setZoom', 'setCenter',
  'setPitch', 'setBearing', 'fitBounds', 'fitScreenCoordinates', 'resize',
  'setPadding', 'setFilter', 'setLayoutProperty', 'setPaintProperty',
  'setData', 'addLayer', 'removeLayer', 'addSource', 'removeSource',
  'addImage', 'removeImage', 'setGlobalState', 'triggerRepaint', 'on', 'off', 'once',
];
const methodCall = new RegExp(`\\.(${MAP_METHODS.join('|')})\\s*\\(`);
const mapItself = /^\s*(?:window\.)?(sheetsMap|__map|zoomMap|map)\s*(?:[),;]|$)/;

// Lines where a page.evaluate/evaluateHandle/waitForFunction callback has a
// concise body returning a map method call (or the map itself).
function findBad(text) {
  const bad = [];
  for (const m of text.matchAll(/\.(evaluate|evaluateHandle|waitForFunction)\s*\(/g)) {
    const rest = text.slice(m.index);
    const arrow = rest.indexOf('=>');
    if (arrow < 0 || arrow > 200) continue; // callback must follow promptly
    const after = rest.slice(arrow + 2);
    if (/^\s*\{/.test(after)) continue; // block body returns nothing implicit
    // The returned expression, to the end of its line (these calls are
    // one-liners), stopping at a nested arrow: `() => new Promise((ok) => {
    // map.once(...) })` returns the promise, not the map method inside it.
    const expr = after.split('\n')[0].split('=>')[0];
    if (methodCall.test(expr) || mapItself.test(expr)) {
      bad.push({ line: text.slice(0, m.index).split('\n').length, expr: expr.trim() });
    }
  }
  return bad;
}

test('scanner catches a concise callback returning a map method', () => {
  const fixture = "await page.evaluate((zoom) => window.sheetsMap.jumpTo({ zoom }), zoom);";
  const hits = findBad(fixture);
  assert.equal(hits.length, 1);
  assert.match(hits[0].expr, /\.jumpTo\(/);

  const blocked = "await page.evaluate((zoom) => { window.sheetsMap.jumpTo({ zoom }); }, zoom);";
  assert.deepEqual(findBad(blocked), []);
});

function* sources(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* sources(path);
    else if (/\.(mjs|js)$/.test(name)) yield path;
  }
}

test('no check code returns the map from page.evaluate', () => {
  const problems = [];
  for (const dir of ['qa', 'test', 'scripts']) {
    for (const file of sources(join(root, dir))) {
      const rel = relative(root, file);
      if (rel === SELF) continue; // holds the known-bad fixture above
      for (const hit of findBad(readFileSync(file, 'utf8'))) {
        problems.push(`${rel}:${hit.line}: ${hit.expr}`);
      }
    }
  }
  assert.deepEqual(problems, [], 'use a block body: () => { map.jumpTo(...); }');
});
