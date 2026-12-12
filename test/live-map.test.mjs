import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { pillText } from '../public/js/age.js';
import { STALE_S } from '../public/js/realtime.js';
import { trackIndex } from '../public/js/track.js';
import { liveStatus, positionAge, vehicleFeatures, zoomGuidance, TRAINS_FROM, NUMBERS_FROM, REST_MS, NOTE_MS, WAIT_MS, QUIET_MS } from '../public/js/live-state.js';
import { liveFeed } from '../public/js/live-feed.js';
import { vehicleLayers } from '../public/js/live.js';

const at = 1_800_000_000;
const row = (id, route, age = 0, lat = 40) => [id, route, 'trip', 0, -105, lat, 90, at - age];
const snapshot = (list = [row('train', 'X')], extra = {}) => ({ v: 1, kind: 'snapshot', at: at * 1000, vehicles: { at, list }, ...extra });
const statusAt = (age, options = {}) => liveStatus({ latest: snapshot(), now: (at + age) * 1000, waited: 0, ...options });

test('the pill ages without a new snapshot; exact freshness boundaries and future clocks', () => {
  for (const [seconds, text] of [[0, 'Live, just now'], [29.999, 'Live, just now'], [30, 'Live, 1 min ago'], [89.999, 'Live, 1 min ago'], [90, 'Live, 2 min ago'], [120.001, 'Live, 2 min ago'], [600, 'Live, 10 min ago']]) {
    assert.equal(statusAt(seconds).text, text);
  }
  assert.equal(positionAge(null, at * 1000), null);
  assert.equal(positionAge(snapshot(), (at - 10) * 1000), 0);
  assert.equal(pillText(undefined), 'Live');
  assert.equal(statusAt(STALE_S).pulse, true);
  assert.equal(statusAt(STALE_S + 0.01).pulse, false);
  assert.equal(statusAt(STALE_S + 0.01).stale, true);
  assert.match(statusAt(STALE_S + 0.01).line, /2 min ago/);
});

test('a failing alerts feed never outranks positions that are late, missing or still preparing, nor shows with nothing to draw', () => {
  const alertsFailing = (list = [{ id: 'a' }]) => snapshot(undefined, { problem: { feeds: ['alerts'] }, alerts: { at, list } });
  assert.match(statusAt(STALE_S + 5, { latest: alertsFailing() }).line, /2 min ago/, 'stale positions come first');
  assert.match(statusAt(10, { latest: alertsFailing(), preparing: true }).line, /Loading/, 'preparing comes first');
  assert.match(liveStatus({ latest: { v: 1, kind: 'snapshot', at: at * 1000, problem: { feeds: ['alerts'] }, alerts: { at, list: [{ id: 'a' }] } }, now: at * 1000, waited: 0 }).line, /Loading/, 'no positions yet comes first');
  assert.equal(statusAt(10, { latest: snapshot(undefined, { problem: { feeds: ['alerts'] } }) }).line, null, 'alerts never loaded: nothing to draw, no line');
  assert.equal(statusAt(10, { latest: alertsFailing([]) }).line, null, 'alerts loaded empty: nothing to draw, no line');
});

test('loading, transport, feed and protocol failures are plain and retain the last age', () => {
  const waiting = { latest: null, now: at * 1000, waited: WAIT_MS - 1 };
  assert.match(liveStatus(waiting).line, /Loading/);
  assert.equal(liveStatus(waiting).text, 'Live');
  assert.equal(liveStatus(waiting).pulse, false);
  assert.match(liveStatus({ ...waiting, waited: WAIT_MS }).line, /aren’t loading/);
  assert.match(statusAt(10, { failed: true }).line, /Showing the last positions/);
  assert.equal(statusAt(10, { failed: true }).pulse, false);
  assert.match(statusAt(10, { latest: snapshot([], { problem: { feeds: ['vehicles'] } }) }).line, /aren’t loading/);
  const alertsFailing = { problem: { feeds: ['alerts'] }, alerts: { at, list: [{ id: 'a' }] } };
  assert.match(statusAt(10, { latest: snapshot(undefined, alertsFailing) }).line, /alerts aren’t loading.*Positions are unaffected/);
  assert.match(statusAt(10, { incompatible: true }).line, /Reload/);
  assert.match(statusAt(10, { unavailable: true }).line, /can’t be drawn/);
  assert.match(statusAt(10, { preparing: true }).line, /Loading/);
  assert.equal(statusAt(10, { preparing: true }).pulse, false);
  assert.match(statusAt(10, { preparing: true, waited: WAIT_MS }).line, /can’t be drawn/);
  assert.match(statusAt(10, { latest: snapshot([]) }).line, /No live positions/);
});

