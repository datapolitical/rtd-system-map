// Ported from rtd-departures test/trip-inference.test.mjs: same cases, same thresholds, against live/src/inference.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import {
  INFER_LATE_TOLERANCE_MS,
  annotateInferredTrips,
  buildFixes,
  inferTripForFixes,
  prepareInferenceIndex,
  serviceDayMidnightMs
} from "../live/src/inference.mjs";

// Same local plane the module uses, so synthetic positions land exactly where
// the synthetic shape is.
const LAT0 = 39.8;
const LON0 = -105.0;
const KY = 110_540;
const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const toLatLng = (xM, yM) => ({ lat: LAT0 + yM / KY, lng: LON0 + xM / KX });

// A straight 10 km east-west shape; scheduled speed 10 m/s (offset = dist/10).
function eastShape(yM = 0, lengthM = 10_000) {
  const flat = [];
  for (let d = 0; d <= lengthM; d += 1000) {
    const { lat, lng } = toLatLng(d, yM);
    flat.push(Math.round(lat * 1e5), Math.round(lng * 1e5), d);
  }
  return flat;
}

const NOW = Date.parse("2026-12-02T19:00:00Z"); // Wed 12:00 MST
const MIDNIGHT = serviceDayMidnightMs(new Date(NOW));

function profile(lengthM = 10_000) {
  const flat = [];
  for (let d = 0; d <= lengthM; d += 1000) flat.push(d, d / 10);
  return flat;
}

function rawIndex({ trips, shapes = { S1: eastShape() }, calendarDates = [] }) {
  return {
    version: 1,
    feedEnd: "20271231",
    calendar: [{ service_id: "WK", monday: "1", tuesday: "1", wednesday: "1", thursday: "1", friday: "1", saturday: "0", sunday: "0", start_date: "20260101", end_date: "20271231" }],
    calendarDates,
    shapes,
    profiles: [profile()],
    trips
  };
}

// A trip that started `agoSec` seconds before NOW (on the service day that
// begins at `dayMidnight`).
function trip(route, agoSec, { shape = "S1", dayMidnight = MIDNIGHT, headsign = "Downtown", dir = "0" } = {}) {
  const startSec = Math.round((NOW - dayMidnight) / 1000 - agoSec);
  return [shape, 0, startSec, "WK", route, headsign, dir];
}

// Fixes of a bus 4 minutes long, every 30 s, on the shape. `lateSec` late
// against a trip that started 600 s ago and runs at the scheduled 10 m/s.
function busFixes({ lateSec = 120, spanSec = 240, stepSec = 30, forward = true, yOffset = 0, speed = 10, ago = 600 } = {}) {
  const out = [];
  for (let back = spanSec; back >= 0; back -= stepSec) {
    const t = NOW - back * 1000;
    const progress = (ago - back - lateSec) * speed; // metres along from the trip's start
    const s = forward ? progress : 10_000 - progress;
    const { lat, lng } = toLatLng(s, yOffset);
    out.push({ t, lat, lng });
  }
  return buildFixes(out, { nowMs: NOW });
}

test("a bus with no trip following a trip that has no bus is inferred", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600, { headsign: "Aurora" }) } }));
  const out = inferTripForFixes(index, busFixes(), { nowMs: NOW });
  assert.equal(out.pick.trip.tripId, "T1");
  assert.equal(out.routeId, "15");
  assert.ok(Math.abs(out.pick.deviationMs - 120_000) < 5_000, `deviation ${out.pick.deviationMs}`);
  assert.ok(out.pick.followedM > 2000);
});

test("a deadhead on a route street whose trips all have a bus stays unassigned", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const out = inferTripForFixes(index, busFixes(), { nowMs: NOW, coveredTripIds: new Set(["T1"]) });
  assert.equal(out.pick, undefined);
  assert.equal(out.reason, "all-trips-covered");
});

