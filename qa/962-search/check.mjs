// Issue #962: do the names riders type find the right place, on the LIVE site?
//
// Builds 40 searches from the live site's own data (public/data on RTD_SITE_URL):
//   15 stations (5 full names, 5 first-word partials, 5 one-edit misspellings)
//   10 routes (numeric, letter-suffixed, rail letters, named)
//   10 well-known places drawn in the base map (from landmarks.geojson)
//    5 street intersections (from the stop data, around the network's hub)
// For each: the first 3 results shown, whether the right result is first / in
// the top 3 / missing (absent or below the cut), and where the map moves when
// the right result (or, if absent, the first result) is chosen.
//
// Run: node qa/962-search/check.mjs
//   Reads RTD_SITE_URL (default: the live map), writes results.json and
//   captures/ in this folder. No server, no build. Chromium, 390x844 phone.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com/').replace(/\/+$/, '');
const SHOTS = path.join(HERE, 'captures');
await fs.mkdir(SHOTS, { recursive: true });

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
const norm = (s) => words(s).join(' ');
const natural = new Intl.Collator('en', { numeric: true }).compare;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}
const [directory, facilities, landmarks, stops, manifest] = await Promise.all([
  getJson(`${BASE}/data/directory.json`),
  getJson(`${BASE}/data/facilities.geojson`),
  getJson(`${BASE}/data/landmarks.geojson`),
  getJson(`${BASE}/data/stops.geojson`),
  getJson(`${BASE}/deploy-manifest.json`).catch(() => null),
]);

const pickEven = (arr, n) => Array.from({ length: n }, (_, i) => arr[Math.round((i + 0.5) * arr.length / n - 0.5)]);
const unique = (arr) => [...new Set(arr)];

// --- Build the 40 searches, all from the live data -------------------------
const served = (directory.stations ?? []).filter((s) => s.served !== false && (s.label || s.name)).sort((a, b) => natural(a.label || a.name, b.label || b.name));
const simple = served.filter((s) => !/[@/\-]/.test(s.label || s.name));

// Stations: 5 full names.
const hub = [...served].sort((a, b) => (String(b.lines ?? '').split(/\s+/).filter(Boolean).length - String(a.lines ?? '').split(/\s+/).filter(Boolean).length) || natural(a.label, b.label))[0];
const fullPicks = unique([
  hub,
  served.find((s) => /^[a-z]+ airport$/i.test((s.label || s.name).trim())),
  served.find((s) => /university/i.test(s.label || s.name)),
  served.find((s) => /\b(field|arena|stadium)\b/i.test(s.label || s.name)),
  served.find((s) => /^[a-z]+ [a-z]+$/i.test(s.label || s.name)),
].filter(Boolean));
let idx = 0;
while (fullPicks.length < 5) { const s = simple[idx++]; if (!fullPicks.includes(s)) fullPicks.push(s); }

// Stations: 5 first-word partials, from other served stations with a multi-word name.
const partialPool = simple.filter((s) => !fullPicks.includes(s) && words(s.label || s.name).length >= 2 && words(s.label || s.name)[0].length >= 4);
const partialPicks = pickEven(partialPool, 5);

// Stations: 5 common one-edit misspellings (drop the first internal vowel of the longest word).
const typoWord = (w) => {
  const lower = w.toLowerCase();
  for (let i = 2; i < w.length - 1; i++) if (/[aeiou]/.test(lower[i])) return w.slice(0, i) + w.slice(i + 1);
  return w.length >= 5 ? w.slice(0, 2) + w.slice(3) : w;
};
const typoName = (name) => {
  const token = name.split(/\s+/).reduce((a, b) => (b.replace(/[^a-z]/gi, '').length > a.replace(/[^a-z]/gi, '').length ? b : a), '');
  return name.replace(token, typoWord(token));
};
const typoPool = simple.filter((s) => !fullPicks.includes(s) && !partialPicks.includes(s) && (s.label || s.name).split(/\s+/).some((w) => w.replace(/[^a-z]/gi, '').length >= 5));
const typoPicks = pickEven(typoPool, 5);
const fullPickLabels = new Set(fullPicks.map((s) => s.label || s.name));

