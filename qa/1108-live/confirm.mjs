#!/usr/bin/env node
// Live confirmation for #1108: after the garage rule (#1042), ordinary buses
// still get inferred routes and garage buses get none.
//
// Runs the relay's own inference (live/src/infer-run.mjs over
// live/src/inference.mjs) on RTD's live feeds, once per interval, and keeps a
// second service beside it with the garage flag turned off (the pre-#1042
// behaviour), for attribution: a garage bus the control infers is one the rule
// alone kept out. Parked buses are usually not inferable even unflagged, so a
// zero control is reported, not failed. Same rows, same feeds, same clock.
//
// The index is the relay's own (scripts/trip-inference-index.mjs) built from
// RTD's GTFS (scripts/lib/gtfs.mjs). Both are cached under qa/.scratch/.
//
//   node qa/1108-live/confirm.mjs --minutes 12 --interval 30 \
//     --out qa/1108-live/evidence.json
//
// Prints one line per cycle; writes the evidence JSON at the end. Exit code 1
// when a check fails: no ordinary bus inferred, or a garage bus inferred.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';
import { makeInferenceService } from '../../live/src/infer-run.mjs';
import { makeGarageFlagger } from '../../live/src/derived.mjs';
import { vehiclesFrom } from '../../public/js/realtime.js';
import { loadGtfs } from '../../scripts/lib/gtfs.mjs';
import { buildTripInferenceIndex } from '../../scripts/lib/trip-inference-index.mjs';
import { GTFS_URL } from '../../scripts/trip-inference-index.mjs';
import { RT_FEEDS } from '../../scripts/lib/realtime.mjs';
import { getBytes } from '../../scripts/lib/http.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const scratch = path.join(root, 'qa/.scratch/1108-live');
const GTFS_ZIP = path.join(scratch, 'google_transit.zip');
const INDEX_JSON = path.join(scratch, 'trip-inference.json');

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
  if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1]?.startsWith('--') ? true : all[i + 1] ?? true]);
  return pairs;
}, []));
const minutes = Number(args.minutes ?? 12);
const intervalS = Number(args.interval ?? 30);
const outFile = path.resolve(root, String(args.out ?? 'qa/1108-live/evidence.json'));
const cycles = Number(args.cycles ?? Math.ceil((minutes * 60) / intervalS));
// --probe: print one cycle's counts and stop (no run, no evidence file).
const probe = args.probe === true;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const iso = (ms) => new Date(ms).toISOString();
const round = (n, places = 1) => Math.round(n * 10 ** places) / 10 ** places;

// The relay's own index: cached in scratch, rebuilt when the GTFS changes.
async function inferenceIndex() {
  await mkdir(scratch, { recursive: true });
  const cached = await readFile(INDEX_JSON, 'utf8').then(JSON.parse, () => null);
  const gtfs = await loadGtfs(GTFS_URL, GTFS_ZIP);
  if (cached?.gtfsSha256 === gtfs.sha256 && cached.index) return { index: cached.index, gtfsSha256: gtfs.sha256, cached: true };
  console.log(`building the inference index from GTFS ${gtfs.sha256.slice(0, 12)} (${round(gtfs.bytes / 1e6)} MB)...`);
  const started = Date.now();
  const index = buildTripInferenceIndex(gtfs.text);
  await writeFile(INDEX_JSON, JSON.stringify({ gtfsSha256: gtfs.sha256, index }));
  console.log(`index: ${Object.keys(index.trips).length} trips, ${Object.keys(index.shapes).length} shapes, ${round((Date.now() - started) / 1000)} s`);
  return { index, gtfsSha256: gtfs.sha256, cached: false };
}

// One download per feed per 15 s, shared by both services (and the evidence).
function feedFetcher(name, ttlMs = 15_000) {
  let last = { at: 0, feed: null };
  return async () => {
    if (Date.now() - last.at < ttlMs && last.feed) return last.feed;
    const feed = decodeFeed(await getBytes(RT_FEEDS + name));
    last = { at: Date.now(), feed };
    return feed;
  };
}

const { index, gtfsSha256 } = await inferenceIndex();
const fetchTripUpdates = feedFetcher('TripUpdate.pb');
const fetchVehiclePositions = feedFetcher('VehiclePosition.pb');
const garageOf = makeGarageFlagger();

