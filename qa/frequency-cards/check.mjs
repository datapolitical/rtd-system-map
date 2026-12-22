// Independent check of the frequency each route card states against RTD's GTFS
// (issue #1210). Reads the GTFS feed directly with its own CSV reader and its own
// headway measure; it never imports the build's code or its frequency tables.
//
//   unzip -q google_transit.zip -d gtfs
//   node qa/frequency-cards/check.mjs gtfs [public/data]
//
// Optional: a second GTFS folder for the extra feed the HOP comes from, which is
// not in RTD's feed:
//   node qa/frequency-cards/check.mjs gtfs public/data gtfs-hop
//
// Prints a summary, the flagged rows, and a markdown table of every route and
// period (card / GTFS, in minutes). A figure is flagged when it differs by more
// than 2 minutes, when the card gives a headway GTFS does not, or when the card
// leaves a period out that GTFS serves.

import { readFileSync } from 'node:fs';

const gtfsDir = process.argv[2] ?? 'gtfs';
const dataDir = process.argv[3] ?? 'public/data';
const hopDir = process.argv[4] ?? null;

// --- Its own GTFS reader ---------------------------------------------------

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift() ?? [];
  return rows.map((r) => Object.fromEntries(header.map((h, k) => [h, r[k] ?? ''])));
}

const readFeed = (dir) => {
  const text = (name) => readFileSync(`${dir}/${name}.txt`, 'utf8');
  const feed = {};
  for (const name of ['routes', 'trips', 'stop_times', 'calendar', 'calendar_dates']) feed[name] = parseCsv(text(name));
  return feed;
};

const hms = (t) => {
  const [h, m, s] = String(t).split(':').map(Number);
  return h * 3600 + m * 60 + (s || 0);
};
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const ymd = (iso) => iso.replaceAll('-', '');

function serviceIdsOn(feed, iso) {
  const date = ymd(iso);
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  const ids = new Set(feed.calendar.filter((c) => c.start_date <= date && date <= c.end_date && c[DAYS[dow]] === '1').map((c) => c.service_id));
  for (const e of feed.calendar_dates) {
    if (e.date !== date) continue;
    if (e.exception_type === '1') ids.add(e.service_id);
    if (e.exception_type === '2') ids.delete(e.service_id);
  }
  return ids;
}

// --- Its own headway measure ----------------------------------------------

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const percentile = (sorted, p) => {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};

// The figure riders wait by (DESIGN.md, "Frequency and schedules"): the median
// gap, or the average where departures bunch (the average is over 1.5x the
// median) or the gaps are unevenly spaced (the middle half spans more than a
// quarter of the median). Written here from the definition, not the build's code.
function headway(times, [from, to]) {
  const inside = times.filter((t) => t >= from && t < to).sort((a, b) => a - b);
  if (inside.length < 2) return { n: inside.length, headway: null, median: null, mean: null };
  const g = inside.slice(1).map((t, i) => t - inside[i]);
  const typical = median(g);
  const average = (inside.at(-1) - inside[0]) / g.length;
  const sorted = [...g].sort((a, b) => a - b);
  const spread = g.length >= 4 ? percentile(sorted, 0.75) - percentile(sorted, 0.25) : 0;
  const uneven = typical > 0 && spread > typical * 0.25;
  return { n: inside.length, headway: Math.round((average > 1.5 * typical || uneven ? average : typical) / 60), median: typical / 60, mean: average / 60 };
}

