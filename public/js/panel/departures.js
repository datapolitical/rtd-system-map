// Next departures at a stop or a station (DESIGN.md, "Tap anything and it explains itself"):
// which trips leave next, by route and where they are headed, from RTD's timetable as the build
// publishes it (data/departures/, scripts/lib/departures.mjs). Pure: it takes that data and a
// time, and returns rows and HTML. It knows nothing of the map that shows it, so the zoomable
// map uses it as it is (test/panel-departures.test.mjs).
//
// Times here are scheduled. A prediction from RTD's live feed, when Live is on, takes a
// departure's place through `live` (see upcoming); nothing else changes.

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

/** Which of the build's `count` files holds a stop: the same sum the build files it by. */
export function chunkOf(id, count) {
  let sum = 0;
  for (const ch of String(id)) sum = (sum * 31 + ch.charCodeAt(0)) >>> 0;
  return sum % count;
}

/**
 * The service day and time at `at` (a Date) in the timetable's time zone: `{ date: 'YYYYMMDD',
 * minutes }`, minutes since that day's midnight. Riders' clocks are Denver's, whatever the
 * device is set to.
 */
const zonedFormats = new Map();
export function clockIn(at, timeZone) {
  // Building a DateTimeFormat is the expensive part (about 1 ms, more at 4x CPU)
  // and a card calls this more than once per draw; one formatter per zone is reused (#1216).
  let format = zonedFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    zonedFormats.set(timeZone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
  return { date: `${parts.year}${parts.month}${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute), seconds: Number(parts.second) };
}

/** The date `days` after a 'YYYYMMDD' date. */
export function addDays(date, days) {
  const d = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)) + days));
  return d.toISOString().slice(0, 10).replaceAll('-', '');
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A 'YYYYMMDD' date as a rider reads it: "March 27, 2027". Empty when it is not a date. */
export function dateText(ymd) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(ymd ?? ''));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

/** The last date these stops' timetable services run ('YYYYMMDD'), or null when they name none. */
export function timetableEnd(index, records) {
  let end = null;
  for (const record of records ?? []) {
    for (const [pattern] of record?.d ?? []) {
      const to = index.services?.[index.patterns?.[pattern]?.[3]]?.to;
      if (to && (end === null || to > end)) end = to;
    }
  }
  return end;
}

/**
 * The services that run on a date, from the feed's calendar and its exceptions (a holiday on a
 * Sunday timetable): `index.services` is `{ id: { days: 'MTWTFSS' as 0s and 1s, from, to } }`,
 * `index.exceptions` `[[date, service, 1 added | 2 removed]]`. Null when the date is outside
 * the feed: the timetable says nothing about it.
 */
export function servicesOn(index, date) {
  const all = Object.entries(index.services ?? {});
  if (!all.some(([, s]) => s.from <= date && date <= s.to)) return null;
  const weekday = (new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)))).getUTCDay() + 6) % 7; // Monday is 0
  const on = new Set(all.filter(([, s]) => s.from <= date && date <= s.to && s.days[weekday] === '1').map(([id]) => id));
  for (const [day, service, type] of index.exceptions ?? []) {
    if (day !== date) continue;
    if (type === 1) on.add(service);
    else on.delete(service);
  }
  return on;
}

/** A time of day as riders say it, from minutes since midnight: 1301 -> "9:41pm", 1455 (after midnight) -> "12:15am". */
export function clock(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`;
}

// A prediction belongs to the departure of its trip scheduled within this many minutes of it:
// the same trip runs every weekday, and only the one near now is the one RTD is predicting.
const LIVE_NEAR = 90;

// RTD's service day starts at 3 a.m. Denver time (live/src/trip.mjs, serviceDate): before
// then, the night in progress is yesterday's service, and today's trips past 24:00 run the
// night after, not tonight.
const SERVICE_DAY_START = 3 * 60;

/**
 * The next departures from one stop's record, or a station's several (its platforms').
 *
 * `records` are the stops' entries from the build's files: `{ d: [[pattern, [first, gap, gap…]]] }`,
 * each pattern an index into `index.patterns` (`[route, name, headsign, service]`: the map's
 * route, the name on the bus, where it is headed, the service it runs on), its times in minutes
 * since the service day's midnight, each after the first as the gap from the one before.
 * `now` is `{ date, minutes }` (clockIn). A service day runs past midnight, so last night's
 * late trips are still to come in the small hours.
 *
 * `live`, when RTD's predictions are fresh (live.js, liveFor), is `{ trips, id, at, skipped, nowS }`:
 * `trips[r]` the trips of record r's departures, in step with its times; `id(n)` a trip's id;
 * `at[r]` a Map of trip id -> the predicted time at that stop (seconds since 1970); `skipped[r]`
 * the trips RTD says will not call there. A predicted departure takes its scheduled one's place
 * at its predicted time and is marked `live`; a skipped one is left out; the rest stay scheduled.
 *
 * Returns `{ rows, known, ends, live, next, through }`: `ends` says trips only end at these stops; `live` that
 * at least one time shown is a prediction; `next` the first scheduled departure past the hours
 * shown (null when none is left today), for a card with no rows to say when service returns;
 * `through` the date the timetable runs to when it has ended ('YYYYMMDD', rows empty), so the
 * card says the schedule may be out of date instead of reading as a quiet hour;
 * `rows` are `[{ route, name, headsign, times: [{ minutes,
 * scheduled, trip, clock, in, live }] }]` (`scheduled` the timetable minutes the time replaces,
 * `trip` its trip when predictions were matched, for a vehicle's lateness, #13), one per route
 * and destination, soonest first, each with its next `each` departures within `within` minutes;
 * `known` is false when the date is outside the timetable.
 * `first(route)` puts some routes ahead (a station's trains before its buses).
 * `only(route)` restricts a picked line's card without changing trip matching or service dates.
 */
export function upcoming(records, index, now, { each = 2, within = 180, first = () => false, only = () => true, live = null } = {}) {
  const today = servicesOn(index, now.date);
  const yesterday = servicesOn(index, addDays(now.date, -1));
  // Where now is within its minute, so a prediction's minutes are counted from the second, not the minute's start.
  const here = now.minutes + (now.seconds ?? 0) / 60;
  // Every stop given is one where trips only end: nothing boards there on any day.
  const ends = records.length > 0 && records.every((r) => r?.end);
  // The service day in progress: before 3 a.m. it is yesterday's, so its late trips are still to come.
  const serviceDate = now.minutes < SERVICE_DAY_START ? addDays(now.date, -1) : now.date;
  const through = timetableEnd(index, records);
  if (through && serviceDate > through) return { rows: [], known: false, ends, live: false, next: null, through };
  if (!today && !yesterday) return { rows: [], known: false, ends, live: false, next: null };
  const rows = new Map();
  // The first departure past the hours shown, so an empty card can still say when service returns.
  let next = null;
  records.forEach((record, r) => {
    (record?.d ?? []).forEach(([pattern, gaps], j) => {
      const [route, name, headsign, service] = index.patterns[pattern] ?? [];
      if (route === undefined || !only(route)) return;
      const trips = live?.trips?.[r]?.[j]?.[0] === pattern ? live.trips[r][j][1] : null;
      // Today's trips at their own time; yesterday's that run past midnight, a day earlier.
      for (const [runs, shift] of [[today?.has(service), 0], [yesterday?.has(service), -1440]]) {
        if (!runs) continue;
        let t = 0;
        for (let i = 0; i < gaps.length; i++) {
          t += gaps[i];
          const scheduled = t + shift;
          if (scheduled >= now.minutes && (next === null || scheduled < next)) next = scheduled;
          // Far enough ahead that no prediction could bring it into the hours shown.
          if (scheduled > now.minutes + within + LIVE_NEAR) break;
          if (scheduled < now.minutes - LIVE_NEAR) continue;
          let at = scheduled;
          let predicted = false;
          if (trips) {
            const trip = live.id(trips[i]);
            if (live.skipped[r]?.has(trip)) continue;
            const time = live.at[r]?.get(trip);
            const minutes = time === undefined ? null : here + (time - live.nowS) / 60;
            if (minutes !== null && Math.abs(minutes - scheduled) <= LIVE_NEAR) { at = minutes; predicted = true; }
          }
          // A predicted bus due this minute is still to come; one a minute gone has left.
          if (at < (predicted ? here - 0.5 : now.minutes) || at > now.minutes + within) continue;
          const key = `${name}|${headsign}`;
          const row = rows.get(key) ?? rows.set(key, { route, name, headsign, times: [] }).get(key);
          row.times.push({ at, live: predicted, scheduled, trip: trips ? String(live.id(trips[i])) : null });
        }
      }
    });
  });
  const list = [...rows.values()].map((row) => {
    const seen = new Set();
    const times = row.times.sort((a, b) => a.at - b.at).filter((t) => { const k = `${Math.floor(t.at)}|${t.live}`; return seen.has(k) ? false : seen.add(k); }).slice(0, each);
    // The gap between the next two scheduled trips, when both are scheduled: how often this
    // row runs right now, stated rather than left for the rider to subtract (#333). A live
    // pair's gap is a prediction's, not the timetable's, so it says nothing.
    const gap = times.length > 1 && !times[0].live && !times[1].live ? Math.round(times[1].at - times[0].at) : null;
    return { ...row, every: gap > 0 && gap <= 240 ? gap : null, times: times.map((t) => ({ minutes: t.at, scheduled: t.scheduled, trip: t.trip ?? null, clock: clock(Math.floor(t.at)), in: Math.max(0, Math.round(t.at - here)), live: t.live })) };
  });
  list.sort((a, b) => Number(first(b.route)) - Number(first(a.route)) || a.times[0].minutes - b.times[0].minutes || String(a.name).localeCompare(String(b.name), 'en', { numeric: true }));
  return { rows: list, known: true, ends, live: list.some((row) => row.times.some((t) => t.live)), next };
}

/** A time as a row shows it: a prediction as minutes from now ("4 min", "Now"), a scheduled time as the clock ("9:41pm"). */
export const timeText = (t) => (!t.live ? t.clock : t.in < 1 ? 'Now' : t.in < 60 ? `${t.in} min` : t.clock);

/**
 * The last trip still to come from these stops today (#333, C3): "What time is the last trip
 * tonight from here?" The next-departures rows stop three hours out, so this reads the whole
 * service day instead: today's trips, and last night's that run past midnight, the latest one.
 * `records`, `index` and `now` are `upcoming`'s. Returns `{ known, none, minutes, clock,
 * afterMidnight, route, name, headsign }`: `known` false when the date is outside the
 * timetable, `none` true when nothing is left today.
 */
export function lastTripTonight(records, index, now) {
  // The service day in progress: before 3 a.m. it is yesterday's, so its late trips are the
  // ones still to come and today's past-midnight trips are not tonight's.
  const serviceDate = now.minutes < SERVICE_DAY_START ? addDays(now.date, -1) : now.date;
  const runs = servicesOn(index, serviceDate);
  if (!runs) return { known: false, none: true };
  const shift = serviceDate === now.date ? 0 : -1440;
  let best = null;
  for (const record of records ?? []) {
    for (const [pattern, gaps] of record?.d ?? []) {
      const [route, name, headsign, service] = index.patterns[pattern] ?? [];
      if (route === undefined || !runs.has(service)) continue;
      let t = 0;
      for (const gap of gaps) {
        t += gap;
        const minutes = t + shift;
        if (minutes < now.minutes) continue;
        if (!best || minutes > best.minutes) best = { minutes, route, name, headsign, afterMidnight: t >= 1440 };
      }
    }
  }
  if (!best) return { known: true, none: true };
  return { known: true, none: false, ...best, clock: clock(best.minutes) };
}

/** The last trip as a card line, or '' when the timetable does not cover today. */
export function lastTripHtml(last) {
  if (!last || !last.known) return '';
  if (last.none) return '<p class="last-trip">Last trip tonight: none left today.</p>';
  return `<p class="last-trip">Last trip tonight: <b>${esc(last.name)}</b> to ${esc(last.headsign)}, ${esc(last.clock)}${last.afterMidnight ? ' (after midnight)' : ''}</p>`;
}

/** The last trip as a screen reader hears it. */
export function lastTripSaid(last) {
  if (!last || !last.known) return '';
  if (last.none) return 'Last trip tonight: no trips left today';
  return `Last trip tonight: route ${last.name} to ${last.headsign} at ${last.clock}${last.afterMidnight ? ', after midnight' : ''}`;
}

/** Whether a stop can be boarded from a wheelchair, as RTD's stops file says: 1 yes, 2 no, anything else not said. */
export const accessible = (record) => (record?.a === 1 ? 'Wheelchair accessible' : record?.a === 2 ? 'Not wheelchair accessible' : '');

/**
 * The departures as HTML for a card. `chip(row)` draws a route's chip as the page does. With
 * no rows it says why, in plain words: nothing more in the hours ahead, or a date the timetable
 * doesn't cover.
 */
export function departuresHtml({ rows, known, ends = false, next = null, through = null }, { chip = (row) => `<b>${esc(row.name)}</b>`, within = 180, most = 6, eachRoute = false } = {}) {
  if (through) return `<p class="none out-of-date">The schedule may be out of date: this map’s timetable runs through ${esc(dateText(through))}. Check RTD’s site for current times.</p>`;
  if (ends && !rows.length) return '<p class="none">Trips end here. Nothing boards at this stop.</p>';
  if (!known) return '<p class="none">RTD’s timetable here doesn’t cover today. See RTD’s site for times.</p>';
  if (!rows.length) return `<p class="none">No departures in the next ${Math.round(within / 60)} hours${next === null || next === undefined ? '' : `. Next trip ${esc(clock(next))}`}</p>`;
  // The soonest few; a busy stop's card stays a card, and says how many more there are.
  // With `eachRoute` (the collapsed station card) the soonest row of every route comes
  // first, in route order, then the rest soonest: a line whose next trip is a few minutes
  // behind three others is still named, instead of hiding behind "All departures" (#333).
  const shown = (() => {
    if (!eachRoute || !Number.isFinite(most)) return rows.slice(0, most);
    const first = new Map();
    for (const row of rows) if (!first.has(row.name)) first.set(row.name, row);
    const heads = [...first.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true }));
    return [...heads, ...rows.filter((row) => !heads.includes(row))].slice(0, most);
  })();
  const more = rows.length - shown.length;
  return `<ul class="next">${shown.map((row) => `<li>${chip(row)}<span class="to"><span class="sr">to </span>${esc(row.headsign)}${row.every ? `<span class="every">every ${row.every} min</span>` : ''}</span><span class="at">${row.times.map((t) => (t.live ? `<time class="live">${esc(timeText(t))}<span class="sr">, live</span></time>` : `<time>${esc(t.clock)}</time>`)).join('<i aria-hidden="true">,</i> ')}</span></li>`).join('')}</ul>`
    + (more > 0 ? `<p class="more">and ${more} more ${more === 1 ? 'route' : 'routes'} in the next ${Math.round(within / 60)} hours</p>` : '');
}

