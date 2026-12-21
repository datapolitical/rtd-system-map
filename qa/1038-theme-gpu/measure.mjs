// #1038: re-measure the #978 theme switch on a real GPU with transit drawn.
//
// The #978 numbers came from headless SwiftShader (software GL) with no transit
// drawn, and its median frame looked worse after the change. This runs the same
// theme-switch measurement (the instrumented window from qa/959-smooth/measure.mjs)
// against three builds served from the same public/data and public/tiles:
//
//   before   a4a92fae8^  (just before #978)
//   after    a4a92fae8   (#978 as merged)
//   head     the checkout (later work on top)
//
// Chromium runs with the Mac's real GPU (Metal), phone viewport 390x844, CPU 4x,
// light and dark contexts (the toggle goes light -> dark and dark -> light).
// Every run must pass the transit guard (qa/lib/transit-guard.mjs) before and
// after the switch, so a blank map cannot be measured as a fast one.
//
//   PORT=8790 node qa/1038-theme-gpu/measure.mjs [--builds before,after,head]
//       [--runs 3] [--themes light,dark] [--out qa/1038-theme-gpu]
import http from 'node:http';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';
import { countTransitFeatures } from '../lib/transit-guard.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };
const PORT = Number(process.env.PORT || 8790);
const RUNS = Number(arg('runs', 3));
const BUILDS = arg('builds', 'before,after,head').split(',');
const THEMES = arg('themes', 'light,dark').split(',');
const OUT = path.resolve(ROOT, arg('out', 'qa/1038-theme-gpu'));
const SHOTS = path.join(OUT, 'shots');
const PHONE = { width: 390, height: 844 };
const VIEW = { lat: 39.747, lon: -104.993, zoom: 14 };
const CPU = 4;