test("a parked or barely moving bus is never claimed", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const parked = busFixes({ speed: 0 });
  assert.equal(inferTripForFixes(index, parked, { nowMs: NOW }).reason, "not-moving");
  const creeping = busFixes({ speed: 1 }); // 240 m in 4 minutes
  assert.equal(inferTripForFixes(index, creeping, { nowMs: NOW }).reason, "not-moving");
  const few = busFixes({ spanSec: 60, stepSec: 30 }).slice(0, 3);
  assert.equal(inferTripForFixes(index, few, { nowMs: NOW }).reason, "too-few-fixes");
});

test("a bus travelling the opposite way along the shape is not inferred", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const out = inferTripForFixes(index, busFixes({ forward: false }), { nowMs: NOW });
  assert.equal(out.pick, undefined);
  assert.equal(out.reason, "no-shape");
});

test("a bus 120 m off the shape is not following it", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  assert.equal(inferTripForFixes(index, busFixes({ yOffset: 120 }), { nowMs: NOW }).reason, "no-shape");
  assert.ok(inferTripForFixes(index, busFixes({ yOffset: 30 }), { nowMs: NOW }).pick);
});

test("schedule fit: far too early or too late rejects the trip", () => {
  const lateIndex = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 1900) } }));
  assert.equal(inferTripForFixes(lateIndex, busFixes({ ago: 1900, lateSec: 25 * 60 }), { nowMs: NOW }).reason, "no-trip-on-time");
  assert.ok(inferTripForFixes(lateIndex, busFixes({ ago: 1900, lateSec: 16 * 60 }), { nowMs: NOW }).pick);
  const earlyIndex = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 300) } }));
  assert.equal(inferTripForFixes(earlyIndex, busFixes({ ago: 300, lateSec: -8 * 60 }), { nowMs: NOW }).reason, "no-trip-on-time");
  assert.ok(inferTripForFixes(earlyIndex, busFixes({ ago: 300, lateSec: -3 * 60 }), { nowMs: NOW }).pick);
});

test("shared corridor: routes the trajectory cannot separate stay unassigned; a clear winner is picked", () => {
  const same = prepareInferenceIndex(rawIndex({ trips: { A: trip("15", 600), B: trip("83L", 540) } }));
  const ambiguous = inferTripForFixes(same, busFixes(), { nowMs: NOW });
  assert.equal(ambiguous.reason, "ambiguous-routes");
  assert.deepEqual(new Set(ambiguous.routes), new Set(["15", "83L"]));

  const separated = prepareInferenceIndex(rawIndex({ trips: { A: trip("15", 600), B: trip("83L", 1500) } }));
  const clear = inferTripForFixes(separated, busFixes(), { nowMs: NOW });
  assert.equal(clear.routeId, "15");
  assert.equal(clear.alternativeRoutes, 1);

  // Two trips of the SAME route are not ambiguous: the route is the answer.
  const sameRoute = prepareInferenceIndex(rawIndex({ trips: { A: trip("15", 600), B: trip("15", 840) } }));
  assert.equal(inferTripForFixes(sameRoute, busFixes(), { nowMs: NOW }).routeId, "15");
});

test("a trip the feeds attribute to this very bus is not treated as covered by another", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const out = inferTripForFixes(index, busFixes(), { nowMs: NOW, coveredTripIds: new Set(["T1"]), selfTripIds: new Set(["T1"]) });
  assert.equal(out.pick.trip.tripId, "T1");
  assert.equal(out.pick.self, true);
});

