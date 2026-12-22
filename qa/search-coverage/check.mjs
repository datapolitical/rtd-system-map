// Search coverage (#1163): riders find stations and routes by the names they type -- short
// forms, lower case, one-letter typos, and the names RTD's own data gives stops.
//
// Every query is derived from the built data (public/data/), never from a name written here:
//
//   station-full    every rail station by its full RTD name
//   station-short   the same, by its first word with "Station" left out
//   station-lower   the full name in lower case
//   station-typo    the full name with one letter changed in its first long word
//   station-corner  a station whose name writes the corner "X / Y", typed "X & Y"
//   route-number    15 bus routes, spread through the list, by number
//   route-name      the same by name, and route-lower by the number in lower case
//   stop-name       every 20th distinct stop name RTD's stops data gives (a sample: the full
//                   list is thousands), skipping a name a station or place already has
//   empty           a word no name has: what an empty result shows
//
// The target of a query is the thing the rider named: the station, the route, or a stop with
// that name. A query passes when its target is in the top 3 results.
//
// usage:
//   node qa/search-coverage/check.mjs data   [results-data.json]
//   node qa/search-coverage/check.mjs page <base> [results-page.json]
//     (phone 390x844, chromium, light and dark; captures of failures go to qa/1163-search/)
//   node qa/search-coverage/check.mjs report
//     (reads the two results files and writes REPORT.md)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HERE = path.join(ROOT, 'qa', 'search-coverage');
const SHOTS = path.join(ROOT, 'qa', '1163-search');
const { buildIndex, find, shortList, describe, fold, crossingOf, atCrossing } = await import('../../public/js/search/find.js');
const readData = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data', f), 'utf8'));

const dataIndex = () => buildIndex({
  directory: readData('directory.json'),
  facilities: readData('facilities.geojson'),
  stops: readData('stops.geojson'),
  landmarks: readData('landmarks.geojson'),
  routeFeatures: readData('routes.geojson').features,
});

// One letter changed in the first word of four letters or more that is all letters ("Unxion
// Station"), so the typo is a real one -- never a prefix that would match anyway.
export function typoOf(text) {
  const words = text.split(/\s+/);
  const i = words.findIndex((w) => /^[a-z]+$/i.test(w) && w.length >= 4);
  if (i < 0) return text;
  const w = words[i];
  const at = Math.floor(w.length / 2);
  const ch = w[at].toLowerCase() === 'x' ? 'z' : 'x';
  words[i] = w.slice(0, at) + ch + w.slice(at + 1);
  return words.join(' ');
}

// The queries, from the data alone.
export function makeQueries(index) {
  const queries = [];
  const add = (group, text, target) => {
    if (!text || !String(text).trim()) return;
    if (queries.some((q) => q.group === group && q.text === text && JSON.stringify(q.target) === JSON.stringify(target))) return;
    queries.push({ group, text, target });
  };
  for (const e of index.stations ?? []) {
    const label = e.s.label || e.s.name;
    const target = { kind: 'station', name: label };
    add('station-full', label, target);
    add('station-short', label.split(/\s+/).filter((w) => w.toLowerCase() !== 'station')[0], target);
    add('station-lower', label.toLowerCase(), target);
    add('station-typo', typoOf(label), target);
    if (label.includes('/')) add('station-corner', label.replace(/\s*\/\s*/, ' & '), target);
  }
  // Fifteen bus routes spread through RTD's list by natural order (so low and high numbers and
  // letters are all met), by number, by name and by the number in lower case.
  const bus = (index.routes ?? []).filter((e) => e.r.mode === 'bus')
    .sort((a, b) => a.r.route.localeCompare(b.r.route, 'en', { numeric: true }));
  for (let i = 0; i < 15 && bus.length; i++) {
    const r = bus[Math.floor(i * bus.length / 15)].r;
    add('route-number', r.route, { kind: 'route', route: r.route });
    if (r.name) add('route-name', r.name, { kind: 'route', route: r.route });
    if (r.route.toLowerCase() !== r.route) add('route-lower', r.route.toLowerCase(), { kind: 'route', route: r.route });
  }
  // Common names: the names RTD's stops data gives stops (there are no stop descriptions in the
  // built data), every 20th of the distinct names. A name that is also a station's or a place's
  // belongs to that bigger thing first, and is left out here.
  const taken = new Set([...(index.stations ?? []).map((e) => fold(e.s.label || e.s.name)), ...(index.places ?? []).map((e) => fold(e.p.name))]);
  const names = [...new Set((index.stops ?? []).map((e) => e.p.name))];
  names.forEach((name, i) => {
    if (i % 20) return;
    if (taken.has(fold(name))) return;
    add('stop-name', name, { kind: 'stop', name });
  });
  return queries;
}

const rowOf = (x) => ({
  kind: x.kind,
  code: x.kind === 'route' ? x.e.r.route : x.kind === 'station' ? (x.e.s.label || x.e.s.name) : x.e.p.name,
  main: describe(x).main,
  sub: describe(x).sub,
});

export function passes(target, rows) {
  if (!target) return rows.length === 0;
  const three = rows.slice(0, 3);
  if (target.kind === 'station') return three.some((x) => x.kind === 'station' && x.code === target.name);
  if (target.kind === 'route') return three.some((x) => x.kind === 'route' && x.code === target.route);
  if (target.kind === 'stop') {
    if (three.some((x) => x.kind === 'stop' && x.code === target.name)) return true;
    // RTD gives the stops at one corner near-identical names (the streets reversed, a Nearside
    // or Farside, N or S): finding the corner the rider named is finding what they meant.
    const sides = crossingOf(target.name);
    return !!sides && three.some((x) => (x.kind === 'stop' || x.kind === 'place') && atCrossing(sides, x.code));
  }
  return false;
}