test('zoom guidance never asks to zoom in to see vehicles; numbers note only below 12, once', () => {
  const g = zoomGuidance();
  for (const z of [8, 9, 9.74, 10, 11.9]) {
    const line = g.read(z, 0);
    assert.equal(line, z === 8 ? 'Zoom in for route numbers.' : line);
    assert.doesNotMatch(line ?? '', /see (the )?(trains|buses)/);
  }
  assert.equal(g.read(11.9, 100 + REST_MS), 'Zoom in for route numbers.');
  assert.equal(g.read(12, 20_000), null);
  assert.equal(g.read(15, 21_000), null);
  g.reset();
  assert.equal(g.read(9, 24_000), 'Zoom in for route numbers.');
  assert.equal(g.read(9, 24_000 + NOTE_MS), null);
});

test('loading/failure preempts hints and recovery explains the settled zoom', () => {
  const g = zoomGuidance();
  assert.equal(g.read(9, 0, { blocked: true }), null);
  g.moved(100);
  assert.equal(g.read(11, 100 + REST_MS - 1, { blocked: true }), null);
  assert.match(g.read(11, 1000), /route numbers/);
  assert.equal(g.read(12, 1100, { blocked: true }), null);
  assert.equal(g.read(12, 1300), null);
});

test('vehicle features use learned aliases, their own tracks and individual report age', () => {
  const routes = new Map([['X', { mode: 'rail' }], ['Y', { mode: 'rail' }], ['4', { mode: 'bus' }]]);
  const tracks = trackIndex({ features: [{ properties: { route: 'X', mode: 'rail' }, geometry: { type: 'LineString', coordinates: [[-105.01, 40], [-104.99, 40]] } }] });
  const list = [row('on', '100X'), row('off', '100X', 0, 40.003), row('unknown-track', 'Y', 0, 40.003), row('bus', '4', 0, 40.003), row('edge', 'X', STALE_S), row('old', 'X', STALE_S + 1), row('unknown', 'Z'), row('bad', 'X', 0, NaN)];
  const features = vehicleFeatures(snapshot(list), routes, { '100X': 'X' }, tracks);
  assert.deepEqual(features.map((f) => f.properties.id), ['on', 'off', 'unknown-track', 'bus', 'edge']);
  assert.deepEqual(features.map((f) => f.properties.off), [false, true, false, false, false]);
  assert.equal(features[0].properties.route, 'X');
  assert.equal(vehicleFeatures(null, routes, {}, tracks).length, 0);
});

