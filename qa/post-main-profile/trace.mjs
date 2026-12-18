// Profile the rtd:main -> rtd:load span of a cold first visit (issue: post-main profile).
//
// Cold first visit in a fresh Chromium context (empty HTTP cache, service worker
// blocked), 390x844 @2x, mobile+touch, CPU 4x, CDP network emulation, light theme
// by default. For each run it records a real CDP trace (Chrome tracing) from
// navigation to rtd:load and breaks the rtd:main -> rtd:load window into:
//   - main-thread script self time by function/module (top 20)
//   - style/layout/paint/layer/commit event totals on the main thread
//   - worker threads (tile parse) and GPU/compositor threads
//   - network requests (start/response/finish, bytes) overlapping the window
//   - Long Animation Frame split: script / render / style+layout
//   - MapLibre's own style build, layer install, placement and render spans,
//     and WebGL compile/link time (wrapped in the page, as qa/588-profile does)
//   - idle gaps on the main thread
// and a screenshot at ready, with an assertion that transit features are drawn.
//
// Usage:
//   node qa/post-main-profile/trace.mjs --url https://<site> --label live \
//        --out qa/post-main-profile/live.json --shots qa/.scratch/post-main/live
//   node qa/post-main-profile/trace.mjs --label local ...        # serves public/ itself
// Options: --url URL --label NAME --reps 5 --theme light|dark --profile fast4g|typical
//          --cpu 4 --out FILE --shots DIR --trace DIR --no-shots
// Browser flags come from qa/perf/browser-args.mjs (real Mac GPU by default).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port as envPort } from '../../scripts/lib/ports.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const has = (name) => process.argv.includes(`--${name}`);
const LABEL = arg('label', 'local');
const REPS = Number(arg('reps', 5));
const THEME = arg('theme', 'light');
const PROFILE = arg('profile', 'fast4g');
const CPU = Number(arg('cpu', 4));
const PORT = envPort('PORT', 8788);
const BASE = (arg('url', `http://127.0.0.1:${PORT}`)).replace(/\/$/, '');
const OUT = path.resolve(arg('out', path.join(HERE, `${LABEL}.json`)));
const SHOTS = has('no-shots') ? null : path.resolve(arg('shots', path.join(ROOT, 'qa/.scratch/post-main', LABEL)));
const TRACE_DIR = arg('trace') ? path.resolve(arg('trace')) : null;
const NET = {
  fast4g: { latency: 150, downloadThroughput: (1.6e6) / 8, uploadThroughput: (750e3) / 8 },
  typical: { latency: 170, downloadThroughput: (9e6) / 8, uploadThroughput: (3e6) / 8 },
};

