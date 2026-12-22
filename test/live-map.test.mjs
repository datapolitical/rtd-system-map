import test from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { pillText } from '../public/js/age.js';
import { STALE_S } from '../public/js/realtime.js';
import { trackIndex } from '../public/js/track.js';
import { liveStatus, positionAge, positionsState, vehicleFeatures, vehicleSnapshot, zoomGuidance, TRAINS_FROM, NUMBERS_FROM, REST_MS, NOTE_MS, WAIT_MS, QUIET_MS } from '../public/js/live-state.js';
import { liveFeed } from '../public/js/live-feed.js';
import { deStackFeatures, vehicleLayers } from '../public/js/live.js';

const at = 1_800_000_000;
const row = (id, route, age = 0, lat = 40) => [id, route, 'trip', 0, -105, lat, 90, at - age];
const snapshot = (list = [row('train', 'X')], extra = {}) => ({ v: 2, kind: 'snapshot', at: at * 1000, vehicles: { at, list }, ...extra });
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

test('Go reads positions as current only while the feed’s own timestamp is fresh (#1019)', () => {
  assert.deepEqual(positionsState(at, (at + STALE_S) * 1000, 0), { state: 'current', age: STALE_S }, 'the same boundary as Live’s pulse');
  assert.deepEqual(positionsState(at, (at + STALE_S + 1) * 1000, 0), { state: 'stale', age: STALE_S + 1 });
  assert.deepEqual(positionsState(null, at * 1000, WAIT_MS - 1), { state: 'waiting', age: null });
  assert.deepEqual(positionsState(null, at * 1000, WAIT_MS), { state: 'down', age: null });
  assert.deepEqual(positionsState(at, (at - 10) * 1000, 0), { state: 'current', age: 0 }, 'a feed stamp in the future is not a negative age');
  // #1020's offline first, with the last snapshot's age kept when there is one.
  assert.deepEqual(positionsState(null, at * 1000, 0, true), { state: 'offline', age: null });
  assert.deepEqual(positionsState(at, (at + 120) * 1000, 0, true), { state: 'offline', age: 120 });
});

test('a feed that says it stopped loading is never current, even inside the stale grace (#1142)', () => {
  assert.deepEqual(positionsState(at, (at + 30) * 1000, 0, false, true), { state: 'trouble', age: 30 }, 'a snapshot 30 s old, but the feed dropped: not current');
  assert.deepEqual(positionsState(at, at * 1000, 0, false, true), { state: 'trouble', age: 0 });
  assert.deepEqual(positionsState(null, at * 1000, 0, false, true), { state: 'down', age: null }, 'no snapshot: nothing to show');
  assert.deepEqual(positionsState(null, at * 1000, WAIT_MS - 1, false, true), { state: 'down', age: null }, 'a known failure is said at once, not after the wait');
  assert.deepEqual(positionsState(at, (at + 30) * 1000, 0, true, true), { state: 'offline', age: 30 }, 'offline is still named first');
  assert.deepEqual(positionsState(at, (at + STALE_S + 1) * 1000, 0, false, true), { state: 'trouble', age: STALE_S + 1 });
});