const queries = [];
fullPicks.forEach((s, i) => {
  queries.push({
    id: `station-full-${i + 1}`, group: 'stations', subtype: 'full name', query: s.label || s.name,
    rule: 'served rail station chosen by structure (hub, airport, university, field/arena, two-word name)',
    expect: { kind: 'station', id: s.id, name: s.label || s.name },
  });
});
partialPicks.forEach((s, i) => {
  const first = words(s.label || s.name)[0];
  const query = (s.label || s.name).split(/\s+/)[0].replace(/[^A-Za-z0-9]/g, '');
  queries.push({
    id: `station-partial-${i + 1}`, group: 'stations', subtype: 'first word only', query,
    rule: `first word of served station "${s.label || s.name}"`,
    expect: { kind: 'station', id: s.id, name: s.label || s.name },
  });
});
typoPicks.forEach((s, i) => {
  const name = s.label || s.name;
  queries.push({
    id: `station-typo-${i + 1}`, group: 'stations', subtype: 'misspelling', query: typoName(name),
    rule: `one vowel deleted from the longest word of served station "${name}"`,
    expect: { kind: 'station', id: s.id, name },
  });
});

// Routes: 10 (4 plain numeric, 3 numeric+letters, 2 rail letters, 1 named bus).
const routes = directory.routes ?? [];
const numeric = routes.filter((r) => r.mode === 'bus' && /^\d+$/.test(String(r.route))).sort((a, b) => natural(a.route, b.route));
const suffixed = routes.filter((r) => r.mode === 'bus' && /^\d+[A-Z]+$/.test(String(r.route))).sort((a, b) => natural(a.route, b.route));
const rail = routes.filter((r) => r.mode === 'rail').sort((a, b) => natural(a.route, b.route));
const named = routes.filter((r) => r.mode === 'bus' && /^[A-Za-z]/.test(String(r.route))).sort((a, b) => natural(a.route, b.route));
const routePicks = [
  ...pickEven(numeric, 4).map((r) => ['numeric', r]),
  ...pickEven(suffixed, 3).map((r) => ['number with letters', r]),
  ...pickEven(rail, 2).map((r) => ['rail letter', r]),
  ...pickEven(named, 1).map((r) => ['named route', r]),
];
routePicks.forEach(([subtype, r], i) => {
  queries.push({
    id: `route-${i + 1}`, group: 'routes', subtype, query: String(r.route),
    rule: `${subtype} chosen evenly from the live directory's ${routes.filter((x) => x.mode === (r.mode ?? 'bus')).length} routes`,
    expect: { kind: 'route', route: String(r.route), mode: r.mode, name: r.name },
  });
});

// Places: 10 landmarks drawn by the map (public/data/landmarks.geojson), one
// per named category, by rank (how many bus stops are within a walk).
const metres = (a, b) => {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.hypot(x, y) * 6371000;
};
const lm = landmarks.features ?? [];
const byRank = [...lm].sort((a, b) => ((b.properties.rank ?? 0) - (a.properties.rank ?? 0)) || natural(a.properties.name, b.properties.name));
const topLandmark = (re, used) => byRank.find((f) => re.test(f.properties.name) && !used.has(f.properties.name) && !/Park-n-Ride/i.test(f.properties.name));
const selectedPlaces = [];
const usedPlaces = new Set();
const placeRules = [
  ['stadium', /\b(field|stadium)\b/i],
  ['stadium', /\b(field|stadium)\b/i],
  ['campus', /\b(college|university|campus)\b/i],
  ['university', /\buniversity\b/i],
  ['airport', /\b(airport)\b/i],
  ['museum', /\b(museum|aquarium)\b/i],
  ['zoo', /\bzoo\b/i],
  ['garden', /\b(garden|gardens|botanic)\b/i],
  ['mall', /\bmall\b/i],
];
for (const [category, re] of placeRules) {
  const f = topLandmark(re, usedPlaces);
  if (!f) continue;
  usedPlaces.add(f.properties.name);
  // A landmark can carry an old venue name after RTD's station data has moved
  // on. Take the venue's current name from the served station within 500 m
  // that has a field/stadium/arena in its name, when the two names differ.
  let queryName = f.properties.name;
  let expectedName = f.properties.name;
  let rule = `highest-ranked "${category}" landmark in the live landmarks file`;
  if (category === 'stadium') {
    const venue = served.find((s) => {
      const label = s.label || s.name;
      return /\b(field|stadium|arena)\b/i.test(label)
        && norm(label) !== norm(f.properties.name)
        && metres(s.at, f.geometry.coordinates) <= 500;
    });
    if (venue) {
      queryName = venue.label || venue.name;
      expectedName = queryName;
      rule = `current name of the highest-ranked "${category}" landmark "${f.properties.name}" from the served station at the same venue in the live directory`;
    }
  }
  selectedPlaces.push({ category, query: queryName, expectedName, rule });
}
// Downtown: the basemap calls Denver's centre Upper/Lower Downtown; take the
// shared word from the live landmark list as the search a newcomer types.
const downtownLandmark = byRank.find((f) => /\bdowntown\b/i.test(f.properties.name));
if (downtownLandmark && selectedPlaces.length < 10) {
  const word = (downtownLandmark.properties.name.match(/\bDowntown\b/i) ?? ['Downtown'])[0];
  selectedPlaces.push({ category: 'downtown', query: word, expectedName: 'Downtown Denver', rule: `the word "Downtown" from the live landmark "${downtownLandmark.properties.name}"; right result is Denver's downtown area (the basemap's Upper/Lower Downtown)` });
}
for (const s of selectedPlaces.slice(0, 10)) {
  queries.push({
    id: `place-${queries.filter((q) => q.group === 'places').length + 1}`, group: 'places', subtype: s.category, query: s.query,
    rule: s.rule,
    expect: { kind: 'place', name: s.expectedName, exactOrPrefix: s.category !== 'downtown', downtown: s.category === 'downtown' },
  });
}

