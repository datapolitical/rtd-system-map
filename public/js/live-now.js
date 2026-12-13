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
// Alerts hook: live.js calls `setStoppedAll(['A', '15'])` with the routes whose alert stops
// all their service; they draw as not running until the set changes.
import { servicesOn, addDays, clock } from './panel/departures.js';

export const WINDOW_MIN = 90;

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
    if (!/^(bus|bus-rim|bus-spine|bus-over|bus-over-rim|bus-over-spine|bus-part-time|bus-part-time-rim|bus-limited|pair-rim|pair-air|pair-air-spine|rail|rail-rim|rail-casing|letter|letter-disc|letter-chip)-\d+(\.\d+)?$/.test(layer.id)) continue;
    saved.set(layer.id, { type: layer.type, paint: Object.fromEntries(PAINT.map((p) => [p, layer.paint?.[p]])), filter: layer.filter });
  }
}
const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Set a paint property only when it would actually change (#485): every setPaintProperty
 * recompiles the layer's expressions, so a restyle that rewrites hundreds of unchanged
 * layers costs seconds. Returns whether it set anything. */
function setPaintIfChanged(map, id, prop, value) {
  if (typeof map.getPaintProperty !== 'function') { map.setPaintProperty(id, prop, value); return true; }
  let now;
  try { now = map.getPaintProperty(id, prop); } catch { return false; }
  if (sameValue(now, value)) return false;
  map.setPaintProperty(id, prop, value);
  return true;
}
function setFilterIfChanged(map, id, filter) {
  if (typeof map.getFilter !== 'function') { map.setFilter(id, filter); return true; }
  let now;
  try { now = map.getFilter(id); } catch { return false; }
  if (sameValue(now, filter)) return false;
  map.setFilter(id, filter);
  return true;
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
      if (orig.type === 'line') for (const p of PAINT) setPaintIfChanged(map, id, p, orig.paint[p] ?? 1);
    } catch { /* keep restoring the remaining layers */ }
    try { if (orig.filter !== undefined) setFilterIfChanged(map, id, orig.filter); } catch { /* as above */ }
  }
  saved = null;
}

/**
 * A width with `hair` swapped in for the idle routes. A zoom curve keeps its zoom as the top-level
 * input and swaps each stop's value, because MapLibre only allows ['zoom'] at the top of an
 * interpolate/step (a ['case'] around the curve is invalid). Null for any other shape.
 */
export function idleWidth(w, idle, hair) {
  if (typeof w === 'number') return ['case', idle, hair, w];
  if (Array.isArray(w) && w[0] === 'interpolate' && JSON.stringify(w[2]) === '["zoom"]') {
    const out = w.slice(0, 3);
    for (let i = 3; i + 1 < w.length; i += 2) out.push(w[i], ['case', idle, hair, w[i + 1]]);
    return out;
  }
  return null;
}

/**
 * A bus width expression rewritten for Live, whatever shape the style gives it: a plain
 * per-class `match`, a `case`/`max`/`+` around one, or a top-level zoom `interpolate` whose
 * stops are per-class matches (the continuous style, style.js smoothLayer). A street takes
 * the width of the strongest tier actually running on it, a hairline when every known route
 * on it is idle, and its own width otherwise (unknown street). The zoom stays top-level:
 * MapLibre allows ['zoom'] only there, so each stop's value is rewritten in place.
 */
function liveBusWidth(expr, runningByClass, liveIdle, classAnyOf = null) {
  if (!Array.isArray(expr)) return null;
  const [op] = expr;
  if (op === 'match') {
    const input = JSON.stringify(expr[1] ?? '');
    if (!/(x?cls|acls)/.test(input)) return null;
    const byClass = {};
    for (let i = 2; i + 1 < expr.length; i += 2) byClass[expr[i]] = expr[i + 1];
    if (!TIER_CLASSES.some((c) => c in byClass)) return null;
    const hairline = typeof byClass.c60 === 'number' ? Math.min(byClass.c60, 1.6) : 1.6;
    const out = ['case'];
    let any = false;
    for (const c of TIER_CLASSES) if (runningByClass[c]?.length && byClass[c] !== undefined) { out.push(classAnyOf?.[c] ?? anyOf(runningByClass[c]), byClass[c]); any = true; }
    out.push(liveIdle, hairline, expr);
    return any || liveIdle !== false ? out : null;
  }
  if (op === 'interpolate' && JSON.stringify(expr[2]) === '["zoom"]') {
    const out = expr.slice(0, 3);
    let changed = false;
    for (let i = 3; i + 1 < expr.length; i += 2) {
      const v = liveBusWidth(expr[i + 1], runningByClass, liveIdle, classAnyOf);
      out.push(expr[i], v ?? expr[i + 1]);
      if (v) changed = true;
    }
    return changed ? out : null;
  }
  if (op === 'case') {
    // Conditions sit at odd indexes; the chosen values sit at even indexes from 2 (the
    // overview express/airport branch is index 2 exactly) and the fallback is last, at
    // whatever parity the condition count gives it.
    const out = expr.slice();
    let changed = false;
    for (let i = 2; i < expr.length - 1; i += 2) { const v = liveBusWidth(expr[i], runningByClass, liveIdle, classAnyOf); if (v) { out[i] = v; changed = true; } }
    const fb = liveBusWidth(expr.at(-1), runningByClass, liveIdle, classAnyOf);
    if (fb) { out[out.length - 1] = fb; changed = true; }
    return changed ? out : null;
  }
  if (['+', 'max', '*'].includes(op)) {
    const out = expr.slice();
    let changed = false;
    for (let i = 1; i < expr.length; i++) { const v = liveBusWidth(expr[i], runningByClass, liveIdle, classAnyOf); if (v) { out[i] = v; changed = true; } }
    return changed ? out : null;
  }
  return null;
}
const hasRoute = (route) => ['in', ['concat', ' ', route, ','], ['concat', ' ', ['coalesce', ['get', 'routes'], ''], ',']];
const anyOf = (routes) => routes.length ? ['any', ...routes.map(hasRoute)] : false;

