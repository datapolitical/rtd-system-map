// Live 2a (#369): the next 90 minutes of today's service (DESIGN.md, "2. Live").
// Pure tier working from the build's departures tables (data/departures/, whose index carries
// the feed's calendar and exceptions, so a holiday shows its own service), plus the map
// restyle it drives. Nothing here names an RTD route, tier break beyond DESIGN.md's tiers,
// or time: routes and services come from the feed tables.
//
// Drawing: with Live on, bus streets take the width of the strongest tier running on them
// (the base map's combined street classes stay the measure when a street's routes are not in
// the tables), rail keeps its width while running, and a line with no departure in the
// window goes to a faint hairline with no tag. Turning Live off restores every paint
// property and filter exactly as captured, so the static map is unchanged.
//
// Alerts hook (not implemented here, for the alerts worker): call
// `setStoppedAll(['A', '15'])` — or `window.__rtdLiveStopAll([...])` — with the routes whose
// alert stops all their service; they draw as not running until the set changes.
import { servicesOn, addDays, clock } from './panel/departures.js';
import { LINE_FADE } from './live-state.js';

export const WINDOW_MIN = 90;

/** Line-opacity multiplier while Live is on (default 1 = no fade; Chris picks from review captures). */
export let lineFade = LINE_FADE;
let lastApply = null;
export function setLineFade(v) {
  lineFade = Math.min(1, Math.max(0, Number(v) || 0));
  if (lastApply) applyLiveNow(lastApply.map, lastApply.tiers, lastApply.modes);
}
globalThis.__rtdSetLineFade = setLineFade;

/** Routes an alert stops entirely (the alerts worker fills this in; empty when it has not). */
export const stoppedAll = new Set();
const stoppedListeners = new Set();
export function setStoppedAll(routes) {
  const next = new Set(routes ?? []);
  if (next.size === stoppedAll.size && [...next].every((r) => stoppedAll.has(r))) return;
  stoppedAll.clear();
  for (const r of next) stoppedAll.add(r);
  for (const fn of stoppedListeners) fn();
}
export function onStoppedAll(fn) { stoppedListeners.add(fn); return () => stoppedListeners.delete(fn); }
globalThis.__rtdLiveStopAll = setStoppedAll;

// The tier classes the sheet map draws streets in, by the wait in minutes (DESIGN.md tiers:
// frequent every 15 or better, then 16-30, then 31+; the street steps split frequent).
const classForWait = (wait) => wait <= 3 ? 'c3' : wait <= 5 ? 'c5' : wait <= 10 ? 'c10' : wait <= 15 ? 'c15' : wait <= 30 ? 'c30' : 'c60';
export const TIER_CLASSES = ['c3', 'c5', 'c10', 'c15', 'c30', 'c60'];

/** Expand a build departures series `[first, gap, gap…]` to sorted minutes since service midnight. */
export const expand = (gaps) => { const out = []; let t = 0; for (const g of gaps) { t += g; out.push(t); } return out; };

/**
 * One stop's series per pattern, from the departures files: the series whose first trip
 * leaves earliest (nearest the pattern's start), so its times stand for the pattern's trips
 * without counting every stop a trip calls at. `files` are the parsed chunk objects.
 * Returns a Map pattern index -> sorted minutes.
 */