// Intersections: 5 pairs of named streets from the live stops, ranked by the
// number of routes at stops on both streets, with at least one stop within
// 8 km of the network's hub station. Typed the way a newcomer writes them ("and").
const stripStreet = (s) => s.trim()
  .replace(/^(N|S|E|W)\s+/i, '')
  .replace(/\s+(Ave|Avenue|St|Street|Blvd|Boulevard|Rd|Road|Dr|Drive|Pkwy|Parkway|Way|Pl|Place|Ct|Court|Ln|Lane|Hwy|Highway|Cir|Circle|Ter|Terrace|Trl|Trail)\.?$/i, '')
  .trim();
const streetRoutes = new Map();
const pairStops = new Map();
for (const f of stops.features ?? []) {
  const name = String(f.properties?.name ?? '');
  if (!name.includes(' & ')) continue;
  const [left, rightRaw] = name.split(' & ', 1).concat(name.slice(name.indexOf(' & ') + 3));
  const right = rightRaw.replace(/\s+(Civic Center Station|Station|PnR|Park-n-Ride|Transfer Center|Gate).*$/i, '');
  const a = stripStreet(left); const b = stripStreet(right);
  if (!a || !b || norm(a) === norm(b)) continue;
  if (/^(I-\d+|US |SH |E-|C-)/i.test(a) || /^(I-\d+|US |SH |E-|C-)/i.test(right) || /Park-n-Ride|^Denver West$/i.test(a)) continue;
  const lines = String(f.properties?.lines ?? '').split(/\s+/).filter(Boolean);
  for (const s of [a, b]) {
    if (!streetRoutes.has(s)) streetRoutes.set(s, new Set());
    for (const l of lines) streetRoutes.get(s).add(l);
  }
  const key = [a, b].sort((x, y) => natural(x, y)).join(' & ');
  if (!pairStops.has(key)) pairStops.set(key, { a, b, points: [] });
  pairStops.get(key).points.push(f.geometry.coordinates);
}
const interCandidates = [];
for (const { a, b, points } of pairStops.values()) {
  if (!points.some((p) => metres(hub.at, p) <= 8000)) continue;
  const score = streetRoutes.get(a).size + streetRoutes.get(b).size;
  if (score > 0) interCandidates.push({ a, b, score, stops: points.length });
}
interCandidates.sort((x, y) => (y.score - x.score) || (y.stops - x.stops) || natural(x.a + ' & ' + x.b, y.a + ' & ' + y.b));
const usedStreets = new Set();
const interPicks = [];
for (const c of interCandidates) {
  if (usedStreets.has(c.a) && usedStreets.has(c.b)) continue;
  interPicks.push(c); usedStreets.add(c.a); usedStreets.add(c.b);
  if (interPicks.length >= 5) break;
}
for (let i = interCandidates.length && interPicks.length < 5 ? 0 : 0; interPicks.length < 5 && i < interCandidates.length; i++) {
  if (!interPicks.includes(interCandidates[i])) interPicks.push(interCandidates[i]);
}
interPicks.forEach((c, i) => {
  queries.push({
    id: `intersection-${i + 1}`, group: 'intersections', subtype: 'street intersection',
    query: `${c.a} and ${c.b}`,
    rule: 'pair of streets on live stops, ranked by routes on both streets, within 8 km of the hub; typed with "and"',
    expect: { kind: 'intersection', a: c.a, b: c.b },
    diagnostic: `${c.a} & ${c.b}`,
  });
});

if (queries.length !== 40) throw new Error(`expected 40 searches, built ${queries.length}`);

