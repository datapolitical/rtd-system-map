// What a rider reads off the map's cards, transcribed (step 3 of #333).
//
// Pure functions over the rows and lines the browser harness scrapes from
// the visible card: a departure clock ("10:25am"), a route card's
// frequency words ("Every 15 min now"), a station's departure headsigns.
// Nothing here knows the network: route names come from the card, tiers
// come from answer-key.mjs's thresholds, and anything the card does not
// say in those words is left raw (tier null / clock null) for the grader
// to judge, never guessed into a nicer answer.
import { tierOfHeadway } from './answer-key.mjs';

const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const alnum = (v) => norm(v).replace(/[^a-z0-9]/g, '');

/** A card clock as riders read it ("9:41pm", "12:15am") to "HH:MM" 24-hour. Live-relative times ("4 min", "Now") are not clocks: null. */
export function clockToHHMM(text) {
  const m = /^(\d{1,2}):(\d{2})(am|pm)$/i.exec(String(text ?? '').trim());
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (/pm/i.test(m[3])) h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** The first clock time in a card row's times for one route (chip text as the card shows it, e.g. "51" or "A"), else null. Rows also carry `firstClock` when the harness scraped only clock strings. */
export function nextDepartureFor(rows, routeName) {
  const want = alnum(routeName);
  const row = (rows ?? []).find((r) => alnum(r.chip) === want) ?? null;
  if (!row) return null;
  for (const t of row.times ?? []) {
    const clock = clockToHHMM(t);
    if (clock) return clock;
  }
  return null;
}

/**
 * A frequency phrase as the card says it ("Every 15 min", "Every 15 min
 * now", "Not running now, starts 5:12am") to a tier word. Returns
 * `{ tier, minutes, raw }`: tier is null when the words carry no headway
 * the answer key thresholds can take ("Rush hours only"), so the grader
 * sees the rider's raw words rather than an invented tier.
 */
export function tierFromPhrase(text) {
  const raw = String(text ?? '').trim();
  const minutesMatch = /every\s+(\d+)\s+min/i.exec(raw);
  if (minutesMatch) {
    const minutes = Number(minutesMatch[1]);
    return { tier: tierOfHeadway(minutes), minutes, raw };
  }
  if (/not running|no more trips|no weekday service|no service/i.test(raw)) return { tier: 'none', minutes: null, raw };
  return { tier: null, minutes: null, raw };
}

/**
 * A route card's line ("Union Station – Denver Airport·Every 15 min") to
 * its ends and its frequency words. The card joins the two with "·".
 */
export function routeCardLine(text) {
  const raw = String(text ?? '').trim();
  const cut = raw.indexOf('·');
  if (cut < 0) return { ends: [], freq: null, raw };
  const endsPart = raw.slice(0, cut).trim();
  return {
    ends: endsPart ? endsPart.split(/\s+[–—-]\s+/).map((s) => s.trim()).filter(Boolean) : [],
    freq: raw.slice(cut + 1).trim() || null,
    raw,
  };
}

/** A station card's rider answer: rail lines from its route chips, ends from its departure headsigns (deduped, card order). */
export function stationAnswer(rows, chips) {
  const lines = [...new Set((chips ?? []).filter((c) => c.mode === 'rail').map((c) => c.route).filter(Boolean))];
  const ends = [...new Set((rows ?? []).map((r) => String(r.headsign ?? '').trim()).filter(Boolean))];
  return { lines, ends };
}

/**
 * A share-link hash (`#zoom/lat/lon`, optionally `?mode=live|go` after the
 * view) to the view it names, else null. This is the page's published link
 * format, parsed here independently of the page's own reader so the
 * round-trip grades what a recipient's address bar actually says.
 */
export function parseShareHash(hash) {
  const m = /^#(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)(?:\/[^?]*)?(?:\?mode=(live|go))?$/.exec(String(hash ?? '').trim());
  if (!m) return null;
  const zoom = Number(m[1]);
  const lat = Number(m[2]);
  const lon = Number(m[3]);
  if (!(zoom >= 0 && zoom <= 24) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return null;
  return { zoom, centre: [lon, lat], mode: m[4] ?? 'network' };
}

/**
 * The Sunday headway minutes from a route panel's rows ("Sunday, 9am to
 * 3pm" → "Every 30 min"). Saturday and the weekday headline are never
 * taken for Sunday. "No service" / "A few trips" carry no minutes a
 * grader can take as a number, so minutes is null and the raw words are
 * kept for the trace.
 */
export function sundayHeadwayFromRows(rows) {
  const row = (rows ?? []).find((r) => /^sunday\b/i.test(String(r.label ?? '').trim()));
  if (!row) return { minutes: null, raw: '' };
  const raw = String(row.value ?? '').trim();
  const m = /every\s+(\d+)\s+min/i.exec(raw);
  return { minutes: m ? Number(m[1]) : null, raw };
}

/**
 * A clock as a week panel's label writes it ("9am", "3pm", "10pm") to minutes
 * since midnight, or null. `inheritMeridiem` supplies am/pm when the first
 * clock of a span leaves it off ("6 to 9am" means 6am).
 */
function labelClock(text, inheritMeridiem = null) {
  const m = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/i.exec(String(text ?? '').trim());
  if (!m) return null;
  const meridiem = (m[3] ?? inheritMeridiem ?? '').toLowerCase();
  if (!meridiem) return null;
  const hour = Number(m[1]) % 12 + (meridiem === 'pm' ? 12 : 0);
  return hour * 60 + Number(m[2] ?? 0);
}

/** A span as panel labels write it ("6 to 9am", "9am to 3pm", "7 to 10pm") to `{ from, to }` minutes, or null. A window through midnight ends past 1440. */
export function spanMinutes(text) {
  const m = /^(.+?)\s+to\s+(.+)$/i.exec(String(text ?? '').trim());
  if (!m) return null;
  const to = labelClock(m[2]);
  if (to == null) return null;
  const from = labelClock(m[1], /(am|pm)/i.exec(m[2])?.[1] ?? null);
  if (from == null) return null;
  return { from, to: to <= from ? to + 1440 : to };
}

/** A week-panel row's label ("Weekdays, 7 to 10pm", "Sunday, 9am to 3pm") to `{ day, from, to }`, or null. `day` is weekday, saturday or sunday; hours are null when the label names none. */
export function panelRowWindow(label) {
  const m = /^(weekdays?|saturdays?|sundays?)\b(?:,\s*(.*))?$/i.exec(String(label ?? '').trim());
  if (!m) return null;
  const day = m[1].toLowerCase().replace(/s$/, '');
  const span = m[2] ? spanMinutes(m[2]) : null;
  return { day, from: span?.from ?? null, to: span?.to ?? null };
}

/** A route panel's headline ("Every 30 min weekdays, 9am to 3pm") as a row like the panel's own ("Weekdays, 9am to 3pm" → "Every 30 min"), or null when it names no weekday hours. */
export function headlineAsRow(headline) {
  const m = /^(.*?)\s+weekdays?,\s*(.+)$/i.exec(String(headline ?? '').trim());
  if (!m) return null;
  return { label: `Weekdays, ${m[2]}`, value: m[1].trim() };
}

/**
 * The headway a route panel states at a time of day (minutes since midnight):
 * the row whose day and hours cover it ("Weekdays, 7 to 10pm" covers 9 pm), with
 * its minutes. `covered` is false when no row covers the time (the driver then
 * says unanswered, never a silent no); minutes is null when the row's words carry
 * no number ("No service", "A few trips"), with `noService` set for the former.
 */
export function panelHeadwayAt(rows, minutesOfDay, { day = 'weekday' } = {}) {
  for (const row of rows ?? []) {
    const w = panelRowWindow(row.label);
    if (!w || w.day !== day || w.from == null) continue;
    const t = minutesOfDay < w.from ? minutesOfDay + 1440 : minutesOfDay;
    if (t < w.from || t >= w.to) continue;
    const raw = String(row.value ?? '').trim();
    const m = /every\s+(\d+)\s+min/i.exec(raw);
    return { minutes: m ? Number(m[1]) : null, raw, label: String(row.label), covered: true, noService: /no service|no trips|no weekday service/i.test(raw) };
  }
  return { minutes: null, raw: '', label: null, covered: false, noService: false };
}

/** Bus route names from a station card's chips (mode 'bus' only), deduped in card order. Rail chips never count as buses. */
export function busRoutesFromCard(chips) {
  return [...new Set((chips ?? []).filter((c) => c.mode === 'bus').map((c) => String(c.route ?? '').trim()).filter(Boolean))];
}

/** The parking-spaces figure in a search result's words ("1,234 parking spaces"), else null when the result states none. */
export function spacesFromSearchText(text) {
  const m = /([\d,]+)\s+parking spaces/i.exec(String(text ?? ''));
  return m ? Number(m[1].replaceAll(',', '')) : null;
}

/**
 * The index of the route result for `code` in a search list, else -1.
 * A route row's label starts with "Route <code>, ..." (bus) or
 * "<code> Line, ..." (rail); a stop, station or place with the same
 * number is never taken for the route. When RTD prints a variant code the
 * map draws under its family name (searching "FF1" finds route FF), the
 * one route row returned is that route.
 */
export function routeOptionIndex(options, code) {
  const want = norm(code);
  const rows = (options ?? []).map((o, i) => ({ o, i }))
    .filter(({ o }) => /^route\s+[^,]+,\s/i.test(o.label ?? '') || /^[^,]+ line,\s/i.test(o.label ?? ''));
  const codeOf = (label) => {
    const m = /^route\s+([^,]+),/i.exec(label ?? '') ?? /^([^,]+) line,/i.exec(label ?? '');
    return m ? norm(m[1]) : null;
  };
  const exact = rows.find(({ o }) => codeOf(o.label) === want);
  if (exact) return exact.i;
  // A variant code ("FF1") or a route the map names differently: one route row is it.
  return rows.length === 1 ? rows[0].i : -1;
}

/**
 * The routes whose Sunday midday row is `maxMinutes` or better, from
 * per-route readings `[{ route, minutes }]` the driver read off each route
 * card. A missing row, "No service" or "A few trips" carries no minutes and
 * is never listed; a route read twice is listed once. Sorted so the report
 * reads in route order (the grader compares sets, not order).
 */
export function sundayFrequentRoutes(readings, maxMinutes = 30) {
  const best = new Map(); // route (lower case) -> { route, minutes }
  for (const r of readings ?? []) {
    const route = String(r?.route ?? '').trim();
    if (!route) continue;
    const key = route.toLowerCase();
    const cur = best.get(key);
    // One name can be several GTFS routes (a family): the best Sunday figure is the route's.
    if (!cur || (r.minutes != null && (cur.minutes == null || r.minutes < cur.minutes))) best.set(key, { route: cur?.route ?? route, minutes: r.minutes });
  }
  return [...best.values()].filter((r) => r.minutes != null && r.minutes <= maxMinutes)
    .map((r) => r.route)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** The rail-path answer from a station card's rows: the line whose departure heads to the destination, else null. */
export function railPathFromRows(rows, destinationName) {
  const dest = norm(destinationName);
  if (!dest) return null;
  const row = (rows ?? []).find((r) => norm(r.headsign) === dest || norm(r.headsign).includes(dest) || dest.includes(norm(r.headsign)));
  return row ? { line: String(row.chip ?? '').trim() } : null;
}

/**
 * The last trip tonight from a stop card's line ("Last trip tonight: 9 to
 * Downtown, 12:10am (after midnight)" or "Last trip tonight: none left
 * today.") to `{ clock, afterMidnight, none, raw }`. A card that states no
 * last trip is `{ clock: null, ... }`, never a guessed time.
 */
export function lastTripFromCard(text) {
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim();
  const line = /last trip tonight[:\u2014-]?\s*(.*)$/i.exec(raw)?.[1]?.trim() ?? '';
  if (!line) return { clock: null, afterMidnight: false, none: false, raw: '' };
  if (/none left|no trips left|no service/i.test(line)) return { clock: null, afterMidnight: false, none: true, raw: line };
  const m = /(\d{1,2}:\d{2}\s*(?:am|pm))/i.exec(line);
  return { clock: m ? clockToHHMM(m[1]) : null, afterMidnight: /after midnight/i.test(line), none: false, raw: line };
}

/**
 * A route card's weekday midday frequency from its headline ("Every 15 min
 * weekdays, 9am to 3pm") to `{ minutes, raw }`. The headline is the midday
 * figure the panel states first (#333, R2); "Rush hours only", "A few trips
 * a day" and "No weekday service" carry no headway, so minutes is null and
 * the words are kept for the trace, never guessed into a number.
 */
export function middayHeadwayFromHeadline(text) {
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim();
  const m = /every\s+(\d+)\s+min/i.exec(raw);
  return { minutes: m ? Number(m[1]) : null, raw };
}

/**
 * The routes at or under `maxMinutes` from per-route readings
 * `[{ route, minutes }]`, deduped by name (a family's several GTFS routes
 * share one chip, so the best figure is the family's), sorted for reading.
 * A route with no stated figure is never counted as frequent.
 */
export function frequentRoutes(readings, maxMinutes = 15) {
  const best = new Map();
  for (const r of readings ?? []) {
    const route = String(r?.route ?? '').trim();
    if (!route) continue;
    const key = route.toLowerCase();
    const cur = best.get(key);
    if (!cur || (r.minutes != null && (cur.minutes == null || r.minutes < cur.minutes))) best.set(key, { route: cur?.route ?? route, minutes: r.minutes });
  }
  return [...best.values()].filter((r) => r.minutes != null && r.minutes <= maxMinutes)
    .map((r) => r.route)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
