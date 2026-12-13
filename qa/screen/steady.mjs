// Is the map the same map at every zoom and in both themes? The steady checks.
//
//   node qa/screen/steady.mjs [--only steady-presence,colour-ground] [--out DIR] [--no-feed]
//
// Five kinds (qa/screen/notes/steady.md has the rules, the numbers and what the judging found):
//   steady-presence  something drawn, gone at a finer drawing, back at a finer one still; gone for good; in one theme only
//   steady-style     one line changes colour or width order between drawings, or lightness order between themes
//   colour-ground    a line, station mark or badge under 3:1 against a ground it is drawn over, per theme
//   truth-colour     a rail line drawn far from the feed's route colour
//   feed-doubt       the feed breaks a published validator rule at a place (always a note)
// Reads public/data (RTD_DATA_DIR overrides) and the feed (RTD_GTFS_ZIP names a local copy; else the published
// zip is downloaded into qa/.scratch/screen/feed/). Writes findings.json, summary.json, feed-doubt.json and
// ground-pairs.json to qa/.scratch/screen/steady/. No browser; one core.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { DRAWINGS } from '../../public/js/sheets/style.js';
import { STEADY_CONFIG } from './lib/steady-config.mjs';
import { STEADY_KINDS } from './lib/steady-finding.mjs';
import { steadyStyle as styleOf } from './lib/steady-style.mjs';
import { thingsOf } from './lib/steady-things.mjs';
import { steadyPresence } from './detect/steady-presence.mjs';
import { steadyStyle } from './detect/steady-style.mjs';
import { colourGround } from './detect/colour-ground.mjs';
import { truthColour } from './detect/truth-colour.mjs';
import { feedDoubt, feedDoubtFindings, feedDoubtNear } from './detect/feed-doubt.mjs';
import { readCsv } from '../../scripts/lib/gtfs.mjs';
import { FEED_URL } from './lib/feed.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = process.env.RTD_DATA_DIR ?? path.join(ROOT, 'public/data');
const readJson = async (f) => JSON.parse(await readFile(path.join(DATA, f), 'utf8'));
export const THEMES = ['light', 'dark'];