// Source maps for the vendored MapLibre bundle, so function self time names the real file.
const MAPS = {};
for (const [url, file] of [
  ['/vendor/maplibre-gl.mjs', 'node_modules/maplibre-gl/dist/maplibre-gl.mjs.map'],
  ['/vendor/maplibre-gl-worker.mjs', 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs.map'],
]) {
  try { MAPS[url] = new TraceMap(JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'))); } catch {}
}
const sourceOf = (f) => {
  const u = (f.url || '').replace(/^https?:\/\/[^/]+/, '');
  const map = MAPS[u];
  if (map && f.lineNumber != null) {
    // The served vendor copy can differ from node_modules by a line or two of
    // header, so try the exact line and its neighbours.
    for (const delta of [0, -1, 1, -2, 2]) {
      const line = f.lineNumber + 1 + delta;
      if (line < 1) continue;
      const hit = originalPositionFor(map, { line, column: f.columnNumber ?? 0 });
      if (hit.source) return { url: hit.source.replace(/^\.\.\//, 'maplibre/'), line: hit.line, name: hit.name || f.functionName };
    }
  }
  return { url: u, line: (f.lineNumber ?? 0) + 1, name: f.functionName };
};

const median = (xs) => { const s = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const round = (v) => (Number.isFinite(v) ? Math.round(v) : null);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// ---- in the page ---------------------------------------------------------------------------
// Marks, LoAF split, and the MapLibre/WebGL wrappers from qa/588-profile/profile.mjs.
const OBSERVER = () => {
  const q = window.__pmp = {
    ready: null, idle: null, marks: {}, long: [], loaf: [], raf: [],
    style: null, layers: null, placements: [], renders: [],
    gl: { compile: 0, link: 0, programs: 0, firstDraw: null, each: [] },
    patch: { at: null, done: false },
  };
  const now = () => performance.now();
  // Every tile fetch the page starts (the head script's early ranges and the loader's), with
  // its time: to tell a late call from a fetch queued behind the module graph.
  q.fetches = [];
  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      const url = typeof input === 'string' ? input : input?.url;
      const headers = init?.headers;
      const range = headers?.range ?? headers?.Range ?? (typeof headers?.get === 'function' ? headers.get('range') : null) ?? input?.headers?.get?.('range');
      if (url && String(url).includes('/tiles/')) q.fetches.push({ t: Math.round(now()), url: String(url).replace(location.origin, ''), range: range ?? null });
    } catch {}
    return realFetch.apply(this, arguments);
  };
  const marks = () => { q.marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])); };
  addEventListener('sheetsready', () => { q.ready = now(); marks(); }, { once: true });
  addEventListener('sheetsidle', () => { q.idle = now(); marks(); }, { once: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({
      s: Math.round(e.startTime), d: Math.round(e.duration),
      render: e.renderStart ? Math.round(e.renderStart) : null,
      styleLayout: e.styleAndLayoutStart ? Math.round(e.styleAndLayoutStart) : null,
      blocking: Math.round(e.blockingDuration || 0),
      scripts: (e.scripts || []).map((x) => ({ u: (x.sourceURL || '').replace(/^https?:\/\/[^/]+/, ''), d: Math.round(x.duration), f: x.sourceFunctionName || '', i: x.invoker || '' })),
    }))).observe({ type: 'long-animation-frame', buffered: true });
  } catch { q.noLoaf = true; }
  let last = now();
  const tick = (t) => { q.raf.push({ s: Math.round(t), gap: Math.round(t - last) }); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // index.html creates window.maplibreLoaded; note when it is set and when it resolves.
  try {
    let v;
    Object.defineProperty(window, 'maplibreLoaded', {
      configurable: true,
      get: () => v,
      set: (x) => { v = x; q.maplibreSet = Math.round(now()); Promise.resolve(x).then(() => { q.maplibreDone = Math.round(now()); }); },
    });
  } catch {}

  // WebGL compile/link on the page's own context.
  const shaderLength = new WeakMap(), programOf = new WeakMap();
  const wrap = (proto) => {
    if (!proto) return;
    const source = proto.shaderSource, attach = proto.attachShader;
    proto.shaderSource = function (sh, text) { shaderLength.set(sh, text.length); return source.call(this, sh, text); };
    proto.attachShader = function (p, sh) {
      const e = programOf.get(p) ?? { lengths: [], ms: 0, at: null };
      e.lengths.push(shaderLength.get(sh)); programOf.set(p, e);
      return attach.call(this, p, sh);
    };
    for (const name of ['compileShader', 'getShaderParameter', 'linkProgram', 'getProgramParameter']) {
      const orig = proto[name];
      if (typeof orig !== 'function') continue;
      proto[name] = function (...a) {
        const t = now(); const r = orig.apply(this, a); const d = now() - t;
        if (name === 'compileShader' || name === 'getShaderParameter') q.gl.compile += d; else q.gl.link += d;
        if (name === 'linkProgram') { q.gl.programs++; const e = programOf.get(a[0]); if (e) { e.at = t; q.gl.each.push(e); } }
        if (name === 'linkProgram' || name === 'getProgramParameter') { const e = programOf.get(a[0]); if (e) e.ms += d; }
        return r;
      };
    }
    const draw = proto.drawElements;
    if (typeof draw === 'function') proto.drawElements = function (...a) { if (q.gl.firstDraw === null) q.gl.firstDraw = now(); return draw.apply(this, a); };
  };
  wrap(window.WebGL2RenderingContext?.prototype);
  wrap(window.WebGLRenderingContext?.prototype);

  const patchMaplibre = (m) => {
    if (m.Style?.prototype && !m.Style.prototype.__pmp) {
      const proto = m.Style.prototype;
      proto.__pmp = true;
      const load = proto._load;
      if (typeof load === 'function') proto._load = function (...a) {
        const s = now(); q.style = { s };
        try { return load.apply(this, a); } finally { q.style.e = now(); q.style.d = q.style.e - q.style.s; }
      };
      const create = proto._createLayers;
      if (typeof create === 'function') proto._createLayers = function (...a) {
        const s = now(); q.layers = { s };
        try { return create.apply(this, a); } finally { q.layers.e = now(); q.layers.d = q.layers.e - q.layers.s; }
      };
      const place = proto._updatePlacement;
      if (typeof place === 'function') proto._updatePlacement = function (...a) {
        const s = now(); try { return place.apply(this, a); } finally { q.placements.push({ s: Math.round(s), d: now() - s }); }
      };
    }
    if (m.Map?.prototype && !m.Map.prototype.__pmp) {
      const proto = m.Map.prototype;
      proto.__pmp = true;
      const render = proto._render;
      if (typeof render === 'function') proto._render = function (...a) {
        const s = now(); try { return render.apply(this, a); } finally { q.renders.push({ s: Math.round(s), d: now() - s }); }
      };
      const fire = proto.fire;
      if (typeof fire === 'function') proto.fire = function (...a) {
        if (this.style && !q.patch.style) { q.patch.style = true; patchMaplibre(m); }
        return fire.apply(this, a);
      };
    }
  };
  import('/vendor/maplibre-gl.mjs').then((m) => { q.patch.at = Math.round(now()); patchMaplibre(m); q.patch.done = true; }).catch((e) => { q.patch.error = String(e); });
};

// ---- trace parsing -------------------------------------------------------------------------

// Self time of nested X events, keyed: duration minus the time covered by direct children.
function selfTime(events, keyOf) {
  const ev = events.map((e) => ({ s: e.ts, e: e.ts + e.dur, key: keyOf(e) })).filter((x) => x.e > x.s).sort((a, b) => a.s - b.s || b.e - a.e);
  const totals = {};
  const stack = [];
  const finish = (x) => {
    const self = (x.e - x.s) - (x.child || 0);
    if (self > 0) totals[x.key] = (totals[x.key] || 0) + self;
    if (stack.length) stack[stack.length - 1].child = (stack[stack.length - 1].child || 0) + (x.e - x.s);
  };
  for (const x of ev) {
    while (stack.length && x.s >= stack[stack.length - 1].e) finish(stack.pop());
    if (stack.length && x.e > stack[stack.length - 1].e) x.e = stack[stack.length - 1].e;
    if (x.e > x.s) stack.push(x);
  }
  while (stack.length) finish(stack.pop());
  return totals;
}
const topOf = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ k, ms: Math.round(v / 1000) }));