/** What a screen reader hears: "Route 15 to Union Station, 9:41pm and 9:56pm". At most `most` rows, then how many more. */
export function departuresSaid({ rows, known, ends = false, next = null, through = null }, { routeName = (row) => `Route ${row.name}`, most = 3, within = 180 } = {}) {
  if (through) return `The schedule may be out of date: this map’s timetable runs through ${dateText(through)}. Check RTD’s site for current times`;
  if (ends && !rows.length) return 'Trips end here. Nothing boards at this stop';
  if (!known) return 'No timetable for today';
  if (!rows.length) return `No departures in the next ${Math.round(within / 60)} hours${next === null || next === undefined ? '' : `, next trip at ${clock(next)}`}`;
  const time = (t) => (t.live ? `${t.in < 1 ? 'now' : t.in < 60 ? `in ${t.in} ${t.in === 1 ? 'minute' : 'minutes'}` : t.clock}, live` : t.clock);
  const said = rows.slice(0, most).map((row) => `${routeName(row)} to ${row.headsign}, ${row.times.map(time).join(' and ')}`);
  const any = rows.some((row) => row.times.some((t) => t.live));
  return `${any ? 'Departures, live where said' : 'Scheduled departures'}: ${said.join('. ')}${rows.length > most ? `. And ${rows.length - most} more` : ''}`;
}