async function loadFeedTexts(cacheDir) {
  const file = process.env.RTD_GTFS_ZIP;
  let bytes;
  if (file) bytes = new Uint8Array(await readFile(file));
  else {
    const res = await fetch(FEED_URL);
    if (!res.ok) throw new Error(`downloading the feed: ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
    await mkdir(cacheDir, { recursive: true });
    await writeFile(path.join(cacheDir, 'google_transit.zip'), bytes);
  }
  const want = ['routes.txt', 'trips.txt', 'stops.txt', 'stop_times.txt', 'shapes.txt'];
  const z = unzipSync(bytes, { filter: (f) => want.includes(f.name.split('/').pop()) });
  const dec = new TextDecoder();
  return Object.fromEntries(Object.entries(z).map(([n, d]) => [n.split('/').pop(), dec.decode(d)]));
}

/** Run the checks. Returns { findings, summary parts }. */
export async function runSteady({ only = STEADY_KINDS, feed = true, cfg = STEADY_CONFIG, log = () => {}, cacheDir } = {}) {
  const on = (k) => only.includes(k);
  const order = DRAWINGS.map((d) => String(d.id));
  const findings = [];
  const out = { judged: {}, extra: {} };
  const styles = {};
  if (on('steady-presence') || on('steady-style') || on('colour-ground') || on('truth-colour')) {
    for (const t of THEMES) { styles[t] = await styleOf({ theme: t }); log(`style ${t}: ${styles[t].length} drawings`); }
  }
  if (on('steady-presence')) {
    const sheets = [];
    for (const id of order) sheets.push({ id, features: (await readJson(`sheet-${id}.geojson`)).features });
    const plan = await readJson('lettering-plan.json');
    const r = steadyPresence({ ...thingsOf({ sheets, plan }), themes: styles, cfg });
    findings.push(...r.findings); out.judged['steady-presence'] = r.judged;
    log(`steady-presence: ${r.findings.length}`);
  }
  if (on('steady-style')) {
    const r = steadyStyle({ order, themes: styles, cfg });
    findings.push(...r.findings); out.judged['steady-style'] = r.judged;
    log(`steady-style: ${r.findings.length}`);
  }
  if (on('colour-ground')) {
    out.extra.groundPairs = [];
    out.judged['colour-ground'] = 0;
    for (const t of THEMES) {
      const r = colourGround({ theme: t, drawings: styles[t], cfg });
      findings.push(...r.findings); out.extra.groundPairs.push(...r.pairs); out.judged['colour-ground'] += r.judged;
    }
    log(`colour-ground: ${findings.filter((f) => f.kind === 'colour-ground').length}`);
  }
  let texts = null;
  if (feed && (on('truth-colour') || on('feed-doubt'))) {
    try { texts = await loadFeedTexts(cacheDir); log('feed loaded'); } catch (e) { log(`feed: ${e.message}`); out.extra.feedError = e.message; }
  }
  if (on('truth-colour') && texts) {
    const colours = {};
    for (const r of readCsv(texts['routes.txt'])) if (r.route_color) colours[r.route_short_name || r.route_id] = r.route_color;
    const r = truthColour({ drawings: styles.light, feed: colours, cfg });
    findings.push(...r.findings); out.judged['truth-colour'] = r.judged; out.extra.truthRows = r.rows;
    log(`truth-colour: ${r.findings.length}`);
  }
  if (on('feed-doubt') && texts) {
    const r = feedDoubt(texts, cfg);
    out.extra.feedDoubt = r.items; out.judged['feed-doubt'] = r.items.length;
    findings.push(...feedDoubtFindings(r.items, cfg));
    log(`feed-doubt: ${r.items.length}`);
    // a finding at a place says whether the feed is doubtful there (a station or a stop with a place)
    for (const f of findings) {
      const p = f.evidence?.place;
      const near = Array.isArray(p) ? feedDoubtNear(r.items, p, cfg.feed.nearM) : [];
      if (near.length) f.evidence.feedDoubt = [...new Set(near.map((i) => i.rule))];
    }
  }
  return { findings, ...out };
}

export function tables(findings) {
  const t = {};
  for (const f of findings) {
    const k = (t[f.kind] ??= {});
    const d = `${f.drawing ?? 'all'}/${f.theme ?? 'both'}`;
    (k[d] ??= { note: 0, fault: 0 })[f.severity]++;
  }
  return t;
}

const DEFAULT_OUT = path.join(ROOT, 'qa/.scratch/screen/steady');
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
  const outDir = path.resolve(arg('--out') ?? DEFAULT_OUT);
  const t0 = Date.now();
  const r = await runSteady({ only: arg('--only')?.split(',') ?? STEADY_KINDS, feed: !process.argv.includes('--no-feed'), log: (s) => console.error(s), cacheDir: path.join(ROOT, 'qa/.scratch/screen/feed') });
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'findings.json'), JSON.stringify(r.findings, null, 1));
  if (r.extra.feedDoubt) await writeFile(path.join(outDir, 'feed-doubt.json'), JSON.stringify(r.extra.feedDoubt, null, 1));
  if (r.extra.groundPairs) await writeFile(path.join(outDir, 'ground-pairs.json'), JSON.stringify(r.extra.groundPairs, null, 1));
  if (r.extra.truthRows) await writeFile(path.join(outDir, 'truth-rows.json'), JSON.stringify(r.extra.truthRows, null, 1));
  const ru = process.resourceUsage();
  const summary = { seconds: Math.round((Date.now() - t0) / 1000), peakRssMB: Math.round(ru.maxRSS / 1024), judged: r.judged, table: tables(r.findings) };
  await writeFile(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  console.error(`done in ${summary.seconds} s, peak ${summary.peakRssMB} MB`);
}
