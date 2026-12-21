// npm run check:screen -- --url URL --set pins [--engine webkit] [--theme dark] [--out DIR] [--keep] [--only id,id]
// Capture then measure; each view's folder holds rider.png and record.json (A, B, C, K, I only with --keep).
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { closeSession, launch, openPage, captureView, saveStyle } from './capture.mjs';
import { measureView } from './measure.mjs';
import { viewsFor, weekSeed } from './grid.mjs';
import { hintFrom, plantViews } from './plant.mjs';
import { loadConfig, loadRecords } from './inputs.mjs';
import { detectAll } from './detect/index.mjs';
import { collect } from './collect.mjs';
import { score } from './score.mjs';
import { coverageFromRun, coverageLines, scopeLines } from './coverage.mjs';
import { planCandidates } from './plan.mjs';

const DATA = new URL('../../public/data/', import.meta.url);
const readJson = async (f) => JSON.parse(await readFile(new URL(f, DATA), 'utf8'));

/** What the sets read: the page's bands, the built sheets, station and route names. Nothing is written here by hand. */
export async function loadData(zooms, args) {
  const sheets = {};
  for (const id of zooms.ids) sheets[id] = await readJson(`sheet-${id}.geojson`).catch(() => null);
  const stations = (await readJson('stations.geojson')).features;
  const routes = (await readJson('directory.json')).routes;
  const plan = await readJson('lettering-plan.json');
  const meta = await readJson('sheets.json');
  const place = args.place ? parsePlace(args.place, stations) : null;
  return { zooms, sheets, stations, routes, plan, hub: meta.hub, place, names: args.names ? args.names.split('|') : [] };
}

/** `--place "lat,lon"` or a station's name. */
export function parsePlace(text, stations) {
  const m = String(text).match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m) return { name: text, lat: +m[1], lon: +m[2] };
  const flat = (x) => String(x).toLowerCase().replace(/\s+/g, '');
  const st = stations.find((x) => flat(x.properties.name) === flat(text)) ?? stations.find((x) => flat(x.properties.name).includes(flat(text)));
  if (!st) throw new Error(`no place "${text}"`);
  return { name: st.properties.name, lat: st.geometry.coordinates[1], lon: st.geometry.coordinates[0] };
}

export function parseArgs(argv) {
  const a = { set: 'pins', engine: 'chromium', keep: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--keep') a.keep = true;
    else if (k === '--software') a.software = true;
    else if (k === '--strict' || k === '--no-analyse' || k === '--weekly') a[k.slice(2)] = true;
    else if (k.startsWith('--')) a[k.slice(2)] = argv[++i];
  }
  return a;
}
const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_');