test("service calendar exceptions and after-midnight trips are respected", () => {
  const removed = prepareInferenceIndex(rawIndex({
    trips: { T1: trip("15", 600) },
    calendarDates: [{ service_id: "WK", date: "20261202", exception_type: "2" }]
  }));
  assert.equal(inferTripForFixes(removed, busFixes(), { nowMs: NOW }).reason, "no-shape");

  // 00:30 MST Thursday; the trip belongs to WEDNESDAY's service day (24:20:00).
  const lateNow = Date.parse("2026-12-03T07:30:00Z");
  const wedMidnight = serviceDayMidnightMs(new Date(Date.parse("2026-12-02T19:00:00Z")));
  const startSec = 24 * 3600 + 20 * 60;
  const afterMidnight = prepareInferenceIndex(rawIndex({ trips: { N1: ["S1", 0, startSec, "WK", "0", "Union Station", "0"] } }));
  const fixes = [];
  for (let back = 240; back >= 0; back -= 30) {
    const t = lateNow - back * 1000;
    const s = ((t - wedMidnight) / 1000 - startSec) * 10;
    fixes.push({ t, ...toLatLng(s, 0) });
  }
  const out = inferTripForFixes(afterMidnight, buildFixes(fixes, { nowMs: lateNow }), { nowMs: lateNow });
  assert.equal(out.pick?.trip.tripId, "N1");
});

function vehicleAt(fixes, extra = {}) {
  const last = fixes.at(-1);
  return { id: "9001", label: "", lat: last.lat, lng: last.lng, timestamp: last.t, tripId: null, routeId: "", ...extra };
}

test("annotation adds separate fields, never touches tripId/routeId, and leaves other buses alone", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600, { headsign: "Aurora" }) } }));
  const fixes = busFixes();
  const bus = vehicleAt(fixes);
  const garage = vehicleAt(fixes, { id: "9002", atGarage: true });
  const routed = { id: "7", label: "7", lat: 39.8, lng: -105, timestamp: NOW, tripId: "X", routeId: "44" };
  const { vehicles, stats } = annotateInferredTrips([bus, garage, routed], {
    index, nowMs: NOW, getSamples: () => fixes, state: new Map()
  });
  assert.equal(stats.candidates, 1);
  assert.equal(stats.inferred, 1);
  const [a, b, c] = vehicles;
  assert.equal(a.tripId, null);
  assert.equal(a.routeId, "");
  assert.equal(a.inferredTripId, "T1");
  assert.equal(a.inferredRouteId, "15");
  assert.equal(a.inferredHeadsign, "Aurora");
  assert.equal(a.inference.tripHasNoVehicle, true);
  assert.equal(a.inference.deviationMin, 2);
  assert.ok(a.inference.followedKm >= 2);
  assert.equal(b, garage);
  assert.equal(c, routed);
  assert.equal(bus.inferredTripId, undefined, "input vehicles are not mutated");
});

test("two buses never claim the same trip; the better fit wins", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const good = busFixes({ lateSec: 60 });
  const worse = busFixes({ lateSec: 240 });
  const { vehicles } = annotateInferredTrips(
    [vehicleAt(good, { id: "1" }), vehicleAt(worse, { id: "2" })],
    { index, nowMs: NOW, getSamples: (v) => (v.id === "1" ? good : worse), state: new Map() }
  );
  assert.equal(vehicles[0].inferredTripId, "T1");
  assert.equal(vehicles[1].inferredTripId, undefined);
});