// prepareInferenceIndex drops the raw index's parts once prepared, so each
// service gets its own copy; `index` stays whole for the evidence below.
const service = makeInferenceService({ loadIndex: async () => structuredClone(index), fetchTripUpdates, fetchVehiclePositions, budgetMs: 2500 });
// The control: the same matcher with #1042's garage rule off.
const control = makeInferenceService({ loadIndex: async () => structuredClone(index), fetchTripUpdates, fetchVehiclePositions, budgetMs: 2500, flagGarage: () => [false, null] });

// The relay's rows: the page's own (vehiclesFrom) plus the no-trip vehicles as
// `notrip` rows, which is what the relay's GraphQL source sends to inference
// (vehiclesFromTiles, live/src/graphql.mjs). The public feed carries them too;
// the page only drops them because it does not draw them.
function relayRows(feed) {
  const { at, list } = vehiclesFrom(feed);
  const seen = new Set(list.map((row) => String(row[0])));
  const notrip = [];
  const uncertain = [];
  for (const e of feed.entities) {
    const v = e.vehicle;
    const p = v?.position;
    if (!p || v.trip?.route || !(Math.abs(p.lat) > 0.001 && Math.abs(p.lon) > 0.001)) continue;
    const id = String(v.vehicle?.label || v.vehicle?.id || e.id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const ms = Number(v.timestamp) * 1000;
    const noFix = !(ms > 0) || ms >= Date.UTC(2060, 0, 1); // RTD's "no fix time" sentinel, as graphql.mjs reads it
    if (noFix) uncertain.push(id);
    notrip.push([id, null, null, null, Math.round(p.lon * 1e5) / 1e5, Math.round(p.lat * 1e5) / 1e5,
      p.bearing == null ? null : Math.round(p.bearing), noFix ? at : Math.floor(ms / 1000),
      v.occupancy ?? null, v.stop ?? '', v.status ?? null, v.stop_sequence ?? null, null, null]);
  }
  return { at, list, notrip, uncertain };
}

// isCandidate from live/src/infer-run.mjs, copied for evidence only (it is not
// exported): whether a row would enter the candidate set but for the garage flag.
const tripIds = new Set(Object.keys(index.trips));
const published = new Set(index.routes ?? []);
const wouldBeCandidate = (row) => {
  if (!row[2] || !row[1]) return true;
  if (tripIds.has(String(row[2])) || published.has(row[1])) return false;
  return !row[12] && (!row[13] || row[13] === 'Unknown');
};

const results = [];
const garageVehicles = new Map(); // id -> seen / inferred tallies
const ordinaryInferred = new Map(); // id -> routes, sources
const startedAt = Date.now();

for (let cycle = 0; cycle < cycles; cycle += 1) {
  const at = Date.now();
  const vehicles = relayRows(await fetchVehiclePositions());
  const rows = [...vehicles.list, ...vehicles.notrip];
  const uncertain = vehicles.uncertain;
  const flagged = await service.run(rows, { uncertain });
  const off = await control.run(rows, { uncertain });

  const garageRows = rows.map((row) => ({ row, flag: garageOf(row) })).filter((r) => r.flag[0]);
  // Fresh fix: the timestamp the matcher itself requires (INFER_FRESH_FIX_MAX_AGE_MS).
  const noFixIds = new Set(uncertain.map(String));
  const hasFreshFix = (row) => !noFixIds.has(String(row[0])) && Number.isFinite(row[7]) && at / 1000 - row[7] <= 300;
  const summary = { at: iso(at), rows: rows.length, garageRows: garageRows.length, garageWouldBeCandidates: garageRows.filter((r) => wouldBeCandidate(r.row)).length,
    garageFresh: garageRows.filter((r) => hasFreshFix(r.row)).length,
    inferred: flagged.size, known: flagged.known.size, inferredGarage: 0, controlInferred: off.size, controlInferredGarage: 0, sources: service.stats()?.sources ?? null, reasons: service.stats()?.reasons ?? null };
  for (const { row, flag } of garageRows) {
    const id = String(row[0]);
    const g = garageVehicles.get(id) ?? garageVehicles.set(id, { id, garage: flag[1], route: row[1] ?? null, trip: row[2] || null, seen: 0, fresh: 0, inferred: 0, controlInferred: 0, wouldBeCandidate: 0 }).get(id);
    g.seen += 1;
    if (hasFreshFix(row)) g.fresh += 1;
    if (wouldBeCandidate(row)) g.wouldBeCandidate += 1;
    if (flagged.has(id) || flagged.known.has(id)) { g.inferred += 1; summary.inferredGarage += 1; }
    if (off.has(id) || off.known.has(id)) { g.controlInferred += 1; summary.controlInferredGarage += 1; }
  }
  for (const [id, [route, , evidence]] of flagged) {
    if (garageVehicles.has(id)) continue; // a garage bus is its own check
    const o = ordinaryInferred.get(id) ?? ordinaryInferred.set(id, { id, routes: new Set(), sources: new Set(), cycles: 0 }).get(id);
    o.routes.add(route);
    o.sources.add(evidence?.source ?? '?');
    o.cycles += 1;
  }
  results.push(summary);
  console.log(`[${iso(at)}] rows=${summary.rows} garage=${summary.garageRows} fresh=${summary.garageFresh} (candidate-would-be=${summary.garageWouldBeCandidates}) inferred=${summary.inferred} garage-inferred=${summary.inferredGarage} control-inferred=${summary.controlInferred} control-garage-inferred=${summary.controlInferredGarage}`);
  if (probe) break;
  const next = startedAt + (cycle + 1) * intervalS * 1000;
  if (cycle + 1 < cycles) await sleep(Math.max(0, next - Date.now()));
}

const totalGarageWouldBeCandidates = [...garageVehicles.values()].reduce((n, g) => n + g.wouldBeCandidate, 0);
const garageInferred = [...garageVehicles.values()].reduce((n, g) => n + g.inferred, 0);
const garageControlInferred = [...garageVehicles.values()].reduce((n, g) => n + g.controlInferred, 0);
const ordinary = [...ordinaryInferred.values()].map((o) => ({ id: o.id, routes: [...o.routes].sort(), sources: [...o.sources].sort(), cycles: o.cycles }));
const checks = {
  'ordinary buses get inferred routes': ordinary.length > 0,
  'garage buses get none': garageInferred === 0,
};
// Attribution, recorded but not a pass/fail: with the garage rule off, a garage
// bus that the matcher can infer anyway (moving on a shape, or a block trip it
// remembers) is what would show the rule itself did the excluding. Parked buses
// usually are not inferable either way, so a zero here says nothing is wrong -
// it only means this window did not exercise the rule, and the synthetic
// control in test/infer-run.test.mjs ('control: unflagged, the same bus is
// inferred') covers that case.
const controlNote = garageControlInferred > 0
  ? `the garage rule excluded ${garageControlInferred} inference(s) the control made`
  : 'the control made no garage inference either: no garage bus was inferable without the rule in this window';
const evidence = {
  issue: 1108,
  question: 'In service hours, after the garage rule (#1042): ordinary buses still get inferred routes, garage buses get none.',
  startedAt: iso(startedAt),
  endedAt: iso(Date.now()),
  minutes: round((Date.now() - startedAt) / 60_000),
  intervalS,
  cycleCount: results.length,
  gtfsSha256,
  index: { trips: Object.keys(index.trips).length, shapes: Object.keys(index.shapes).length, feedEnd: index.feedEnd ?? null },
  checks,
  passed: Object.values(checks).every(Boolean),
  controlNote,
  totals: { garageInferred, garageControlInferred, garageWouldBeCandidates: totalGarageWouldBeCandidates, ordinaryInferredIds: ordinary.length },
  ordinaryInferred: ordinary.sort((a, b) => a.id.localeCompare(b.id)),
  garageVehicles: [...garageVehicles.values()].sort((a, b) => a.id.localeCompare(b.id)),
  cycles: results,
};

if (!probe) {
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`wrote ${path.relative(root, outFile)}`);
}
console.log(JSON.stringify({ checks, totals: evidence.totals }));
if (!probe && !evidence.passed) process.exitCode = 1;
