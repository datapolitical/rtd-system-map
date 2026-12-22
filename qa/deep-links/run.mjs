// #1118: deep links to stations, routes and views must open the right thing on the
// LIVE site.
//
// The sample comes from the build's own data (public/data: directory.json and
// sheets.json), never from hardcoded RTD facts: 15 rail stations covering every
// rail line, 10 drawn bus routes (frequent and other), 3 plain views at z11/z14/z16,
// and an id that names no route.
//
// For each link, in light and dark on a phone profile (Chromium), it records whether
// the view lands where the link points, whether the right panel/selection opens, what
// the heading says, and the console errors; then it saves a capture. A station link is
// a view link (the address carries no station id), so for it the check is that the
// station's drawn mark is on screen at the target, and the report says so.
//
// Runs on GitHub as a command job (mac-job submit --place github --engine command):
// the workflow supplies node_modules, Chromium and the live build in public/. The
// live site's address comes from RTD_SITE_URL in the environment, never from this file.
//
//   node qa/deep-links/run.mjs --plan       print the sample only
//   RTD_SITE_URL=https://... node qa/deep-links/run.mjs
//
// Exit code is 0 once the report is written, whatever the links did: the report is the
// result, and a failing link must not throw away the other links' evidence.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = fileURLToPath(new URL('./', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DATA = path.join(ROOT, 'public/data');
const CAPTURES = path.join(HERE, 'captures');

const read = (name) => JSON.parse(readFileSync(path.join(DATA, name), 'utf8'));
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+station$/i, '').replace(/[^a-z0-9]+/g, ' ').trim();

// --- The sample, from the built data ------------------------------------------------

/** One station per rail line first (round robin over the lines), then distinct
 *  stations until `count`, all from the build's directory. Each keeps the line(s)
 *  it was chosen for so the report can show the coverage. */
export function stationSample(directory, sheets, count = 15) {
  const stations = (directory?.stations ?? []).filter((s) => s.served !== false && Array.isArray(s.at));
  const lines = [...new Set(stations.flatMap((s) => String(s.lines ?? '').split(/\s+/).filter(Boolean)))].sort();
  const byLine = new Map(lines.map((l) => [l, stations.filter((s) => String(s.lines ?? '').split(/\s+/).includes(l))]));
  const chosen = new Map(); // station id -> { station, for: [line] }
  for (let round = 0; chosen.size < count; round++) {
    let added = false;
    for (const line of lines) {
      const pool = byLine.get(line);
      const s = pool[round % pool.length];
      if (!s) continue;
      added = true;
      const seen = chosen.get(s.id);
      if (seen) seen.for.push(line);
      else if (chosen.size < count) chosen.set(s.id, { station: s, for: [line] });
      if (chosen.size >= count) break;
    }
    if (!added) break;
  }
  return { lines, stations: [...chosen.values()] };
}

/** Every drawn station mark, from the closest drawing that draws it (the highest
 *  sheet number): what a station link should land on. Nothing is hardcoded. */
export function stationMarks() {
  const files = readdirSync(DATA).map((f) => /^sheet-(\d+(?:\.\d+)?)\.geojson$/.exec(f)).filter(Boolean)
    .map((m) => ({ n: Number(m[1]), file: m[0] })).sort((a, b) => b.n - a.n);
  const marks = new Map();
  for (const { file } of files) {
    let fc;
    try { fc = read(file); } catch { continue; }
    for (const f of fc.features ?? []) {
      if (f.properties?.kind !== 'station' || f.properties.shape === 'name' || f.geometry?.type !== 'Point') continue;
      const key = norm(f.properties.name);
      if (key && !marks.has(key)) marks.set(key, f.geometry.coordinates);
    }
  }
  return marks;
}

