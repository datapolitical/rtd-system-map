// Fault reports from riders' phones (issue #305). Pure, injected clock and
// sender, so tests need no network. The LiveRoom Durable Object drives this
// in live/src/worker.mjs; functions/faults.js forwards to it (and keeps an
// in-memory copy only when no relay is bound, local dev and tests).

export const MAX_BYTES = 4096;
export const KINDS = ['transit-gap', 'tile-failed', 'tile-slow', 'data-failed', 'js-error', 'stall'];
export const RETAIN_MS = 14 * 24 * 3600_000;
export const MAX_REPORTS = 200;
export const BURST_AT = 8;
export const BURST_WINDOW_MS = 10 * 60_000;
export const ALERT_COOLDOWN_MS = 3600_000;
export const REPORTER_WINDOW_MS = 60_000;
export const REPORTER_MAX = 20;

export const initialFaultState = () => ({ reports: [], seen: {}, window: [], lastAlertAt: null, reporter: {} });

const str = (v, max) => typeof v === 'string' && v.length <= max ? v : null;
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : null;

/** Allowlist-validate one report. Returns the cleaned report or null. Only
 * the fields in DESIGN.md ("Fault reports") survive; anything else in the
 * body is dropped, never stored. Centre is re-rounded here. */
export function validateReport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (!KINDS.includes(input.kind)) return null;
  const zoom = num(input.zoom, 0, 24);
  if (zoom === null) return null;
  const centre = Array.isArray(input.centre) && input.centre.length === 2 ? input.centre : null;
  const lon = centre ? num(centre[0], -180, 180) : null;
  const lat = centre ? num(centre[1], -90, 90) : null;
  if (lon === null || lat === null) return null;
  const viewport = Array.isArray(input.viewport) && input.viewport.length === 2 ? input.viewport : null;
  const w = viewport ? int(viewport[0], 1, 10000) : null;
  const h = viewport ? int(viewport[1], 1, 10000) : null;
  if (w === null || h === null) return null;
  const tiles = input.tiles && typeof input.tiles === 'object' ? input.tiles : null;
  const loaded = tiles ? int(tiles.loaded, 0, 1_000_000) : null;
  const pending = tiles ? int(tiles.pending, 0, 1_000_000) : null;
  if (loaded === null || pending === null) return null;
  const out = {
    kind: input.kind,
    zoom: Math.round(zoom * 100) / 100,
    centre: [Math.round(lon * 1000) / 1000, Math.round(lat * 1000) / 1000],
    drawing: str(input.drawing, 32),
    tiles: { loaded, pending },
    theme: input.theme === 'dark' || input.theme === 'light' ? input.theme : null,
    viewport: [w, h],
    browser: str(input.browser, 32),
    commit: str(input.commit, 64),
    detail: str(input.detail, 200),
    ms: int(input.ms, 0, 3_600_000),
  };
  if (!out.drawing || !out.browser) return null;
  if (input.commit != null && out.commit === null) return null;
  if (input.detail != null && out.detail === null) return null;
  return out;
}

export const faultAlert = (report, count) => ({
  title: `RTD map: ${report.kind} reported`,
  message: `${count} fault report(s) in the last 10 minutes. Latest: ${report.kind}${report.detail ? ` (${report.detail})` : ''} at zoom ${report.zoom} (${report.theme ?? 'theme?'}, build ${report.commit ?? 'unknown'}, ${report.browser}).`,
});

/**
 * Record one validated report into `state` (mutated). Returns
 * `{ status, alert }`: status is 201 stored, 200 duplicate (same kind and
 * build already seen this retention window — client dedupe is per page
 * load, so the collector dedupes across loads too), 429 rate-limited.
 * `alert` is a Pushover payload when this report is newsworthy: the first
 * report of its kind in the window, or a burst, outside the cooldown.
 * `reporterKey` buckets the per-reporter rate limit; callers pass a hash,
 * never a raw address.
 */
export function recordReport(state, report, now, reporterKey = 'anon') {
  state.reporter ??= {};
  const bucket = (state.reporter[reporterKey] ?? []).filter((t) => now - t < REPORTER_WINDOW_MS);
  if (bucket.length >= REPORTER_MAX) { state.reporter[reporterKey] = bucket; return { status: 429, alert: null }; }
  bucket.push(now);
  state.reporter[reporterKey] = bucket;
  for (const k of Object.keys(state.reporter)) if (!state.reporter[k].length) delete state.reporter[k];

  state.reports = state.reports.filter((r) => now - r.at < RETAIN_MS).slice(-MAX_REPORTS);
  state.window = state.window.filter((t) => now - t < BURST_WINDOW_MS);
  state.window.push(now);

  const seenKey = `${report.kind}|${report.commit ?? ''}`;
  const duplicate = seenKey in state.seen && now - state.seen[seenKey] < RETAIN_MS;
  state.seen[seenKey] = now;
  for (const k of Object.keys(state.seen)) if (now - state.seen[k] >= RETAIN_MS) delete state.seen[k];
  if (duplicate) return { status: 200, alert: null };

  state.reports.push({ ...report, at: now });
  const cooled = state.lastAlertAt == null || now - state.lastAlertAt >= ALERT_COOLDOWN_MS;
  const burst = state.window.length >= BURST_AT;
  const alert = cooled && (burst || !Object.values(state.seen).length || firstOfKind(state, report)) ? faultAlert(report, state.window.length) : null;
  if (alert) state.lastAlertAt = now;
  return { status: 201, alert };
}

const firstOfKind = (state, report) => !state.reports.slice(0, -1).some((r) => r.kind === report.kind);
