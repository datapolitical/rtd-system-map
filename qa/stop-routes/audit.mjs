// Issue #1199: do the routes a stop card lists match RTD's schedule?
// Samples bus stops from GTFS by a seeded draw, spread across the district, and compares
// the routes GTFS runs there in the next 7 days with the routes the map's stop card lists
// (public/data/stops.geojson, the data the card reads). Independent of the map's build code.
//
//   node qa/stop-routes/audit.mjs <gtfs dir> [public/data] [seed]
import fs from 'node:fs';
import path from 'node:path';

const gtfsDir = process.argv[2] ?? 'qa/.scratch/1199/gtfs';
const dataDir = process.argv[3] ?? 'public/data';
const seed = Number(process.argv[4] ?? 1199);
const N = 80, DAYS = 7, MIN_APART_M = 800;

function csv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
const read = (f) => csv(fs.readFileSync(path.join(gtfsDir, f), 'utf8'));

// A seeded draw (mulberry32), so the same seed picks the same stops.
const rand = (() => { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

const [routes, trips, stopTimes, stops, calendar, exceptions] = ['routes.txt', 'trips.txt', 'stop_times.txt', 'stops.txt', 'calendar.txt', 'calendar_dates.txt'].map(read);
const routeById = new Map(routes.map((r) => [r.route_id, r]));
const tripById = new Map(trips.map((t) => [t.trip_id, t]));

// The services running on each of the next 7 days, Denver's date.
const denver = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(d);
const ymd = (s) => s.replaceAll('-', '');
const today = new Date();
const days = [...Array(DAYS)].map((_, i) => { const d = new Date(today); d.setDate(d.getDate() + i); return ymd(denver(d)); });
const weekday = (date) => (new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6, 8))).getUTCDay() + 6) % 7;
const active = new Set();
for (const date of days) {
  const wd = weekday(date);
  const wdName = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][wd];
  for (const c of calendar) if (c.start_date <= date && date <= c.end_date && c[wdName] === '1') active.add(c.service_id);
  for (const e of exceptions) if (e.date === date) { if (e.exception_type === '1') active.add(e.service_id); else active.delete(e.service_id); }
}

// The routes with at least one trip at each stop over those days.
const routesAt = new Map();
for (const st of stopTimes) {
  const trip = tripById.get(st.trip_id);
  if (!trip || !active.has(trip.service_id)) continue;
  const route = routeById.get(trip.route_id);
  if (!route || route.route_type !== '3') continue;
  const set = routesAt.get(st.stop_id) ?? new Set();
  set.add(route.route_id);
  routesAt.set(st.stop_id, set);
}
const stopById = new Map(stops.map((s) => [s.stop_id, s]));

// A seeded draw, spread out: walk the shuffled eligible stops, keep one only when it is far
// from every stop kept so far, so downtown, the suburbs, Boulder and the Park-n-Rides all appear.
const eligible = [...routesAt.keys()].filter((id) => { const s = stopById.get(id); return s && (s.location_type === '' || s.location_type === '0'); });
for (let i = eligible.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [eligible[i], eligible[j]] = [eligible[j], eligible[i]]; }
const metres = (a, b) => { const [la1, lo1, la2, lo2] = [a[0], a[1], b[0], b[1]].map(Number); const R = 6371000, rad = Math.PI / 180; const dLa = (la2 - la1) * rad, dLo = (lo2 - lo1) * rad; const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const sample = [];
for (const id of eligible) {
  const s = stopById.get(id);
  const at = [s.stop_lat, s.stop_lon];
  if (sample.some((p) => metres(at, p.at) < MIN_APART_M)) continue;
  sample.push({ id, at, name: s.stop_name });
  if (sample.length === N) break;
}

// What the map's stop card lists: the ring's route text from the drawn sheets (the features
// the page taps), or "merged" when the stop's own id is not a ring (its routes then show on a
// nearby ring with its neighbours').
const ringById = new Map();
const rings = [];
for (const file of fs.readdirSync(dataDir).filter((f) => /^sheet-[\d.]+$/.test(f.replace('.geojson', '')) && f.endsWith('.geojson'))) {
  const sheet = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
  for (const f of sheet.features) if (f.properties.kind === 'stop') {
    rings.push(f);
    if (!ringById.has(String(f.properties.id))) ringById.set(String(f.properties.id), f.properties);
  }
}
const ringAt = (at) => rings.reduce((best, f) => { const d = metres(at, [f.geometry.coordinates[1], f.geometry.coordinates[0]]); return !best || d < best.d ? { d, f } : best; }, null);
const dir = JSON.parse(fs.readFileSync(path.join(dataDir, 'directory.json'), 'utf8'));
const byCode = new Map(dir.routes.filter((r) => r.code).map((r) => [r.code, r.route]));
const byName = new Map(dir.routes.map((r) => [r.route, r]));

const rows = [];
for (const s of sample) {
  const want = [...routesAt.get(s.id)].map((id) => routeById.get(id).route_short_name).sort();
  let ring = ringById.get(s.id);
  let merged = null;
  if (!ring) { const near = ringAt(s.at); merged = near; ring = near?.d <= 30 ? near.f.properties : null; }
  const listed = ring ? String(ring.routes ?? '').split(/,\s*/).filter(Boolean).sort() : null;
  if (!listed) { rows.push({ ...s, want, listed: null, kind: 'not on the map', nearest: merged ? { id: merged.f.properties.id, m: Math.round(merged.d) } : null }); continue; }
  const named = listed.map((r) => byCode.get(r) ?? r);
  const extra = named.filter((r) => !want.includes(r));
  const missing = want.filter((r) => !named.includes(r));
  const wrong = listed.filter((r) => byCode.has(r) && want.includes(byCode.get(r)));
  // A family RTD draws as one number: the schedule has 225D and 225T, the card says 225.
  const family = missing.filter((r) => named.some((n) => r.startsWith(n) && /^[A-Z]$/.test(r.slice(n.length))));
  const left = missing.filter((r) => !family.includes(r));
  // The card names a family by its base where the schedule runs only its members (228 for 228A/228F).
  const base = extra.filter((r) => family.length && family.every((f) => f.startsWith(r)));
  const extraLeft = extra.filter((r) => !base.includes(r));
  const kind = extraLeft.length && left.length ? 'extra+missing' : extraLeft.length ? 'extra' : left.length ? 'missing' : merged ? 'merged' : family.length ? 'family' : wrong.length ? 'wrong name' : 'match';
  rows.push({ ...s, want, listed, named, extra, missing, family, wrong, kind, ring: merged ? { id: merged.f.properties.id, m: Math.round(merged.d) } : undefined });
}
const count = (k) => rows.filter((r) => r.kind === k).length;
const summary = { stops: rows.length, match: count('match'), merged: count('merged'), family: count('family'), extra: count('extra'), missing: count('missing'), 'extra+missing': count('extra+missing'), 'wrong name': count('wrong name'), 'not on the map': count('not on the map') };
console.log(JSON.stringify(summary));
for (const r of rows.filter((r) => r.kind !== 'match')) console.log(r.kind.padEnd(12), r.id, r.name, '| card:', r.listed?.join(',') ?? '-', '| gtfs:', r.want.join(','), r.family?.length ? `| family: ${r.family.join(',')}` : '', r.ring ? `| ring ${r.ring.id} at ${r.ring.m} m` : r.nearest ? `| not drawn; nearest ring ${r.nearest.id} at ${r.nearest.m} m` : '', r.wrong?.length ? `| code shown: ${r.wrong.join(',')}` : '');
fs.writeFileSync('qa/.scratch/1199/audit.json', JSON.stringify(rows, null, 1));