export async function run(args) {
  if (!args.url) throw new Error('--url is required');
  if (!['chromium', 'webkit'].includes(args.engine)) throw new Error('--engine is chromium or webkit');
  const runId = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
  const out = args.out ?? `qa/.scratch/screen/${runId}`;
  const pinsDoc = JSON.parse(await readFile(new URL('./pins.json', import.meta.url), 'utf8')), pins = pinsDoc.pins, shots = pinsDoc.shots ?? [];
  const browser = await launch(args.engine, { software: args.software });
  let views, data = null, zooms = null;
  if (args.set === 'pins') views = viewsFor('pins', { pins, shots, theme: args.theme, viewport: args.viewport });
  else if (args.set === 'plants') {
    // One dense station view (the pin 7 camera), every plant, and the same view clean; a fresh page for each.
    const cam = pins.find((p) => p.id === 'p07').view;
    const lc = pins.find((p) => p.id === 'p03-G').view;
    views = plantViews({ camera: { zoom: cam.zoom, lat: cam.lat, lon: cam.lon }, lineCamera: { zoom: lc.zoom, lat: lc.lat, lon: lc.lon }, theme: !args.theme || args.theme === 'both' ? 'dark' : args.theme, viewport: args.viewport ?? 'phone-bars' });
  } else {
    // The bands are the page's: open it once to read them.
    const probe = await openPage(browser, { url: args.url, theme: 'dark', viewport: 'phone' });
    zooms = probe.zooms;
    await closeSession(probe);
    data = await loadData(zooms, args);
    if (args.set === 'sweep') data.names = data.names.length ? data.names : [...new Set(pins.filter((p) => p.id.startsWith('p01-8.9')).flatMap((p) => p.targets ?? []))];
    // The pre-check (no browser) proposes views where a label's box crosses a line stroke.
    if (args.set === 'grid' && args.precheck !== 'off') data.precheck = planCandidates({ sheets: data.sheets, plan: data.plan, zooms, viewport: args.viewport ?? 'phone-bars' }).candidates;
    views = viewsFor(args.set, { pins, data, theme: args.theme, viewport: args.viewport, seed: args.seed ?? weekSeed(), budget: args.budget ? +args.budget : undefined });
  }
  if (args.only) { const ids = args.only.split(','); views = views.filter((v) => ids.some((id) => v.id.includes(id))); }
  if (!views.length) throw new Error('no views');
  await mkdir(out, { recursive: true });
  const summary = { url: args.url, set: args.set, engine: args.engine, runId, views: [], errors: [] };
  const groups = new Map();
  for (const v of views) { const k = `${v.theme}|${v.viewport}`; groups.set(k, [...(groups.get(k) ?? []), v]); }
  try {
    for (const [k, list] of groups) {
      const [theme, viewport] = k.split('|');
      const link = args.arrive === 'link';
      if (args.arrive && !['link', 'move'].includes(args.arrive)) throw new Error('--arrive is link or move');
      // link: the address is loaded fresh for every view; move (default): one page, the camera set after load.
      const hashOf = (v) => `#${v.camera.zoom}/${v.camera.lat}/${v.camera.lon}`;
      let session = await openPage(browser, { url: args.url, theme, viewport, ...(link ? { hash: hashOf(list[0]) } : {}) });
      summary.env = { engine: session.engine, version: session.version, renderer: session.renderer };
      await saveStyle(session, `${out}/style-${theme}.json`);
      const hints = {};
      for (const view of list) {
        if (args.set === 'plants' && view.plant) view.hint = hints[view.cam === 'line' ? 'clean-line' : 'clean'] ?? null;
        const dir = `${out}/${theme}/${safe(view.id)}`;
        if ((args.set === 'plants' || link) && view !== list[0]) { await closeSession(session); session = await openPage(browser, { url: args.url, theme, viewport, ...(link ? { hash: hashOf(view) } : {}) }); }
        try {
          const cap = await captureView(session, link ? { ...view, arrive: 'link' } : view, dir);
          const rec = await measureView(dir, { keep: args.keep });
          if (args.set === 'plants' && view.id.startsWith('clean')) hints[view.id] = hintFrom(rec);
          summary.views.push({ id: view.id, theme, viewport, seconds: cap.seconds, ...rec.summary, drawing: rec.drawing });
          console.log(`${view.id}: ${rec.summary.labels} labels, ${rec.summary.unstable} unstable, ${cap.seconds}s`);
        } catch (e) {
          summary.errors.push({ id: view.id, error: String(e.stack ?? e) });
          console.error(`${view.id}: ${e.message}`);
        }
      }
      summary.pageErrors = session.errors;
      const consoleEvents = await session.errorLog.list();
      const consoleArgs = await session.errorLog.full();
      const consoleErrors = [...consoleEvents, ...consoleArgs.map((text) => `console args: ${text}`)];
      if (consoleErrors.length) { summary.consoleErrors = [...(summary.consoleErrors ?? []), ...consoleErrors]; console.error(`console errors:\n${consoleErrors.join('\n')}`); }
      await closeSession(session);
    }
  } finally { await browser.close(); }
  await writeFile(`${out}/summary.json`, JSON.stringify(summary, null, 1));
  if (!summary.views.length) throw new Error('nothing was captured');
  // What this run measured, and what is left. The seed rotates weekly; the history adds the earlier
  // records up so every drawing's never-yet-measured cells are computable from the records.
  const seed = args.seed ?? weekSeed();
  const historyDir = args['coverage-history'] ?? 'qa/.scratch/screen/coverage-history';
  const history = await readCoverageHistory(historyDir);
  const covData = data ?? { sheets: {}, zooms: null, stations: (await readJson('stations.geojson').catch(() => ({ features: [] }))).features };
  const cov = coverageFromRun({ records: await loadRecords(out), sheets: covData.sheets ?? {}, zooms: covData.zooms ?? zooms, stations: { features: covData.stations ?? [] }, plan: covData.plan ?? null, pins, seed, viewport: args.viewport ?? 'phone-bars', history });
  await writeFile(`${out}/coverage.json`, JSON.stringify(cov, null, 1));
  await mkdir(historyDir, { recursive: true });
  await writeFile(`${historyDir}/${runId}-${safe(args.set)}-${safe(seed)}.json`, JSON.stringify(cov, null, 1));
  console.log(`\ncoverage record (seed ${cov.seed}): ${out}/coverage.json`);
  for (const l of coverageLines(cov)) console.log(l);
  console.log(`pins measured across the district: ${cov.pins.measured} of ${cov.pins.total}${cov.pins.share != null ? ` (${Math.round(cov.pins.share * 100)}%)` : ''}`);
  return { out, summary };
}