const summarise = (results) => {
  const groups = {};
  for (const r of results) {
    const g = (groups[r.group] ??= { n: 0, pass: 0 });
    g.n++;
    if (r.pass) g.pass++;
  }
  return groups;
};

const [mode, arg, outArg] = process.argv.slice(2);

if (mode === 'data') {
  const index = dataIndex();
  const results = makeQueries(index).map((q) => {
    const rows = shortList(find(index, q.text)).flatMap(([, list]) => list).map(rowOf);
    return { ...q, pass: passes(q.target, rows), top: rows.slice(0, 3) };
  });
  const file = outArg ? path.resolve(outArg) : path.join(HERE, 'results-data.json');
  fs.writeFileSync(file, JSON.stringify(results, null, 1) + '\n');
  const groups = summarise(results);
  console.log(`data: ${results.filter((r) => r.pass).length}/${results.length} pass -> ${path.relative(ROOT, file)}`);
  for (const [g, s] of Object.entries(groups)) console.log(`  ${g}: ${s.pass}/${s.n}`);
  for (const r of results.filter((x) => !x.pass)) console.log(`  FAIL ${r.group} "${r.text}" :: ${r.top.map((t) => `${t.kind}:${t.main}`).join(' | ')}`);
} else if (mode === 'page' && arg) {
  const { chromium } = await import('@playwright/test');
  fs.mkdirSync(SHOTS, { recursive: true });
  const base = arg.replace(/\/$/, '');
  const queries = makeQueries(dataIndex());
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = [];
  const failures = [];
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
    // The box loads its data the first time it is used: wait for each file's answer.
    const loaded = ['directory.json', 'facilities.geojson', 'stops.geojson', 'landmarks.geojson', 'areas.geojson', 'routes.geojson']
      .map((f) => page.waitForResponse((r) => r.url().endsWith(`/data/${f}`), { timeout: 60000 }).catch(() => null));
    await page.focus('#search');
    await Promise.all(loaded);
    await page.waitForTimeout(300);
    // The rows on screen, as the reader hears them (aria-label) and as they are drawn.
    const shown = () => page.$$eval('#search-list .opt', (els) => els.slice(0, 3).map((el) => {
      const mark = el.querySelector('.mark i');
      const kind = mark?.className === 'bus' || mark?.className === 'rail' ? 'route' : mark?.className ?? '';
      const main = el.querySelector('.main')?.textContent ?? '';
      return { kind, code: kind === 'route' ? (mark?.textContent ?? '') : main, main, sub: el.querySelector('.sub')?.textContent ?? '', label: el.getAttribute('aria-label') ?? '' };
    }));
    let shot = 0;
    for (const q of queries) {
      await page.fill('#search', '');
      await page.fill('#search', q.text);
      const rows = await shown();
      const pass = passes(q.target, rows);
      results.push({ theme, ...q, pass, top: rows });
      if (!pass && shot < 24 && !failures.some((f) => f.theme === theme && f.group === q.group && f.text === q.text)) {
        failures.push({ theme, ...q });
        await page.screenshot({ path: path.join(SHOTS, `${theme}-${q.group}-${++shot}.png`) });
      }
    }
    // What an empty result shows.
    await page.fill('#search', '');
    await page.fill('#search', 'qqzzx');
    const empty = { rows: await page.$$eval('#search-list .opt', (els) => els.length), text: await page.textContent('#finder .empty') };
    await page.waitForTimeout(550);
    empty.said = await page.textContent('#finder [role="status"]');
    results.push({ theme, group: 'empty', text: 'qqzzx', target: null, pass: empty.rows === 0 && /^Nothing matches/.test(empty.text ?? ''), top: [], empty });
    await page.screenshot({ path: path.join(SHOTS, `${theme}-empty.png`) });
    // The dev server answers /sw.js and the manifest with 502 (nothing to do with search);
    // any other page error is a failure.
    const real = errors.filter((e) => !/bad HTTP response code \(502\).*fetching the script/i.test(e));
    results.push({ theme, group: 'page-errors', text: '', target: null, pass: real.length === 0, top: [], errors: errors.slice(0, 5) });
    await context.close();
  }
  await browser.close();
  const file = outArg ? path.resolve(outArg) : path.join(HERE, 'results-page.json');
  fs.writeFileSync(file, JSON.stringify(results, null, 1) + '\n');
  const groups = summarise(results.filter((r) => r.theme === 'light'));
  console.log(`page: ${results.filter((r) => r.theme === 'light' && r.pass).length}/${results.filter((r) => r.theme === 'light').length} pass (light) -> ${path.relative(ROOT, file)}`);
  for (const [g, s] of Object.entries(groups)) console.log(`  ${g}: ${s.pass}/${s.n}`);
  for (const r of results.filter((x) => !x.pass)) console.log(`  FAIL ${r.theme} ${r.group} "${r.text}" :: ${r.top.map((t) => `${t.kind}:${t.main}`).join(' | ')}`);
} else if (mode === 'report') {
  const data = JSON.parse(fs.readFileSync(path.join(HERE, 'results-data.json'), 'utf8'));
  const page = JSON.parse(fs.readFileSync(path.join(HERE, 'results-page.json'), 'utf8'));
  const { report } = await import('./report.mjs');
  const md = report({ data, page });
  fs.writeFileSync(path.join(HERE, 'REPORT.md'), md);
  console.log(`report: qa/search-coverage/REPORT.md (${md.split('\n').length} lines)`);
} else {
  console.error('usage: node qa/search-coverage/check.mjs data | page <base> | report');
  process.exit(2);
}
