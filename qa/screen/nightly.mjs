// npm run check:nightly [-- --url URL --out DIR --skip-data --skip-browser --from-data DIR --from-browser DIR --update-baseline]
//
// The nightly run: the no-browser checks (check:screen:data) and the browser checks (check:screen, rules only) against
// the live site and its data, then one nightly.json: fault groups. Notes are left out. No model is called: this file
// starts the two checks as child processes and never `--weekly` (test/nightly-no-model.test.mjs holds that).
//
// A group is one kind, rule and target with every drawing, theme and place where it shows, its worst instance, a
// count, the decision it cites and a stable key (kind|rule|target, which holds no drawing, theme or view, so it does
// not move while the fault stays). It also leaves <out>/pack/ (nightly.json, summary.json, report.html and the worst
// crop of each group as crops/<id>.png): the small folder a Mac job commits. Exit 0 whatever the map's faults; 2 only if neither check produced anything.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { badness } from './collect.mjs';
import { SQUARED } from './decision-kinds.mjs';
import { quietEntry } from './findings-list.mjs';
import { NIGHTLY } from './nightly-config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASELINE_DATA = path.join(ROOT, 'qa/screen/baseline-data.json');

export const hashOf = (key) => createHash('sha1').update(key).digest('hex').slice(0, 12);
export const groupKey = (f) => `${f.kind}|${f.sub ?? f.rule ?? '-'}|${f.target ?? '-'}`;
const num = (x) => Math.round(x * 100) / 100;

/** Browser findings carry their family as 'browser'; the data ones as their own. */
const familyOf = (f) => f.family ?? 'browser';

/**
 * Findings (faults only) into groups. Pure: the order of the input does not change a key or a group.
 * `baselineKeys`: the instance keys of the baseline; a group is baselined when any of its instances is in it.
 * `store`: the findings list (findings-list.mjs), when the run has one; a group it holds quiet is marked
 * `quiet`, with the store's reason, so the summary does not count it as new again.
 */
export function groupFindings(findings, { baselineKeys = new Set(), store = null } = {}) {
  const by = new Map();
  for (const f of findings) {
    if (f.severity !== 'fault') continue;
    const key = groupKey(f);
    (by.get(key) ?? by.set(key, []).get(key)).push(f);
  }
  const groups = [];
  for (const [key, list] of by) {
    const sorted = [...list].sort((a, b) => badness(b) - badness(a) || String(a.key).localeCompare(String(b.key)));
    const worst = sorted[0];
    const row = SQUARED[worst.kind];
    const places = new Map();
    for (const f of list) {
      const v = f.view ?? {};
      const p = `${f.drawing ?? '-'}|${v.zoom ?? '-'}|${v.lat ?? '-'}|${v.lon ?? '-'}`;
      if (!places.has(p)) places.set(p, { drawing: f.drawing ?? null, zoom: v.zoom ?? null, lat: v.lat ?? null, lon: v.lon ?? null });
    }
    const placeList = [...places.values()].sort((a, b) => String(a.drawing).localeCompare(String(b.drawing)) || (a.zoom ?? 0) - (b.zoom ?? 0) || (a.lat ?? 0) - (b.lat ?? 0));
    const g = {
      key, id: hashOf(key), kind: worst.kind, rule: worst.sub ?? worst.rule ?? null, target: worst.target ?? null, family: familyOf(worst),
      count: list.reduce((n, f) => n + (f.count ?? 1), 0),
      drawings: [...new Set(list.map((f) => f.drawing).filter((d) => d != null))].sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b))),
      themes: [...new Set(list.flatMap((f) => f.themes ?? (f.theme ? [f.theme] : [])))].sort(),
      places: placeList.length, placeList: placeList.slice(0, 25),
      rank: num(badness(worst)),
      worst: { drawing: worst.drawing ?? null, theme: worst.theme ?? worst.themes?.[0] ?? null, view: worst.view ?? null, link: worst.link ?? null, level: worst.level ?? null, text: worst.text ?? '', measure: worst.measure ?? {}, threshold: worst.threshold ?? {}, crop: worst.crop ?? null },
      decision: { outcome: row?.outcome ?? null, decisions: worst.decisions ?? row?.decisions ?? [], cite: row?.outcome === 'breaks' ? row.cite : null },
      baselined: list.some((f) => baselineKeys.has(f.key)),
    };
    const q = quietEntry(store, g);
    g.quiet = Boolean(q);
    if (q?.reason) g.quietReason = q.reason;
    groups.push(g);
  }
  return groups.sort((a, b) => a.key.localeCompare(b.key));
}