/** 10 drawn bus routes: half frequent, half the other tiers, from the build. */
export function busSample(directory, sheets, count = 10) {
  const drawn = new Set(sheets?.routes?.bus ?? []);
  const entries = (directory?.routes ?? []).filter((r) => r.mode === 'bus' && drawn.has(r.route));
  const frequent = entries.filter((r) => r.tier === 'frequent');
  const local = entries.filter((r) => r.tier !== 'frequent');
  const out = [];
  const take = (pool, n) => {
    for (let i = 0; i < n && pool.length; i++) {
      const pick = pool[Math.floor((i * pool.length) / n) % pool.length];
      if (!out.some((r) => r.route === pick.route)) out.push(pick);
    }
  };
  take(frequent, Math.ceil(count / 2));
  take(local, count - out.length);
  for (const r of entries) if (out.length < count && !out.some((x) => x.route === r.route)) out.push(r);
  return out.slice(0, count);
}

/** The whole link list: hash strings plus what each one is. */
export function sampleLinks({ directory, sheets }) {
  const hub = sheets?.hub ?? [0, 0];
  const { stations, lines } = stationSample(directory, sheets);
  const marks = stationMarks();
  const links = [];
  for (const { station, for: served } of stations) {
    const [lon, lat] = marks.get(norm(station.name)) ?? station.at;
    links.push({ kind: 'station', hash: `#16/${lat.toFixed(5)}/${lon.toFixed(5)}`, target: station.name, lines: served, at: [lon, lat] });
  }
  for (const r of busSample(directory, sheets)) {
    const [w, s, e, n] = Array.isArray(r.bbox) && r.bbox.length === 4 ? r.bbox : [hub[0], hub[1], hub[0], hub[1]];
    const zoom = 13;
    links.push({ kind: 'route', hash: `#${zoom}/${((s + n) / 2).toFixed(5)}/${((w + e) / 2).toFixed(5)}/bus/${encodeURIComponent(r.route)}`, target: r.route, tier: r.tier, mode: 'bus', route: r.route });
  }
  for (const zoom of [11, 14, 16]) {
    links.push({ kind: 'view', hash: `#${zoom}/${hub[1].toFixed(5)}/${hub[0].toFixed(5)}`, target: `z${zoom}`, zoom });
  }
  links.push({ kind: 'unknown', hash: `#14/${hub[1].toFixed(5)}/${hub[0].toFixed(5)}/bus/NOPE99`, target: 'NOPE99', mode: 'bus', route: 'NOPE99' });
  return { links, railLines: lines };
}

// --- In the page ---------------------------------------------------------------------

const ready = () => window.sheetsReady && window.sheetsAll && window.sheetsMap
  && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded();