// --- Match a result row to the expected target ------------------------------
function isRight(item, expect) {
  if (expect.kind === 'station') {
    return item.kind === 'station' && norm(item.main) === norm(expect.name);
  }
  if (expect.kind === 'route') {
    if (item.kind !== 'route') return false;
    const code = escapeRe(expect.route);
    return new RegExp(`^(Route ${code},|${code} Line,)`).test(item.label);
  }
  if (expect.kind === 'place') {
    if (item.kind === 'route') return false;
    const main = norm(item.main); const want = norm(expect.name);
    if (!main || !want) return false;
    if (expect.downtown) return main === 'downtown' || main === 'downtown denver';
    return main === want || main.startsWith(want + ' ') || want.startsWith(main + ' ');
  }
  if (expect.kind === 'intersection') {
    if (item.kind !== 'stop' && item.kind !== 'station') return false;
    const ws = new Set(words(item.main));
    const has = (s) => words(s).every((w) => ws.has(w));
    return has(expect.a) && has(expect.b);
  }
  return false;
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

async function openPage(theme) {
  const context = await browser.newContext({ ...phone, colorScheme: theme });
  const page = await context.newPage();
  await quietFaults(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
  await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90000 });
  const rest = async () => page.evaluate(() => new Promise((ok) => {
    const m = window.sheetsMap; const t = setTimeout(ok, 4000);
    const go = () => { clearTimeout(t); ok(); };
    if (m.loaded() && !m.isMoving()) setTimeout(go, 300); else m.once('idle', go);
  }));
  await rest();
  const settle = async (ms = 1400) => {
    await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: ms }).catch(() => {});
    await page.waitForTimeout(120);
  };
  return { context, page, errors, rest, settle };
}

