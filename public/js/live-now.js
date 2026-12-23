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
import { TILE_LAYER } from './sheets/style.js';

export const WINDOW_MIN = 90;
/** Not running when nothing leaves within this many minutes (DESIGN.md, "Live window"),
 * even though the tier itself is measured over the 90-minute window above. */
export const NOT_RUNNING_MIN = 60;
/** At the edges of the day a line changes tier only once the new tier has held this long. */
export const HOLD_MIN = 10;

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
 * service day within the feed). A route counts as running with a departure inside the next
 * hour; its wait is the median gap of its most frequent pattern in the 90-minute window.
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
    const frequentWaits = []; // gaps from patterns with 2+ trips in window (true frequency)
    const singleTripWaits = []; // gaps from patterns with 1 trip in window and an after trip
    const lastTrips = []; // times of final departures (patterns with 1 trip in window and no after)
    let next = null;
    for (const { at } of list) {
      const inWindow = at.filter((t) => t >= now.minutes && t < now.minutes + windowMin);
      const later = at.find((t) => t >= now.minutes);
      if (later !== undefined && (next === null || later < next)) next = later;
      if (inWindow.length >= 2) frequentWaits.push(median(inWindow.slice(1).map((t, i) => t - inWindow[i])));
      else if (inWindow.length === 1) {
        const after = at.find((t) => t > inWindow[0]);
        if (after === undefined) {
          // This pattern's only trip in the window is its last trip of the day.
          lastTrips.push(inWindow[0]);
        } else {
          singleTripWaits.push(after - inWindow[0]);
        }
      }
    }
    if (stopped.has(route)) tiers.set(route, { cls: 'none', wait: null, running: false, next, stopped: true });
    // Running if some pattern has 2+ trips in window (frequent service in window).
    else if (frequentWaits.length) {
      const allWaits = [...frequentWaits, ...singleTripWaits];
      const wait = Math.max(1, Math.round(Math.min(...allWaits)));
      tiers.set(route, { cls: classForWait(wait), wait, running: true, next });
    }
    // Only last trips in window (no frequent service, no continuing hourly service):
    // not running, show the last trip time.
    else if (lastTrips.length && !singleTripWaits.length) {
      const lastTrip = Math.max(...lastTrips); // the latest final departure across patterns
      tiers.set(route, { cls: 'none', wait: null, running: false, next, lastTrip, nextDay: '' });
    }
    // First trip within 60 minutes: running (even if only hourly).
    else if (next !== null && next < now.minutes + NOT_RUNNING_MIN) {
      const allWaits = [...frequentWaits, ...singleTripWaits];
      const wait = Math.max(1, Math.round(Math.min(...allWaits)));
      tiers.set(route, { cls: classForWait(wait), wait, running: true, next });
    }
    // Hourly service starting >60 min out: not running (original DESIGN.md behavior).
    else if (singleTripWaits.length) {
      tiers.set(route, { cls: 'none', wait: null, running: false, next, nextDay: nextDayWords(now.date, next) });
    }
    // Mixed lastTrips and singleTripWaits (unlikely): treat as running with the hourly wait.
    else if (lastTrips.length) {
      const allWaits = [...frequentWaits, ...singleTripWaits];
      const wait = Math.max(1, Math.round(Math.min(...allWaits)));
      tiers.set(route, { cls: classForWait(wait), wait, running: true, next });
    }
    else if (!next) {
      tiers.set(route, { cls: 'none', wait: null, running: false, next, nextDay: '' });
    } else {
      tiers.set(route, { cls: 'none', wait: null, running: false, next, nextDay: nextDayWords(now.date, next) });
    }
  }
  return tiers;
}

/** The day of a next departure, said when it is not today: 'tomorrow at ', a weekday
 * name within the week, or 'in N days at ' beyond it. A holiday can push a route's next
 * trip days out (Christmas Day runs Sunday service), so a bare clock time would claim
 * service resumes sooner than it does (#1176). */
function nextDayWords(date, minutes) {
  const days = Math.floor(minutes / 1440);
  if (days <= 0) return '';
  if (days === 1) return 'tomorrow at ';
  if (days <= 6) {
    const d = addDays(date, days);
    const dow = new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8)))).getUTCDay();
    return `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dow]} at `;
  }
  return `in ${days} days at `;
}