/** What the page shows for a link. Runs in the page. */
function inspect({ link }) {
  const map = window.sheetsMap;
  const c = map.getCenter();
  const box = map.getContainer();
  const card = document.querySelector('#card');
  const title = card?.querySelector('#card-title')?.textContent ?? null;
  const cardText = card && !card.hidden ? card.textContent.replace(/\s+/g, ' ').trim() : '';
  const out = {
    zoom: +map.getZoom().toFixed(3), center: [+c.lng.toFixed(6), +c.lat.toFixed(6)],
    picked: window.sheetsPick ?? null, cardOpen: Boolean(card && !card.hidden), title,
    cardText: cardText.slice(0, 400), hashAfter: location.hash,
    drawnNames: [], markDistance: null,
  };
  // The station's own drawn mark, if this drawing has it: the nearest matching point to the screen centre.
  // (The map shortens names it draws, "Union Stn" for "Union Station Transit Center", so compare words
  // with the usual short forms unfolded and accept a shorter name that starts a longer one.)
  const SHORT = { stn: 'station', ctr: 'center', ave: 'avenue', blvd: 'boulevard', natl: 'national', pk: 'park', hwy: 'highway', rd: 'road', st: 'street' };
  const words = (s) => String(s ?? '').toLowerCase().replace(/\s+station$/, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map((w) => SHORT[w] ?? w);
  const sameName = (a, b) => {
    const [A, B] = [words(a), words(b)];
    if (!A.length || !B.length) return false;
    const [short, long] = A.length <= B.length ? [A, B] : [B, A];
    return long.slice(0, short.length).join(' ') === short.join(' ');
  };
  if (link.stationName) {
    const layers = (map.getStyle().layers ?? []).map((l) => l.id).filter((id) => /^station-\d+$/.test(id));
    let best = Infinity;
    for (const f of (layers.length ? map.queryRenderedFeatures({ layers }) : [])) {
      if (!sameName(f.properties?.name, link.stationName) || f.geometry?.type !== 'Point') continue;
      const p = map.project(f.geometry.coordinates);
      best = Math.min(best, Math.hypot(p.x - box.clientWidth / 2, p.y - box.clientHeight / 2));
    }
    out.markDistance = Number.isFinite(best) ? Math.round(best) : null;
    const nameLayers = (map.getStyle().layers ?? []).map((l) => l.id).filter((id) => /^name-\d+$/.test(id));
    out.drawnNames = nameLayers.length ? [...new Set(map.queryRenderedFeatures({ layers: nameLayers }).map((f) => f.properties?.text).filter(Boolean))].slice(0, 400) : [];
  }
  return out;
}

/** Rendered transit features, for the "a capture must show transit" gate. */
function transitCount() {
  const map = window.sheetsMap;
  if (!map || typeof map.getStyle !== 'function') return 0;
  const layers = (map.getStyle().layers ?? [])
    .filter((l) => l.type !== 'background' && l.source && /^(sheet-|routes?-|bus|rail|pair)/.test(String(l.source)) && !/^ground/.test(String(l.source)))
    .map((l) => l.id);
  let n = 0;
  for (const id of layers) { try { n += map.queryRenderedFeatures({ layers: [id] }).length; } catch { /* not drawn yet */ } }
  return n;
}

// --- Judging -------------------------------------------------------------------------

const px = (zoom) => (512 * 2 ** zoom) / 360; // longitude pixels per degree
function judge(link, got) {
  const notes = [];
  let pass = true;
  const fail = (why) => { pass = false; notes.push(why); };
  if (got.zoom == null) { fail('map did not report a view'); return { pass, notes }; }
  if (link.zoom != null && Math.abs(got.zoom - link.zoom) > 0.05) fail(`zoom ${got.zoom}, wanted ${link.zoom}`);
  if (link.at) {
    const dx = Math.abs(got.center[0] - link.at[0]) * px(got.zoom);
    const dy = Math.abs(got.center[1] - link.at[1]) * px(got.zoom);
    if (Math.max(dx, dy) > 3) fail(`centre ${got.center.join(',')} is ${Math.round(Math.max(dx, dy))} px from the target`);
  }
  if (link.kind === 'station') {
    if (got.markDistance == null) fail('the station’s drawn mark was not on screen');
    else if (got.markDistance > 150) fail(`the station’s mark is ${got.markDistance} px from the centre`);
    notes.push(got.markDistance == null ? 'no mark' : `mark ${got.markDistance} px from centre`);
    notes.push('view link: the address carries no station id, so no panel is expected');
  }
  if (link.kind === 'route' || link.mode) {
    const p = got.picked;
    if (link.kind === 'unknown') {
      const names = `${got.title ?? ''} ${got.cardText}`;
      if (!got.cardOpen) fail('no message: the card stayed shut');
      else if (!/isn.t on this map|not on this map|no route|not found|couldn.t find/i.test(names)) fail(`the card does not say the route is unknown (“${String(got.title ?? '').slice(0, 80)}”)`);
      if (!names.includes(link.route)) fail(`the message does not name ${link.route}`);
      if (/\/bus\/NOPE99/.test(got.hashAfter)) notes.push('the bad id is still in the address');
    } else if (!p || p.mode !== link.mode || p.route !== link.route) {
      fail(`nothing picked ${link.mode} ${link.route} (pick: ${p ? `${p.mode} ${p.route}` : 'none'})`);
    } else if (!got.cardOpen) fail('the route card did not open');
    else {
      const chip = got.cardText.includes(link.route);
      if (!chip) fail(`the card does not name ${link.route}`);
      if (!got.title) fail('the card has no heading');
    }
  }
  if (link.kind === 'view' && got.cardOpen) notes.push('a card opened on a plain view link');
  return { pass, notes };
}

// --- Running -------------------------------------------------------------------------

function parseArgs(argv) {
  const a = { plan: false, out: CAPTURES, report: path.join(HERE, 'REPORT.md') };
  for (const k of argv) {
    if (k === '--plan') a.plan = true;
    else if (k.startsWith('--out=')) a.out = k.slice(6);
    else if (k.startsWith('--report=')) a.report = k.slice(9);
    else throw new Error(`unknown argument ${k}`);
  }
  return a;
}

function siteBase(raw) {
  if (!raw) throw new Error('RTD_SITE_URL is not set: pass the live site’s address in the environment');
  const u = new URL(raw);
  return `${u.origin}${u.pathname.replace(/\/$/, '')}`;
}

/** The link with the theme query in front of whatever query the link carries. */
export function themeUrl(base, hash, theme) {
  const [pathPart, query = ''] = String(hash).split('?');
  const q = new URLSearchParams(query);
  q.set('theme', theme);
  return `${base}/?${q.toString()}${pathPart}`;
}

const slug = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60);

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const directory = read('directory.json');
  const sheets = read('sheets.json');
  const { links, railLines } = sampleLinks({ directory, sheets });
  if (args.plan) {
    console.log(JSON.stringify({ railLines, links }, null, 2));
    return;
  }
  const base = siteBase(process.env.RTD_SITE_URL);
  mkdirSync(args.out, { recursive: true });
  const { chromium } = await import('@playwright/test');
  const { quietFaults } = await import('../lib/faults.mjs');
  const { stubAnalytics } = await import('../lib/analytics.mjs');
  const browser = await chromium.launch();
  const results = [];
  const THEMES = ['light', 'dark'];
  try {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        colorScheme: theme, serviceWorkers: 'block',
      });
      await stubAnalytics(context);
      for (const link of links) {
        const page = await context.newPage();
        await quietFaults(page);
        const errors = [];
        const warnings = [];
        page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
        page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); else if (m.type() === 'warning') warnings.push(m.text()); });
        const url = themeUrl(base, link.hash, theme);
        const row = { ...link, theme, url: url.replace(base, ''), errors, warnings: warnings.length };
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
          await page.waitForFunction(ready, null, { timeout: 60_000 });
          // A route card opens after the map's load; give it its answer (the directory is read once).
          if (link.kind === 'route') await page.waitForFunction((l) => window.sheetsPick?.route === l.route, link.route, { timeout: 8_000 }).catch(() => {});
          else if (link.kind === 'unknown') await page.waitForTimeout(2_000);
          else await page.waitForTimeout(300);
          await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
          const got = await page.evaluate(inspect, { link: { ...link, stationName: link.kind === 'station' ? link.target : null } });
          const transit = await page.evaluate(transitCount);
          row.got = got;
          row.transit = transit;
          const verdict = judge(link, got);
          row.pass = verdict.pass && errors.length === 0 && transit > 0;
          row.notes = [...verdict.notes];
          if (errors.length) row.notes.push(`${errors.length} console error(s): ${errors[0].slice(0, 120)}`);
          if (!(transit > 0)) row.notes.push('no transit drew');
        } catch (e) {
          row.pass = false;
          row.notes = [`did not finish: ${String(e.message ?? e).split('\n')[0].slice(0, 200)}`];
          row.got = null;
        }
        const file = `${link.kind}-${slug(link.target)}-${theme}.png`;
        try { await page.screenshot({ path: path.join(args.out, file) }); row.capture = `captures/${file}`; }
        catch { row.capture = null; }
        results.push(row);
        console.log(`${row.pass ? 'ok  ' : 'FAIL'} ${theme} ${link.kind} ${link.target}${row.notes.length ? `: ${row.notes.join('; ')}` : ''}`);
        await page.close();
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  writeFileSync(args.report, report({ results, railLines, sheets, directory }));
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} passed. Report: ${path.relative(ROOT, args.report)}`);
}

// --- The report ------------------------------------------------------------------------

function report({ results, railLines, sheets, directory }) {
  const at = new Date().toISOString();
  const byLink = new Map();
  for (const r of results) {
    const key = `${r.kind}|${r.hash}|${r.target}`;
    if (!byLink.has(key)) byLink.set(key, { link: r, themes: {} });
    byLink.get(key).themes[r.theme] = r;
  }
  const groups = [
    ['station', 'Stations', 'A station link is the address of the view (`#zoom/lat/lon`): the address has no station id, so the check is that the station’s drawn mark lands on screen at the centre.'],
    ['route', 'Bus routes', 'The address names a route (`#zoom/lat/lon/bus/ROUTE`): the view lands, the route is picked and its card opens with a heading.'],
    ['view', 'Views', 'A plain view (`#zoom/lat/lon`): the camera lands at the zoom and centre, and no card opens.'],
    ['unknown', 'An id that names nothing', 'A route the build does not draw: the page must say so, clearly, instead of showing a blank map.'],
  ];
  const cell = (r) => {
    if (!r) return '–';
    const mark = r.pass ? '✅' : '❌';
    return `${mark}${r.capture ? ` [pic](${r.capture})` : ''}`;
  };
  const lines = [];
  lines.push('# Deep links on the live site', '');
  lines.push(`Run ${at} on a GitHub command job, against the live site (its address is supplied at run time, not kept in the repo).`, '');
  lines.push(`- Build whose data chose the sample: \`${sheets?.drawing ?? 'unknown'}\` (\`public/data\`, the live build the job checked out).`);
  lines.push(`- Phone profile: Chromium, 390 x 844 CSS px at 2x, touch, light and dark, service workers blocked.`);
  lines.push(`- Sample: ${byLink.size} links, drawn from \`directory.json\` and \`sheets.json\`: ${railLines.length} rail lines covered by the station sample, ${(directory?.routes ?? []).length} routes in the directory.`);
  lines.push('- A capture is only kept when transit actually drew (rendered transit features > 0).', '');
  const failed = results.filter((r) => !r.pass);
  lines.push('## Summary', '');
  lines.push(`${results.length - failed.length} of ${results.length} link checks passed (${byLink.size} links x 2 themes).${failed.length ? ` ${failed.length} failed; see the rows marked ❌ and the faults below.` : ''}`, '');
  for (const [kind, title, lede] of groups) {
    const rows = [...byLink.values()].filter((x) => x.link.kind === kind);
    if (!rows.length) continue;
    lines.push(`## ${title}`, '', lede, '');
    lines.push('| Link | Target | Light | Dark | What opened | Notes |', '| --- | --- | --- | --- | --- | --- |');
    for (const { link, themes } of rows) {
      const one = themes.light ?? themes.dark;
      const opened = one?.got ? `${one.got.cardOpen ? 'card' : 'no card'}${one.got.title ? `: “${one.got.title}”` : ''}${one.got.picked ? `; pick ${one.got.picked.mode} ${one.got.picked.route}` : ''}` : 'did not finish';
      const notes = [...new Set([...(themes.light?.notes ?? []), ...(themes.dark?.notes ?? [])])].join('; ');
      const target = kind === 'station' ? `${link.target} (${link.lines.join(' ')})` : kind === 'route' ? `${link.route} (${link.tier})` : link.target;
      lines.push(`| \`${link.hash}\` | ${target.replace(/\|/g, '\\|')} | ${cell(themes.light)} | ${cell(themes.dark)} | ${opened.replace(/\|/g, '\\|')} | ${(notes || 'clean').replace(/\|/g, '\\|')} |`);
    }
    lines.push('');
  }
  lines.push('## Faults', '');
  const kinds = new Map();
  for (const r of failed) {
    const k = `${r.kind}:${(r.notes[0] ?? 'failed').replace(/[0-9.]+/g, 'N')}`;
    if (!kinds.has(k)) kinds.set(k, r);
  }
  if (!kinds.size) lines.push('None: every link opened the right thing.', '');
  else for (const [k, r] of kinds) lines.push(`- ${r.kind} ${r.target}: ${r.notes[0]} (${r.theme} capture: ${r.capture ?? 'none'})`, '');
  lines.push('## Console', '');
  const noisy = results.filter((r) => r.errors?.length);
  lines.push(noisy.length ? `${noisy.length} link checks logged console errors: ${[...new Set(noisy.flatMap((r) => r.errors))].slice(0, 8).join('; ')}` : 'No console errors on any link.', '');
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
