// Does a stop's or a station's card show the departures RTD's timetable gives? (#1129)
//
//   node qa/card-accuracy/check.mjs [--dark N] [--base URL]
//
// Reads the built GTFS data (public/data: stops, stations, the departures tables and their
// index), picks 12 stations across every rail line and 6 busy bus stops from the data, works
// out each card's next departures with its own reading of the timetable (no code from the
// page), then opens each card on a locally served build at a fixed service-day time (the
// browser's clock is held there) and compares route, headsign and times row by row.
// Captures each card in light theme (and the first N in dark, with --dark) under
// qa/card-accuracy/captures/. Writes qa/card-accuracy/results.json and prints a summary.
//
// The reading here is independent on purpose: it shares no function with
// public/js/panel/departures.js or scripts/lib/departures.mjs, only their published data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = path.join(ROOT, 'public/data');
const OUT = path.join(ROOT, 'qa/card-accuracy');
const CAP = path.join(OUT, 'captures');
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const BASE = opt('base', process.env.CHECK_URL ?? `http://127.0.0.1:${process.env.PORT ?? 8788}`);
const DARK = Number(opt('dark', 0));
const VIEW = { width: 390, height: 844 };
const WITHIN = 180;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const index = readJson(path.join(DATA, 'departures/index.json'));
const files = Array.from({ length: index.files }, (_, k) => readJson(path.join(DATA, `departures/${k}.json`)));
const stops = readJson(path.join(DATA, 'stops.geojson')).features;
const directory = readJson(path.join(DATA, 'directory.json'));
const meta = readJson(path.join(DATA, 'meta.json'));

/** Which file holds a stop: the build's documented sum over its id's characters. */
function chunkOf(id, count) {
  let sum = 0;
  for (const ch of String(id)) sum = (sum * 31 + ch.charCodeAt(0)) >>> 0;
  return sum % count;
}
const record = (id) => files[chunkOf(id, index.files)][String(id)] ?? null;
const rail = new Set(directory.routes.filter((r) => r.mode === 'rail').map((r) => r.route));
const buses = new Set(directory.routes.filter((r) => r.mode !== 'rail').map((r) => r.route));

