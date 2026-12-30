// Polling when RTD's batch lands (BATCH_PROBE in live/wrangler.toml). RTD's GraphQL republishes about 90% of the fleet at
// once, every 10.1 to 11.2 s (measured 2026-12-30), on a clock of its own. A fixed 10 s poll drifts against it and a batch
// waits about 5 s on average. With a page open and GraphQL working, the relay instead waits until just before the next batch
// is due, asks ONE small tile about once a second until most of its vehicles carry new timestamps, and only then fetches
// everything. Pure logic with an injected clock, sleep and probe, so tests need no network. See DESIGN.md, "Live data".

import { trainRowId } from '../../public/js/realtime.js';

export const PROBE_EVERY_MS = 1_000;
export const LEAD_MS = 1_000; // start probing this long before the next batch is due
export const DEFAULT_INTERVAL_MS = 10_000; // until enough gaps are known
export const MIN_INTERVAL_MS = 8_000;
export const MAX_INTERVAL_MS = 14_000;
export const MAX_WAIT_MS = 14_000; // hard cap: this long after the last batch, fetch everything anyway
export const MAJORITY = 0.5;
export const MIN_MATCHED = 8; // a probe tile with fewer vehicles than this cannot tell a batch from a few late reports
export const PHASE_FRESH_MS = 120_000; // a phase not re-anchored for this long is not trusted
export const SUSPEND_AFTER = 3; // odd cycles in a row, then fixed 10 s polling for SUSPEND_MS
export const SUSPEND_MS = 5 * 60_000;
export const LATE_STEP_MS = 2_000;
export const MAX_EARLY_MS = 8_000;
export const CATCH_UP_MS = 1_500;
const NO_FIX_S = Date.UTC(2060, 0, 1) / 1000;

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/** The share of vehicles in `next` (rows, id at 0, report time at 7) whose time differs from the same id in `prev`. */
export function changedShare(prev, next) {
  const before = new Map();
  for (const r of prev ?? []) before.set(r[0], r[7]);
  let seen = 0, changed = 0;
  for (const r of next ?? []) {
    if (!before.has(r[0])) continue;
    seen++;
    if (before.get(r[0]) !== r[7]) changed++;
  }
  return seen ? changed / seen : 0;
}

/** Probe reply vs what the relay holds (`held`: id -> report time in s). `{ matched, changed }`. */
export function compareProbe(vehicles, held) {
  let matched = 0, changed = 0;
  for (const v of vehicles ?? []) {
    const ms = Number(v.timestamp);
    if (!(ms > 0) || ms / 1000 >= NO_FIX_S) continue;
    const had = held.get(trainRowId(v.id, v.label) ?? String(v.label || v.id || '')); // the id the rows carry
    if (had === undefined) continue;
    matched++;
    if (Math.floor(ms / 1000) !== had) changed++;
  }
  return { matched, changed };
}

/** The tile (of `tiles`, locate(row) giving a row's tile) to probe: the smallest with 30 or more of `rows`, else the busiest. */
export function chooseProbeTile(rows, tiles, locate) {
  const counts = new Map();
  for (const r of rows) { const t = locate(r); if (t) counts.set(t, (counts.get(t) ?? 0) + 1); }
  let best = null;
  for (const t of tiles) {
    const n = counts.get(t) ?? 0;
    if (!n) continue;
    const bestN = counts.get(best) ?? 0;
    if (!best || (n >= 30 ? (bestN < 30 || n < bestN) : bestN < 30 && n > bestN)) best = t;
  }
  return best ? { tile: best, count: counts.get(best) } : null;
}