/** How a route's service now is said (DESIGN.md, "Every frequency shown to riders says when"). */
export function nowPhrase(tier) {
  if (!tier) return null;
  if (tier.stopped) return 'Not running now';
  if (tier.running) return `Every ${tier.wait} min now`;
  if (tier.lastTrip !== undefined) return `Last trip ${clock(tier.lastTrip)}`;
  if (tier.next === null || tier.next === undefined) return 'No more trips today';
  return `Not running now, starts ${tier.nextDay ?? ''}${clock(tier.next)}`;
}

/**
 * When the next line that is not running now starts, as nowPhrase says it without its
 * "Not running now, starts" lead: "3:33am", or a day first ("tomorrow at 5:00am", #1176)
 * when the next trip is not today. Null when every line runs or no line has a next trip.
 * It lets an empty Live say when service returns without claiming nothing is running.
 */
export function nextLineStart(tiers) {
  let best = null;
  for (const tier of tiers?.values?.() ?? []) {
    if (tier.running || tier.next === null || tier.next === undefined) continue;
    if (best === null || tier.next < best.next) best = tier;
  }
  if (!best) return null;
  const said = nowPhrase(best);
  return said.replace(/^Not running now, starts /, '');
}

/**
 * The ten-minute hold (DESIGN.md, "Live window", #12): at the edges of the day a line can
 * flip between tiers minute to minute, so a change is drawn only once the new tier has held
 * about ten minutes. The first tiers seen, a change within the same tier (a fresher wait),
 * a line an alert stops altogether, and that line resuming when the alert lifts all apply
 * at once. `apply(tiers, atMin)` takes a
 * monotonic minute count (the caller joins the timetable's date and minutes) and returns
 * the tiers to draw and to say.
 */
export function createTierHold(holdMin = HOLD_MIN) {
  let held = new Map(); // route -> the tier drawn
  let pending = new Map(); // route -> { sig, since } of a change not yet drawn
  const sig = (t) => `${t.running ? 1 : 0}|${t.cls ?? ''}`;
  return {
    apply(tiers, atMin) {
      const out = new Map();
      for (const [route, t] of tiers) {
        const cur = held.get(route);
        // First sighting, an alert stop, the end of an alert stop, and a same-tier refresh
        // all apply at once: a held stopped tier must not keep saying "not running" for
        // ten minutes after service resumes (nothing a rider acts on may be wrong).
        if (!cur || t.stopped || cur.stopped || sig(t) === sig(cur)) {
          held.set(route, t);
          pending.delete(route);
          out.set(route, t);
          continue;
        }
        const p = pending.get(route);
        if (!p || p.sig !== sig(t)) pending.set(route, { sig: sig(t), since: atMin });
        if (atMin - pending.get(route).since >= holdMin) {
          held.set(route, t);
          pending.delete(route);
          out.set(route, t);
        } else out.set(route, cur);
      }
      for (const route of [...held.keys()]) if (!tiers.has(route)) { held.delete(route); pending.delete(route); }
      return out;
    },
    reset() { held = new Map(); pending = new Map(); },
  };
}

// --- The restyle ---------------------------------------------------------------------------------
// Captured originals per layer, so Live off (and every reapply) puts the static map back whole.
let saved = null; // Map layerId -> { paint: {prop: value}, filter }
let groupStates = new Map();
const PAINT = ['line-width', 'line-opacity'];