export function patternTimes(files) {
  const best = new Map();
  for (const file of files) for (const record of Object.values(file)) {
    for (const [pattern, gaps] of record?.d ?? []) {
      const times = expand(gaps);
      if (!times.length) continue;
      const at = best.get(pattern);
      if (!at || times[0] < at[0]) best.set(pattern, times);
    }
  }
  return best;
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/**
 * Per-route tiers for the window starting at `now` (`{ date, minutes }` in the timetable's
 * time zone, from clockIn): `{ cls, wait, running, next }` per route in the tables, where
 * `next` is minutes since that day's midnight when the route next runs (today, or the next
 * service day within the feed). A route counts as running with a departure inside the
 * window; its wait is the median gap of its most frequent pattern in the window.
 */
export function routeTiers(index, byPattern, now, { windowMin = WINDOW_MIN, stopped = stoppedAll } = {}) {
  const dayServices = [];
  for (let ahead = -1; ahead <= 7; ahead++) dayServices.push([ahead, servicesOn(index, addDays(now.date, ahead))]);
  const onDay = (ahead) => dayServices.find(([a]) => a === ahead)?.[1] ?? null;
  // Departures (counting from `now`, today-relative) of one pattern on each offset day.
  const departures = [];
  for (const [ahead, services] of dayServices) {
    if (!services) continue;
    for (const [pattern, times] of byPattern) {
      const [, , , service] = index.patterns[pattern] ?? [];
      if (service === undefined || !services.has(service)) continue;
      const shift = ahead * 1440;
      departures.push({ route: index.patterns[pattern][0], pattern, at: times.map((t) => t + shift), ahead });
    }
  }
  const byRoute = new Map();
  for (const d of departures) if (!byRoute.has(d.route)) byRoute.set(d.route, []);
  for (const d of departures) byRoute.get(d.route).push(d);

  const tiers = new Map();
  for (const [route, list] of byRoute) {
    const waits = [];
    let next = null;
    for (const { at } of list) {
      const inWindow = at.filter((t) => t >= now.minutes && t < now.minutes + windowMin);
      const later = at.find((t) => t >= now.minutes);
      if (later !== undefined && (next === null || later < next)) next = later;
      if (inWindow.length >= 2) waits.push(median(inWindow.slice(1).map((t, i) => t - inWindow[i])));
      else if (inWindow.length === 1) {
        const after = at.find((t) => t > inWindow[0]);
        waits.push(after === undefined ? 61 : after - inWindow[0]);
      }
    }
    const today = onDay(0);
    void today;
    if (stopped.has(route)) tiers.set(route, { cls: 'none', wait: null, running: false, next, stopped: true });
    else if (!waits.length) tiers.set(route, { cls: 'none', wait: null, running: false, next });
    else {
      const wait = Math.max(1, Math.round(Math.min(...waits)));
      tiers.set(route, { cls: classForWait(wait), wait, running: true, next });
    }
  }
  return tiers;
}

/** How a route's service now is said (DESIGN.md, "Every frequency shown to riders says when"). */
export function nowPhrase(tier) {
  if (!tier) return null;
  if (tier.stopped) return 'Not running now';
  if (tier.running) return `Every ${tier.wait} min now`;
  return tier.next === null || tier.next === undefined ? 'No more trips today' : `Not running now, starts ${clock(tier.next)}`;
}

// --- The restyle ---------------------------------------------------------------------------------
// Captured originals per layer, so Live off (and every reapply) puts the static map back whole.
let saved = null; // Map layerId -> { paint: {prop: value}, filter }
const PAINT = ['line-width', 'line-opacity'];

function capture(map) {
  saved = new Map();
  for (const layer of map.getStyle()?.layers ?? []) {
    if (!/^(bus|bus-rim|bus-spine|bus-over|bus-over-rim|bus-over-spine|rail|rail-rim|rail-casing|letter|letter-disc|letter-chip)-\d+$/.test(layer.id)) continue;
    saved.set(layer.id, { type: layer.type, paint: Object.fromEntries(PAINT.map((p) => [p, layer.paint?.[p]])), filter: layer.filter });
  }
}
function restore(map) {
  if (!saved) return;
  for (const [id, orig] of saved) {
    if (!map.getLayer(id)) continue;
    // One layer's failure must never stop the rest restoring (or the caller's own cleanup):
    // a throw here left Live's paint and vehicles frozen on the map (Mac check #107).
    try {
      // Non-line layers (the letter symbols) have no line paint at all and throw on it;
      // they only ever had their filter changed. MapLibre also throws on an undefined
      // paint value, so an unset property is restored to its style-spec default
      // (line-opacity and line-width both default to 1): the same picture.
      if (orig.type === 'line') for (const p of PAINT) map.setPaintProperty(id, p, orig.paint[p] ?? 1);
    } catch { /* keep restoring the remaining layers */ }
    try { if (orig.filter !== undefined) map.setFilter(id, orig.filter); } catch { /* as above */ }
  }
  saved = null;
}

/** The per-class widths (and fallback) of a `['match', ['get', key], cls, width, …]` expression, or null. */
function classWidths(expr) {
  if (!Array.isArray(expr) || expr[0] !== 'match') return null;
  const out = {};
  for (let i = 2; i + 1 < expr.length; i += 2) out[expr[i]] = expr[i + 1];
  return { byClass: out, fallback: expr.at(-1) };
}
const hasRoute = (route) => ['in', ['concat', ' ', route, ','], ['concat', ' ', ['coalesce', ['get', 'routes'], ''], ',']];
const anyOf = (routes) => routes.length ? ['any', ...routes.map(hasRoute)] : false;

/**
 * Restyle `map` for Live from a routeTiers result (and the directory's modes, to tell rail
 * route letters from bus numbers). Returns nothing; call clearLiveNow(map) to restore.
 * Safe to call again with fresh tiers: originals are restored and recaptured first.
 */
export function applyLiveNow(map, tiers, modes = new Map()) {
  if (typeof map.getStyle !== 'function' || !map.getStyle()) return;
  restore(map);
  capture(map);
  lastApply = { map, tiers, modes };
  if (!tiers?.size) return;

  const notRunning = [...tiers].filter(([, t]) => !t.running).map(([r]) => r);
  const notRunningRail = notRunning.filter((r) => modes.get(r) === 'rail');
  const runningByClass = Object.fromEntries(TIER_CLASSES.map((c) => [c, []]));
  for (const [route, t] of tiers) if (t.running) runningByClass[t.cls]?.push(route);
  const known = [...tiers.keys()];
  const liveIdle = ['all', anyOf(known), ['!', anyOf(known.filter((r) => tiers.get(r).running))]];
  const liveFrequent = anyOf([...runningByClass.c15, ...runningByClass.c10, ...runningByClass.c5, ...runningByClass.c3]);

  for (const layer of map.getStyle().layers) {
    const orig = saved.get(layer.id);
    if (!orig) continue;
    const kind = layer.id.replace(/-\d+$/, '');
    if (kind === 'rail' || kind === 'rail-rim' || kind === 'rail-casing') {
      const idle = notRunningRail.length ? ['in', ['get', 'route'], ['literal', notRunningRail]] : false;
      if (kind === 'rail') {
        const w = orig.paint['line-width'];
        if (typeof w === 'number') map.setPaintProperty(layer.id, 'line-width', ['case', idle, 1, w]);
        map.setPaintProperty(layer.id, 'line-opacity', ['*', ['case', idle, 0.35, 1], lineFade]);
      } else if (kind === 'rail-rim') {
        const w = orig.paint['line-width'];
        if (typeof w === 'number') map.setPaintProperty(layer.id, 'line-width', ['case', idle, 2.4, w]);
        const o = orig.paint['line-opacity'];
        map.setPaintProperty(layer.id, 'line-opacity', typeof o === 'number' || Array.isArray(o) ? ['*', o, lineFade] : lineFade);
      } else map.setPaintProperty(layer.id, 'line-opacity', ['*', ['case', idle, 0, 1], lineFade]);
      continue;
    }
    if (kind === 'letter' || kind === 'letter-disc' || kind === 'letter-chip') {
      if (notRunningRail.length && orig.filter) {
        map.setFilter(layer.id, ['all', orig.filter, ['!', ['in', ['get', 'route'], ['literal', notRunningRail]]]]);
      }
      continue;
    }
    // Bus streets: width by the strongest tier running on the street, hairline when none runs.
    const widths = classWidths(orig.paint['line-width']) ?? classWidths(Array.isArray(orig.paint['line-width']) && orig.paint['line-width'][0] === '+' ? orig.paint['line-width'][1] : null);
    const plus = Array.isArray(orig.paint['line-width']) && orig.paint['line-width'][0] === '+' ? orig.paint['line-width'][2] : 0;
    if (widths) {
      const hairline = Math.min(widths.byClass.c60 ?? 1.6, 1.6);
      const expr = ['case'];
      const addPlus = (v) => plus ? ['+', v, plus] : v;
      for (const c of TIER_CLASSES) if (runningByClass[c].length && widths.byClass[c] !== undefined) expr.push(anyOf(runningByClass[c]), addPlus(widths.byClass[c]));
      expr.push(liveIdle, addPlus(hairline), orig.paint['line-width']);
      map.setPaintProperty(layer.id, 'line-width', expr);
    }
    map.setPaintProperty(layer.id, 'line-opacity', ['*', ['case', liveIdle, 0.35, 1], lineFade]);
    if (kind === 'bus-rim' || kind === 'bus-spine') {
      // The rim and spine belong to frequent streets; under Live they follow the live tier.
      map.setFilter(layer.id, ['all', orig.filter, ['any', ['!', anyOf(known)], liveFrequent]]);
    }
  }
}

/** Put the static map back exactly as it was (Live off, or the style changed under Live). */
export function clearLiveNow(map) { restore(map); }

/** Every layer id the restyle may have touched is back to its captured paint and filter. */
export function liveNowSaved() { return saved ? new Map(saved) : null; }