// Union of [start,end] intervals, in us.
function unionUs(intervals) {
  const iv = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, cs = null, ce = null;
  for (const [a, b] of iv) {
    if (cs == null) { cs = a; ce = b; continue; }
    if (a > ce) { total += ce - cs; cs = a; ce = b; } else ce = Math.max(ce, b);
  }
  if (cs != null) total += ce - cs;
  return total;
}

function traceDigest(events) {
  const threads = {};
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads[`${e.pid}:${e.tid}`] = e.args?.name || '';
  const names = {};
  for (const e of events) if (e.ph === 'X') names[e.name] = (names[e.name] || 0) + 1;
  const marks = events.filter((e) => (e.cat || '').includes('blink.user_timing') && e.name.startsWith('rtd:')).map((e) => e.name);
  return {
    events: events.length, threads, markNames: [...new Set(marks)],
    topEventNames: Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 25),
    functionCallArgs: events.find((e) => e.name === 'FunctionCall')?.args?.data ? Object.keys(events.find((e) => e.name === 'FunctionCall').args.data) : null,
  };
}

function summarizeTrace(events) {
  if (!events?.length) return { error: 'no trace events' };
  const threads = new Map(); // `${pid}:${tid}` -> name
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args?.name || '');
  const threadName = (e) => threads.get(`${e.pid}:${e.tid}`) || '';

  // The window comes from the page's own marks on the renderer main thread.
  const markEvents = events.filter((e) => (e.cat || '').includes('blink.user_timing') && ['rtd:main', 'rtd:map-made', 'rtd:load'].includes(e.name));
  const marks = {};
  for (const e of markEvents) marks[e.name.slice(4)] = Math.min(marks[e.name.slice(4)] ?? Infinity, e.ts);
  if (marks.main == null || marks.load == null) return { error: 'rtd:main / rtd:load marks not in trace', marks, digest: traceDigest(events) };
  const W0 = marks.main, W1 = marks.load;
  const mainTid = markEvents.find((e) => e.name === 'rtd:main')?.tid;
  const mainKey = markEvents.find((e) => e.name === 'rtd:main') ? `${markEvents.find((e) => e.name === 'rtd:main').pid}:${mainTid}` : null;
  const clip = (e) => [Math.max(e.ts, W0), Math.min(e.ts + (e.dur || 0), W1)];
  const inWin = (e) => e.ph === 'X' && e.dur > 0 && e.ts < W1 && e.ts + e.dur > W0;

  const mainEvents = events.filter((e) => `${e.pid}:${e.tid}` === mainKey && inWin(e));
  const clipped = mainEvents.map((e) => { const [a, b] = clip(e); return { ...e, ts: a, dur: b - a }; });

  // Main-thread busy vs idle: the union of the top-level scheduler tasks.
  const taskNames = new Set(['RunTask', 'ThreadControllerImpl::RunTask', 'RunTask_']);
  const busyUs = unionUs(clipped.filter((e) => taskNames.has(e.name)).map((e) => [e.ts, e.ts + e.dur]));

  const fnSelf = selfTime(clipped.filter((e) => e.name === 'FunctionCall'), (e) => {
    const d = e.args?.data || {};
    const loc = sourceOf({ url: d.url || '', lineNumber: d.lineNumber, columnNumber: d.columnNumber, functionName: d.functionName });
    return `${loc.name || '(anon)'} ${loc.url || '(native)'}:${loc.line}`;
  });
  const evalSelf = selfTime(clipped.filter((e) => e.name === 'EvaluateScript'), (e) => {
    const d = e.args?.data || {};
    return (d.url || '(inline)').replace(/^https?:\/\/[^/]+/, '');
  });

  // Named main-thread event totals (gross; these mostly do not nest in themselves).
  const mainByName = {};
  for (const e of clipped) mainByName[e.name] = (mainByName[e.name] || 0) + e.dur;

  // Other threads: worker (tile parse) and GPU/compositor.
  const threadBusy = {};
  const threadEvents = {};
  for (const e of events) {
    if (e.ph !== 'X' || !inWin(e)) continue;
    const key = `${e.pid}:${e.tid}`;
    if (key === mainKey) continue;
    const name = threadName(e);
    const bucket = /worker|threadpool/i.test(name) ? 'worker' : /gpu/i.test(name) ? 'gpu' : /compositor|viz/i.test(name) ? 'compositor' : /browser|network/i.test(name) ? 'browser' : 'other';
    const k = `${bucket}:${name || 'unknown'}`;
    const [a, b] = clip(e);
    (threadBusy[k] ??= []).push([a, b]);
    (threadEvents[k] ??= {})[e.name] = ((threadEvents[k] || {})[e.name] || 0) + (b - a);
  }
  const threadsOut = Object.keys(threadBusy).map((k) => ({ k, busyMs: Math.round(unionUs(threadBusy[k]) / 1000), top: topOf(threadEvents[k], 6) })).sort((a, b) => b.busyMs - a.busyMs).slice(0, 12);

  // Network: ResourceSendRequest / ReceiveResponse / Finish, on any thread.
  const reqs = new Map();
  for (const e of events) {
    const id = e.args?.data?.requestId;
    if (!id) continue;
    if (e.name === 'ResourceSendRequest') reqs.set(id, { url: e.args.data.url || '', s: e.ts });
    else if (e.name === 'ResourceReceiveResponse') { const r = reqs.get(id); if (r) r.resp = e.ts; }
    else if (e.name === 'ResourceFinish') { const r = reqs.get(id); if (r) { r.e = e.ts; r.bytes = e.args.data.encodedDataLength ?? r.bytes; } }
  }
  const netRows = [...reqs.values()].map((r) => {
    const s = Math.max(r.s, W0), e = Math.min(r.e ?? W1, W1);
    return { url: r.url.replace(/^https?:\/\/[^/]+/, ''), start: Math.round((r.s - W0) / 1000), resp: r.resp ? Math.round((r.resp - W0) / 1000) : null, end: r.e ? Math.round((r.e - W0) / 1000) : null, overlap: Math.round(Math.max(0, e - s) / 1000), kb: r.bytes ? Math.round(r.bytes / 102.4) / 10 : null };
  }).filter((r) => r.end == null || r.end >= 0).sort((a, b) => a.start - b.start);
  const netOverlap = {};
  for (const r of netRows) {
    const g = r.url.includes('/tiles/') ? 'tiles' : r.url.includes('/glyphs/') ? 'glyphs' : /\.woff2/.test(r.url) ? 'font' : /\.(m?js)$/.test(r.url) ? 'modules' : /\.css$/.test(r.url) ? 'style' : r.url.includes('/data/') ? 'data' : r.url === '/' || r.url.endsWith('.html') ? 'document' : 'other';
    netOverlap[g] = (netOverlap[g] || 0) + r.overlap;
  }

  const top = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v / 1000)]);

  return {
    windowMs: Math.round((W1 - W0) / 1000),
    marks: Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, Math.round((v - marks.main) / 1000)])),
    mainBusyMs: Math.round(busyUs / 1000),
    mainIdleMs: Math.round((W1 - W0 - busyUs) / 1000),
    fnSelfTop: topOf(fnSelf, 20),
    evalSelfTop: topOf(evalSelf, 10),
    mainEventsTop: top(mainByName, 30),
    threads: threadsOut,
    net: {
      requests: netRows,
      byGroupOverlapMs: Object.fromEntries(Object.entries(netOverlap).map(([k, v]) => [k, Math.round(v)])),
      inWindowKb: Math.round(sum(netRows.map((r) => r.kb || 0)) * 10) / 10,
      lastEndMs: netRows.length ? Math.max(...netRows.map((r) => r.end ?? 0)) : null,
    },
  };
}