function capture(layers) {
  saved = new Map();
  groupStates = new Map();
  for (const layer of layers) {
    if (!/^(bus|bus-rim|bus-spine|bus-over|bus-over-rim|bus-over-spine|bus-part-time|bus-part-time-rim|bus-limited|pair-rim|pair-air|pair-air-spine|rail|rail-rim|rail-casing|letter|letter-disc|letter-square|letter-chip)-\d+(\.\d+)?$/.test(layer.id)) continue;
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
  for (const { source, ids } of groupStates.values()) {
    if (!map.getSource(source)) continue;
    for (const id of ids) for (const key of ['liveKnown', 'liveIdle', 'liveClass']) {
      try { map.removeFeatureState({ source, sourceLayer: TILE_LAYER, id }, key); } catch { /* a removed source must not stop Live-off cleanup */ }
    }
  }
  groupStates = new Map();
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
function liveBusWidth(expr, classTests, liveIdle) {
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
    for (const c of TIER_CLASSES) if (classTests[c] !== false && byClass[c] !== undefined) { out.push(classTests[c], byClass[c]); any = true; }
    out.push(liveIdle, hairline, expr);
    return any || liveIdle !== false ? out : null;
  }
  if (op === 'interpolate' && JSON.stringify(expr[2]) === '["zoom"]') {
    const out = expr.slice(0, 3);
    let changed = false;
    for (let i = 3; i + 1 < expr.length; i += 2) {
      const v = liveBusWidth(expr[i + 1], classTests, liveIdle);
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
    for (let i = 2; i < expr.length - 1; i += 2) { const v = liveBusWidth(expr[i], classTests, liveIdle); if (v) { out[i] = v; changed = true; } }
    const fb = liveBusWidth(expr.at(-1), classTests, liveIdle);
    if (fb) { out[out.length - 1] = fb; changed = true; }
    return changed ? out : null;
  }
  if (['+', 'max', '*'].includes(op)) {
    const out = expr.slice();
    let changed = false;
    for (let i = 1; i < expr.length; i++) { const v = liveBusWidth(expr[i], classTests, liveIdle); if (v) { out[i] = v; changed = true; } }
    return changed ? out : null;
  }
  return null;
}
const hasRoute = (route) => ['in', ['concat', ' ', route, ','], ['concat', ' ', ['coalesce', ['get', 'routes'], ''], ',']];
const anyOf = (routes) => routes.length ? ['any', ...routes.map(hasRoute)] : false;

/** The same strongest-running-tier / idle / unknown rule as the route expressions. */
export function liveGroupState(routes, tiers) {
  const known = routes.split(/, */).filter((r) => tiers.has(r)).map((r) => tiers.get(r));
  const running = known.filter((t) => t.running);
  return { liveKnown: known.length > 0, liveIdle: known.length > 0 && !running.length,
    liveClass: TIER_CLASSES.find((c) => running.some((t) => t.cls === c)) ?? '' };
}

function updateRouteStates(map, tiers, groups) {
  const byRoutes = new Map();
  for (const [source, memberships] of Object.entries(groups)) {
    if (!map.getSource(source)) continue;
    for (const [routes, ids] of memberships) {
      if (!byRoutes.has(routes)) byRoutes.set(routes, liveGroupState(routes, tiers));
      const state = byRoutes.get(routes), key = `${source}|${routes}`, previous = groupStates.get(key);
      if (previous && sameValue(previous.state, state)) continue;
      for (const id of ids) map.setFeatureState({ source, sourceLayer: TILE_LAYER, id }, state);
      groupStates.set(key, { source, ids, state });
    }
  }
}

/**
 * Remember the untouched map before Go quiets it, including newly installed sheets.
 * Existing originals survive repeated installs; only a replaced style forgets them.
 */
export function captureLiveNow(map) {
  const layers = map.getStyle?.()?.layers;
  if (!layers) return;
  // Capture originals once (#485), adding any layer that arrived since (a sheet installed
  // after Live first drew). Re-capturing every time meant restoring and rewriting every
  // layer on each minute change: the 9-10 s stall. Below, each layer is set only when its
  // new value differs from what it already carries.
  if (!saved) { capture(layers); }
  else {
    const have = new Map(layers.map((l) => [l.id, l]));
    for (const id of [...saved.keys()]) if (!have.has(id)) saved.delete(id);
    for (const layer of layers) {
      if (saved.has(layer.id)) continue;
      if (!/^(bus|bus-rim|bus-spine|bus-over|bus-over-rim|bus-over-spine|bus-part-time|bus-part-time-rim|bus-limited|pair-rim|pair-air|pair-air-spine|rail|rail-rim|rail-casing|letter|letter-disc|letter-square|letter-chip)-\d+(\.\d+)?$/.test(layer.id)) continue;
      saved.set(layer.id, { type: layer.type, paint: Object.fromEntries(PAINT.map((p) => [p, layer.paint?.[p]])), filter: layer.filter });
    }
  }
  return layers;
}

/** Install fixed bus paint once, then update only changed route states. */
export function applyLiveNow(map, tiers, modes = new Map(), groups = null) {
  const layers = captureLiveNow(map);
  if (!layers || !tiers?.size) return;
  if (groups) updateRouteStates(map, tiers, groups);

  const notRunning = [...tiers].filter(([, t]) => !t.running).map(([r]) => r);
  const notRunningRail = notRunning.filter((r) => modes.get(r) === 'rail');
  const runningByClass = Object.fromEntries(TIER_CLASSES.map((c) => [c, []]));
  for (const [route, t] of tiers) if (t.running) runningByClass[t.cls]?.push(route);
  const known = [...tiers.keys()];
  const classTests = Object.fromEntries(TIER_CLASSES.map((c) => [c, groups ? ['==', ['feature-state', 'liveClass'], c] : anyOf(runningByClass[c])]));
  const liveIdle = groups ? ['boolean', ['feature-state', 'liveIdle'], false] : ['all', anyOf(known), ['!', anyOf(known.filter((r) => tiers.get(r).running))]];
  const liveFrequent = groups ? ['in', ['coalesce', ['feature-state', 'liveClass'], ''], ['literal', TIER_CLASSES.slice(0, 4)]] : anyOf([...runningByClass.c15, ...runningByClass.c10, ...runningByClass.c5, ...runningByClass.c3]);
  const railKey = JSON.stringify(notRunningRail.sort());

  for (const layer of layers) {
    const orig = saved.get(layer.id);
    if (!orig) continue;
    const kind = layer.id.replace(/-\d+(\.\d+)?$/, '');
    if (kind === 'rail' || kind === 'rail-rim' || kind === 'rail-casing') {
      if (orig.railKey === railKey) continue;
      const idle = notRunningRail.length ? ['in', ['get', 'route'], ['literal', notRunningRail]] : false;
      if (kind === 'rail') {
        const w = idleWidth(orig.paint['line-width'], idle, 1);
        setPaintIfChanged(map, layer.id, 'line-width', w ?? orig.paint['line-width'] ?? 1);
        setPaintIfChanged(map, layer.id, 'line-opacity', ['case', idle, 0.35, 1]);
      } else if (kind === 'rail-rim') {
        const w = idleWidth(orig.paint['line-width'], idle, 2.4);
        setPaintIfChanged(map, layer.id, 'line-width', w ?? orig.paint['line-width'] ?? 1);
      } else setPaintIfChanged(map, layer.id, 'line-opacity', ['case', idle, 0, 1]);
      orig.railKey = railKey;
      continue;
    }
    if (kind === 'letter' || kind === 'letter-disc' || kind === 'letter-chip' || kind === 'letter-square') {
      if (orig.railKey === railKey) continue;
      if (orig.filter !== undefined) setFilterIfChanged(map, layer.id, notRunningRail.length ? ['all', orig.filter, ['!', ['in', ['get', 'route'], ['literal', notRunningRail]]]] : orig.filter);
      orig.railKey = railKey;
      continue;
    }
    // Bus streets: width by the strongest tier running on the street, hairline when none runs.
    // Works on the real production shapes too: a zoom curve or an express/airport `case`
    // around the per-class match (sheetStyle continuous), not just a bare match.
    // The state expressions are installed once. A tier change updates the affected ids,
    // without touching paint (including Go's quiet opacity) or invalidating tiles.
    if (groups && orig.stateApplied) continue;
    const expr = liveBusWidth(orig.paint['line-width'], classTests, liveIdle);
    setPaintIfChanged(map, layer.id, 'line-width', expr ?? orig.paint['line-width'] ?? 1);
    let opacity = ['case', liveIdle, 0.35, 1];
    if (kind === 'bus-rim' || kind === 'bus-spine') {
      // The rim and spine belong to frequent streets; under Live they follow the live tier.
      if (groups) {
        // Feature state is paint-only. A zero-opacity line has the same pixels as the
        // former filter; line layers reserve no label space.
        opacity = ['case', ['any', ['!', ['boolean', ['feature-state', 'liveKnown'], false]], liveFrequent], opacity, 0];
      } else setFilterIfChanged(map, layer.id, ['all', orig.filter, ['any', ['!', anyOf(known)], liveFrequent]]);
    }
    setPaintIfChanged(map, layer.id, 'line-opacity', opacity);
    if (groups) orig.stateApplied = true;
  }
}

/** Put the static map back exactly as it was (Live off). */
export function clearLiveNow(map) { restore(map); }

/**
 * The style was replaced (a theme change): the captured originals belong to the old style's
 * layers, so drop them rather than restoring them onto the new layers. The next applyLiveNow
 * captures the new style's own paint.
 */
export function forgetLiveNow() { saved = null; groupStates = new Map(); }