/** Mark each group quiet when the findings store holds a quiet entry for it, and keep the store's reason. */
export function markQuiet(groups, store) {
  for (const g of groups) {
    const q = quietEntry(store, g);
    g.quiet = Boolean(q);
    if (q?.reason) g.quietReason = q.reason;
  }
  return groups;
}

/** The pack's counts: groups, those in the baseline, those the store holds quiet, and new ones (neither). */
export function groupCounts(groups) {
  return {
    groups: groups.length,
    baselined: groups.filter((g) => g.baselined).length,
    quiet: groups.filter((g) => g.quiet).length,
    notBaselined: groups.filter((g) => !g.baselined && !g.quiet).length,
    instances: groups.reduce((n, g) => n + g.count, 0),
  };
}

/** The most memory this process and everything it started held at once, in MB (sampled every 2 s from `ps`; Linux and macOS). */
export async function withPeakMemory(fn) {
  const sample = () => new Promise((resolve) => {
    execFile('ps', ['-A', '-o', 'pid=,ppid=,rss='], { maxBuffer: 1 << 24 }, (err, out) => {
      if (err) return resolve(null);
      const rows = out.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
      const kids = new Map();
      for (const [pid, ppid, rss] of rows) (kids.get(ppid) ?? kids.set(ppid, []).get(ppid)).push({ pid, rss });
      let kb = 0;
      const walk = (pid) => { for (const k of kids.get(pid) ?? []) { kb += k.rss; walk(k.pid); } };
      walk(process.pid);
      resolve((kb + (rows.find((r) => r[0] === process.pid)?.[2] ?? 0)) / 1024);
    });
  });
  let peak = null;
  const tick = async () => { const v = await sample(); if (v != null && (peak == null || v > peak)) peak = v; };
  const timer = setInterval(tick, 2000);
  try { return { value: await fn(), peakMB: () => (peak == null ? null : Math.round(peak)) }; } finally { clearInterval(timer); }
}

function child(cmd, args, { cwd = ROOT, env = process.env } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('error', (e) => resolve({ code: 127, error: e.message }));
    p.on('close', (code, signal) => resolve({ code, signal }));
  });
}

