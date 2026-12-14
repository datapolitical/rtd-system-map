// The map's canvas says "use the next button, List what's in view" (#135), so that button must be
// the next tabbable thing after the map. The Key was inserted in front of it when it arrived
// (#492), which sent Tab from the map to the Key instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
const lang = fs.readFileSync(new URL('../public/js/lang.js', import.meta.url), 'utf8');
const at = (needle) => {
  const index = html.indexOf(needle);
  assert.ok(index >= 0, `index.html has ${needle}`);
  return index;
};

test('the list of what is in view is next after the map, before the Key', () => {
  const map = at('<div id="map"></div>');
  const card = at('<div id="card"');
  const list = at('<button id="inview"');
  const key = at('<button id="key-toggle"');
  assert.ok(map < card, 'the card follows the map');
  assert.ok(card < list, 'the list follows the card');
  assert.ok(list < key, 'the list comes before the Key button');
  // Nothing tabbable may sit between the map and the list: #card and #key are hidden/untabbable.
  const between = html.slice(map, list);
  assert.doesNotMatch(between, /<button(?![^>]*\btabindex="-1")/, 'no other button between the map and the list');
  assert.match(main, /const listButton = document\.querySelector\('#inview'\)/);
  assert.match(main, /locale: mapLocale\(\)/);
  assert.match(lang, /en: [^\n]*List what's in view/);
});
