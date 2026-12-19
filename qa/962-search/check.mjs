// Search check (#962, re-run by #965): do the names a newcomer types find the right thing?
//
//   node qa/962-search/check.mjs [base]
//
// base defaults to http://localhost:8788. Runs Chromium at a phone's size (390x844), types
// 15 station names (full, first word only, and one-letter misspellings), 10 route numbers
// (letters included), and 10 well-known places the base map draws. For each it records the
// first three results, whether the right one is first, and where the map moves when the first
// is chosen. Writes results.json and REPORT.md here.
//
// The station and route lists come from the build's directory.json, not from names in this
// file; only the ten places are a rider's list of well-known destinations.
//
// Exit 1 unless every station and route is first and at least 9 of the 10 places are (#965).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [base = 'http://localhost:8788'] = process.argv.slice(2);
const directory = await (await fetch(`${base}/data/directory.json`)).json();

const natural = new Intl.Collator('en', { numeric: true }).compare;
const wordsOf = (s) => String(s ?? '').split(/[^A-Za-z0-9]+/).filter(Boolean);
// A result row names what was wanted: "Route 15, ..." or "A Line, ..." for a route, the name
// itself for a station or place.
const namesIt = (group, want, text) => {
  const t = String(text ?? '').toLowerCase();
  const w = want.toLowerCase();
  return group === 'routes' ? t.startsWith(`route ${w},`) || t.startsWith(`${w} line,`) : t.startsWith(`${w},`);
};

// --- 15 stations, from the build's own list ------------------------------------------------
const stations = directory.stations.filter((s) => s.label && !s.label.includes('@')).sort((a, b) => a.label.localeCompare(b.label));
const wordCount = new Map();
for (const s of stations) {
  const w = wordsOf(s.label)[0];
  if (w) wordCount.set(w, (wordCount.get(w) ?? 0) + 1);
}
const stationQueries = [];
for (let i = 0; i < 15; i++) {
  const s = stations[Math.floor((i * stations.length) / 15)];
  const form = i % 3;
  if (form === 1) {
    const w = wordsOf(s.label)[0];
    if (w && w.length >= 5 && wordCount.get(w) === 1) { stationQueries.push({ q: w, want: s.label, form: 'first word' }); continue; }
  }
  if (form === 2) {
    const words = wordsOf(s.label).filter((w) => w.length >= 5).sort((a, b) => b.length - a.length);
    const w = words[0];
    if (w) {
      const k = Math.floor(w.length / 2);
      const misspelt = w.slice(0, k) + w.slice(k + 1);
      stationQueries.push({ q: s.label.replace(w, misspelt), want: s.label, form: 'misspelling' });
      continue;
    }
  }
  stationQueries.push({ q: s.label, want: s.label, form: 'full' });
}

// --- 10 route numbers, from the build's own list -------------------------------------------
const routes = [...directory.routes].sort((a, b) => natural(a.route, b.route));
const routeQueries = [];
for (let i = 0; i < 10; i++) routeQueries.push({ q: routes[Math.floor((i * routes.length) / 10)].route, want: routes[Math.floor((i * routes.length) / 10)].route });
if (!routeQueries.some((x) => /[A-Za-z]/.test(x.q))) {
  const lettered = routes.find((r) => /[A-Za-z]/.test(r.route));
  if (lettered) routeQueries[routeQueries.length - 1] = { q: lettered.route, want: lettered.route };
}

// --- 10 well-known places the base map draws ------------------------------------------------
// The old stadium name is the current one (#965): Empower Field at Mile High.
const placeQueries = [
  { q: 'Coors Field', want: 'Coors Field' },
  { q: 'Regis University', want: 'Regis University' },
  { q: 'Denver International Airport', want: 'Denver International Airport' },
  { q: 'Denver Art Museum', want: 'Denver Art Museum' },
  { q: 'Denver Zoo', want: 'Denver Zoo' },
  { q: 'Denver Botanic Gardens', want: 'Denver Botanic Gardens' },
  { q: 'Cherry Creek Mall', want: 'Cherry Creek Mall' },
  { q: 'Emily Griffith Technical College', want: 'Emily Griffith Technical College' },
  { q: 'Downtown', want: 'Downtown Aquarium' },
  { q: 'Empower Field at Mile High', want: 'Empower Field at Mile High' },
];