// route name -> { period -> { headway, oneWay, dirs: [{ dir, n, median, mean }] } }
function measure(feed, iso, windows, names, prefixDir = false) {
  const services = serviceIdsOn(feed, iso);
  const routeNames = new Map();
  for (const r of feed.routes) {
    const codes = [r.route_short_name, r.route_id].filter(Boolean);
    const name = codes.map((c) => names.get(c)).find(Boolean);
    if (name) routeNames.set(r.route_id, name);
  }
  const trips = new Map(feed.trips.filter((t) => routeNames.has(t.route_id)).map((t) => [t.trip_id, t]));
  const byKey = new Map();
  for (const row of feed.stop_times) {
    const trip = trips.get(row.trip_id);
    if (!trip || !services.has(trip.service_id)) continue;
    if (row.pickup_type === '1' || !row.departure_time) continue;
    const dir = prefixDir ? `${trip.route_id}-${trip.direction_id ?? ''}` : (trip.direction_id ?? '');
    const key = `${routeNames.get(trip.route_id)}|${dir}`;
    const byStop = byKey.get(key) ?? byKey.set(key, new Map()).get(key);
    (byStop.get(row.stop_id) ?? byStop.set(row.stop_id, []).get(row.stop_id)).push(hms(row.departure_time));
  }
  const out = new Map();
  for (const [key, byStop] of byKey) {
    const [route, dir] = [key.slice(0, key.lastIndexOf('|')), key.slice(key.lastIndexOf('|') + 1)];
    const periods = out.get(route) ?? out.set(route, {}).get(route);
    for (const [period, window] of Object.entries(windows)) {
      const perStop = [...byStop.values()].map((times) => headway(times, window));
      // Ties go to the least frequent stop: the figure is a promise a rider at any
      // busiest stop should get at least as often (as the worse direction sets a day).
      const busiest = perStop.reduce((a, b) => (b.n > a.n || (b.n === a.n && (b.headway ?? -1) > (a.headway ?? -1)) ? b : a));
      const p = periods[period] ??= { dirs: [] };
      p.dirs.push({ dir, ...busiest });
    }
  }
  for (const periods of out.values()) {
    for (const p of Object.values(periods)) {
      const running = p.dirs.filter((d) => d.headway != null);
      p.headway = running.length ? Math.max(...running.map((d) => d.headway)) : null;
      p.oneWay = running.length > 0 && running.length < p.dirs.length;
    }
  }
  return out;
}

// --- The card's own data ---------------------------------------------------

const directory = JSON.parse(readFileSync(`${dataDir}/directory.json`, 'utf8'));
const meta = JSON.parse(readFileSync(`${dataDir}/meta.json`, 'utf8'));
const midday = meta.window ? [meta.window.from, meta.window.to] : ['09:00', '15:00'];
const w = directory.windows ?? {};
const windows = {
  midday: midday.map(hms),
  am: (w.am ?? ['06:00', '09:00']).map(hms),
  pm: (w.pm ?? ['15:00', '18:00']).map(hms),
  eve: (w.eve ?? ['19:00', '22:00']).map(hms),
  saturday: midday.map(hms),
  sunday: midday.map(hms),
};
const PERIODS = ['midday', 'am', 'pm', 'eve', 'saturday', 'sunday'];
const CARD_KEY = { midday: 'wk', am: 'wk_am', pm: 'wk_pm', eve: 'wk_eve', saturday: 'sa', sunday: 'su' };
const TRIPS_KEY = { midday: 'wk_trips', am: 'wk_am_trips', pm: 'wk_pm_trips', eve: 'wk_eve_trips', saturday: 'sa_trips', sunday: 'su_trips' };
const DAY_LABEL = { midday: 'weekday midday', am: 'weekday 6-9am', pm: 'weekday 3-6pm', eve: 'weekday 7-10pm', saturday: 'Saturday', sunday: 'Sunday' };

// The coming week, from today: the first date of each kind with no holiday exception.
const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const week = Array.from({ length: 7 }, (_, k) => iso(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + k))));
const exceptions = new Set(readFeed(gtfsDir).calendar_dates.map((e) => e.date));
const kindOf = (d) => {
  const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
  return dow === 6 ? 'saturday' : dow === 0 ? 'sunday' : 'weekday';
};
const dayDate = {};
for (const kind of ['weekday', 'saturday', 'sunday']) {
  const days = week.filter((d) => kindOf(d) === kind);
  dayDate[kind] = days.find((d) => !exceptions.has(ymd(d))) ?? days[0];
}
const skipped = week.filter((d) => exceptions.has(ymd(d)));

// --- Compare ---------------------------------------------------------------