function profileSummary(profile, startWall, timeOrigin, winStart, winEnd) {
  const ts = profile.timeDeltas || [];
  const dtWin = {}, nodes = new Map((profile.nodes || []).map((n) => [n.id, n]));
  let t = 0;
  (profile.samples || []).forEach((id, i) => {
    t += ts[i] || 0;
    const at = startWall + t / 1000 - timeOrigin; // ms from navigation start
    const d = (ts[i] || 0) / 1000;
    if (at >= winStart && at < winEnd) dtWin[id] = (dtWin[id] || 0) + d;
  });
  const byFn = {}, byUrl = {};
  for (const [id, ms] of Object.entries(dtWin)) {
    const n = nodes.get(Number(id)); if (!n) continue;
    const f = n.callFrame; const loc = sourceOf(f); const u = loc.url || (f.functionName ? `(${f.functionName})` : '(inlined)');
    byUrl[u] = (byUrl[u] || 0) + ms;
    const k = `${loc.name || '(anon)'} ${u}:${loc.line}`;
    byFn[k] = (byFn[k] || 0) + ms;
  }
  return { totalMs: Math.round(sum(Object.values(dtWin))), byFn: topOf(Object.fromEntries(Object.entries(byFn).map(([k, v]) => [k, v * 1000])), 20), byUrl: topOf(Object.fromEntries(Object.entries(byUrl).map(([k, v]) => [k, v * 1000])), 12) };
}