const { chromium } = await import('@playwright/test');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light', hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/?theme=light`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 120000 });
  await page.waitForTimeout(600);
  // Everything search reads lands after the box first has the focus.
  const files = ['directory.json', 'facilities.geojson', 'stops.geojson', 'landmarks.geojson', 'routes.geojson'];
  const waits = files.map((f) => page.waitForResponse((r) => r.url().endsWith(`/data/${f}`), { timeout: 60000 }).catch(() => null));
  await page.focus('#search');
  await Promise.all(waits);
  await page.waitForTimeout(400);
  const rest = () => page.evaluate(() => new Promise((ok) => {
    const m = window.sheetsMap;
    const t = setTimeout(ok, 6000);
    const go = () => { clearTimeout(t); ok(); };
    if (m.loaded() && !m.isMoving()) setTimeout(go, 150); else m.once('idle', go);
  }));
  for (const [group, list] of [['places', placeQueries], ['stations', stationQueries], ['routes', routeQueries]]) {
    for (const { q, want, form } of list) {
      await page.fill('#search', '');
      await page.type('#search', q, { delay: 8 });
      await page.waitForTimeout(160);
      const first3 = await page.$$eval('#search-list .opt', (els) => els.slice(0, 3).map((el) => el.getAttribute('aria-label')));
      const first = first3[0] ?? null;
      const hit = namesIt(group, want, first);
      let moved = null;
      if (first) {
        await page.keyboard.press('Enter');
        await rest();
        moved = await page.evaluate(() => {
          const c = document.querySelector('#card');
          return { center: window.sheetsMap.getCenter().toArray().map((x) => Number(x.toFixed(5))), zoom: Number(window.sheetsMap.getZoom().toFixed(3)), card: c.hidden ? null : c.querySelector('#card-title')?.textContent ?? null };
        });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(120);
      }
      results.push({ group, query: q, want, form: form ?? null, first3, firstHit: hit, moved });
      process.stderr.write(`${hit ? 'ok  ' : 'MISS'} ${group} "${q}"${hit ? '' : ` -> ${first ?? 'nothing'}`}\n`);
    }
  }
  await context.close();
  const summary = {};
  for (const group of ['places', 'stations', 'routes']) {
    const rows = results.filter((r) => r.group === group);
    summary[group] = { total: rows.length, first: rows.filter((r) => r.firstHit).length, misses: rows.filter((r) => !r.firstHit) };
  }
  const pass = summary.places.first >= 9 && summary.stations.first === summary.stations.total && summary.routes.first === summary.routes.total;
  const report = [
    '# Search check (#962, re-run by #965)',
    '',
    `Base: ${base}. Chromium, 390x844, light. ${results.length} searches.`,
    '',
    '| Group | Right one first | In top 3 | First result |',
    '|---|---|---|---|',
    ...['places', 'stations', 'routes'].map((g) => {
      const rows = results.filter((r) => r.group === g);
      return `| ${g} | ${summary[g].first}/${summary[g].total} | ${rows.filter((r) => r.first3.some((x) => namesIt(g, r.want, x))).length}/${rows.length} | ${rows[0]?.first3[0] ?? ''} |`;
    }),
    '',
    ...(summary.places.misses.length ? ['## Places that did not lead', '', ...summary.places.misses.map((r) => `- **${r.query}** (want ${r.want}): ${r.first3.length ? r.first3.map((x) => `“${x}”`).join(', ') : 'nothing came back'}`), ''] : []),
    ...(summary.stations.misses.length || summary.routes.misses.length ? ['## Stations and routes that did not lead', '', ...[...summary.stations.misses, ...summary.routes.misses].map((r) => `- **${r.query}** (want ${r.want}): ${r.first3.length ? r.first3.map((x) => `“${x}”`).join(', ') : 'nothing came back'}`), ''] : []),
    `## Verdict: ${pass ? 'pass' : 'fail'}`,
    '',
    `Places first ${summary.places.first}/${summary.places.total} (9 wanted), stations ${summary.stations.first}/${summary.stations.total} and routes ${summary.routes.first}/${summary.routes.total} (all wanted). Street intersections are not searched yet (DESIGN.md, "Search"), so this check leaves them out.`,
    '',
    `Page errors: ${errors.length ? errors.join('; ') : 'none'}.`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(HERE, 'results.json'), `${JSON.stringify({ base, at: new Date().toISOString(), summary, results, errors }, null, 2)}\n`);
  fs.writeFileSync(path.join(HERE, 'REPORT.md'), report);
  console.log(report);
  if (!pass) process.exitCode = 1;
} finally {
  await browser.close();
}
