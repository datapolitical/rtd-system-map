// #860 "Mac matrix": Chromium and Safari/WebKit, light and dark, phone and desktop,
// a full zoom sweep in both directions (every drawing band, every handover), plus
// pick/clear and reduced motion.
//
// Runs on the Mac as a command job: the job's worktree has public/ (data, tiles,
// vendor) from the protected RTD data cache and node_modules, so nothing is built
// here and no npm ci runs. The page is served by qa/perf/serve-range.mjs, which
// strips a stale #poster stamp (scripts/lib/page-stamp.mjs); every picture passes
// the shared transit gate (qa/lib/transit-guard.mjs) before it is saved.
//
// Usage: node qa/860-mac-matrix/capture.mjs --engine chromium|webkit [--out DIR]
//        [--cap 17] [--place lat,lon] [--port N]
// The PORT the job assigns is used when --port is absent.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from '@playwright/test';
import { assertTransitRendered } from '../lib/transit-guard.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));

// Union Station Transit Center (public/data/stations.geojson): a dense place where
// every drawing has content, so a band is never inspected on an empty screen.
const UNION = { lat: 39.7536, lon: -105.00067 };

const VIEWPORTS = {
  phone: { width: 402, height: 874, deviceScaleFactor: 3 },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
};
const THEMES = ['light', 'dark'];
// The page's own drawings (public/js/sheets/style.js DRAWINGS): 8.75, 10, 11, 12,
// 13, 14, 15, 16. A sweep stops one zoom past the closest drawing.
const DEFAULT_CAP = 17;
const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];

const round = (v) => Math.round(v * 1000) / 1000;

/**
 * The sweep's zooms, from the page's bands ({ zooms, ids } as window.sheetsZooms gives
 * them): every drawing's own zoom (each handover, exactly), the middle of every band
 * (the settled edge either side of each handover), and the cap. Ascending; the
 * descending sweep is the same list reversed.
 */
export function sweepSamples({ zooms, ids }, { cap = DEFAULT_CAP } = {}) {
  if (!Array.isArray(zooms) || !zooms.length) throw new Error('no drawing zooms');
  const bands = zooms.map((lo, i) => ({ id: ids?.[i], lo, hi: i + 1 < zooms.length ? zooms[i + 1] : cap }));
  const first = bands[0].lo;
  const set = new Set();
  for (const b of bands) {
    if (b.lo > cap + 1e-9) continue;
    set.add(round(Math.max(b.lo, first)));
    const hi = Math.min(b.hi, cap);
    if (hi > b.lo) set.add(round((b.lo + hi) / 2));
  }
  set.add(round(cap));
  const out = [...set].filter((z) => z >= first - 1e-9 && z <= cap + 1e-9).sort((a, b) => a - b);
  // Every band has a sample inside it, and every handover is sampled exactly.
  for (const b of bands) {
    if (b.lo > cap + 1e-9) continue;
    const hi = Math.min(b.hi, cap);
    if (!out.some((z) => z >= b.lo - 1e-9 && z <= hi + 1e-9)) throw new Error(`band ${b.id} has no sample`);
    if (b.lo <= cap && !out.includes(round(b.lo))) throw new Error(`handover at ${b.lo} is not sampled`);
  }
  return out;
}

/** The drawing a zoom is in, from the page's bands. */
export function drawingAt(zooms, zoom) {
  let found = null;
  for (let i = 0; i < zooms.zooms.length; i++) if (zoom >= zooms.zooms[i] - 1e-9) found = zooms.ids[i];
  return found;
}

function parseArgs(argv) {
  const a = { engine: null, cap: DEFAULT_CAP, place: UNION, port: Number(process.env.PORT || 8788) };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--engine') a.engine = argv[++i];
    else if (k === '--out') a.out = argv[++i];
    else if (k === '--cap') a.cap = Number(argv[++i]);
    else if (k === '--port') a.port = Number(argv[++i]);
    else if (k === '--place') {
      const [lat, lon] = argv[++i].split(',').map(Number);
      if (![lat, lon].every(Number.isFinite)) throw new Error('--place is lat,lon');
      a.place = { lat, lon };
    } else throw new Error(`unknown argument ${k}`);
  }
  if (!['chromium', 'webkit'].includes(a.engine)) throw new Error('--engine is chromium or webkit');
  a.out = a.out ?? `${HERE}captures/${a.engine}`;
  return a;
}

const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_');