// ---- one run -------------------------------------------------------------------------------
async function once(browser, { rep }) {
  const net = NET[PROFILE];
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    browserName: 'chromium', colorScheme: THEME, serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text() + (m.location()?.url ? ` @ ${m.location().url}` : '')); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: net.latency, downloadThroughput: net.downloadThroughput, uploadThroughput: net.uploadThroughput });
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await page.addInitScript(OBSERVER);

  await browser.startTracing(page, {
    screenshots: false,
    categories: ['devtools.timeline', 'v8', 'v8.execute', 'blink', 'blink.user_timing', 'loading', 'latencyInfo',
      'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'gpu', 'viz', 'cc', 'toplevel'],
  }).catch(() => {});
  const startWall = Date.now();
  await cdp.send('Profiler.start');
  await page.goto(BASE + '/', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__pmp && window.__pmp.ready != null, null, { timeout: 120000, polling: 25 });
  const { profile } = await cdp.send('Profiler.stop');
  const traceBuf = await browser.stopTracing().catch(() => null);

  // At ready: how much transit is actually drawn, then a capture.
  const drawn = await page.evaluate(() => {
    let renderer = null;
    try {
      const g = document.createElement('canvas').getContext('webgl2');
      const ext = g?.getExtension('WEBGL_debug_renderer_info');
      if (ext) renderer = g.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    } catch {}
    try {
      const m = window.sheetsMap;
      if (!m) return { error: 'no sheetsMap', renderer };
      const feats = m.queryRenderedFeatures();
      const layers = new Set(feats.map((f) => f.layer.id));
      return { features: feats.length, layers: layers.size, renderer };
    } catch (e) { return { error: String(e), renderer }; }
  }).catch((e) => ({ error: String(e) }));
  let shot = null;
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    shot = path.join(SHOTS, `rep${rep}.png`);
    await page.screenshot({ path: shot }).catch((e) => errors.push(`screenshot: ${e.message}`));
  }
  const data = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const q = window.__pmp || {};
    return {
      marks: q.marks ?? {}, ready: q.ready ?? null, idle: q.idle ?? null, timeOrigin: performance.timeOrigin,
      long: q.long ?? [], loaf: q.loaf ?? [], raf: q.raf ?? [], noLoaf: q.noLoaf ?? false,
      style: q.style ? { s: Math.round(q.style.s), e: Math.round(q.style.e), d: Math.round(q.style.d) } : null,
      layers: q.layers ? { s: Math.round(q.layers.s), e: Math.round(q.layers.e), d: Math.round(q.layers.d) } : null,
      placements: (q.placements ?? []).map((p) => ({ s: p.s, d: Math.round(p.d) })),
      renders: (q.renders ?? []).map((p) => ({ s: p.s, d: Math.round(p.d) })),
      gl: q.gl ? { compile: Math.round(q.gl.compile), link: Math.round(q.gl.link), programs: q.gl.programs, firstDraw: q.gl.firstDraw == null ? null : Math.round(q.gl.firstDraw), eachMs: q.gl.each.map((e) => Math.round(e.ms)) } : null,
      patch: q.patch ?? null, warmed: window.warmed ?? null,
      nav: nav ? { responseStart: Math.round(nav.responseStart), responseEnd: Math.round(nav.responseEnd), domInteractive: Math.round(nav.domInteractive) } : null,
      fcp: Math.round(performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint')?.startTime ?? 0) || null,
      // Did the head script's early tile warm-up run? (Its fetches are the stamped ranges.)
      early: {
        pmtilesEarly: Object.keys(window.__pmtilesEarly ?? {}).length,
        poster: ['view', 'early', 'ranges', 'archives'].map((k) => [k, document.getElementById('poster')?.dataset?.[k]?.length ?? null]),
        tiles: performance.getEntriesByType('resource').filter((e) => e.name.includes('/tiles/')).map((e) => ({ n: e.name.replace(location.origin, ''), s: Math.round(e.startTime), e: Math.round(e.responseEnd), kb: Math.round((e.transferSize || 0) / 1024) })),
        maplibreSet: window.__pmp?.maplibreSet ?? null, maplibreDone: window.__pmp?.maplibreDone ?? null,
        fetches: (window.__pmp?.fetches ?? []).slice(0, 80),
        layerCount: (() => { try { return window.sheetsMap?.getStyle?.().layers.length ?? null; } catch { return null; } })(),
      },
    };
  });
  await ctx.close();

  const trace = traceBuf ? summarizeTrace(JSON.parse(traceBuf.toString()).traceEvents) : { error: 'no trace buffer' };
  if (TRACE_DIR && traceBuf) { fs.mkdirSync(TRACE_DIR, { recursive: true }); fs.writeFileSync(path.join(TRACE_DIR, `rep${rep}.json`), traceBuf); }

  const m = data.marks;
  const winStart = m.main ?? 0, winEnd = m.load ?? data.ready ?? 0;
  const prof = profileSummary(profile, startWall, data.timeOrigin, winStart, winEnd);

  // LoAF split inside the window.
  const loafWin = data.loaf.filter((x) => x.s >= winStart - 5 && x.s < winEnd + 5);
  let loafScript = 0, loafRender = 0, loafStyleLayout = 0;
  const loafTop = {};
  for (const x of loafWin) {
    loafScript += sum(x.scripts.map((s) => s.d));
    const end = x.s + x.d;
    const rs = x.render != null ? Math.min(x.render, end) : end;
    const sl = x.styleLayout != null ? Math.min(x.styleLayout, end) : end;
    loafRender += Math.max(0, sl - rs);
    loafStyleLayout += Math.max(0, end - sl);
    for (const s of x.scripts) { const k = `${s.f} ${s.u}`; loafTop[k] = (loafTop[k] || 0) + s.d; }
  }
  const inWin = (t) => t >= winStart - 5 && t < winEnd + 5;
  const placementWin = data.placements.filter((p) => inWin(p.s));
  const renderWin = data.renders.filter((p) => inWin(p.s));

  return {
    rep, theme: THEME, profile: PROFILE, cpu: CPU,
    marks: m, windowMs: round(winEnd - winStart), fcp: data.fcp, nav: data.nav,
    drawn, errors, early: data.early,
    shot: shot ? path.relative(ROOT, shot) : null,
    profiler: prof,
    loaf: { count: loafWin.length, scriptMs: Math.round(loafScript), renderMs: Math.round(loafRender), styleLayoutMs: Math.round(loafStyleLayout), top: Object.entries(loafTop).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => ({ k, ms: v })) },
    obs: {
      style: data.style, layers: data.layers,
      placements: { n: placementWin.length, totalMs: Math.round(sum(placementWin.map((p) => p.d))) },
      renders: { n: renderWin.length, totalMs: Math.round(sum(renderWin.map((p) => p.d))) },
      gl: data.gl, patch: data.patch, warmed: data.warmed,
    },
    trace,
  };
}