/**
 * The restyle `map` for Live from a routeTiers result, as a list of paint/filter writes
 * ([kind, layerId, property, value]; property null for a filter). Computing the plan is
 * separable from writing it because one write (MapLibre recompiling a layer's expressions)
 * can cost ~100 ms at phone CPU: a full synchronous apply is the 9-10 s stall (#485), so
 * live.js schedules the writes at idle in slices (scheduleLiveNow below). Writing is still
 * guarded per layer by setPaintIfChanged, so unchanged layers are never touched.
 */
function* planLiveNow(map, tiers, modes = new Map()) {
  if (typeof map.getStyle !== 'function' || !map.getStyle()) return;
  // Capture originals once (#485), adding any layer that arrived since (a sheet installed
  // after Live first drew). Re-capturing every time meant restoring and rewriting every
  // layer on each minute change.
  if (!saved) { capture(map); }
  else {
    const have = new Map(map.getStyle().layers.map((l) => [l.id, l]));
    for (const id of [...saved.keys()]) if (!have.has(id)) saved.delete(id);
    for (const layer of map.getStyle().layers) {
      if (saved.has(layer.id)) continue;
      if (!/^(bus|bus-rim|bus-spine|bus-over|bus-over-rim|bus-over-spine|bus-part-time|bus-part-time-rim|bus-limited|pair-rim|pair-air|pair-air-spine|rail|rail-rim|rail-casing|letter|letter-disc|letter-chip)-\d+(\.\d+)?$/.test(layer.id)) continue;
      saved.set(layer.id, { type: layer.type, paint: Object.fromEntries(PAINT.map((pp) => [pp, layer.paint?.[pp]])), filter: layer.filter });
    }
  }
  if (!tiers?.size) return;

  const notRunning = [...tiers].filter(([, t]) => !t.running).map(([r]) => r);
  const notRunningRail = notRunning.filter((r) => modes.get(r) === 'rail');
  const runningByClass = Object.fromEntries(TIER_CLASSES.map((c) => [c, []]));
  for (const [route, t] of tiers) if (t.running) runningByClass[t.cls]?.push(route);
  const known = [...tiers.keys()];
  const liveIdle = ['all', anyOf(known), ['!', anyOf(known.filter((r) => tiers.get(r).running))]];
  const liveFrequent = anyOf([...runningByClass.c15, ...runningByClass.c10, ...runningByClass.c5, ...runningByClass.c3]);
  const classAnyOf = Object.fromEntries(TIER_CLASSES.map((c) => [c, anyOf(runningByClass[c] ?? [])]));
  const zoomNow = typeof map.getZoom === 'function' ? map.getZoom() : null; // layers outside this band are planned when zoom brings them in (#485)

  const paint = (id, prop, value) => { ops.push(['paint', id, prop, value]); };
  const filter = (id, value) => { ops.push(['filter', id, null, value]); };
  const ops = [];
  for (const layer of map.getStyle().layers) {
    const orig = saved.get(layer.id);
    if (!orig) continue;
    if (zoomNow != null && (zoomNow < (layer.minzoom ?? 0) || zoomNow >= (layer.maxzoom ?? 24))) continue;
    const kind = layer.id.replace(/-\d+(\.\d+)?$/, '');
    if (kind === 'rail' || kind === 'rail-rim' || kind === 'rail-casing') {
      const idle = notRunningRail.length ? ['in', ['get', 'route'], ['literal', notRunningRail]] : false;
      if (kind === 'rail') {
        const w = idleWidth(orig.paint['line-width'], idle, 1);
        paint(layer.id, 'line-width', w ?? orig.paint['line-width'] ?? 1);
        paint(layer.id, 'line-opacity', ['case', idle, 0.35, 1]);
      } else if (kind === 'rail-rim') {
        const w = idleWidth(orig.paint['line-width'], idle, 2.4);
        paint(layer.id, 'line-width', w ?? orig.paint['line-width'] ?? 1);
      } else paint(layer.id, 'line-opacity', ['case', idle, 0, 1]);
      continue;
    }
    if (kind === 'letter' || kind === 'letter-disc' || kind === 'letter-chip') {
      if (orig.filter !== undefined) filter(layer.id, notRunningRail.length ? ['all', orig.filter, ['!', ['in', ['get', 'route'], ['literal', notRunningRail]]]] : orig.filter);
      continue;
    }
    // Bus streets: width by the strongest tier running on the street, hairline when none runs.
    const expr = liveBusWidth(orig.paint['line-width'], runningByClass, liveIdle, classAnyOf);
    paint(layer.id, 'line-width', expr ?? orig.paint['line-width'] ?? 1);
    paint(layer.id, 'line-opacity', ['case', liveIdle, 0.35, 1]);
    if (kind === 'bus-rim' || kind === 'bus-spine') {
      // The rim and spine belong to frequent streets; under Live they follow the live tier.
      filter(layer.id, ['all', orig.filter, ['any', ['!', anyOf(known)], liveFrequent]]);
    }
    yield ops.splice(0);
  }
  yield ops.splice(0);
}