/**
 * Where the departures come from: the build's files under `base` (a URL ending in "/"), read
 * when first asked for and kept. `get(url)` fetches JSON. `stops({ stops, station })` resolves
 * to `{ index, records }` for some stop ids, or a rail station's platforms by the station's id.
 */
export function departureSource(base, get = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))) {
  let index = null;
  const files = new Map();
  const once = (map, key, make) => {
    if (!map.has(key)) map.set(key, make().catch((err) => { map.delete(key); throw err; }));
    return map.get(key);
  };
  const state = new Map();
  return {
    async stops({ stops = [], station = null } = {}) {
      index = await once(state, 'index', () => get(new URL('index.json', base)));
      const ids = [...new Set([...stops, ...(station === null ? [] : index.stations?.[station] ?? [])].map(String))];
      const records = await Promise.all(ids.map(async (id) => (await once(files, chunkOf(id, index.files), () => get(new URL(`${chunkOf(id, index.files)}.json`, base))))[id] ?? null));
      // `ids` are in step with `records`: the stops that have a record.
      return { index, records: records.filter(Boolean), ids: ids.filter((_, i) => records[i]), asked: ids.length };
    },
    /** Each of those stops' trips, in step with its departures (the build's trips files), for live predictions. */
    async trips(ids) {
      index = await once(state, 'index', () => get(new URL('index.json', base)));
      return Promise.all(ids.map(async (id) => (await once(files, `trips-${chunkOf(id, index.files)}`, () => get(new URL(`trips-${chunkOf(id, index.files)}.json`, base))))[id] ?? []));
    },
  };
}