const clock = (minutes) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`;
};
const addDays = (date, days) => {
  const d = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)) + days));
  return d.toISOString().slice(0, 10).replaceAll('-', '');
};
const weekday = (date) => (new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)))).getUTCDay() + 6) % 7;

/** The services running on a date: the calendar, then its exceptions. */
function running(date) {
  const on = new Set();
  for (const [id, s] of Object.entries(index.services)) if (s.from <= date && date <= s.to && s.days[weekday(date)] === '1') on.add(id);
  for (const [day, service, type] of index.exceptions) if (day === date) { if (type === 1) on.add(service); else on.delete(service); }
  return on;
}

// A fixed service-day time: the build's own representative weekday (meta.json's dates),
// at 8am. From the data, so it stays a real service day of whatever feed is built.
const DAY = meta.dates.weekday.replaceAll('-', '');
const NOW = { date: DAY, minutes: 8 * 60 };
const today = running(NOW.date);
const yesterday = running(addDays(NOW.date, -1));

/** Every departure a set of stop records gives from `since` to `since + within`, as minutes. */
function departures(records, since = NOW.minutes, within = WITHIN) {
  const out = [];
  for (const rec of records) {
    for (const [pattern, gaps] of rec?.d ?? []) {
      const p = index.patterns[pattern];
      if (!p) continue;
      const [route, name, headsign, service] = p;
      for (const [runs, shift] of [[today.has(service), 0], [yesterday.has(service), -1440]]) {
        if (!runs) continue;
        let t = 0;
        for (const gap of gaps) {
          t += gap;
          const at = t + shift;
          if (at < since) continue;
          if (at > since + within) break;
          out.push({ route, name, headsign, at });
        }
      }
    }
  }
  return out;
}

/** A card's rows as the design says: next two per route and destination, soonest first,
 *  trains first at a station, then one row per route name, the rest after, up to most. */
function expectedRows(records, { station }) {
  const by = new Map();
  for (const d of departures(records)) {
    const key = `${d.name}|${d.headsign}`;
    (by.get(key) ?? by.set(key, { ...d, times: [] }).get(key)).times.push(d.at);
  }
  const rows = [...by.values()].map((r) => {
    const seen = new Set();
    const times = r.times.sort((a, b) => a - b).filter((t) => (seen.has(Math.floor(t)) ? false : seen.add(Math.floor(t)))).slice(0, 2);
    return { ...r, times };
  });
  rows.sort((a, b) => Number(station && rail.has(b.route)) - Number(station && rail.has(a.route)) || a.times[0] - b.times[0] || String(a.name).localeCompare(String(b.name), 'en', { numeric: true }));
  const most = Math.max(3, new Set(rows.map((r) => r.name)).size);
  const first = new Map();
  for (const row of rows) if (!first.has(row.name)) first.set(row.name, row);
  const heads = [...first.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true }));
  const shown = [...heads, ...rows.filter((r) => !heads.includes(r))].slice(0, most);
  return { rows, shown };
}

const chipText = (row) => (rail.has(row.route) ? `${row.name} Line` : `Route ${row.name}`);
const rowText = (row) => `${chipText(row)} to ${row.headsign} ${row.times.map(clock).join(', ')}`;

// 12 stations across every rail line: each line's least-connected station first, then the
// busiest stations the map serves until there are 12. From the data, never a fixed id.
const servedStations = new Set(directory.stations.filter((s) => s.served).map((s) => s.id));
const stationLines = new Map();
for (const r of directory.routes.filter((r) => r.mode === 'rail')) for (const id of r.stations ?? []) {
  if (!stationLines.has(id)) stationLines.set(id, new Set());
  stationLines.get(id).add(r.route);
}
const stationPicks = [];
for (const r of directory.routes.filter((r) => r.mode === 'rail')) {
  const candidates = (r.stations ?? []).filter((id) => servedStations.has(id) && !stationPicks.includes(id));
  if (!candidates.length) continue;
  candidates.sort((a, b) => stationLines.get(a).size - stationLines.get(b).size || a - b);
  stationPicks.push(candidates[0]);
}
// The station's card at its fullest: how many route-and-direction rows its platforms can give,
// then how many departures in the three hours. Hubs such as Union Station come first.
const stationBusy = (id) => {
  const records = (index.stations[id] ?? []).map(record).filter(Boolean);
  const patterns = new Set(records.flatMap((r) => (r.d ?? []).map(([p]) => `${index.patterns[p]?.[1]}|${index.patterns[p]?.[2]}`)));
  return [patterns.size, departures(records).length];
};
const rest = [...servedStations].filter((id) => (index.stations[id] ?? []).length && !stationPicks.includes(id));
rest.sort((a, b) => { const [x, y] = [stationBusy(a), stationBusy(b)]; return y[0] - x[0] || y[1] - x[1] || a - b; });
for (const id of rest) if (stationPicks.length < 12) stationPicks.push(id);

// 6 busy bus stops: the most departures in the three hours at the fixed time, among stops
// (not platforms) a bus route serves.
const busy = [];
for (const f of stops) {
  if (f.properties.platform) continue;
  const rec = record(f.properties.id);
  if (!rec) continue;
  const routes = (rec.d ?? []).map(([p]) => index.patterns[p]?.[0]);
  if (!routes.some((r) => buses.has(r))) continue;
  busy.push({ f, n: departures([rec]).length });
}
busy.sort((a, b) => b.n - a.n || String(a.f.properties.id).localeCompare(String(b.f.properties.id), 'en', { numeric: true }));
// Six stops, spread over different routes: the busiest first, then the busiest whose
// first bus route is new, then the rest of the busiest.
const stopPicks = [];
const seenRoute = new Set();
for (const s of busy) {
  const route = (record(s.f.properties.id).d ?? []).map(([p]) => index.patterns[p]?.[0]).find((r) => buses.has(r));
  if (seenRoute.has(route)) continue;
  seenRoute.add(route);
  stopPicks.push(s);
  if (stopPicks.length === 6) break;
}
for (const s of busy) { if (stopPicks.length < 6 && !stopPicks.includes(s)) stopPicks.push(s); }

const stationById = new Map(directory.stations.map((s) => [s.id, s]));
const entries = [
  ...stationPicks.map((id) => ({ kind: 'station', id, label: stationById.get(id).label, at: stationById.get(id).at, lines: stationById.get(id).lines })),
  ...stopPicks.map(({ f }) => ({ kind: 'stop', id: String(f.properties.id), label: f.properties.name, at: f.geometry.coordinates })),
];

/** The instant that is h:m on a date in the timetable's zone. */
function instant(date, h, m) {
  const guess = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8)), h + 7, m);
  const parts = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: index.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((p) => [p.type, p.value]));
  for (const shift of [0, -3600e3, 3600e3]) {
    const c = parts(new Date(guess + shift));
    if (`${c.year}${c.month}${c.day}` === date && Number(c.hour) * 60 + Number(c.minute) === h * 60 + m) return new Date(guess + shift);
  }
  return new Date(guess);
}

async function openCard(page, entry, zoom) {
  await page.goto(`${BASE}/?theme=${page.theme}#${zoom}/${entry.at[1].toFixed(5)}/${entry.at[0].toFixed(5)}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
  await page.evaluate(() => new Promise((ok) => {
    const m = window.sheetsMap;
    const t = setTimeout(ok, 8000);
    const done = () => { clearTimeout(t); ok(); };
    if (m.loaded() && !m.isMoving()) setTimeout(done, 300); else m.once('idle', done);
  }));
  await page.waitForTimeout(350);
  let point = null;
  if (entry.kind === 'stop') {
    point = await page.evaluate(({ id }) => {
      const m = window.sheetsMap;
      const layers = m.getStyle().layers.filter((l) => /^stop-\d+$/.test(l.id)).map((l) => l.id);
      const hit = m.queryRenderedFeatures({ layers }).find((x) => String(x.properties.id) === id);
      if (!hit) return null;
      return hit.geometry.coordinates;
    }, { id: entry.id });
    if (!point) return null;
  } else {
    point = entry.at;
  }
  const p = await page.evaluate((c) => { const q = window.sheetsMap.project(c); return [q.x, q.y]; }, point);
  await page.mouse.click(p[0], p[1]);
  await page.waitForSelector('#card:not([hidden])', { timeout: 10000 }).catch(() => {});
  await page.waitForSelector('#card .departures:not([hidden])', { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => !/Loading departures/.test(document.querySelector('#card .departures')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(250);
  const title = (await page.textContent('#card-title').catch(() => '')) ?? '';
  return { title: title.trim(), point };
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const results = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, colorScheme: 'light', hasTouch: true, isMobile: true });
const page = await context.newPage();
page.theme = 'light';
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.clock.install({ time: instant(DAY, 8, 0) });

for (let i = 0; i < entries.length; i++) {
  const entry = entries[i];
  const tag = `${String(i + 1).padStart(2, '0')}-${entry.kind}-${slug(entry.label)}`;
  console.log(`[${i + 1}/${entries.length}] ${entry.kind} ${entry.id} ${entry.label}`);
  const records = entry.kind === 'station'
    ? (index.stations[entry.id] ?? []).map(record).filter(Boolean)
    : [record(entry.id)].filter(Boolean);
  const want = expectedRows(records, { station: entry.kind === 'station' });
  let opened = null;
  for (const zoom of entry.kind === 'station' ? [12, 13, 14] : [16, 17, 15]) {
    opened = await openCard(page, entry, zoom);
    if (opened && (entry.kind !== 'station' || opened.title === entry.label)) break;
    await page.keyboard.press('Escape').catch(() => {});
    opened = null;
  }
  const shown = opened ? await page.evaluate(() => [...document.querySelectorAll('#card .next li')].map((li) => ({
    chip: (li.querySelector('button')?.innerText ?? '').replace(/\s+/g, ' ').trim(),
    headsign: (li.querySelector('.to')?.innerText ?? '').replace(/every .* min/, '').replace(/^to\s+/, '').replace(/\s+/g, ' ').trim(),
    times: [...li.querySelectorAll('.at time')].map((t) => t.innerText.trim()),
  }))) : null;
  const head = opened ? ((await page.textContent('#card .departures .head')) ?? '').trim() : '';
  const exp = want.shown.map((r) => ({ chip: chipText(r), headsign: r.headsign, times: r.times.map(clock) }));
  const pass = Boolean(opened && shown && head.endsWith(', scheduled') && JSON.stringify(shown) === JSON.stringify(exp));
  await page.screenshot({ path: path.join(CAP, `${tag}-light.png`) });
  if (DARK && i < DARK) {
    await page.keyboard.press('Escape');
    const darkContext = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, colorScheme: 'dark', hasTouch: true, isMobile: true });
    const darkPage = await darkContext.newPage();
    darkPage.theme = 'dark';
    await darkPage.clock.install({ time: instant(DAY, 8, 0) });
    await openCard(darkPage, entry, entry.kind === 'station' ? 12 : 16);
    await darkPage.screenshot({ path: path.join(CAP, `${tag}-dark.png`) });
    await darkContext.close();
  }
  results.push({ ...entry, at: entry.at, zoom: opened ? 'opened' : null, head, expected: exp, shown, pass, allExpected: want.rows.map(rowText) });
  console.log(`  ${pass ? 'PASS' : 'FAIL'}${opened ? '' : ' (card did not open)'} shown ${JSON.stringify(shown)} expected ${JSON.stringify(exp)}`);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(150);
}
await context.close();
await browser.close();

