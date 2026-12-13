// The stop-group key's corner (#431): a corner covering a place or station name, or a
// Live alert mark, is worse than a corner covering any amount of network lines, and the
// key moves rather than hiding either. Only the key moves; names and marks never do.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isKeyNameLayer, isKeyAlertLayer, keyNameLayerIds, keyAlertLayerIds,
  distinctCount, slotScore, compareSlotScores, chooseSlot, coversProtected,
} from '../public/js/sheets/key-slot.js';

const layer = (id, type = 'symbol', extra = {}) => ({ id, type, layout: {}, ...extra });

test('the names the key keeps clear are place, station, hall and landmark names, as drawn', () => {
  const layers = [
    layer('place-3'), layer('name-3'), layer('hall-label-3'), layer('landmark-1'),
    layer('place-1.5'), layer('name-0'),
    // Not place names: streets, route numbers, line letters, keep-off marks, grounds.
    layer('street-name-3'), layer('bus-number-3'), layer('bus-street-3'), layer('letter-3'),
    layer('keep-off-bus-3'), layer('landmark', 'fill'), layer('landmark-airport', 'fill'),
    layer('place-3', 'symbol', { layout: { visibility: 'none' } }),
    layer('rail-3', 'line'),
  ];
  assert.deepEqual(keyNameLayerIds(layers), ['place-3', 'name-3', 'hall-label-3', 'landmark-1', 'place-1.5', 'name-0']);
  assert.ok(isKeyNameLayer(layer('name-4')));
  assert.ok(!isKeyNameLayer(layer('street-name-4')));
});

test("Live alert marks count, vehicles and Go markers do not move for the key", () => {
  const layers = [
    layer('live-alert-closed'), layer('live-alert-elevator'),
    layer('live-alert-routes-3'), layer('live-alert-routes-place-3'),
    layer('live-buses'), layer('live-trains'), layer('live-go-pill'), layer('live-go-tip'),
    layer('live-alert-closed', 'symbol', { layout: { visibility: 'none' } }),
  ];
  assert.deepEqual(keyAlertLayerIds(layers), ['live-alert-closed', 'live-alert-elevator', 'live-alert-routes-3', 'live-alert-routes-place-3']);
  assert.ok(isKeyAlertLayer(layer('live-alert-closed')));
  assert.ok(!isKeyAlertLayer(layer('live-buses')));
});

test('one drawn name or mark counted once, however many tiles the query came from', () => {
  const empower = { layer: { id: 'name-3' }, properties: { name: 'Empower Field at Mile High', nid: '14.0' }, geometry: { type: 'Point', coordinates: [-105.0132, 39.7436] } };
  const arapahoe = { layer: { id: 'place-3' }, properties: { name: 'Arapahoe Square' }, geometry: { type: 'Point', coordinates: [-104.9884, 39.7524] } };
  const closed = { layer: { id: 'live-alert-closed' }, properties: { kind: 'closed' }, geometry: { type: 'Point', coordinates: [-104.9898, 39.7483] } };
  assert.equal(distinctCount([empower, { ...empower }]), 1, 'the same name from two tiles is one name');
  assert.equal(distinctCount([empower, arapahoe, closed]), 3);
  assert.equal(distinctCount([]), 0);
  assert.equal(distinctCount(undefined), 0);
});

test('covering a name or a Live mark loses to covering none, however much network the other corner covers', () => {
  const busyClear = slotScore({ network: 999, names: 0, marks: 0 });
  const emptyName = slotScore({ network: 0, names: 1, marks: 0 });
  const emptyMark = slotScore({ network: 0, names: 0, marks: 1 });
  assert.ok(compareSlotScores(busyClear, emptyName) < 0);
  assert.ok(compareSlotScores(busyClear, emptyMark) < 0);
  assert.equal(compareSlotScores(emptyName, emptyMark), 0, 'a name and a mark weigh the same: both are facts the rider needs');
  // Between two covering corners, the least protected wins before network is counted.
  assert.ok(compareSlotScores(slotScore({ network: 50, names: 1 }), slotScore({ network: 0, names: 2 })) < 0);
});

test('chooseSlot picks a free corner over a covering one, and the earliest on a tie', () => {
  const scores = {
    'top-right': { network: 2, names: 1, marks: 0 }, // covers Arapahoe Square
    'top-left': { network: 40, names: 0, marks: 0 },
    'bottom-right': { network: 0, names: 0, marks: 1 }, // covers a closure mark
    'bottom-left': { network: 3, names: 0, marks: 0 },
  };
  assert.equal(chooseSlot(['top-right', 'top-left', 'bottom-right', 'bottom-left'], (s) => scores[s]), 'bottom-left');
  assert.equal(chooseSlot(['top-right', 'top-left'], (s) => scores[s]), 'top-left');
  // No corner free of names/marks: the least-covering corner still wins (documented behaviour).
  assert.equal(chooseSlot(['top-right', 'bottom-right'], (s) => scores[s]), 'bottom-right', 'tie on protected: less network wins');
  assert.equal(chooseSlot([], (s) => scores[s]), null);
});

test('a settled corner covering a name or a mark is not kept', () => {
  assert.equal(coversProtected({ names: 0, marks: 0 }), false);
  assert.equal(coversProtected({ names: 1, marks: 0 }), true);
  assert.equal(coversProtected({ names: 0, marks: 1 }), true);
});

test('main.js scores corners with names and alert marks, as actually drawn', () => {
  const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /from '\.\/key-slot\.js'/, 'the corner scoring lives in key-slot.js');
  assert.match(main, /keyNameLayerIds\(/, 'place and station names join the count');
  assert.match(main, /keyAlertLayerIds\(/, 'Live alert marks join the count');
  assert.match(main, /coversProtected\(/, 'a corner the map has slid a name or mark under is given up on settling');
  assert.match(main, /chooseSlot\(free, slotCovers\)/, 'the least-covering free corner is chosen, protected first');
});
