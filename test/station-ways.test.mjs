// Routes that turn into a station are drawn reaching it on every drawing (#308): folded to one
// street, a turn into the bays is short enough on a wider sheet to pass for a barb.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawSheet, metresPerPixel, stationWays, toPx } from '../scripts/lib/sheets.mjs';

const origin = [-104.9, 39.65];
// Metres east and north of the station.
const at = (x, y) => [origin[0] + x / (111320 * Math.cos((origin[1] * Math.PI) / 180)), origin[1] + y / 111000];
const all = (features) => ({ type: 'FeatureCollection', features });
const line = (properties, ...points) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: points.map((p) => at(...p)) } });
const point = (properties, x, y) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: at(x, y) } });

// A street 255 m east of a rail station: two routes come down it and turn 110 m west into the
// station's bays, and one of them carries on south, less often.
const CORNER = [255, 50];
const BAY = [145, 50];
function data({ buses = '35 65', stopAt = BAY } = {}) {
  const streets = [
    line({ cls: 'c10', routes: '35 65', n: 2, hw: 10 }, [255, 600], CORNER, [200, 52], BAY),
    line({ cls: 'c30', routes: '65', n: 1, hw: 30 }, CORNER, [255, -700]),
  ];
  return {
    routes: all([line({ mode: 'rail', route: 'E', color: '#7A4BA8', slot: 0 }, [0, -3000], [0, 3000])]),
    stations: all([point({ id: 1, name: 'Bay Station', label: 'Bay', served: true, lines: 'E', buses }, 0, 0)]),
    streets: all(['far', 'near'].flatMap((zoom) => streets.map((s) => ({ ...s, properties: { ...s.properties, zoom } })))),
    stops: all([point({ lines: '35 65', name: 'Bay Station Gate A' }, ...stopAt), point({ lines: '35 65', name: 'Up the street' }, 255, 590),
      point({ lines: '65', name: 'Down the street' }, 255, -690)]),
    terminals: null,
  };
}

// How near the station, in metres, a drawing's streets bring a route.
function reach(features, route, zoom) {
  const o = toPx(origin, zoom);
  let best = Infinity;
  for (const f of features) {
    if (f.properties.kind !== 'bus' || !f.properties.routes.split(', ').includes(route)) continue;
    const pts = f.geometry.coordinates.map((c) => toPx(c, zoom));
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const d = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((o[0] - a[0]) * d[0] + (o[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
      best = Math.min(best, Math.hypot(a[0] + d[0] * t - o[0], a[1] + d[1] * t - o[1]));
    }
  }
  return best * metresPerPixel(origin[1], zoom);
}

test('every drawing from the street sheets in shows the routes turning into the station', () => {
  // The bays are 153 m out and the rule closes any shortfall of 30 m or more; unturned, the street is 260 m out.
  for (const zoom of [12, 13, 14, 15, 16]) {
    const { features } = drawSheet(data(), zoom, { continuous: true });
    for (const route of ['35', '65']) assert.ok(reach(features, route, zoom) < 185, `zoom ${zoom}: route ${route} reaches ${Math.round(reach(features, route, zoom))} m from the station`);
  }
});

test('the way in is no heavier than RTD draws it, and adds no route', () => {
  for (const zoom of [12, 13]) {
    const { features } = drawSheet(data(), zoom, { continuous: true });
    const into = features.filter((f) => f.properties.kind === 'bus' && reach([f], '35', zoom) < 175);
    assert.ok(into.length, `zoom ${zoom}`);
    for (const f of into) {
      assert.equal(f.properties.cls, 'c10');
      assert.equal(f.properties.routes, '35, 65');
    }
    for (const f of features.filter((f) => f.properties.kind === 'bus' && f.properties.routes === '65')) assert.equal(f.properties.cls, 'c30');
  }
});

test('nothing is added where the station has no such route or no stop at the end of the turn', () => {
  const sheet = { zoom: 13, streets: 'near' };
  const input = data();
  const drawn = [{ cls: 'c10', routes: '35 65', path: [at(255, 600), at(...CORNER)].map((c) => toPx(c, 13)) },
    { cls: 'c30', routes: '65', path: [at(...CORNER), at(255, -700)].map((c) => toPx(c, 13)) }];
  const marks = [{ id: 1 }];
  const stops = (d) => d.stops.features.map((f) => ({ at: toPx(f.geometry.coordinates, 13), routes: f.properties.lines.split(' ') }));
  const run = (d, bus = drawn) => stationWays(bus, d.streets, d.stations, marks, stops(d), sheet);
  const [way, ...rest] = run(input);
  assert.equal(rest.length, 0, 'the two routes share one way in');
  assert.equal(way.cls, 'c10');
  assert.equal(way.routes, '35 65');
  assert.deepEqual(run(data({ buses: '' })), []);
  assert.deepEqual(run(data({ stopAt: [600, 600] })), []);
  // Where the drawing shows the street more quietly, the way in is no brighter than it.
  assert.equal(run(input, [{ ...drawn[0], cls: 'c60' }, { ...drawn[1], cls: 'c60' }])[0].cls, 'c60');
  // Close in, a few metres more into the bays is no turn into the station, however many px it is.
  const short = [...drawn, { cls: 'c10', routes: '35 65', path: [at(...CORNER), at(175, 50)].map((c) => toPx(c, 16)) }];
  const close = { zoom: 16, streets: 'near' };
  const px16 = short.map((s, i) => (i < 2 ? { ...s, path: (i ? [at(...CORNER), at(255, -700)] : [at(255, 600), at(...CORNER)]).map((c) => toPx(c, 16)) } : s));
  const stops16 = input.stops.features.map((f) => ({ at: toPx(f.geometry.coordinates, 16), routes: f.properties.lines.split(' ') }));
  assert.deepEqual(stationWays(px16, input.streets, input.stations, marks, stops16, close), []);
  // A drawing that already brings the routes there is left as it is.
  assert.deepEqual(run(input, [...drawn, way]), []);
  // A station the drawing doesn't mark gets nothing.
  assert.deepEqual(stationWays(drawn, input.streets, input.stations, [], stops(input), sheet), []);
});