export async function serve(root, port) {
  const child = spawn(process.execPath, [`${ROOT}qa/perf/serve-range.mjs`, root, String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const url = `http://127.0.0.1:${port}`;
  const t0 = Date.now();
  while (Date.now() - t0 < 20_000) {
    try { const r = await fetch(`${url}/index.html`); if (r.ok) return { child, url }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error(`server did not start on ${port}: ${log.slice(-400)}`);
}

export async function openPage(browser, { url, theme, viewport, reducedMotion = 'no-preference' }) {
  const vp = VIEWPORTS[viewport];
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, colorScheme: theme, reducedMotion, serviceWorkers: 'block' });
  const page = await context.newPage();
  await stubAnalytics(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  await page.evaluate(async () => { await document.fonts?.ready; return true; });
  const zooms = await page.evaluate(() => ({ ...window.sheetsZooms, max: window.sheetsMap.getMaxZoom(), min: window.sheetsMap.getMinZoom() }));
  return { context, page, errors, zooms, theme, viewport, reducedMotion };
}

export async function goTo(page, { zoom, lat, lon }) {
  await page.evaluate(async (z) => {
    const m = window.sheetsMap;
    window.__at = false;
    m.jumpTo({ zoom: z });
    const done = () => { window.__at = true; };
    // Two quiet checks in a row: a handover asks for new tiles a moment after the jump.
    let quiet = 0;
    const settle = () => {
      quiet = (!m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded()) ? quiet + 1 : 0;
      if (quiet >= 2) done(); else setTimeout(settle, 180);
    };
    settle();
    setTimeout(done, 20_000);
  }, zoom);
  await page.waitForFunction(() => window.__at === true, null, { timeout: 25_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function shot(page, session, file, meta) {
  const transit = await assertTransitRendered(page, { label: `${session.theme} ${session.viewport} ${meta.kind} z${meta.zoom}` });
  await mkdir(file.replace(/\/[^/]+$/, ''), { recursive: true });
  await page.screenshot({ path: file });
  return { file: file.slice(ROOT.length), ...meta, transit, theme: session.theme, viewport: session.viewport, reducedMotion: session.reducedMotion };
}

/** Open a route's card through the page's own address, as a tap on it would. */
async function pick(page, { mode, route, zoom }) {
  await page.evaluate(({ mode, route, zoom }) => {
    const m = window.sheetsMap, c = m.getCenter();
    location.hash = `#${zoom}/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}/${mode}/${encodeURIComponent(route)}`;
  }, { mode, route, zoom });
  await page.waitForFunction(({ mode, route }) => window.sheetsPick?.mode === mode && window.sheetsPick?.route === route, { mode, route }, { timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector('#card').hidden, null, { timeout: 30_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function clear(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.sheetsPick == null && document.querySelector('#card').hidden, null, { timeout: 15_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const { child, url } = await serve(`${ROOT}public`, args.port);
  const records = [], failures = [];
  let samples = null;
  const browser = args.engine === 'webkit' ? await webkit.launch() : await chromium.launch({ args: GPU_ARGS });
  try {
    for (const viewport of Object.keys(VIEWPORTS)) {
      for (const theme of THEMES) {
        const session = await openPage(browser, { url, theme, viewport });
        samples ??= sweepSamples(session.zooms, { cap: args.cap });
        const dir = `${args.out}/${viewport}-${theme}`;
        try {
          // Full sweep up, then the same zooms down, on one page: the down sweep is
          // where a drawing left behind by the handover shows.
          for (const [dirName, list] of [['up', samples], ['down', [...samples].reverse()]]) {
            let i = 0;
            for (const zoom of list) {
              await goTo(session.page, { ...args.place, zoom });
              const file = `${dir}/${dirName}/${String(++i).padStart(2, '0')}-z${zoom}.png`;
              records.push(await shot(session.page, session, file, { kind: `sweep-${dirName}`, zoom, drawing: drawingAt(session.zooms, zoom), seq: i }));
            }
          }
          // Pick and clear: a bus at 13, a rail line at 14.
          for (const p of [{ mode: 'bus', route: '15', zoom: 13 }, { mode: 'rail', route: 'A', zoom: 14 }]) {
            await goTo(session.page, { ...args.place, zoom: p.zoom });
            await pick(session.page, p);
            records.push(await shot(session.page, session, `${dir}/pick/${p.mode}-${safe(p.route)}-picked.png`, { kind: 'pick', zoom: p.zoom, pick: p }));
            await clear(session.page);
            records.push(await shot(session.page, session, `${dir}/pick/${p.mode}-${safe(p.route)}-cleared.png`, { kind: 'clear', zoom: p.zoom, pick: p }));
          }
        } catch (e) {
          failures.push({ viewport, theme, error: String(e.stack ?? e) });
        }
        records.push({ kind: 'page-errors', viewport, theme, errors: session.errors });
        await session.context.close();
      }
    }
    // Reduced motion: the same pick/clear and one handover, with the media query reduced.
    for (const theme of THEMES) {
      const session = await openPage(browser, { url, theme, viewport: 'phone', reducedMotion: 'reduce' });
      const dir = `${args.out}/phone-${theme}/reduced`;
      try {
        const asked = await session.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
        if (!asked) throw new Error('the page did not see prefers-reduced-motion: reduce');
        await goTo(session.page, { ...args.place, zoom: 13 });
        await pick(session.page, { mode: 'bus', route: '15', zoom: 13 });
        records.push(await shot(session.page, session, `${dir}/pick-picked.png`, { kind: 'reduced-pick', zoom: 13, reduced: asked }));
        await clear(session.page);
        records.push(await shot(session.page, session, `${dir}/pick-cleared.png`, { kind: 'reduced-clear', zoom: 13, reduced: asked }));
        await goTo(session.page, { ...args.place, zoom: 13 });
        records.push(await shot(session.page, session, `${dir}/handover-z13.png`, { kind: 'reduced-handover', zoom: 13, drawing: drawingAt(session.zooms, 13), reduced: asked }));
      } catch (e) {
        failures.push({ viewport: 'phone', theme, reducedMotion: true, error: String(e.stack ?? e) });
      }
      records.push({ kind: 'page-errors', viewport: 'phone', theme, reducedMotion: true, errors: session.errors });
      await session.context.close();
    }
    const summary = { engine: args.engine, version: browser.version(), url, place: args.place, cap: args.cap, samples, at: new Date().toISOString(), captures: records.filter((r) => r.file), failures };
    await writeFile(`${args.out}/manifest.json`, JSON.stringify({ ...summary, records }, null, 1));
    console.log(`captured ${summary.captures.length} pictures, ${failures.length} failures -> ${args.out}`);
    if (failures.length) { for (const f of failures) console.error(`${f.viewport}/${f.theme}: ${f.error.split('\n')[0]}`); process.exitCode = 1; }
  } finally {
    await browser.close();
    child.kill();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run().catch((e) => { console.error(e.stack ?? e.message); process.exit(1); });