const cam = (page) => page.evaluate(() => ({ zoom: window.sheetsMap.getZoom(), center: window.sheetsMap.getCenter().toArray() }));
const rowsOf = (page) => page.$$eval('#search-list .opt', (els) => els.map((el) => {
  const mark = el.querySelector('.mark i');
  return {
    label: el.getAttribute('aria-label'),
    main: el.querySelector('.main')?.textContent ?? '',
    sub: el.querySelector('.sub')?.textContent ?? '',
    kind: mark ? ({ bus: 'route', rail: 'route' }[mark.className] ?? mark.className ?? 'stop') : 'unknown',
  };
}));
const closeCard = async (page) => {
  await page.evaluate(() => {
    const b = document.querySelector('#card:not([hidden]) button.close'); if (b) b.click();
    document.querySelector('.found')?.remove();
  });
  await page.waitForTimeout(80);
};
async function typeQuery(page, text) {
  await closeCard(page);
  await page.click('#search');
  await page.fill('#search', '');
  await page.type('#search', text, { delay: 8 });
  await page.waitForFunction(() => {
    const e = document.querySelector('#finder .empty');
    return !e || e.hidden || !/Looking/.test(e.textContent ?? '');
  }, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(280);
}

const { context, page, errors, rest, settle } = await openPage('light');
// The search scripts and stops file load on first use; wait for them once.
await page.click('#search');
await page.fill('#search', 'x');
await page.waitForResponse((r) => r.url().endsWith('/data/stops.geojson'), { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(500);
await page.fill('#search', '');
await page.waitForTimeout(100);
const opening = await cam(page);

const captureIds = new Set();
const wantCapture = (q) => q.id === 'station-full-1' || q.id === 'intersection-1' || q.group === 'places' && (q.subtype === 'stadium' && q.query !== queries.find((x) => x.group === 'places' && x.subtype === 'stadium' && x.query !== q.query)?.query || q.subtype === 'downtown');
// simpler: capture first full station, first intersection, the first two place misses after the run? handled below via flags

const results = [];
for (const q of queries) {
  await closeCard(page);
  await page.evaluate(({ center, zoom }) => { window.sheetsMap.jumpTo({ center, zoom }); }, opening);
  await page.waitForTimeout(200);
  const before = await cam(page);
  await typeQuery(page, q.query);
  const all = await rowsOf(page);
  const top3 = all.slice(0, 3);
  const rightIndex = all.findIndex((r) => isRight(r, q.expect));
  const status = rightIndex === 0 ? 'first' : (rightIndex >= 1 && rightIndex <= 2) ? 'top3' : 'missing';
  const chosenIndex = rightIndex >= 0 && rightIndex <= 2 ? rightIndex : (all.length ? 0 : null);
  let chosen = null; let after = before; let pick = null; let card = null;
  if (chosenIndex !== null) {
    chosen = all[chosenIndex];
    await page.locator('#search-list .opt').nth(chosenIndex).click();
    await page.waitForTimeout(550);
    await settle(1600);
    after = await cam(page);
    pick = await page.evaluate(() => window.sheetsPick ?? null);
    card = await page.evaluate(() => document.querySelector('#card-title')?.textContent ?? null);
  }
  const d = {
    movedMetres: Math.round(metres(before.center, after.center)),
    zoomFrom: Number(before.zoom.toFixed(3)), zoomTo: Number(after.zoom.toFixed(3)),
  };
  let diagnostic = null;
  if (q.diagnostic && status !== 'first') {
    await closeCard(page);
    await page.evaluate(({ center, zoom }) => { window.sheetsMap.jumpTo({ center, zoom }); }, opening);
    await page.waitForTimeout(200);
    await typeQuery(page, q.diagnostic);
    const rows = await rowsOf(page);
    const ri = rows.findIndex((r) => isRight(r, q.expect));
    diagnostic = { query: q.diagnostic, results: rows.slice(0, 3), rightIndex: ri, rightInTop3: ri >= 0 && ri <= 2 };
  }
  const rec = {
    id: q.id, group: q.group, subtype: q.subtype, query: q.query, rule: q.rule, expect: q.expect,
    top3, allCount: all.length, rightIndex, status,
    chosen: chosen ? { index: chosenIndex, label: chosen.label, kind: chosen.kind, right: chosenIndex === rightIndex } : null,
    before, after, movedMetres: d.movedMetres, zoomFrom: d.zoomFrom, zoomTo: d.zoomTo, pick, card,
    diagnostic,
  };
  results.push(rec);
  console.log(`${q.id.padEnd(18)} ${JSON.stringify(q.query).padEnd(36)} ${status.padEnd(7)} rows=${all.length} top=${top3[0]?.label ?? '(none)'}`);
}

// Screenshots (light) of representative records while the list is open.
const shotRecs = [
  queries.find((q) => q.id === 'station-full-1'),
  queries.find((q) => q.id === 'place-1'),
  queries.find((q) => q.group === 'places' && q.subtype === 'downtown'),
  queries.find((q) => q.id === 'intersection-1'),
].filter(Boolean);
for (const q of shotRecs) {
  await closeCard(page);
  await typeQuery(page, q.query);
  await page.screenshot({ path: path.join(SHOTS, `${q.id}-light.png`) });
}
await context.close();

// Dark theme shots of the same four searches.
const dark = await openPage('dark');
await dark.page.click('#search');
await dark.page.fill('#search', 'x');
await dark.page.waitForResponse((r) => r.url().endsWith('/data/stops.geojson'), { timeout: 60000 }).catch(() => {});
await dark.page.waitForTimeout(500);
for (const q of shotRecs) {
  await closeCard(dark.page);
  await typeQuery(dark.page, q.query);
  await dark.page.screenshot({ path: path.join(SHOTS, `${q.id}-dark.png`) });
}
const darkErrors = [...dark.errors];
await dark.context.close();
await browser.close();

const summary = {};
for (const g of ['stations', 'routes', 'places', 'intersections']) {
  const list = results.filter((r) => r.group === g);
  summary[g] = {
    total: list.length,
    first: list.filter((r) => r.status === 'first').length,
    top3: list.filter((r) => r.status === 'top3').length,
    missing: list.filter((r) => r.status === 'missing').length,
  };
}
summary.all = {
  total: results.length,
  first: results.filter((r) => r.status === 'first').length,
  top3: results.filter((r) => r.status === 'top3').length,
  missing: results.filter((r) => r.status === 'missing').length,
};
const out = {
  issue: 962, measuredAt: new Date().toISOString(), base: BASE,
  deployManifest: manifest, dataCounts: {
    routes: (directory.routes ?? []).length, stations: (directory.stations ?? []).length,
    facilities: (facilities.features ?? []).length, landmarks: (landmarks.features ?? []).length,
    stops: (stops.features ?? []).length,
  },
  method: {
    device: 'Chromium, iPhone 14 profile 390x844, light theme, touch',
    rightFirst: 'expected result is the first row shown',
    rightTop3: 'expected result is row 2 or 3 (in the first 3, not first)',
    missing: 'expected result is absent or below row 3',
    mapMove: 'right result if in top 3, else first row; map reset to opening view before each search; camera after selection',
  },
  opening, errors, darkErrors, summary, results,
};
await fs.writeFile(path.join(HERE, 'results.json'), JSON.stringify(out, null, 2) + '\n');
console.log('\nSummary:', JSON.stringify(summary, null, 2));
if (errors.length || darkErrors.length) console.log('page errors:', errors, darkErrors);