const report = { day: DAY, minutes: NOW.minutes, tz: index.tz, generated: new Date().toISOString(), base: BASE, results, errors };
fs.writeFileSync(path.join(OUT, 'results.json'), `${JSON.stringify(report, null, 2)}\n`);
const failed = results.filter((r) => !r.pass);
const rowLine = (rows) => (rows?.length ? rows.map((r) => `${r.chip} to ${r.headsign} ${r.times.join(', ')}`).join('<br>') : '_(none)_');
const stamp = `${DAY.slice(0, 4)}-${DAY.slice(4, 6)}-${DAY.slice(6, 8)} ${String(Math.floor(NOW.minutes / 60)).padStart(2, '0')}:${String(NOW.minutes % 60).padStart(2, '0')}`;
fs.writeFileSync(path.join(OUT, 'REPORT.md'), [
  '# Card accuracy: station and stop cards against RTD\'s timetable (#1129)',
  '',
  `Checked ${stamp} (${index.tz}), on the build served at ${BASE}, phone view ${VIEW.width}x${VIEW.height}, light theme${DARK ? ` (first ${DARK} also dark)` : ''}.`,
  '',
  'The card\'s expected rows are worked out by `qa/card-accuracy/check.mjs` from the built GTFS data',
  '(`public/data`: the departures tables and their index, stops and stations) with its own reading of',
  'the timetable: the services running that day and the day before, the next two departures for each',
  'route and destination within three hours, trains first at a station, then one row per route name,',
  'soonest first. It shares no code with the page. The shown rows are read from the open card in a',
  'browser whose clock is held at that time. Re-run with `node qa/card-accuracy/check.mjs --dark 3`.',
  '',
  `**${results.length - failed.length} of ${results.length} cards pass; ${failed.length} fail.**${failed.length ? ' Every mismatch needs an issue or a fix with a red/green test.' : ' No card differs from the timetable.'}`,
  '',
  `The ${stationPicks.length} stations cover every rail line the map draws: ${[...new Set(stationPicks.flatMap((id) => [...(stationLines.get(id) ?? [])]))].sort().join(' ')}.`,
  '',
  '| # | Kind | Stop or station | Expected departures | Shown on the card | Result |',
  '|---:|---|---|---|---|---|',
  ...results.map((r, i) => `| ${i + 1} | ${r.kind} | ${r.label} (${r.id}) | ${rowLine(r.expected)} | ${rowLine(r.shown)} | ${r.pass ? 'pass' : '**fail**'} |`),
  '',
  'Each card\'s capture is in `qa/card-accuracy/captures/`.',
  ...(errors.length ? ['', `Page errors: ${errors.slice(0, 5).join(' | ')}`] : []),
  '',
].join('\n'));
console.log(`${results.length - failed.length}/${results.length} cards pass; ${failed.length} fail${errors.length ? `; page errors: ${errors.slice(0, 3).join(' | ')}` : ''}`);
if (failed.length) process.exitCode = 1;
