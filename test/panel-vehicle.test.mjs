// The vehicle panel's words (#13): where the vehicle is headed, how late it is, and how
// full (public/js/panel/vehicle.js). Nothing is guessed: every line comes from a value
// the feed or a matched prediction actually gave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compass, occupancyText, delayText, vehicleLines, vehicleSaid } from '../public/js/panel/vehicle.js';

test('the compass words are the stops words, and unknown bearings say nothing', () => {
  assert.equal(compass(0), 'Northbound');
  assert.equal(compass(90), 'Eastbound');
  assert.equal(compass(179), 'Southbound');
  assert.equal(compass(270), 'Westbound');
  assert.equal(compass(359), 'Northbound');
  assert.equal(compass(null), '');
  assert.equal(compass(undefined), '');
  assert.equal(compass(NaN), '');
});

test('how full is said only when RTD reports it', () => {
  assert.equal(occupancyText(0), 'Empty');
  assert.equal(occupancyText(1), 'Many seats available');
  assert.equal(occupancyText(2), 'Few seats available');
  assert.equal(occupancyText(3), 'Standing room only');
  assert.equal(occupancyText(5), 'Full');
  assert.equal(occupancyText(6), 'Not accepting passengers');
  assert.equal(occupancyText(7), '', 'no data says nothing');
  assert.equal(occupancyText(8), '', 'not boardable says nothing about fullness');
  assert.equal(occupancyText(null), '');
  assert.equal(occupancyText(undefined), '');
});

test('how late is said only from a matched prediction', () => {
  assert.equal(delayText(4), '4 min late');
  assert.equal(delayText(4.6), '5 min late');
  assert.equal(delayText(-2), '2 min early');
  assert.equal(delayText(0), 'On time');
  assert.equal(delayText(0.4), 'On time');
  assert.equal(delayText(null), '');
  assert.equal(delayText(undefined), '');
  assert.equal(delayText(NaN), '');
});

test('the lines say headed where, how late, and how full — and drop what is unknown', () => {
  const v = { bearing: 90, stopName: 'Colfax & Pearl', occupancy: 2 };
  assert.deepEqual(vehicleLines(v, { delayMin: 3 }), ['Eastbound · next stop Colfax & Pearl', '3 min late', 'Few seats available']);
  assert.deepEqual(vehicleLines(v), ['Eastbound · next stop Colfax & Pearl', 'Few seats available'], 'no matched prediction, no lateness');
  assert.deepEqual(vehicleLines({ bearing: null, stopName: 'Colfax & Pearl', occupancy: null }), ['Next stop Colfax & Pearl']);
  assert.deepEqual(vehicleLines({ bearing: 180, stopName: null, occupancy: 5 }), ['Southbound', 'Full'], 'an unresolved stop id is never shown as a name');
  assert.deepEqual(vehicleLines({}), []);
  assert.deepEqual(vehicleLines(null), []);
  assert.equal(vehicleSaid('Route 15', ['Eastbound · next stop Colfax & Pearl', '3 min late']), 'Route 15. Eastbound · next stop Colfax & Pearl. 3 min late');
});

// Chris, 2026-11-27: each panel is its own module that never reads sheet state, so the zoomable
// map uses it unchanged.
test('the vehicle panel reads nothing of the sheets', () => {
  const code = readFileSync(new URL('../public/js/panel/vehicle.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(code, /sheet|step/i);
  assert.doesNotMatch(code, /maplibre|document\.|window\.|\.getLayer/);
  assert.doesNotMatch(code, /\bimport\b/, 'it imports nothing');
});