// ---- main ----------------------------------------------------------------------------------
// Offline: summarize a saved trace without a browser (for developing the parser).
if (arg('parse-trace')) {
  const saved = JSON.parse(fs.readFileSync(path.resolve(arg('parse-trace')), 'utf8'));
  console.log(JSON.stringify(summarizeTrace(saved.traceEvents ?? saved), null, 1));
  process.exit(0);
}

let server = null;
if (!arg('url')) {
  server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let up = false;
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/')).ok) { up = true; break; } } catch {} await new Promise((r) => setTimeout(r, 200)); }
  if (!up) { console.error(`range server did not come up on ${BASE}`); server.kill(); process.exit(1); }
}
const browser = await chromium.launch({ args: chromiumArgs() });
const results = { label: LABEL, when: new Date().toISOString(), base: BASE.startsWith('http://127.0.0.1') ? BASE : '(remote)', url: BASE.startsWith('http://127.0.0.1') ? null : BASE, theme: THEME, profile: PROFILE, cpu: CPU, viewport: [390, 844], reps: REPS, commit: null, runs: [] };
try { results.commit = (await import('node:child_process')).execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim(); } catch {}
try {
  for (let rep = 1; rep <= REPS; rep++) {
    const run = await once(browser, { rep });
    results.runs.push(run);
    console.log(JSON.stringify({ rep, load: run.marks.load, main: run.marks.main, mapMade: run.marks['map-made'], window: run.windowMs, busy: run.trace?.mainBusyMs, idle: run.trace?.mainIdleMs, top: run.trace?.fnSelfTop?.[0], errs: run.errors.length }));
  }
} finally {
  await browser.close().catch(() => {});
  if (server) { server.kill(); server = null; }
}
const rs = results.runs;
results.medians = {
  main: median(rs.map((r) => r.marks.main)), mapMade: median(rs.map((r) => r.marks['map-made'])),
  load: median(rs.map((r) => r.marks.load)), idle: median(rs.map((r) => r.marks.idle)),
  window: median(rs.map((r) => r.windowMs)),
  windowMinusMapMade: median(rs.map((r) => r.marks.load - r.marks['map-made'])),
  traceBusy: median(rs.map((r) => r.trace?.mainBusyMs)), traceIdle: median(rs.map((r) => r.trace?.mainIdleMs)),
  profilerTotal: median(rs.map((r) => r.profiler?.totalMs)),
  styleBuild: median(rs.map((r) => r.obs.style?.d)), layerInstall: median(rs.map((r) => r.obs.layers?.d)),
  placement: median(rs.map((r) => r.obs.placements.totalMs)), render: median(rs.map((r) => r.obs.renders.totalMs)),
  glCompile: median(rs.map((r) => r.obs.gl?.compile)), glLink: median(rs.map((r) => r.obs.gl?.link)),
  loafScript: median(rs.map((r) => r.loaf.scriptMs)), loafRender: median(rs.map((r) => r.loaf.renderMs)), loafStyleLayout: median(rs.map((r) => r.loaf.styleLayoutMs)),
  errors: sum(rs.map((r) => r.errors.length)), drawnFeatures: median(rs.map((r) => r.drawn?.features)),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log('MEDIANS ' + JSON.stringify(results.medians, null, 1));
console.log(`wrote ${OUT} (${rs.length} runs)`);