/** The data files the no-browser checks read, as the live site serves them (a fresh checkout has none). */
export async function fetchData(site, to = path.join(ROOT, 'public/data')) {
  await mkdir(to, { recursive: true });
  const { DRAWINGS } = await import(pathToFileURL(path.join(ROOT, 'public/js/sheets/style.js')).href);
  for (const name of ['meta.json', 'sheets.json', 'lettering-plan.json', 'stations.geojson', 'routes.geojson', 'route-stops.geojson', ...DRAWINGS.map((d) => `sheet-${d.id}.geojson`)]) {
    if (existsSync(path.join(to, name))) continue; // a checkout that built its own data keeps it
    const res = await fetch(`${site}/data/${name}`, { signal: AbortSignal.timeout(180_000) });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status} from the live site`);
    await writeFile(path.join(to, name), Buffer.from(await res.arrayBuffer()));
  }
  return { fetched: true };
}

const readJson = async (f) => JSON.parse(await readFile(f, 'utf8'));

async function dataStep({ site, out, from }) {
  const t0 = Date.now();
  if (!from) {
    try { await fetchData(site); } catch (e) { return { status: 'failed', error: `data fetch: ${e.message}`, findings: [], families: {} }; }
    await child(process.execPath, ['qa/screen/data-checks.mjs', '--out', out, '--against', 'baseline']);
  }
  const dir = from ?? out;
  if (!existsSync(path.join(dir, 'findings.json'))) return { status: 'failed', error: 'the data checks wrote no findings', findings: [], families: {} };
  const doc = await readJson(path.join(dir, 'findings.json'));
  const sum = existsSync(path.join(dir, 'summary.json')) ? await readJson(path.join(dir, 'summary.json')) : {};
  const failed = sum.failed ?? [];
  return { status: failed.length ? 'partial' : 'ok', failed, seconds: Math.round((Date.now() - t0) / 1000), findings: doc.findings, families: sum.families ?? {}, pins: sum.pins ?? null };
}

async function browserStep({ site, out, from }) {
  const t0 = Date.now();
  // Rules only: no --weekly, so no model step (look/weekly.mjs is never loaded). --software only where there is no GPU to ask for (Linux).
  if (!from) await child(process.execPath, ['qa/screen/run.mjs', '--url', site, '--set', 'pins', '--theme', 'both', ...(process.platform === 'linux' ? ['--software'] : []), '--out', out]);
  const dir = from ?? out;
  if (!existsSync(path.join(dir, 'findings.json'))) return { status: 'failed', error: 'the browser run wrote no findings', findings: [] };
  const doc = await readJson(path.join(dir, 'findings.json'));
  const sum = existsSync(path.join(dir, 'summary.json')) ? await readJson(path.join(dir, 'summary.json')) : {};
  const viewErrors = (sum.errors ?? []).map((e) => String(e.id));
  return { status: viewErrors.length ? 'partial' : 'ok', seconds: Math.round((Date.now() - t0) / 1000), views: sum.views?.length ?? null, viewErrors, findings: doc.findings };
}

/**
 * The small folder a Mac job commits: nightly.json, summary.json, report.html and the worst-instance crop of each fault
 * group as crops/<group id>.png. Each group's worst.crop is rewritten to that name (or null when the kind has no picture).
 */
export async function pack(doc, { out, browserDir, dataDir }) {
  const dir = path.join(out, 'pack');
  await mkdir(path.join(dir, 'crops'), { recursive: true });
  for (const g of doc.groups) {
    const rel = g.worst?.crop;
    const src = rel ? [browserDir, dataDir].map((d) => path.join(d, rel)).find((f) => existsSync(f)) : null;
    if (src) { await copyFile(src, path.join(dir, 'crops', `${g.id}.png`)); g.worst.crop = `crops/${g.id}.png`; } else if (g.worst) g.worst.crop = null;
  }
  await writeFile(path.join(dir, 'nightly.json'), JSON.stringify(doc, null, 1) + '\n');
  await writeFile(path.join(dir, 'summary.json'), JSON.stringify({ made: doc.made, run: doc.run, ...doc.summary }, null, 1) + '\n');
  if (existsSync(path.join(browserDir, 'report.html'))) await copyFile(path.join(browserDir, 'report.html'), path.join(dir, 'report.html'));
  let bytes = 0;
  for (const f of ['nightly.json', 'summary.json', 'report.html']) if (existsSync(path.join(dir, f))) bytes += (await stat(path.join(dir, f))).size;
  for (const g of doc.groups) if (g.worst?.crop) bytes += (await stat(path.join(dir, g.worst.crop))).size;
  return { dir, bytes };
}

export function runInfo(env = process.env, site = NIGHTLY.site) {
  const repo = env.GITHUB_REPOSITORY, id = env.GITHUB_RUN_ID;
  return { site, id: id ?? null, url: repo && id ? `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repo}/actions/runs/${id}` : null, sha: env.GITHUB_SHA ?? null, ref: env.GITHUB_REF_NAME ?? null };
}

export async function main(argv) {
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const site = arg('--url') ?? NIGHTLY.site;
  const out = path.resolve(arg('--out') ?? path.join(ROOT, 'qa/.scratch/screen/nightly'));
  await mkdir(out, { recursive: true });
  const t0 = Date.now();
  const baselineKeys = new Set(existsSync(BASELINE_DATA) ? (await readJson(BASELINE_DATA)).keys : []);
  // The findings list, when this machine has it: a group quieted there is marked quiet, not new again.
  const storeFile = arg('--store') ?? process.env.RTD_SCREEN_STORE ?? null;
  const store = storeFile && existsSync(storeFile) ? await readJson(storeFile) : null;
  // --from-pack DIR re-summarises a pack already made (nightly.json and its crops) with this store, no checks run.
  const packDir = arg('--from-pack') ? path.resolve(arg('--from-pack')) : null;
  if (packDir && path.join(out, 'pack') === packDir) throw new Error('--out would write over the pack it reads; choose another --out');
  const baseDoc = packDir ? await readJson(path.join(packDir, 'nightly.json')) : null;
  let data, browser, groups, peakMB = null;
  if (baseDoc) {
    groups = markQuiet(baseDoc.groups.map((g) => ({ ...g })), store);
    data = { status: 'skipped', findings: [], families: {} };
    browser = { status: 'skipped', findings: [] };
  } else {
    const mem = await withPeakMemory(async () => {
      const data = argv.includes('--skip-data') ? { status: 'skipped', findings: [], families: {} } : await dataStep({ site, out: path.join(out, 'data'), from: arg('--from-data') });
      const browser = argv.includes('--skip-browser') ? { status: 'skipped', findings: [] } : await browserStep({ site, out: path.join(out, 'browser'), from: arg('--from-browser') });
      return { data, browser };
    });
    ({ data, browser } = mem.value);
    groups = groupFindings([...data.findings, ...browser.findings], { baselineKeys, store });
    peakMB = mem.peakMB();
  }
  const failed = [...(data.failed ?? []), ...(data.status === 'failed' ? ['data'] : []), ...(browser.status === 'failed' ? ['browser'] : [])];
  const summary = baseDoc
    ? { ...baseDoc.summary, ...groupCounts(groups) }
    : {
      seconds: Math.round((Date.now() - t0) / 1000), peakMemoryMB: peakMB, ...groupCounts(groups), failed,
      data: { status: data.status, error: data.error ?? null, seconds: data.seconds ?? null, families: Object.fromEntries(Object.entries(data.families ?? {}).map(([k, v]) => [k, { status: v.status, seconds: v.seconds, peakRssMB: v.peakRssMB }])) },
      browser: { status: browser.status, error: browser.error ?? null, seconds: browser.seconds ?? null, views: browser.views ?? null, viewErrors: browser.viewErrors ?? [] },
    };
  const doc = baseDoc
    ? { ...baseDoc, summarised: new Date().toISOString(), summary, groups }
    : { version: 1, made: new Date().toISOString(), run: runInfo(process.env, site), summary, groups };
  await writeFile(path.join(out, 'nightly.json'), JSON.stringify(doc, null, 1) + '\n');
  const packed = await pack(doc, { out, browserDir: packDir ?? arg('--from-browser') ?? path.join(out, 'browser'), dataDir: packDir ?? arg('--from-data') ?? path.join(out, 'data') });
  console.log(`pack: ${packed.dir} (${(packed.bytes / 1e6).toFixed(1)} MB)`);
  console.log(`nightly: ${groups.length} groups (${summary.baselined} in the baseline, ${summary.quiet} quiet)${baseDoc ? `, from ${path.join(packDir, 'nightly.json')}` : `, ${summary.seconds} s, peak ${summary.peakMemoryMB} MB`}${failed.length ? `; FAILED: ${failed.join(', ')}` : ''}`);
  console.log(`wrote ${path.join(out, 'nightly.json')}`);
  return data.status === 'failed' && browser.status === 'failed' ? 2 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => { console.error(e.stack ?? e); process.exitCode = 2; });
