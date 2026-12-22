// #590: the frequency check (qa/frequency.mjs) against a synthetic GTFS feed and
// synthetic built data. No network: the feed is text in this file, the data is
// in memory. Clean data passes; each planted wrong tier/weight is caught.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frequencyCheck } from '../qa/frequency.mjs';

const clock = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// One straight street per route, ~1.7 km, stops at both ends, shapes along it.
const line = (lat) => Array.from({ length: 9 }, (_, i) => [-105 + i * 0.0025, lat]);
const ROUTES = [
  { id: 'R1', short: '1', lat: 40.0, desc: 'frequent', step: 600, from: 9 * 3600, to: 15 * 3600, tier: 'frequent', wk: 10 },
  { id: 'R2', short: '2', lat: 40.01, desc: 'hourly', step: 3600, from: 9 * 3600, to: 15 * 3600, tier: 'hourly', wk: 60 },
  { id: 'R4', short: '4', lat: 40.02, desc: 'peak', step: null, times: [7 * 3600, 8 * 3600, 16 * 3600, 17 * 3600], tier: 'peak', wk: null },
];

function feed() {
  const trips = [], stopTimes = [], shapes = [];
  for (const r of ROUTES) {
    for (const dir of [0, 1]) {
      const shape = `${r.id}S${dir}`;
      const pts = dir ? [...line(r.lat)].reverse() : line(r.lat);
      pts.forEach(([lon, lat], i) => shapes.push([shape, i + 1, lon, lat].join(',')));
      const starts = r.times ?? Array.from({ length: (r.to - r.from) / r.step }, (_, i) => r.from + i * r.step + dir * 300);
      for (const [k, t] of starts.entries()) {
        const trip = `${r.id}T${dir}_${k}`;
        trips.push([trip, r.id, 'WK', dir, shape].join(','));
        const [a, b] = dir ? [`${r.id}B`, `${r.id}A`] : [`${r.id}A`, `${r.id}B`];
        stopTimes.push([trip, clock(t), clock(t + 600), a, 1, 0].join(','));
        stopTimes.push([trip, clock(t + 1200), clock(t + 1200), b, 2, 0].join(','));
      }
    }
  }
  const stops = ROUTES.flatMap((r) => [
    [r.id + 'A', r.id + 'A', -105, r.lat].join(','),
    [r.id + 'B', r.id + 'B', -104.98, r.lat].join(','),
  ]);
  return {
    'routes.txt': ['route_id,route_short_name,route_long_name,route_type', ...ROUTES.map((r) => [r.id, r.short, r.desc, 3].join(','))].join('\n'),
    'trips.txt': ['trip_id,route_id,service_id,direction_id,shape_id', ...trips].join('\n'),
    'stop_times.txt': ['trip_id,departure_time,arrival_time,stop_id,stop_sequence,pickup_type', ...stopTimes].join('\n'),
    'stops.txt': ['stop_id,stop_name,stop_lon,stop_lat', ...stops].join('\n'),
    'shapes.txt': ['shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat', ...shapes].join('\n'),
    'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,1,1,20260101,20261231',
    'agency.txt': 'agency_id,agency_timezone\nRTD,America/Denver',
  };
}

const DATES = Object.fromEntries(['weekday', 'saturday', 'sunday'].map((k) => [k, { date: '2026-01-05', services: ['WK'] }]));

function data() {
  const routes = ROUTES.map((r) => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: line(r.lat) },
    properties: { route: r.short, gtfs: r.short, mode: 'bus', tier: r.tier, wk: r.wk, route_tier: r.tier, route_wk: r.wk, stretch: 0 },
  }));
  const streetProps = {
    1: { routes: '1', n: 1, bph: 6, hw: 10, cls: 'c10', len: 1700 },
    2: { routes: '2', n: 1, bph: 1, hw: 60, cls: 'c60', len: 1700 },
    4: { routes: '4', n: 0, bph: 0, hw: null, cls: 'c60', tier: 'peak', len: 1700 },
  };
  const streets = ROUTES.map((r) => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: line(r.lat) },
    properties: { mode: 'bus', ...streetProps[r.short] },
  }));
  const sheets = [{
    id: 2,
    features: ROUTES.map((r) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: line(r.lat) },
      properties: { kind: 'bus', routes: r.short, ...streetProps[r.short] },
    })),
  }];
  return { routes, streets, sheets };
}

const check = (d) => frequencyCheck({ text: feed(), dates: DATES, data: d });
const levels = (r) => r.mismatches.map((m) => m.level);

test('clean synthetic data passes', () => {
  const r = check(data());
  assert.deepEqual(r.mismatches, [], JSON.stringify(r.mismatches, null, 1));
});

test('wrong tier on a frequent route is caught (stretch tier)', () => {
  const d = data();
  d.routes[0].properties.tier = 'hourly';
  const r = check(d);
  assert.ok(r.mismatches.some((m) => m.level === 'stretch' && m.route === '1'), JSON.stringify(r.mismatches));
});

test('an hourly route drawn frequent on a sheet is caught', () => {
  const d = data();
  d.sheets[0].features[1].properties.cls = 'c15';
  const r = check(d);
  assert.ok(r.mismatches.some((m) => m.level === 'sheet'), JSON.stringify(r.mismatches));
});

test('a part-time route drawn all-day on a sheet is caught', () => {
  const d = data();
  const p = d.sheets[0].features[2].properties;
  delete p.tier;
  p.cls = 'c15';
  p.n = 1;
  p.hw = 15;
  const r = check(d);
  assert.ok(r.mismatches.some((m) => m.level === 'sheet'), JSON.stringify(r.mismatches));
});

test('wrong whole-route tier and street weight are caught', () => {
  const d = data();
  for (const f of d.routes) if (f.properties.route === '1') f.properties.route_tier = 'hourly';
  d.streets[1].properties.cls = 'c15';
  const r = check(d);
  assert.ok(levels(r).includes('route'), JSON.stringify(r.mismatches));
  assert.ok(levels(r).includes('street'), JSON.stringify(r.mismatches));
});

test('a short piece may carry a neighbour’s class (the drawing smooths it)', () => {
  const d = data();
  d.streets.push({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[-104.5, 40.5], [-104.499, 40.5]] },
    properties: { mode: 'bus', routes: '9', n: 1, bph: 6, hw: 10, cls: 'c60', len: 85 },
  });
  const r = check(d);
  assert.deepEqual(r.mismatches, [], JSON.stringify(r.mismatches));
});

test('a route drawn from an extra feed is not judged against RTD’s feed', () => {
  const d = data();
  d.meta = { sources: { hop: { drawn: ['HOP'] } } };
  d.routes.push({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: line(40.03) },
    properties: { route: 'HOP', gtfs: 'HOP', mode: 'bus', tier: 'frequent', wk: 12, route_tier: 'frequent', route_wk: 12, stretch: 0 },
  });
  const r = check(d);
  assert.deepEqual(r.mismatches, [], JSON.stringify(r.mismatches));
});