const OVERRIDE = {
  before: path.join(ROOT, 'qa/.scratch/1038/before/public'),
  after: path.join(ROOT, 'qa/.scratch/1038/after978/public'),
  head: null,
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.pmtiles': 'application/octet-stream', '.pbf': 'application/octet-stream' };

// ---- server: the build's own public/ first, this checkout's public/ for the
// build outputs it does not carry (data, tiles, vendor, poster, fonts).
let roots = [path.join(ROOT, 'public')];
const archives = JSON.parse(await readFile(path.join(ROOT, 'public/tiles/archives.json'), 'utf8'));
const archiveList = Array.isArray(archives) ? archives : archives.archives ?? [];

const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    let f = null;
    for (const root of roots) {
      const candidate = path.join(root, p);
      if (!candidate.startsWith(root)) continue;
      try { if ((await stat(candidate)).isFile()) { f = candidate; break; } } catch { /* try the next root */ }
    }
    if (!f) { res.writeHead(404); res.end('not found'); return; }
    let body = await readFile(f);
    if (p.endsWith('/index.html') || p === 'index.html') {
      const { html } = prepareStamp(body.toString('utf8'), archiveList, { mode: 'strip', label: `1038 ${path.basename(path.dirname(f))}` });
      body = Buffer.from(html);
    }
    const type = TYPES[path.extname(f)] ?? 'application/octet-stream';
    const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
    const headers = { 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range,content-length,etag' };
    if (range) {
      const start = +range[1];
      const end = range[2] ? Math.min(+range[2], body.length - 1) : body.length - 1;
      const part = body.subarray(start, end + 1);
      res.writeHead(206, { ...headers, 'content-type': type, 'content-length': part.length, 'content-range': `bytes ${start}-${end}/${body.length}` });
      res.end(req.method === 'HEAD' ? undefined : part);
    } else {
      res.writeHead(200, { ...headers, 'content-type': type, 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    }
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
console.log(`serving on ${PORT} (pid ${process.pid})`);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- instrumentation, the same records qa/959-smooth/measure.mjs reads
const INIT = () => {
  const q = window.__q = { raf: [], frames: [], long: [], loaf: [], renders: 0, moves: [], idles: [], t0: null, release: null, ptr: [], themeIdle: false };
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend']) {
    window.addEventListener(t, (e) => { if (e.isTrusted) q.ptr.push([t, Math.round(performance.now()), Math.round(e.clientX), Math.round(e.clientY)]); }, { capture: true, passive: true });
  }
  const watchTheme = () => {
    const de = document.documentElement;
    q.theme = de.dataset.theme;
    new MutationObserver(() => {
      if (de.dataset.theme === q.theme) return;
      q.theme = de.dataset.theme; q.themeChangedAt = performance.now(); q.themeIdle = false;
      const m = window.sheetsMap;
      if (m) m.once('idle', () => { q.themeIdle = true; q.themeIdleAt = performance.now(); });
    }).observe(de, { attributes: true, attributeFilter: ['data-theme'] });
  };
  if (document.documentElement) watchTheme(); else document.addEventListener('DOMContentLoaded', watchTheme, { once: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) q.long.push({ s: e.startTime, d: e.duration, name: e.name }); })
    .observe({ type: 'longtask', buffered: true });
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) q.loaf.push({
        s: e.startTime, d: e.duration, renderStart: e.renderStart, styleAndLayoutStart: e.styleAndLayoutStart, blocking: e.blockingDuration,
        scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, f: x.sourceFunctionName, inv: x.invoker, invType: x.invokerType, d: x.duration })),
      });
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch { q.noLoaf = true; }
  let attached = false;
  const tick = (t) => {
    q.raf.push(t);
    const m = window.sheetsMap;
    if (m) {
      if (!attached) {
        attached = true;
        m.on('render', () => q.renders++);
        m.on('movestart', () => q.moves.push([Math.round(performance.now()), 'start']));
        m.on('moveend', () => q.moves.push([Math.round(performance.now()), 'end']));
        m.on('idle', () => q.idles.push(Math.round(performance.now())));
      }
      q.frames.push([Math.round(t * 10) / 10, m.isMoving() ? 1 : 0, Math.round(m.getZoom() * 1000) / 1000]);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

async function readWindow(page, t0, t1) {
  return page.evaluate(({ t0, t1 }) => {
    const q = window.__q, origin = location.origin;
    const f = q.raf.filter((t) => t >= t0 && t <= t1);
    const gaps = f.slice(1).map((t, i) => t - f[i]);
    const sorted = [...gaps].sort((a, b) => a - b);
    const qx = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);
    const long = q.long.filter((e) => e.s < t1 && e.s + e.d > t0);
    const loaf = q.loaf.filter((e) => e.s < t1 && e.s + e.d > t0);
    const inWin = q.loaf.filter((e) => e.s >= t0 && e.s <= t1);
    const cat = (u) => {
      if (!u) return 'inline';
      if (!u.startsWith(origin)) return 'third-party';
      if (/\/vendor\//.test(u)) return 'vendor';
      return 'ours';
    };
    const fmt = (s) => `${(s.u || 'inline').replace(origin, '') || '/'} ${s.f || s.inv || '(anonymous)'}`.trim();
    const sums = (scripts) => {
      const ms = { ours: 0, vendor: 0, 'third-party': 0, inline: 0 };
      for (const s of scripts) ms[cat(s.u)] += s.d;
      return ms;
    };
    const longTasks = long.map((e) => {
      const over = loaf.filter((x) => x.s <= e.s + e.d && x.s + x.d >= e.s);
      const withSums = over.map((x) => ({ x, ms: sums(x.scripts) }));
      const oursMs = Math.max(0, ...withSums.map((o) => o.ms.ours));
      const main = withSums.slice().sort((a, b) => b.x.d - a.x.d)[0];
      const scripts = main ? main.x.scripts.slice().sort((a, b) => b.d - a.d) : [];
      return {
        at: Math.round(e.s - t0), ms: Math.round(e.d),
        ours: q.noLoaf ? null : oursMs >= 25, oursMs: Math.round(oursMs * 10) / 10,
        msBy: main ? Object.fromEntries(Object.entries(main.ms).map(([k, v]) => [k, Math.round(v * 10) / 10])) : null,
        loafMs: main ? Math.round(main.x.d) : null,
        top: scripts.slice(0, 5).map((s) => ({ what: fmt(s), ms: Math.round(s.d * 10) / 10, cat: cat(s.u), inv: s.invType || s.inv || '' })),
      };
    });
    const scriptTotals = { ours: 0, vendor: 0, 'third-party': 0, inline: 0 };
    let maxOursFrame = 0;
    for (const e of inWin) {
      const ms = sums(e.scripts);
      for (const k of Object.keys(scriptTotals)) scriptTotals[k] += ms[k];
      maxOursFrame = Math.max(maxOursFrame, ms.ours);
    }
    const r = (v) => Math.round(v * 10) / 10;
    return {
      frames: f.length, samples: gaps.length,
      gapMs: { median: r(qx(0.5)), p90: r(qx(0.9)), p95: r(qx(0.95)), longest: r(Math.max(0, ...gaps)), over50: gaps.filter((g) => g > 50).length },
      gaps: gaps.map(r),
      renders: q.renders, noLoaf: !!q.noLoaf,
      scriptMs: Object.fromEntries(Object.entries(scriptTotals).map(([k, v]) => [k, r(v)])),
      maxOursFrameMs: r(maxOursFrame),
      longTasks,
      longTaskTotalMs: Math.round(long.reduce((a, e) => a + e.d, 0)),
      themeChangedMs: q.themeChangedAt != null && q.t0 != null ? Math.round(q.themeChangedAt - q.t0) : null,
      themeIdleMs: q.themeIdleAt != null && q.t0 != null ? Math.round(q.themeIdleAt - q.t0) : null,
    };
  }, { t0, t1 });
}

const browser = await chromium.launch({ args: chromiumArgs() });
await mkdir(SHOTS, { recursive: true });
const phone = { ...devices['iPhone 14'], viewport: PHONE };
delete phone.defaultBrowserType;

const result = { at: new Date().toISOString(), issue: 1038, cpu: CPU, view: VIEW, viewport: PHONE, gpuArgs: chromiumArgs(), builds: {}, runs: [] };

for (const build of BUILDS) {
  const override = OVERRIDE[build];
  roots = override ? [override, path.join(ROOT, 'public')] : [path.join(ROOT, 'public')];
  result.builds[build] = { root: override ? path.relative(ROOT, override) : 'public', runs: [] };
  for (const theme of THEMES) {
    for (let run = 1; run <= RUNS; run++) {
      const context = await browser.newContext({ ...phone, viewport: PHONE, colorScheme: theme, deviceScaleFactor: phone.deviceScaleFactor });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(INIT);
      await page.goto(`http://127.0.0.1:${PORT}/#${VIEW.zoom}/${VIEW.lat}/${VIEW.lon}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForFunction(() => window.sheetsMap?.loaded?.() && window.sheetsReady, null, { timeout: 120000 });
      await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 120000 });
      await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 }).catch(() => {});
      await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
      // transit must actually be drawn before anything is measured
      let transit = await page.evaluate(countTransitFeatures);
      for (let tries = 0; transit < 1 && tries < 10; tries++) {
        await page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
        await wait(1000);
        transit = await page.evaluate(countTransitFeatures);
      }
      if (transit < 1) throw new Error(`${build} ${theme} #${run}: no transit drew; refusing to measure a blank map`);
      const renderer = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
      // A settled baseline: the map must idle before the tap, or a busy map is
      // measured as a slow theme switch. Re-sample until the idle frame gap is
      // near vsync (the #978 runs measured during leftover settling work).
      let baseline;
      for (let tries = 0; tries < 5; tries++) {
        await page.evaluate(() => new Promise((r) => { const m = window.sheetsMap; if (!m.isMoving() && m.loaded()) r(); else m.once('idle', r); }));
        await wait(1000);
        const b0 = await page.evaluate(() => performance.now());
        await wait(1000);
        baseline = await readWindow(page, b0, await page.evaluate(() => performance.now()));
        if (baseline.gapMs.median <= 50) break;
        console.log(`  ${build} ${theme} #${run}: baseline median ${baseline.gapMs.median} ms, waiting for the map to settle`);
      }
      await page.evaluate(() => { const r = document.querySelector('#theme-toggle').getBoundingClientRect(); window.__q.box = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      const box = await page.evaluate(() => window.__q.box);
      const themeBefore = await page.evaluate(() => document.documentElement.dataset.theme);
      await page.evaluate(() => { window.__q.t0 = performance.now(); });
      const send = (type, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', buttons, clickCount: 1 });
      await send('mousePressed', 1);
      await send('mouseReleased', 0);
      const next = themeBefore === 'dark' ? 'light' : 'dark';
      await page.waitForFunction((n) => document.documentElement.dataset.theme === n && window.__q.themeIdle === true && window.sheetsMap.isStyleLoaded(), next, { timeout: 180000 });
      const moveEnd = await page.evaluate(() => performance.now());
      await wait(600);
      const t1 = await page.evaluate(() => performance.now());
      const transitAfter = await page.evaluate(countTransitFeatures);
      const during = await readWindow(page, await page.evaluate(() => window.__q.t0), moveEnd);
      const settling = await readWindow(page, moveEnd, t1);
      const themeAfter = await page.evaluate(() => document.documentElement.dataset.theme);
      const shot = path.join(SHOTS, `${build}-${theme}-${run}.png`);
      await page.screenshot({ path: shot });
      const row = {
        build, theme, run, from: themeBefore, to: themeAfter, renderer, errors, transit: { before: transit, after: transitAfter },
        baseline: { gapMs: baseline.gapMs, frames: baseline.frames },
        during, settling, shot: path.relative(ROOT, shot),
      };
      result.runs.push(row);
      result.builds[build].runs.push(row);
      await writeFile(path.join(OUT, `raw-${build}.json`), JSON.stringify({ ...result, builds: { [build]: result.builds[build] }, runs: result.runs.filter((r) => r.build === build) }, null, 1) + '\n');
      console.log(`PROGRESS ${build} ${theme} #${run}: ${themeBefore}->${themeAfter} transit ${transit}/${transitAfter} med ${during.gapMs.median} p95 ${during.gapMs.p95} max ${during.gapMs.longest} over50 ${during.gapMs.over50} frames ${during.frames} (idle ${baseline.gapMs.median}) long ${during.longTasks.length} total ${during.longTaskTotalMs} ours ${during.scriptMs.ours} vendor ${during.scriptMs.vendor} maxOursFrame ${during.maxOursFrameMs} themeIdle ${during.themeIdleMs}ms`);
      await context.close();
    }
  }
}

// ---- summary: per build and direction, the median of the runs' medians and the pooled frame gaps
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const summary = {};
for (const r of result.runs) {
  const k = `${r.build} ${r.from}->${r.to}`;
  const s = summary[k] ??= { runs: 0, medians: [], p95s: [], longest: [], over50: 0, frames: 0, gaps: [], longTasks: 0, longTaskTotalMs: [], oursMs: [], vendorMs: [], maxOursFrameMs: [], themeIdleMs: [], baselineMedian: [] };
  s.runs++;
  s.medians.push(r.during.gapMs.median); s.p95s.push(r.during.gapMs.p95); s.longest.push(r.during.gapMs.longest);
  s.over50 += r.during.gapMs.over50; s.frames += r.during.frames; s.gaps.push(...r.during.gaps);
  s.longTasks += r.during.longTasks.length; s.longTaskTotalMs.push(r.during.longTaskTotalMs);
  s.oursMs.push(r.during.scriptMs.ours); s.vendorMs.push(r.during.scriptMs.vendor);
  s.maxOursFrameMs.push(r.during.maxOursFrameMs); s.themeIdleMs.push(r.during.themeIdleMs);
  s.baselineMedian.push(r.baseline.gapMs.median);
}
for (const s of Object.values(summary)) {
  s.medianOfMedians = median(s.medians);
  s.pooledMedian = median(s.gaps);
  s.gapsOver50 = s.gaps.filter((g) => g > 50).length;
  s.sortedGaps = [...s.gaps].sort((a, b) => a - b);
  delete s.gaps;
}
result.summary = summary;
await writeFile(path.join(OUT, 'summary.json'), JSON.stringify(result.summary, null, 1) + '\n');
console.log('\nsummary');
for (const [k, s] of Object.entries(summary)) {
  console.log(`${k}: runs ${s.runs} medianOfMedians ${s.medianOfMedians} pooledMedian ${s.pooledMedian} gaps>50 ${s.gapsOver50}/${s.sortedGaps.length} longest ${Math.max(...s.longest)} longTasks ${s.longTasks} maxOursFrame ${Math.max(...s.maxOursFrameMs)} themeIdle ${s.themeIdleMs.join(',')}ms`);
}
await browser.close();
server.close();