/** Earlier coverage records in a history folder (none is no history, not an error). */
async function readCoverageHistory(dir) {
  const out = [];
  for (const f of (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')).sort()) {
    try { out.push(JSON.parse(await readFile(`${dir}/${f}`, 'utf8'))); } catch { /* a half-written record is skipped */ }
  }
  return out;
}

/** Records -> findings -> collect -> score, all from files (no browser). */
export async function analyse(out, args = {}) {
  const config = await loadConfig();
  const records = await loadRecords(out);
  const raw = detectAll(records, config);
  const doc = await collect({ raw, records, out, previous: args.previous ?? null });
  const s = doc.summary;
  console.log(`findings: ${s.total} (${s.faults} faults) from ${records.length} views`);
  console.log(Object.entries(s.byKind).map(([k, n]) => `  ${k}: ${n}`).join('\n'));
  for (const l of scopeLines(doc.scope)) console.log(l);
  if (doc.changes) console.log(`since the earlier run: ${doc.changes.new.length} new, ${doc.changes.still.length} still, ${doc.changes.gone.length} gone`);
  const pinsDir = args.set === 'pins' ? out : args.pins ?? null;
  if (pinsDir || args.plants || args.set === 'plants') await score({ pinsDir, plantsDir: args.plants ?? (args.set === 'plants' ? out : null), out: `${out}/score.json`, strict: !!args.strict });
  return doc;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  (args.from ? Promise.resolve({ out: args.from, summary: { views: [1], errors: [] } }) : run(args)).then(async ({ out, summary }) => {
    if (!args['no-analyse']) {
      await analyse(out, args);
      if (args.weekly) {
        const { runWeekly } = await import('./look/weekly.mjs');
        const stations = JSON.parse(await readFile(new URL('../../public/data/stations.geojson', import.meta.url), 'utf8')).features.map((f) => f.properties);
        const rep = await runWeekly(out, { stations });
        console.log(`weekly model step: ${rep.stats.calls} calls, ${rep.stats.input + rep.stats.output} tokens, cost ${rep.stats.cost}, ${rep.seconds}s; trace-wrong ${rep.traceWrong.length}`);
      } else console.log('rules-only run: zero model calls');
      const { buildReport } = await import('./report.mjs');
      const rates = JSON.parse(await readFile(new URL('./notes/look/audit-rates.json', import.meta.url), 'utf8').catch(() => '{}'));
      const rep = await buildReport(out, { rates });
      await writeFile(`${out}/report.html`, rep.html);
      if (rep.review) await writeFile(`${out}/review.json`, JSON.stringify(rep.review, null, 1));
      console.log(`${out}/report.html${rep.error ? ' (no views: error page)' : ''}`);
    }
    console.log(`wrote ${out} (${summary.views.length} views, ${summary.errors.length} errors)`);
    if (summary.errors.length) process.exitCode = 1;
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
