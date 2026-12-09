// Frozen RTD street/source extract from the 2026-11-29 build; its GTFS feed
// SHA-256 is a80cf0a40b2d282811d7ce9417395a01bdebc052e03791bf5058541f5acb2867.
// Full routes and streets inputs hash to b5960013c506ec8c085aec8cb83abfdf3ff4be4eee5ebd16e5b93af975ccfda7
// and 4d992330aea99235143b0f145c3a4f0dfc1f0c7867ef612aa1b7ebd024473f95 respectively.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { busStreets, nearest, sheetAt, toPx } from '../scripts/lib/sheets.mjs';

const { streets, routes } = JSON.parse(readFileSync(new URL('./fixtures/monaco-strip.json', import.meta.url)));
const sheet = sheetAt(10);
const falseCorridor = toPx([-104.90958, 39.7014], sheet.zoom);
const trueCorridor = toPx([-104.9081, 39.6965], sheet.zoom);
const otherLeg = toPx([-104.91277, 39.7002], sheet.zoom);
const nearestRoute = (drawn, route, point) => drawn
  .filter((s) => s.routes.split(' ').includes(route))
  .map((s) => ({ ...s, distance: nearest(s.path, point).d }))
  .sort((a, b) => a.distance - b.distance)[0];

test('a branch sharing a connector stays on its source instead of two other legs', () => {
  const drawn = busStreets(streets, sheet, [], [], [], routes);
  assert.ok(nearestRoute(drawn, '11', falseCorridor).distance > 2.5, '11 does not follow the 83 detour');
  const own = nearestRoute(drawn, '11', trueCorridor);
  assert.ok(own.distance < 1, '11 keeps its own branch');
  assert.deepEqual([own.cls, own.hw], ['c30', 30]);
  const other = nearestRoute(drawn, '83', falseCorridor);
  assert.ok(other.distance < 1, '83 still follows its own leg');
  assert.deepEqual([other.routes, other.cls, other.hw], ['83', 'c15', 15]);
  assert.ok(nearestRoute(drawn, '11', otherLeg).distance > 2.5, '11 does not follow the 65 leg');
  const sixtyFive = nearestRoute(drawn, '65', otherLeg);
  assert.ok(sixtyFive.distance < 1, '65 still follows its own leg');
  assert.deepEqual([sixtyFive.routes, sixtyFive.cls, sixtyFive.hw], ['65', 'c30', 30]);
});

test('missing source guidance leaves strip behavior unchanged', () => {
  const drawn = busStreets(streets, sheet);
  assert.ok(nearestRoute(drawn, '11', falseCorridor).distance < 1);
});