test("hysteresis: kept through one stray fix, dropped after two off-shape fixes, trip end, a real bus, or a real tripId", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const state = new Map();
  const fixes = busFixes();
  const run = (vehicleFixes, opts = {}, vehicleExtra = {}) => annotateInferredTrips(
    [vehicleAt(vehicleFixes, vehicleExtra)],
    { index, nowMs: opts.nowMs ?? NOW, getSamples: () => vehicleFixes, state, coveredTripIds: opts.covered ?? new Set() }
  ).vehicles[0];

  assert.equal(run(fixes).inferredTripId, "T1");

  const off = (fix) => ({ ...fix, ...toLatLng(9000, 400), });
  const oneStray = [...fixes.slice(0, -1), off(fixes.at(-1))].map((f, i, all) => ({ ...f, t: NOW - (all.length - 1 - i) * 30_000 }));
  const kept = run(buildFixes(oneStray, { nowMs: NOW }));
  assert.equal(kept.inferredTripId, "T1");
  assert.equal(kept.inference.retained, true);

  // Retained even though the fresh test would now fail (bus slowed to a stop).
  const slowed = buildFixes(fixes.map((f, i) => (i >= fixes.length - 4 ? { ...fixes[fixes.length - 4] , t: f.t } : f)), { nowMs: NOW });
  assert.equal(run(slowed).inferredTripId, "T1");

  const twoStray = buildFixes([...fixes.slice(0, -2), off(fixes.at(-2)), off(fixes.at(-1))], { nowMs: NOW });
  assert.equal(run(twoStray).inferredTripId, undefined);

  // Re-infer, then each of the other release conditions.
  assert.equal(run(fixes).inferredTripId, "T1");
  assert.equal(run(fixes, { covered: new Set(["T1"]) }).inferredTripId, undefined, "trip gained a real bus");
  assert.equal(run(fixes).reason, undefined);
  assert.equal(run(fixes).inferredTripId, "T1");
  assert.equal(run(fixes, {}, { tripId: "555", routeId: "15" }).inferredTripId, undefined, "feed assigned a real trip");
  assert.equal(state.size, 0);

  assert.equal(run(fixes).inferredTripId, "T1");
  const tripEnd = NOW - 600_000 + 1000_000; // start + 1000 s of scheduled running
  const later = tripEnd + INFER_LATE_TOLERANCE_MS + 60_000;
  const laterFixes = fixes.map((f) => ({ ...f, t: f.t + (later - NOW) }));
  assert.equal(run(laterFixes, { nowMs: later }).inferredTripId, undefined, "scheduled end plus late tolerance passed");
});

test("stale, uncertain, or sentinel-time fixes are not candidates", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const fixes = busFixes();
  const stale = vehicleAt(fixes, { timestamp: NOW - 10 * 60_000 });
  const uncertain = vehicleAt(fixes, { id: "2", timestamp: null, positionUncertain: true });
  const { vehicles, stats } = annotateInferredTrips([stale, uncertain], { index, nowMs: NOW, getSamples: () => fixes, state: new Map() });
  assert.equal(stats.candidates, 0);
  assert.equal(vehicles[0].inferredTripId, undefined);
  assert.equal(vehicles[1].inferredTripId, undefined);
});

test("a time cap stops matching without touching vehicles", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600) } }));
  const fixes = busFixes();
  const { vehicles, stats } = annotateInferredTrips([vehicleAt(fixes)], { index, nowMs: NOW, getSamples: () => fixes, state: new Map(), deadlineMs: 0 });
  assert.equal(vehicles[0].inferredTripId, undefined);
  assert.equal(stats.reasons["time-cap"], 1);
});

test("a missing index disables inference without touching vehicles", () => {
  const vehicles = [{ id: "1", tripId: null }];
  assert.equal(annotateInferredTrips(vehicles, { index: null }).vehicles, vehicles);
  assert.equal(prepareInferenceIndex({ version: 99 }), null);
});

// A trip tuple with a block id (index position 7).
const blockTrip = (route, agoSec, blockId, opts = {}) => [...trip(route, agoSec, opts), blockId];

test("source 1: a TripUpdate fleet label on a trip running now is the assignment, ahead of movement", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { T1: trip("15", 600, { headsign: "Aurora" }), T2: trip("20", 600) } }));
  const fixes = busFixes();
  const bus = vehicleAt(fixes, { id: "6148", label: "6148" });
  const { vehicles, stats } = annotateInferredTrips([bus], {
    index, nowMs: NOW, getSamples: () => fixes, state: new Map(),
    coveredTripIds: new Set(["T2"]), tripUpdateLabelsByTrip: new Map([["T2", "6148"]])
  });
  assert.equal(vehicles[0].inferredTripId, "T2");
  assert.equal(vehicles[0].inference.source, "gtfs-rt-tripupdate");
  assert.equal(vehicles[0].inference.fleet, "6148");
  assert.equal(vehicles[0].inference.tripHasNoVehicle, false);
  assert.equal(stats.sources["gtfs-rt-tripupdate"], 1);
  assert.equal(vehicles[0].tripId, null);
});