const rtd = readFeed(gtfsDir);
const names = new Map(directory.routes.flatMap((r) => [r.route, ...(r.aliases ?? [])].map((code) => [code, r.route])));
const measured = {
  weekday: measure(rtd, dayDate.weekday, windows, names),
  saturday: measure(rtd, dayDate.saturday, windows, names),
  sunday: measure(rtd, dayDate.sunday, windows, names),
};
if (hopDir) {
  const hop = readFeed(hopDir);
  const hopNames = new Map(hop.routes.map((r) => [r.route_short_name, 'HOP']));
  const hopMeasured = {
    weekday: measure(hop, dayDate.weekday, windows, hopNames, true),
    saturday: measure(hop, dayDate.saturday, windows, hopNames, true),
    sunday: measure(hop, dayDate.sunday, windows, hopNames, true),
  };
  for (const [kind, m] of Object.entries(hopMeasured)) {
    for (const [route, periods] of m) {
      const all = measured[kind].get(route) ?? measured[kind].set(route, {}).get(route);
      for (const [period, p] of Object.entries(periods)) {
        const into = all[period] ??= { dirs: [] };
        into.dirs.push(...p.dirs);
        const running = into.dirs.filter((d) => d.headway != null);
        into.headway = running.length ? Math.max(...running.map((d) => d.headway)) : null;
        into.oneWay = running.length > 0 && running.length < into.dirs.length;
      }
    }
  }
}

const rows = [];
const flags = [];
for (const r of directory.routes) {
  const m = { weekday: measured.weekday.get(r.route), saturday: measured.saturday.get(r.route), sunday: measured.sunday.get(r.route) };
  const row = { route: r.route, name: r.name, mode: r.mode, cells: {} };
  for (const period of PERIODS) {
    const day = period === 'saturday' ? 'saturday' : period === 'sunday' ? 'sunday' : 'weekday';
    const g = m[day]?.[period] ?? null;
    const card = r[CARD_KEY[period]];
    const trips = r[TRIPS_KEY[period]];
    const cell = { card: card ?? (trips ? `few(${trips})` : 'none'), gtfs: g?.headway ?? (g ? `n=${Math.max(0, ...g.dirs.map((d) => d.n))}` : 'no data'), diff: null, flag: null };
    if (card != null && g?.headway != null) {
      cell.diff = card - g.headway;
      if (Math.abs(cell.diff) > 2) { cell.flag = `differs by ${cell.diff > 0 ? '+' : ''}${cell.diff} min`; flags.push({ route: r.route, period, ...cell, dirs: g.dirs }); }
    } else if (card != null && g && g.headway == null) {
      cell.flag = 'card gives a headway, GTFS has none at its busiest stop';
      flags.push({ route: r.route, period, ...cell, dirs: g.dirs });
    } else if (card == null && trips == null && g?.headway != null) {
      cell.flag = 'card omits the period';
      flags.push({ route: r.route, period, ...cell, dirs: g.dirs });
    }
    row.cells[period] = cell;
  }
  rows.push(row);
}

console.log(`Dates: weekday ${dayDate.weekday}, Saturday ${dayDate.saturday}, Sunday ${dayDate.sunday}${skipped.length ? ` (skipped holiday ${skipped.join(', ')})` : ''}`);
console.log(`Windows: midday ${midday.join('-')}, am ${(w.am ?? ['06:00', '09:00']).join('-')}, pm ${(w.pm ?? ['15:00', '18:00']).join('-')}, eve ${(w.eve ?? ['19:00', '22:00']).join('-')}`);
console.log(`${rows.length} routes x ${PERIODS.length} periods; ${flags.length} flagged`);
for (const f of flags) {
  const dirs = f.dirs.map((d) => `dir ${d.dir || '?'} n=${d.n} med=${d.median?.toFixed(1) ?? '-'} mean=${d.mean?.toFixed(1) ?? '-'}`).join('; ');
  console.log(`FLAG ${f.route} ${DAY_LABEL[f.period]}: card ${f.card}, GTFS ${f.gtfs} [${dirs}] -- ${f.flag}`);
}
console.log('\n| Route | Midday | am | pm | Eve | Saturday | Sunday |');
console.log('|---|---|---|---|---|---|---|');
for (const row of rows) {
  const cells = PERIODS.map((p) => {
    const c = row.cells[p];
    return `${c.card}/${c.gtfs}${c.flag ? ' **!**' : ''}`;
  });
  console.log(`| ${row.route} | ${cells.join(' | ')} |`);
}