test('a failing alerts feed never outranks positions that are late, missing or still preparing, nor shows with nothing to draw', () => {
  const alertsFailing = (list = [{ id: 'a' }]) => snapshot(undefined, { problem: { feeds: ['alerts'] }, alerts: { at, list } });
  assert.match(statusAt(STALE_S + 5, { latest: alertsFailing() }).line, /2 min ago/, 'stale positions come first');
  assert.match(statusAt(10, { latest: alertsFailing(), preparing: true }).line, /Loading/, 'preparing comes first');
  assert.match(liveStatus({ latest: { v: 2, kind: 'snapshot', at: at * 1000, problem: { feeds: ['alerts'] }, alerts: { at, list: [{ id: 'a' }] } }, now: at * 1000, waited: 0 }).line, /Loading/, 'no positions yet comes first');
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

test('a missing reported heading keeps the vehicle and is distinguished from a real northbound bearing', () => {
  const missing = row('unknown-heading', '4'); missing[6] = null;
  const north = row('north', '4'); north[6] = 0;
  const features = vehicleFeatures(snapshot([missing, north]), new Map([['4', { mode: 'bus' }]]), {}, trackIndex({ features: [] }));
  assert.deepEqual(features.map((f) => f.properties.id), ['unknown-heading', 'north']);
  assert.deepEqual(features.map((f) => f.properties.headingKnown), [false, true]);
  assert.deepEqual(features.map((f) => f.geometry.coordinates), [[-105, 40], [-105, 40]]);
});

test('a vehicle with no feed bearing points at its next stop; unknown trip/stop keeps no direction (#524)', () => {
  const routes = new Map([['4', { mode: 'bus' }]]);
  const stops = { byId: new Map([['next', [-104.99, 40]]]), byName: new Map([['Next Stop', [[-104.99, 40]]]]) };
  const noBearing = row('no-bearing', '4'); noBearing[6] = null; noBearing[9] = 'next';
  const byName = row('by-name', '4'); byName[6] = null; byName[9] = 'Next Stop';
  const curve = row('curve', '4'); curve[6] = 0; curve[9] = 'next';
  const unknown = row('unknown', '4'); unknown[6] = null; unknown[9] = 'nope';
  const farStop = row('far', '4'); farStop[6] = null; farStop[9] = 'gone';
  const snap = vehicleSnapshot(snapshot([noBearing, byName, curve, unknown, farStop]), routes, {}, trackIndex({ features: [] }), console.warn, stops);
  const byIdMap = new Map(snap.vehicles.map((v) => [v.id, v]));
  assert.equal(byIdMap.get('no-bearing').bearing, 90, 'east to the next stop, at the reported position');
  assert.deepEqual(byIdMap.get('no-bearing').at, [-105, 40]);
  assert.equal(byIdMap.get('by-name').bearing, 90, 'GraphQL stop name resolves to the same next stop');
  assert.equal(byIdMap.get('curve').bearing, 90, 'next-stop direction wins over a stale north feed bearing');
  assert.equal(byIdMap.get('unknown').bearing, null, 'unknown next stop: no invented direction (Principle 1)');
  assert.equal(byIdMap.get('far').bearing, null);
  assert.deepEqual(snap.features.map((f) => f.properties.headingKnown), [true, true, true, false, false]);
});

test('stop-name wording differences and a stop-less relay still yield a heading (#524 reopened)', () => {
  // On build 883285444 the deployed relay sent no stop name at all and the page matched
  // GraphQL names against the built stops file exactly, so most downtown pills had no arrow.
  const routes = new Map([['4', { mode: 'bus' }]]);
  const stops = { byId: new Map(), byName: new Map([['16th St & California Ave', [[-104.99, 40]]]]) };
  const worded = row('worded', '4'); worded[6] = null; worded[9] = '16TH Street and California Avenue';
  const silent = row('silent', '4'); silent[6] = null; silent[9] = ''; // relay sent no stop: movement must serve
  const still = row('still', '4'); still[6] = null; still[9] = '';
  const fresh = row('fresh', '4'); fresh[6] = null; fresh[9] = '';
  const prior = new Map([
    ['silent', { at: [-105.01, 40], t: at - 30 }],
    ['still', { at: [-105.0001, 40], t: at - 30 }],
  ]);
  const snap = vehicleSnapshot(snapshot([worded, silent, still, fresh]), routes, {}, trackIndex({ features: [] }), console.warn, stops, prior);
  const byIdMap = new Map(snap.vehicles.map((v) => [v.id, v]));
  assert.equal(byIdMap.get('worded').bearing, 90, 'Street/Avenue/case wording still resolves to the built stop');
  assert.equal(byIdMap.get('silent').bearing, 90, 'eastward movement between reported positions points at the next stop');
  assert.equal(byIdMap.get('still').bearing, null, 'under 25 m of movement is noise: no invented direction');
  assert.equal(byIdMap.get('fresh').bearing, null, 'no stop, no prior report, no bearing: honestly no arrow');
  assert.deepEqual(snap.features.map((f) => f.properties.headingKnown), [true, true, false, false]);
  assert.deepEqual(byIdMap.get('silent').at, [-105, 40], 'position never moved by the heading derivation');
});

test('a known heading is kept: movement never overwrites the feed or next-stop bearing (#524)', () => {
  const routes = new Map([['4', { mode: 'bus' }]]);
  const stops = { byId: new Map([['next', [-104.99, 40]]]), byName: new Map() };
  const feedKnown = row('feed-known', '4'); feedKnown[6] = 90; // east, no next stop named
  const stopKnown = row('stop-known', '4'); stopKnown[6] = 0; stopKnown[9] = 'next'; // north feed, east next stop
  const prior = new Map([
    ['feed-known', { at: [-105, 39.99], t: at - 30 }], // moved north: movement alone would say 0
    ['stop-known', { at: [-105, 39.99], t: at - 30 }],
  ]);
  const snap = vehicleSnapshot(snapshot([feedKnown, stopKnown]), routes, {}, trackIndex({ features: [] }), console.warn, stops, prior);
  const byIdMap = new Map(snap.vehicles.map((v) => [v.id, v]));
  assert.equal(byIdMap.get('feed-known').bearing, 90, 'the reported heading is kept over movement');
  assert.equal(byIdMap.get('stop-known').bearing, 90, 'the next-stop heading is kept over movement and the stale feed bearing');
  assert.deepEqual(snap.features.map((f) => f.properties.headingKnown), [true, true]);
});

test('capsule and train-dot pointers draw only with a known heading (#524 reopened)', () => {
  for (const id of ['live-bus-tips', 'live-train-tips', 'live-train-dot-tips']) {
    const layer = vehicleLayers().find((l) => l.id === id);
    assert.ok(JSON.stringify(layer.filter).includes('headingKnown'), `${id} must not draw an invented north pointer`);
  }
});

test('a feed update jumps a vehicle to its new reported position in one step (2026-12-12 rule)', () => {
  // vehicleFeatures is what redraw() hands to the source's setData: the drawn
  // position must be exactly the new report, with no intermediate position.
  const routes = new Map([['4', { mode: 'bus' }]]);
  const tracks = trackIndex({ features: [] });
  const before = vehicleFeatures(snapshot([row('bus1', '4', 0, 40)]), routes, {}, tracks);
  const after = vehicleFeatures(snapshot([row('bus1', '4', 0, 40.002)]), routes, {}, tracks);
  assert.equal(before.length, 1);
  assert.deepEqual(before[0].geometry.coordinates, [-105, 40]);
  assert.equal(after.length, 1);
  assert.deepEqual(after[0].geometry.coordinates, [-105, 40.002], 'drawn at the new report at once, never between the two reports');
});

test('Live and Go consume the same accepted reports, aliases, trips and exact positions in one snapshot', () => {
  const routes = new Map([['X', { mode: 'rail' }], ['4', { mode: 'bus' }]]), tracks = trackIndex({ features: [] });
  const noHeading = row('no-heading', '4'); noHeading[6] = null;
  const first = vehicleSnapshot(snapshot([row('train', '100X'), noHeading, row('old', 'X', STALE_S + 1), row('bad', '4', 0, NaN)]), routes, { '100X': 'X' }, tracks);
  assert.deepEqual(first.features.map((f) => f.properties.id), ['train', 'no-heading']);
  // stop/stopSequence added by f1231265 (#539): the relay's next-stop fields travel with each report.
  assert.deepEqual(first.vehicles, [
    { id: 'train', route: 'X', mode: 'rail', at: [-105, 40], bearing: 90, trip: 'trip', t: at, stop: null, stopSequence: null },
    { id: 'no-heading', route: '4', mode: 'bus', at: [-105, 40], bearing: null, trip: 'trip', t: at, stop: null, stopSequence: null },
  ]);
  assert.deepEqual(first.features.map((f) => f.geometry.coordinates), first.vehicles.map((v) => v.at));
  const next = vehicleSnapshot(snapshot([row('train', '100X', 0, 40.002)]), routes, { '100X': 'X' }, tracks);
  assert.deepEqual(next.vehicles, [{ id: 'train', route: 'X', mode: 'rail', at: [-105, 40.002], bearing: 90, trip: 'trip', t: at, stop: null, stopSequence: null }]);
  assert.deepEqual(vehicleSnapshot(null, routes, {}, tracks), { features: [], vehicles: [] });
});

test('vehicle layers validate in both themes and carry every drawing threshold', () => {
  for (const theme of ['light', 'dark']) {
    const layers = vehicleLayers(theme);
    assert.deepEqual(validateStyleMin({ version: 8, glyphs: 'https://example.com/{fontstack}/{range}.pbf', sources: { 'live-vehicles': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers }), []);
    const L = (id) => layers.find((l) => l.id === id);
    const bus = L('live-buses'), train = L('live-trains'), busDots = L('live-bus-dots'), busHeadings = L('live-bus-dot-headings'), trainDots = L('live-train-dots');
    assert.equal(train.minzoom, TRAINS_FROM);
    assert.equal(trainDots.maxzoom, TRAINS_FROM);
    // Buses are drawn at every zoom: a round body below 12, the capsule with its number from 12.
    assert.equal(busDots.minzoom, undefined, 'bus dots drawn at every zoom from 8 up');
    assert.equal(busDots.maxzoom, busHeadings.minzoom, 'the joined heading dot takes over without a gap');
    assert.equal(busHeadings.minzoom, 10, 'no heading nose further out, where it would be noise');
    assert.equal(busHeadings.maxzoom, NUMBERS_FROM);
    assert.equal(bus.minzoom, NUMBERS_FROM);
    for (const d of [busDots, trainDots]) assert.equal(d.layout['text-field'], undefined, 'a round body carries no text');
    // Text stays level; the plain circles are symmetric. The joined heading silhouette rotates as one image, with no text.
    for (const l of [bus, train, busDots, trainDots]) assert.equal(l.layout['icon-rotate'], undefined, `${l.id} does not rotate`);
    for (const id of ['live-bus-tips', 'live-train-tips', 'live-train-dot-tips']) {
      assert.deepEqual(L(id).layout['icon-rotate'], ['get', 'bearing'], `${id} turns to the reported bearing`);
      assert.equal(L(id).layout['icon-rotation-alignment'], 'map');
    }
    for (const l of [bus, train]) {
      assert.deepEqual(l.layout['icon-image'], ['get', 'pill'], 'the capsule is one image, its route text drawn into it: the text can neither rotate nor be hidden apart from its body');
      assert.equal(l.layout['text-field'], undefined);
      assert.equal(l.layout['icon-allow-overlap'], true, 'the capsule always draws, at the true place');
      assert.deepEqual(l.filter[2], ['has', 'pill']);
    }
    assert.deepEqual(bus.paint['icon-opacity'], ['case', ['boolean', ['get', 'off'], false], 0.45, 1]);
    assert.deepEqual(busDots.paint['icon-opacity'], bus.paint['icon-opacity']);
    assert.equal(train.paint['icon-opacity'][2], 0.45);
    for (const d of [busDots, trainDots]) assert.deepEqual(d.layout['icon-image'], ['get', 'dot'], 'a round body is in its service colour');
    assert.equal(L('live-bus-dot-tips'), undefined, 'bus direction is joined to its body, never a detached white triangle');
    assert.deepEqual(busHeadings.layout['icon-image'], ['case', ['has', 'dotHeading'], ['get', 'dotHeading'], ['get', 'dot']], 'unknown heading retains the plain dot');
    assert.deepEqual(busHeadings.layout['icon-rotate'], ['case', ['has', 'dotHeading'], ['get', 'bearing'], 0]);
    assert.equal(busHeadings.layout['icon-rotation-alignment'], 'map');
    assert.equal(busHeadings.layout['icon-allow-overlap'], true, 'every vehicle stays at its reported position');
    assert.equal(busHeadings.layout['icon-ignore-placement'], true, 'a vehicle never reserves name space; names draw over it (Chris 2026-12-11)');
    assert.equal(busHeadings.layout['text-field'], undefined);
    assert.deepEqual(busHeadings.paint['icon-opacity'], busDots.paint['icon-opacity'], 'heading dots are never additionally faded');
    assert.equal(layers.find((l) => l.id === 'live-bus-numbers'), undefined, 'a number lives in its capsule, not beside it');
  }
});

function harness(random, { isOnline } = {}) {
  let now = at * 1000, changes = 0;
  const sockets = [], jobs = new Set();
  class Socket {
    constructor(url) { this.url = url; sockets.push(this); }
    close() { this.closed = true; this.onclose?.(); }
    send(message) { this.onmessage({ data: typeof message === 'string' ? message : JSON.stringify(message) }); }
  }
  const target = new EventTarget();
  const feed = liveFeed('wss://example.com/live/stream', { Socket, events: target, changed: () => changes++, clock: () => now, ...(random ? { random } : {}), ...(isOnline ? { isOnline } : {}),
    later: (fn, wait) => { const j = { fn, wait }; jobs.add(j); return j; }, cancel: (j) => jobs.delete(j),
  });
  return { feed, sockets, jobs, target, advance: (ms) => { now += ms; }, changes: () => changes,
    retry: () => { const j = [...jobs][0]; jobs.delete(j); j.fn(); } };
}

test('ticks preserve the snapshot and its age increases without new positions', () => {
  const h = harness();
  h.feed.start();
  h.sockets[0].send(snapshot());
  assert.equal(positionAge(h.feed.state().latest, h.feed.state().now), 0);
  h.advance(5000);
  assert.equal(positionAge(h.feed.state().latest, h.feed.state().now), 5);
  h.sockets[0].send({ v: 2, kind: 'tick', at: (at + 5) * 1000 });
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
  h.sockets[0].send({ v: 2, kind: 'tick', at: at * 1000 });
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
  for (const message of ['broken', 'null', { v: 9, at: 1, kind: 'tick' }, { v: 2, kind: 'snapshot' }, snapshot({ bad: true }) , snapshot([null])]) {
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

test('Go dims vehicles but never hides them: the dark ground keeps a higher floor than the light', async () => {
  const { LIGHT_FADE, DARK_FADE } = await import('../public/js/live.js');
  assert.ok(DARK_FADE >= 0.7 && DARK_FADE < 1, 'dark dim stays clearly visible');
  assert.ok(DARK_FADE > LIGHT_FADE);
});

test('the network returning reconnects within 1 s, not after the old backoff, and the first message shows current', () => {
  const h = harness(() => 1);
  h.feed.start();
  h.sockets[0].send(snapshot());
  for (let i = 0; i < 6; i++) { h.sockets.at(-1).close(); if (i < 5) h.retry(); }
  assert.ok([...h.jobs][0].wait >= 16_000, 'a long backoff is pending');
  h.advance(120_000);
  h.target.dispatchEvent(new Event('online'));
  assert.equal(h.jobs.size, 1, 'the old retry is replaced');
  assert.ok([...h.jobs][0].wait <= 1000);
  h.retry();
  const n = h.sockets.length;
  h.target.dispatchEvent(new Event('online'));
  assert.equal(h.jobs.size, 0, 'no second connect while a socket is open');
  const t = h.feed.state().now / 1000;
  h.sockets.at(-1).send(snapshot(undefined, { at: t * 1000, vehicles: { at: t, list: [row('train', 'X')] } }));
  assert.equal(liveStatus(h.feed.state()).stale, false);
  assert.equal(h.sockets.length, n);
});

test('offline, Live says so and waits for the network instead of retrying (#1020)', () => {
  let net = false;
  const h = harness(undefined, { isOnline: () => net });
  h.feed.start();
  assert.equal(h.sockets.length, 0, 'no connection attempt while offline');
  assert.equal(h.jobs.size, 0, 'no retry timer while offline');
  assert.equal(h.feed.state().offline, true);
  const line = liveStatus(h.feed.state()).line;
  assert.match(line, /offline/i);
  assert.doesNotMatch(line, /Try Live again/, 'no retry is offered that cannot work');
  net = true;
  h.target.dispatchEvent(new Event('online'));
  assert.equal(h.jobs.size, 1, 'going online starts the next attempt');
  h.retry();
  assert.equal(h.sockets.length, 1);
});

test('a connection dropped while offline is not retried; going online reconnects (#1020)', () => {
  let net = true;
  const h = harness(undefined, { isOnline: () => net });
  h.feed.start();
  h.sockets[0].send(snapshot());
  net = false;
  h.target.dispatchEvent(new Event('offline'));
  assert.equal(h.sockets[0].closed, true, 'the dead connection is let go');
  assert.equal(h.jobs.size, 0, 'no retry timer while offline');
  assert.equal(h.feed.state().offline, true);
  const line = liveStatus(h.feed.state()).line;
  assert.match(line, /offline/i);
  assert.match(line, /last positions/i, 'positions already drawn are kept and called the last ones');
  assert.doesNotMatch(line, /Try Live again/);
  net = true;
  h.target.dispatchEvent(new Event('online'));
  assert.equal(h.jobs.size, 1);
  h.retry();
  assert.equal(h.sockets.length, 2);
  h.sockets[1].send(snapshot());
  assert.equal(h.feed.state().offline, false);
  assert.equal(liveStatus(h.feed.state()).line, null, 'an answer clears the offline line');
});

test('offline outranks the retry wordings and stops the live pulse (#1020)', () => {
  const s = statusAt(10, { offline: true, unavailable: true, preparing: true, failed: true });
  assert.match(s.line, /offline/i);
  assert.doesNotMatch(s.line, /Try Live again/);
  assert.equal(s.pulse, false);
  assert.match(statusAt(10, { offline: true }).line, /last positions/i);
});

test('de-stacking works only on the marks a view can show, and the rest keep their text (#1085)', () => {
  const view = { west: -105, south: 39.7, east: -104.99, north: 39.71 };
  const project = ([lon, lat]) => ({ x: ((lon - view.west) / (view.east - view.west)) * 390, y: ((view.north - lat) / (view.north - view.south)) * 844 });
  const pillOf = (route, text) => ({ name: `pill-${route}-${text}`, hw: 20, hh: 8 });
  const tipFor = () => ({});
  const feature = (id, lon, lat, z) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { id, route: '1', mode: 'bus', bearing: 0, pill: 'pill', text: '1', pillW: 20, pillH: 8, z } });
  const at = -104.995, lat = 39.705;
  const data = { type: 'FeatureCollection', features: [
    feature('off-a', -106, 40, 5), feature('off-b', -106, 40, 4), // overlapping, but far off screen
    feature('in-a', at, lat, 3), feature('in-b', at, lat, 2), // overlapping in the view
  ] };
  deStackFeatures(data, 14.5, { project, bounds: view, pillOf, tipFor });
  const p = Object.fromEntries(data.features.map((f) => [f.properties.id, f.properties]));
  assert.equal(p['off-a'].text, '1');
  assert.equal(p['off-b'].text, '1', 'off-screen marks keep their text');
  assert.equal(p['in-a'].text, '1', 'the mark drawn on top keeps its route text');
  assert.equal(p['in-b'].text, '', 'the mark under it shows the same body with no text');
  // What the view shows is exactly what de-stacking everything gave (the old behavior).
  const all = { type: 'FeatureCollection', features: data.features.map((f) => ({ ...f, geometry: { ...f.geometry }, properties: { ...f.properties, pill: 'pill', text: '1' } })) };
  deStackFeatures(all, 14.5, { project, bounds: null, pillOf, tipFor });
  const q = Object.fromEntries(all.features.map((f) => [f.properties.id, f.properties]));
  for (const id of ['in-a', 'in-b']) assert.deepEqual([p[id].pill, p[id].text], [q[id].pill, q[id].text]);
  // A viewport of margin: a mark just off screen still takes part, one further away does not.
  const boxOf = (lon) => ({ type: 'FeatureCollection', features: [feature('near', lon, lat, 3), feature('near-2', lon, lat, 2)] });
  const near = boxOf(view.west - 0.005), far = boxOf(view.west - 0.015);
  deStackFeatures(near, 14.5, { project, bounds: view, pillOf, tipFor });
  deStackFeatures(far, 14.5, { project, bounds: view, pillOf, tipFor });
  assert.equal(near.features[1].properties.text, '', 'half a viewport outside: still de-stacked');
  assert.equal(far.features[1].properties.text, '1', 'one and a half viewports outside: left alone');
  // A wrapped view (west of east) is not a real window: it takes every mark rather than none.
  const wrapped = { west: 170, south: -10, east: -170, north: 10 };
  const across = { type: 'FeatureCollection', features: [feature('w-a', 179, 0, 3), feature('w-b', 179, 0, 2)] };
  deStackFeatures(across, 14.5, { project: () => ({ x: 0, y: 0 }), bounds: wrapped, pillOf, tipFor });
  assert.equal(across.features[1].properties.text, '', 'a wrapped view still de-stacks');
});