export function makeBatchTracker({ now = Date.now } = {}) {
  let batchAt = null; // when the last batch was seen
  let precise = false; // seen by a probe (to about a second), not guessed from a full fetch
  let gaps = []; // recent batch-to-batch gaps, probe-seen both ends
  let earlyBy = 0; // how much earlier than the interval allows to start probing, learnt from arriving late
  let odd = 0, suspendedUntil = 0;
  let catchUp = false;
  const interval = () => (gaps.length >= 3 ? Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, median(gaps))) : DEFAULT_INTERVAL_MS);
  const lead = () => LEAD_MS + earlyBy;
  // The batch the cycle starting `t` is waiting for: the first after the last one whose probing starts no more than 1.5 s ago.
  const nth = (t) => Math.max(1, Math.ceil((t - 1_500 + lead() - batchAt) / interval()));
  const usable = () => batchAt !== null && now() - batchAt < PHASE_FRESH_MS && now() >= suspendedUntil;

  return {
    interval, earlyBy: () => earlyBy, hasPhase: () => batchAt !== null, suspended: () => now() < suspendedUntil, precise: () => precise,

    /** Probe this cycle? `{ startAt, capAt }`, or null for the fixed cadence (also when the alarm came well before `startAt`). */
    plan() {
      if (catchUp) { catchUp = false; return null; }
      if (!usable()) return null;
      const n = nth(now()), iv = interval();
      const target = batchAt + n * iv;
      return { startAt: target - lead(), capAt: Math.max(batchAt + (n - 1) * iv + MAX_WAIT_MS, target + 1_000) };
    },

    /** The wait before the next cycle's alarm, ms, or null for the fixed cadence. */
    delay() {
      if (catchUp) return CATCH_UP_MS;
      if (!usable()) return null;
      const t = now();
      return Math.min(MAX_WAIT_MS - 2_000, Math.max(500, batchAt + nth(t + 500) * interval() - lead() - t));
    },

    /** A probe saw the batch. `first`: the first probe already did (we were late); `probes`: how many it took. */
    seen({ at, first, probes }) {
      if (first) {
        earlyBy = Math.min(MAX_EARLY_MS, earlyBy + LATE_STEP_MS);
        batchAt = at - 1_000; precise = false;
      } else {
        const t = at - PROBE_EVERY_MS / 2; // the batch fell somewhere between this probe and the one before
        if (precise && batchAt !== null) {
          const g = t - batchAt, k = Math.max(1, Math.round(g / interval()));
          if (g / k >= MIN_INTERVAL_MS && g / k <= MAX_INTERVAL_MS) gaps = [...gaps, g / k].slice(-8);
        }
        if (probes > 4) earlyBy = Math.max(0, earlyBy - 1_000);
        batchAt = t; precise = true;
      }
      odd = 0;
    },
    /** The cycle went wrong: a failed probe pair, the cap reached with no change, a probe that would not read. */
    oddCycle() {
      if (++odd >= SUSPEND_AFTER) { suspendedUntil = now() + SUSPEND_MS; odd = 0; batchAt = null; precise = false; gaps = []; earlyBy = 0; }
    },
    /** A full fetch with no probing before it (fixed cadence): with no trusted phase, a majority change starts one (not precise). */
    fullFetch({ share, at }) {
      if (share >= MAJORITY && !usable()) { batchAt = at; precise = false; }
    },
    /** After a probe-driven fetch: a share under MAJORITY means the batch had not reached every tile; one more fetch soon. */
    afterProbedFetch(share) { if (share < MAJORITY) catchUp = true; },
    /** The probe tile is too small to read a batch from: fetch at once, and do not try again for a minute. */
    sparse() { suspendedUntil = Math.max(suspendedUntil, now() + 60_000); },
    reset() { batchAt = null; precise = false; catchUp = false; },
  };
}

/**
 * Wait for the batch. `reference`: id -> report time (s) of what the relay holds; `probe()`: the tile's vehicles or a throw.
 * Resolves to `{ outcome, probes }`: 'changed' (a probe saw it), 'late' (the first probe already did), 'cap' (none by capAt),
 * 'failed' (two probes in a row failed), 'sparse' (the tile is too small to tell) or 'early' (the alarm is well before startAt:
 * nothing waited for). One probe at a time, never closer than PROBE_EVERY_MS start to start.
 */
export async function waitForBatch({ plan, reference, probe, now = Date.now, sleep }) {
  if (!plan || plan.startAt - now() > 2_000) return { outcome: 'early', probes: 0 };
  if (plan.startAt > now()) await sleep(plan.startAt - now());
  let probes = 0, failures = 0, last = -Infinity;
  for (;;) {
    if (now() >= plan.capAt && probes > 0) return { outcome: 'cap', probes };
    const wait = last + PROBE_EVERY_MS - now();
    if (wait > 0) await sleep(wait);
    last = now();
    probes++;
    let vehicles;
    try {
      vehicles = await probe();
      failures = 0;
    } catch {
      if (++failures >= 2) return { outcome: 'failed', probes };
      continue;
    }
    const { matched, changed } = compareProbe(vehicles, reference);
    if (matched < MIN_MATCHED) return { outcome: 'sparse', probes };
    if (changed / matched >= MAJORITY) return { outcome: probes === 1 ? 'late' : 'changed', probes, at: now() };
  }
}
