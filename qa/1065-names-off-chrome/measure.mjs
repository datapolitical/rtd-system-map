// #1065: the per-pan cost of keeping labels off the phone controls (namesOffChrome).
//
// The step that keeps station names and line letters off the page's controls runs on
// moveend and idle (main.js). This measures it on the Mac's real GPU (Metal), phone
// viewport 390x844, both themes, over 20 pans and 10 zooms per run:
//
//   - ms inside the namesOffChrome handler itself, for the moveend pass and the idle
//     pass after it (the idle one is usually skipped by its own view guard);
//   - ms in its queued steps: the source-feature query (namesOf), the per-drawing
//     filter pass (namesOffChromeFor) and each feature-state update it runs;
//   - placement passes and map renders in each gesture's window, and frames over
//     50 ms, compared against a control arm where namesOffChrome returns at once
//     (window.__n1065.off): the difference is what the step costs the map.
//
// The page runs the real first.js bundle rebuilt at startup from the checkout's
// main.js with counters added (same esbuild options as scripts/bundle-first.mjs);
// nothing tracked is modified. Tiles and data are public/ on disk.
//
//   PORT=8794 node qa/1065-names-off-chrome/measure.mjs [--runs 1] [--themes light,dark]
//       [--arms on,off] [--out qa/1065-names-off-chrome]
import http from 'node:http';
import os from 'node:os';
import { mkdir, readFile, stat as fsStat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';
import { ports } from '../../scripts/lib/ports.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };
const PORT = ports().site;
const RUNS = Number(arg('runs', 1));
const THEMES = arg('themes', 'light,dark').split(',');
const ARMS = arg('arms', 'on,off').split(',');
const OUT = path.resolve(ROOT, arg('out', 'qa/1065-names-off-chrome'));
const PANS = Number(arg('pans', 20));
const ZOOMS = Number(arg('zooms', 10));
const START = { zoom: 12.4, lat: 39.7529, lon: -105.0002 };
const PHONE = { width: 390, height: 844 };

// ---- the instrumented bundle ------------------------------------------------------
// Every hook is a named record in window.__n1065; each is written around the original
// code, never in place of it. `off` is the control arm's switch.
const instrument = (src) => {
  const subs = [
    {
      from: 'function namesOffChrome() {',
      to: `function namesOffChrome() {
  const __t0 = performance.now();
  const __skipped = namesPassView === settleView;
  try { return namesOffChromeBody(); }
  finally { window.__n1065?.pass.push({ ms: performance.now() - __t0, skipped: __skipped, ev: window.__n1065?.ev, gesture: window.__n1065?.gesture }); }
}
function namesOffChromeBody() {
  if (window.__n1065?.off) return;`,
    },
    {
      from: 'function namesOffChromeFor(drawing, rects, box) {',
      to: `function namesOffChromeFor(drawing, rects, box) {
  const __t0 = performance.now();
  try { return namesOffChromeForBody(drawing, rects, box); }
  finally { window.__n1065?.forPass.push({ ms: performance.now() - __t0, drawing: drawing.id, gesture: window.__n1065?.gesture }); }
}
function namesOffChromeForBody(drawing, rects, box) {`,
    },
    {
      from: "map.on('moveend', namesOffChrome);\nmap.on('idle', namesOffChrome);",
      to: `map.on('moveend', () => { if (window.__n1065) window.__n1065.ev = 'moveend'; namesOffChrome(); });
map.on('idle', () => { if (window.__n1065) window.__n1065.ev = 'idle'; namesOffChrome(); });`,
    },
    {
      from: 'if (changes.length) enqueueSettle(() => applyNameChromeState(n, changes));',
      to: `if (changes.length) enqueueSettle(() => { const __t = performance.now(); try { applyNameChromeState(n, changes); } finally { window.__n1065?.filter.push({ ms: performance.now() - __t, id: \`state-\${n}\`, n: changes.length, gesture: window.__n1065?.gesture }); } });`,
    },
    {
      from: 'enqueueSettle(() => namesOf(drawing));',
      to: `enqueueSettle(() => { const __t = performance.now(); try { namesOf(drawing); } finally { window.__n1065?.query.push({ ms: performance.now() - __t, drawing: drawing.id, gesture: window.__n1065?.gesture }); } });`,
    },
  ];
  let out = src;
  for (const { from, to } of subs) {
    const n = out.split(from).length - 1;
    if (n !== 1) throw new Error(`instrument: expected one ${JSON.stringify(from)}, found ${n}`);
    out = out.replace(from, to);
  }
  return out;
};

const instrumented = (await build({
  entryPoints: [path.join(ROOT, 'public/js/sheets/main.js')],
  bundle: true, format: 'esm', target: 'es2022', minify: true, write: false, legalComments: 'none',
  external: ['/vendor/maplibre-gl.mjs'],
  plugins: [{
    name: 'instrument-main',
    setup(b) {
      b.onLoad({ filter: /sheets[\\/]main\.js$/ }, async (a) => ({ contents: instrument(await readFile(a.path, 'utf8')), loader: 'js' }));
      b.onResolve({ filter: /.*/ }, (a) => (a.kind === 'dynamic-import' ? { path: a.path, external: true } : undefined));
    },
  }],
  logLevel: 'silent',
})).outputFiles[0].text;

// ---- the server: public/ with the instrumented first.js in its place ---------------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.pmtiles': 'application/octet-stream', '.pbf': 'application/octet-stream' };
const PUB = path.join(ROOT, 'public');
const archives = JSON.parse(await readFile(path.join(PUB, 'tiles/archives.json'), 'utf8'));
const archiveList = Array.isArray(archives) ? archives : archives.archives ?? [];
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    if (p === '/js/sheets/first.js') {
      res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
      res.end(instrumented); return;
    }
    const f = path.join(PUB, p);
    if (!f.startsWith(PUB)) { res.writeHead(403); res.end(); return; }
    let isFile = false;
    try { isFile = (await fsStat(f)).isFile(); } catch { /* missing: 404 below */ }
    if (!isFile) { res.writeHead(404); res.end('not found'); return; }
    let body = await readFile(f);
    if (p.endsWith('index.html')) body = Buffer.from(prepareStamp(body.toString('utf8'), archiveList, { mode: 'strip', label: '1065' }).html);
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
console.log(`serving on ${PORT} (pid ${process.pid})`);

// ---- page records ----------------------------------------------------------------
const INIT = () => {
  const q = window.__n1065 = { gesture: null, off: false, pass: [], forPass: [], query: [], filter: [], place: [], renders: [], raf: [], loaf: [], t: performance.now() };
  let last = q.t;
  const tick = (t) => { q.raf.push([t, t - last]); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({ s: e.startTime, d: e.duration }))).observe({ type: 'long-animation-frame', buffered: true });
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// One gesture: an animated pan or zoom, then the settle queue drained. All the
// names work runs in that window; records carry the gesture id.
async function gesture(page, kind, i) {
  return page.evaluate(async ({ kind, i, START }) => {
    const m = window.sheetsMap, q = window.__n1065;
    const id = `${kind}${i}`;
    q.gesture = id;
    const ended = new Promise((r) => m.once('moveend', r));
    const t0 = performance.now();
    if (kind === 'pan') {
      const d = 140 + (i % 3) * 30;
      const [dx, dy] = [[d, 0], [0, d], [-d, 0], [0, -d]][i % 4];
      m.panBy([dx, dy], { duration: 280 });
    } else {
      const seq = [12.0, 12.5, 11.7, 12.2, 12.8, 12.1, 12.6, 11.9, 12.4, 12.9];
      m.zoomTo(seq[i % seq.length], { duration: 280 });
    }
    await ended;
    const t1 = performance.now();
    // Drain: the queued steps run one a frame; quiet means no record changed.
    const count = () => q.pass.length + q.forPass.length + q.query.length + q.filter.length;
    let lastCount = count(), lastChange = performance.now();
    while (performance.now() - t0 < 20000) {
      await new Promise((r) => setTimeout(r, 100));
      if (count() !== lastCount) { lastCount = count(); lastChange = performance.now(); }
      else if (!m.isMoving() && performance.now() - lastChange > 800) break;
    }
    return { id, t0, t1, t2: performance.now(), zoom: m.getZoom(), center: m.getCenter().toArray() };
  }, { kind, i, START });
}

// Patch the map's own placement and render loops once the page runs: counts per
// gesture window, tagged with the gesture the driver set.
const patchMap = (page) => page.evaluate(async () => {
  const m = await import('/vendor/maplibre-gl.mjs');
  const q = window.__n1065;
  const place = m.Style.prototype._updatePlacement;
  if (place && !m.Style.prototype.__n1065) {
    m.Style.prototype.__n1065 = true;
    m.Style.prototype._updatePlacement = function (...a) {
      const t = performance.now();
      try { return place.apply(this, a); } finally { q.place.push([t, performance.now() - t, q.gesture]); }
    };
    const render = m.Map.prototype._render;
    m.Map.prototype._render = function (...a) {
      const t = performance.now();
      try { return render.apply(this, a); } finally { q.renders.push([t, performance.now() - t, q.gesture]); }
    };
  }
});

// The records of one gesture's window, read from the page.
const readGesture = (page, g) => page.evaluate(({ id, t0, t2 }) => {
  const q = window.__n1065;
  const mine = (x) => x.gesture === id;
  const inWin = (t) => t >= t0 && t <= t2;
  const passes = q.pass.filter(mine);
  const gaps = q.raf.filter(([t]) => inWin(t)).map(([, g]) => g);
  const place = q.place.filter(([t]) => inWin(t));
  return {
    id,
    moveendMs: passes.filter((p) => p.ev === 'moveend').map((p) => p.ms),
    idleMs: passes.filter((p) => p.ev === 'idle').map((p) => p.ms),
    skipped: passes.filter((p) => p.skipped).length,
    windowMs: t2 - t0,
    queryMs: q.query.filter(mine).map((x) => x.ms),
    forMs: q.forPass.filter(mine).map((x) => x.ms),
    filters: q.filter.filter(mine).map((x) => ({ id: x.id, ms: x.ms })),
    placements: place.length,
    placementMs: place.reduce((a, [, d]) => a + d, 0),
    renders: q.renders.filter(([t]) => inWin(t)).length,
    maxGap: gaps.length ? Math.max(...gaps) : 0,
    over50: gaps.filter((g) => g > 50).length,
    loafMax: Math.max(0, ...q.loaf.filter((e) => e.s <= t2 && e.s + e.d >= t0).map((e) => e.d)),
  };
}, { id: g.id, t0: g.t0, t2: g.t2 });

// ---- the run ---------------------------------------------------------------------
const browser = await chromium.launch({ args: chromiumArgs() });
await mkdir(OUT, { recursive: true });
const result = { at: new Date().toISOString(), issue: 1065, viewport: PHONE, start: START, pans: PANS, zooms: ZOOMS, gpuArgs: chromiumArgs(), loadavg: os.loadavg().map((v) => Math.round(v * 100) / 100), cpus: os.cpus().length, runs: [] };
const phone = { viewport: PHONE, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };

for (const theme of THEMES) {
  for (const arm of ARMS) {
    for (let run = 1; run <= RUNS; run++) {
      const context = await browser.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
      page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
      await page.addInitScript(INIT);
      await page.goto(`http://127.0.0.1:${PORT}/#${START.zoom}/${START.lat}/${START.lon}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded?.(), null, { timeout: 120000 });
      await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
      await wait(2500);
      const renderer = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
      });
      if (/swiftshader|software/i.test(renderer)) throw new Error(`${theme} ${arm}: software GL (${renderer}); refusing to measure a real-GPU cost on it`);
      const transit = await page.evaluate(() => {
        const m = window.sheetsMap;
        let n = 0;
        for (const l of m.getStyle().layers.filter((x) => x.source && /^(sheet-)/.test(String(x.source)) && x.type === 'symbol')) {
          try { n += m.queryRenderedFeatures({ layers: [l.id] }).length; } catch { /* not drawn */ }
        }
        return n;
      });
      if (!(transit > 0)) throw new Error(`${theme} ${arm}: no transit labels drew; refusing to measure a blank map`);
      await patchMap(page);
      await page.evaluate((off) => { window.__n1065.off = off; }, arm === 'off');
      // Warm-up: one pan and one zoom so the first gesture's tile loads are not the sample.
      await gesture(page, 'pan', 19); await gesture(page, 'zoom', 9);
      const gestures = [];
      for (let i = 0; i < PANS; i++) gestures.push(await readGesture(page, await gesture(page, 'pan', i)));
      for (let i = 0; i < ZOOMS; i++) gestures.push(await readGesture(page, await gesture(page, 'zoom', i)));
      result.runs.push({ theme, arm, run, renderer, transit, errors, gestures });
      console.log(`PROGRESS ${theme} ${arm} #${run}: renderer=${renderer} transit=${transit} errors=${errors.length}`);
      for (const g of gestures) console.log(`  ${g.id}: moveend ${g.moveendMs.map((x) => x.toFixed(2)).join(',')}ms idle ${g.idleMs.map((x) => x.toFixed(2)).join(',')}ms for ${g.forMs.reduce((a, b) => a + b, 0).toFixed(2)}ms query ${g.queryMs.reduce((a, b) => a + b, 0).toFixed(2)}ms filters ${g.filters.length}/${g.filters.reduce((a, b) => a + b.ms, 0).toFixed(2)}ms place ${g.placements}/${g.placementMs.toFixed(1)}ms maxGap ${g.maxGap.toFixed(1)} over50 ${g.over50}`);
      await context.close();
    }
  }
}
await browser.close();
server.close();

// ---- summary: per theme and arm, pooled over runs and gestures ---------------------
const r1 = (v) => Math.round(v * 100) / 100;
const stat = (xs) => {
  const s = xs.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  return { n: s.length, mean: r1(s.reduce((a, b) => a + b, 0) / s.length), median: r1(q(0.5)), p95: r1(q(0.95)), max: r1(s.at(-1)), sum: r1(s.reduce((a, b) => a + b, 0)) };
};
const sum = (g, f) => f.reduce((a, b) => a + b, 0);
result.summary = {};
for (const theme of THEMES) for (const arm of ARMS) {
  const gs = result.runs.filter((r) => r.theme === theme && r.arm === arm).flatMap((r) => r.gestures);
  const per = (list) => ({
    moveendEventMs: stat(list.flatMap((g) => g.moveendMs)),
    idleEventMs: stat(list.flatMap((g) => g.idleMs)),
    forMs: stat(list.map((g) => sum(g, g.forMs))),
    queryMs: stat(list.map((g) => sum(g, g.queryMs))),
    filterMs: stat(list.map((g) => sum(g, g.filters.map((x) => x.ms)))),
    filterCount: stat(list.map((g) => g.filters.length)),
    namesMs: stat(list.map((g) => sum(g, g.forMs) + sum(g, g.queryMs) + sum(g, g.filters.map((x) => x.ms)))),
    placements: stat(list.map((g) => g.placements)),
    placementMs: stat(list.map((g) => g.placementMs)),
    maxGap: stat(list.map((g) => g.maxGap)),
    over50: list.reduce((a, g) => a + g.over50, 0),
    windowMs: stat(list.map((g) => g.windowMs)),
  });
  result.summary[`${theme} ${arm}`] = {
    gestures: gs.length,
    moveendEvents: gs.flatMap((g) => g.moveendMs).length, idleEvents: gs.flatMap((g) => g.idleMs).length,
    pans: per(gs.filter((g) => g.id.startsWith('pan'))), zooms: per(gs.filter((g) => g.id.startsWith('zoom'))), all: per(gs),
  };
}
// The A/B difference per gesture (same ids in both arms): what the step adds.
result.delta = {};
for (const theme of THEMES) {
  const of = (arm) => new Map(result.runs.filter((r) => r.theme === theme && r.arm === arm).flatMap((r) => r.gestures).map((g) => [g.id, g]));
  const on = of('on'), off = of('off');
  const ids = [...on.keys()].filter((id) => off.has(id));
  const d = (f) => stat(ids.map((id) => f(on.get(id)) - f(off.get(id))));
  result.delta[theme] = { gestures: ids.length, placements: d((g) => g.placements), placementMs: d((g) => g.placementMs), over50: d((g) => g.over50), maxGap: d((g) => g.maxGap), windowMs: d((g) => g.windowMs) };
}
await writeFile(path.join(OUT, 'raw.json'), JSON.stringify(result, null, 1) + '\n');
const f = (x) => (x ? `${x.mean} mean / ${x.median} med / ${x.p95} p95 / ${x.max} max` : '-');
console.log('\nsummary (per gesture unless marked event)');
for (const [k, s] of Object.entries(result.summary)) {
  console.log(`${k}: moveend ${f(s.all.moveendEventMs)} (event) | idle ${f(s.all.idleEventMs)} (event) | names total ${f(s.all.namesMs)} = for ${f(s.all.forMs)} + query ${f(s.all.queryMs)} + filter ${f(s.all.filterMs)} (${s.all.filterCount?.sum ?? 0} calls) | place ${f(s.all.placements)} | maxGap ${f(s.all.maxGap)} | over50 ${s.all.over50} | window ${f(s.all.windowMs)}`);
}
for (const [k, s] of Object.entries(result.delta)) {
  console.log(`delta ${k} (on - off): placements ${f(s.placements)} | placementMs ${f(s.placementMs)} | maxGap ${f(s.maxGap)} | over50 ${f(s.over50)} | window ${f(s.windowMs)}`);
}