function runOps(map, ops) {
  for (const [kind, id, prop, value] of ops) {
    if (!map.getLayer(id)) continue;
    try {
      if (kind === 'paint') setPaintIfChanged(map, id, prop, value);
      else setFilterIfChanged(map, id, value);
    } catch { /* one layer's failure never stops the rest (see restore) */ }
  }
}

/**
 * Restyle `map` for Live from a routeTiers result (and the directory's modes, to tell rail
 * route letters from bus numbers), all at once. Prefer scheduleLiveNow on a live page: this
 * synchronous form can stall for seconds (#485).
 */
export function applyLiveNow(map, tiers, modes = new Map()) {
  const gen = planLiveNow(map, tiers, modes);
  for (let step = gen.next(); !step.done; step = gen.next()) runOps(map, step.value);
}

// A scheduled restyle superseded by a newer one (or cancelled by clearLiveNow/forgetLiveNow):
// its remaining writes are dropped, the newest plan wins.
let pendingPlan = null;

const gestureAt = new WeakMap(); // map -> performance.now() of its last movestart
function gestureRecent(map) {
  if (typeof map.isMoving === 'function' && map.isMoving()) return true;
  if (typeof map.on !== 'function') return false;
  let at = gestureAt.get(map);
  if (at === undefined) {
    at = -Infinity;
    gestureAt.set(map, at);
    map.on('movestart', () => gestureAt.set(map, performance.now()));
  }
  return performance.now() - at < 1500;
}

/**
 * scheduleLiveNow(map, tiers, modes): restyle like applyLiveNow, but the writes run at idle
 * in slices of about `budgetMs` (#485), so a minute-change restyle never freezes a pan or
 * zoom. `idle` schedules a slice (requestIdleCallback where the page has it). Returns
 * nothing; a newer schedule supersedes this one.
 */
export function scheduleLiveNow(map, tiers, modes = new Map(), { idle, budgetMs = 8 } = {}) {
  const gen = planLiveNow(map, tiers, modes);
  const plan = { cancelled: false };
  pendingPlan = plan;
  const later = idle ?? (typeof requestIdleCallback === 'function' ? (fn) => requestIdleCallback(fn) : (fn) => setTimeout(fn, 0)); // no forcing timeout: slices wait for real idle, never inside a pan (#485)
  const slice = () => {
    if (plan.cancelled || pendingPlan !== plan) return;
    // Never inside a pan or zoom (#485): while the camera has moved in the last 1.5 s the
    // slice waits (isMoving alone flickers false between mouse steps). The restyle is
    // minute-scale information and loses nothing by landing between gestures.
    if (gestureRecent(map)) { setTimeout(slice, 300); return; }
    const t0 = performance.now();
    let step;
    do {
      step = gen.next();
      if (!step.done) runOps(map, step.value); // one layer's writes per pull; the budget check is after
    } while (!step.done && performance.now() - t0 < budgetMs);
    if (!step.done) later(slice);
    else if (pendingPlan === plan) pendingPlan = null;
  };
  later(slice);
}

/** Put the static map back exactly as it was (Live off). */
export function clearLiveNow(map) { if (pendingPlan) pendingPlan.cancelled = true; pendingPlan = null; restore(map); }

/**
 * The style was replaced (a theme change): the captured originals belong to the old style's
 * layers, so drop them rather than restoring them onto the new layers. The next applyLiveNow
 * captures the new style's own paint.
 */
export function forgetLiveNow() { if (pendingPlan) pendingPlan.cancelled = true; pendingPlan = null; saved = null; }