test("source 1: ignored when the trip is not running now, or another bus carries it in the feed; the placeholder label never matches", () => {
  const index = prepareInferenceIndex(rawIndex({ trips: { LATE: trip("15", -7200), DONE: trip("15", 7200), T1: trip("15", 600) } }));
  const bus = () => ({ id: "6148", label: "6148", lat: 39.8, lng: -105.0, timestamp: NOW, tripId: null, routeId: "" });
  const run = (labels, extraVehicles = []) => annotateInferredTrips([bus(), ...extraVehicles], {
    index, nowMs: NOW, getSamples: () => [], state: new Map(), tripUpdateLabelsByTrip: new Map(labels)
  }).vehicles[0];
  assert.equal(run([["LATE", "6148"]]).inferredTripId, undefined);
  assert.equal(run([["DONE", "6148"]]).inferredTripId, undefined);
  assert.equal(run([["T1", "6148"]], [{ id: "1", label: "1", lat: 39.8, lng: -105, timestamp: NOW, tripId: "T1", routeId: "15" }]).inferredTripId, undefined);
  assert.equal(run([["T1", "0"]]).inferredTripId, undefined);
  assert.equal(run([["T1", "6148"]]).inference.source, "gtfs-rt-tripupdate");
});

test("source 2: a bus that lost its trip gets the next trip of the same block, with no movement needed", () => {
  // PREV ended 3 min ago, NEXT starts in 4 min, both block B1. The bus sits at the NEXT start.
  const index = prepareInferenceIndex(rawIndex({ trips: {
    PREV: blockTrip("15", 1500, "B1", { headsign: "Downtown" }),
    NEXT: blockTrip("15", -240, "B1", { headsign: "Aurora" })
  } }));
  const { lat, lng } = toLatLng(200, 0);
  const bus = { id: "6037", label: "6037", lat, lng, timestamp: NOW, tripId: null, routeId: "" };
  const { vehicles, stats } = annotateInferredTrips([bus], {
    index, nowMs: NOW, getSamples: () => [], getLastTrip: () => "PREV", state: new Map()
  });
  assert.equal(vehicles[0].inferredTripId, "NEXT");
  assert.equal(vehicles[0].inferredHeadsign, "Aurora");
  assert.equal(vehicles[0].inference.source, "gtfs-block");
  assert.equal(vehicles[0].inference.previousTripId, "PREV");
  assert.equal(vehicles[0].inference.startsInMin, 4);
  assert.equal(stats.sources["gtfs-block"], 1);
});

test("source 2: stays red when the next trip has a bus, the bus is away from it, or no trip is due", () => {
  const trips = { PREV: blockTrip("15", 1500, "B1"), NEXT: blockTrip("15", -240, "B1"), DONE: blockTrip("15", 20_000, "B2") };
  const index = prepareInferenceIndex(rawIndex({ trips }));
  const near = toLatLng(200, 0);
  const away = toLatLng(200, 5000);
  const run = (pos, opts = {}) => annotateInferredTrips([{ id: "1", label: "1", ...pos, timestamp: NOW, tripId: null, routeId: "" }], {
    index, nowMs: NOW, getSamples: () => [], getLastTrip: () => opts.last ?? "PREV", state: new Map(), ...opts.extra
  }).vehicles[0];
  assert.equal(run(near).inferredTripId, "NEXT");
  assert.equal(run(away).inferredTripId, undefined, "bus 5 km from the trip's shape");
  assert.equal(run(near, { extra: { coveredTripIds: new Set(["NEXT"]), tripUpdateLabelsByTrip: new Map([["NEXT", "999"]]) } }).inferredTripId, undefined);
  assert.equal(run(near, { last: "DONE" }).inferredTripId, undefined, "block continues, but nothing is due");
  assert.equal(run(near, { last: "NOPE" }).inferredTripId, undefined);
});