test('vehicle layers validate in both themes and carry every drawing threshold', () => {
  for (const theme of ['light', 'dark']) {
    const layers = vehicleLayers(theme);
    assert.deepEqual(validateStyleMin({ version: 8, glyphs: 'https://example.com/{fontstack}/{range}.pbf', sources: { 'live-vehicles': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers }), []);
    const bus = layers.find((l) => l.id === 'live-buses');
    const numbers = layers.find((l) => l.id === 'live-bus-numbers');
    const train = layers.find((l) => l.id === 'live-trains');
    assert.equal(train.minzoom, 9.75);
    const dots = layers.find((l) => l.id === 'live-train-dots');
    assert.equal(dots.maxzoom, 9.75);
    assert.equal(dots.layout['text-field'], undefined);
    // Buses are drawn at every zoom: a dot below 12, the pin from 12, the same size at the hand-over.
    const busDots = layers.find((l) => l.id === 'live-bus-dots');
    assert.equal(busDots.minzoom, undefined, 'bus dots drawn at every zoom from 8 up');
    assert.equal(busDots.maxzoom, NUMBERS_FROM);
    assert.equal(bus.minzoom, NUMBERS_FROM);
    assert.equal(bus.layout['text-field'], undefined);
    const sizeAt = (expr, z) => {
      const pts = expr.slice(3).reduce((a, v, i, all) => i % 2 === 0 ? [...a, [v, all[i + 1]]] : a, []);
      const hi = pts.findIndex(([zz]) => zz >= z);
      if (hi <= 0) return pts[Math.max(hi, 0)][1];
      const [z0, v0] = pts[hi - 1], [z1, v1] = pts[hi];
      return v0 + (v1 - v0) * (z - z0) / (z1 - z0);
    };
    const body = { dot: 8, pin: 11 };
    const dotPx = sizeAt(busDots.layout['icon-size'], NUMBERS_FROM) * body.dot, pinPx = sizeAt(bus.layout['icon-size'], NUMBERS_FROM) * body.pin;
    assert.ok(Math.abs(dotPx - pinPx) < 0.6, `dot ${dotPx}px meets pin ${pinPx}px at zoom 12`);
    assert.ok(sizeAt(busDots.layout['icon-size'], 9) * body.dot >= 5, 'a bus dot at zoom 9 is at least 5 px');
    assert.deepEqual(bus.paint['icon-opacity'], ['case', ['boolean', ['get', 'off'], false], 0.45, 1]);
    assert.deepEqual(busDots.paint['icon-opacity'], bus.paint['icon-opacity']);
    assert.equal(numbers.minzoom, 12);
    assert.equal(numbers.layout['text-allow-overlap'], false, 'the renderer drops a number that meets a name (#418)');
    assert.equal(numbers.minzoom, NUMBERS_FROM, 'actual fractional camera gate, independent of integer symbol layout zoom');
    assert.deepEqual(numbers.layout['text-field'], ['get', 'route']);
    assert.equal(train.paint['icon-opacity'][2], 0.45);
    assert.deepEqual(train.paint['text-opacity'], train.paint['icon-opacity']);
    assert.equal(train.layout['text-rotation-alignment'], 'viewport');
    assert.equal(train.layout['text-allow-overlap'], false, 'a train letter drops when it meets a name or another letter; the pin never moves or drops (#426)');
    assert.equal(train.layout['icon-allow-overlap'], true, 'a rendered train pin always draws');
    assert.equal(train.layout['text-ignore-placement'], false);
  }
});

function harness(random) {
  let now = at * 1000, changes = 0;
  const sockets = [], jobs = new Set();
  class Socket {
    constructor(url) { this.url = url; sockets.push(this); }
    close() { this.closed = true; this.onclose?.(); }
    send(message) { this.onmessage({ data: typeof message === 'string' ? message : JSON.stringify(message) }); }
  }
  const feed = liveFeed('wss://example.com/live/stream', { Socket, changed: () => changes++, clock: () => now, ...(random ? { random } : {}),
    later: (fn, wait) => { const j = { fn, wait }; jobs.add(j); return j; }, cancel: (j) => jobs.delete(j),
  });
  return { feed, sockets, jobs, advance: (ms) => { now += ms; }, changes: () => changes,
    retry: () => { const j = [...jobs][0]; jobs.delete(j); j.fn(); } };
}

test('ticks preserve the snapshot and its age increases without new positions', () => {
  const h = harness();
  h.feed.start();
  h.sockets[0].send(snapshot());
  assert.equal(positionAge(h.feed.state().latest, h.feed.state().now), 0);
  h.advance(5000);
  assert.equal(positionAge(h.feed.state().latest, h.feed.state().now), 5);
  h.sockets[0].send({ v: 1, kind: 'tick', at: (at + 5) * 1000 });
  assert.equal(h.feed.state().latest.vehicles.at, at);
  h.advance(120_000);
  assert.equal(liveStatus(h.feed.state()).stale, true);
});

test('the relay waking with an old stored snapshot cannot make old positions look fresh', () => {
  const h = harness();
  h.advance(3600_000);
  h.feed.start();
  h.sockets[0].send(snapshot());
  assert.equal(positionAge(h.feed.state().latest, h.feed.state().now), 3600);
  assert.equal(liveStatus(h.feed.state()).stale, true);
  h.sockets[0].send({ v: 1, kind: 'tick', at: at * 1000 });
  assert.equal(liveStatus(h.feed.state()).pulse, false);
});

test('a failure keeps positions, retries, and a valid snapshot recovers', () => {
  const h = harness();
  h.feed.start();
  h.sockets[0].send(snapshot());
  h.sockets[0].onerror();
  assert.equal(h.feed.state().failed, true);
  assert.ok(h.feed.state().latest);
  assert.equal(h.jobs.size, 1);
  h.retry();
  assert.equal(h.sockets.length, 2);
  h.sockets[1].send(snapshot());
  assert.equal(h.feed.state().failed, false);
  assert.equal(h.jobs.size, 0);
});

test('reconnect back-off is jittered: identical failures do not retry in lock-step', () => {
  const waitsFor = (random) => {
    const h = harness(random);
    h.feed.start();
    const waits = [];
    for (let i = 0; i < 4; i++) {
      h.sockets.at(-1).onerror();
      waits.push([...h.jobs][0].wait);
      h.retry();
    }
    h.feed.stop();
    return waits;
  };
  // random()=0 -> 0.5x, random()=1 -> 1.5x of the same 1,2,4,8s schedule.
  assert.deepEqual(waitsFor(() => 0), [500, 1000, 2000, 4000]);
  assert.deepEqual(waitsFor(() => 1), [1500, 3000, 6000, 12000]);
  const varied = waitsFor(() => 0.25);
  assert.deepEqual(varied, [750, 1500, 3000, 6000]);
});

test('explicit opt-out clears positions; a new activation waits for its own first snapshot', () => {
  const h = harness();
  h.feed.start();
  h.sockets[0].send(snapshot());
  assert.ok(h.feed.state().latest);
  h.feed.pause(true);
  assert.ok(h.feed.state().latest, 'hiding retains last-known positions within the same session');
  h.feed.stop();
  assert.equal(h.feed.state().latest, null);
  h.feed.pause(false);
  h.feed.start();
  assert.equal(h.feed.state().latest, null);
  assert.equal(liveStatus(h.feed.state()).text, 'Live');
  assert.equal(liveStatus(h.feed.state()).pulse, false);
  h.sockets[0].send(snapshot());
  assert.equal(h.feed.state().latest, null, 'a retired socket cannot refill the cache');
  h.sockets.at(-1).send(snapshot());
  assert.equal(liveStatus(h.feed.state()).text, 'Live, just now');
});

test('malformed and incompatible messages never replace the last usable snapshot', () => {
  const h = harness();
  h.feed.start();
  h.sockets[0].send(snapshot());
  for (const message of ['broken', 'null', { v: 9, at: 1, kind: 'tick' }, { v: 1, kind: 'snapshot' }, snapshot({ bad: true }) , snapshot([null])]) {
    h.sockets[0].send(message);
    assert.equal(h.feed.state().incompatible, true);
    assert.equal(h.feed.state().latest.vehicles.list.length, 1);
  }
  h.sockets[0].send(snapshot());
  assert.equal(h.feed.state().incompatible, false);
});

test('quiet sockets reconnect; hiding, stopping and old callbacks cannot revive Live', () => {
  const h = harness();
  h.feed.start();
  h.advance(QUIET_MS + 1);
  h.feed.check();
  assert.equal(h.sockets[0].closed, true);
  assert.equal(h.sockets.length, 2);
  h.feed.check();
  assert.equal(h.sockets.length, 2, 'a new connection gets its own time to answer');
  h.feed.pause(true);
  assert.equal(h.sockets[1].closed, true);
  assert.equal(h.jobs.size, 0);
  h.feed.pause(false);
  assert.equal(h.sockets.length, 3);
  h.feed.stop();
  h.sockets[0].send(snapshot());
  assert.equal(h.feed.state().latest, null);
  assert.equal(h.jobs.size, 0);
  assert.equal(h.sockets[2].closed, true);
});
