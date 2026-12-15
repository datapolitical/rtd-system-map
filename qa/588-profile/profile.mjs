// Issue #588: return-visit compute profile, 390x844 Chromium, 4x CPU.
// Fresh context: first visit installs the service worker and saves the build; the
// second visit is measured with everything cached. Records the page marks, a CDP
// CPU profile, long tasks/LoAF, WebGL compile/link, MapLibre style/render timers,
// and a per-run phase table. No production code is changed.
//   node qa/588-profile/profile.mjs [--runs 5] [--themes light,dark] [--cpu 4]
//        [--url http://127.0.0.1:8788] [--out qa/588-profile/return.json]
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
const RUNS = Number(arg('runs', 5));
const THEMES = arg('themes', 'light,dark').split(',');
const CPU = Number(arg('cpu', 4));
const PORT = envPort('PORT', 8788);
const BASE = (arg('url', `http://127.0.0.1:${PORT}`)).replace(/\/$/, '');
const QUERY = arg('query', ''); const PAGE_URL = BASE + '/' + (QUERY ? '?' + QUERY : '');
const OUT = path.resolve(arg('out', path.join(HERE, 'return.json')));
const TRACE_DIR = path.resolve(arg('traces', path.join(HERE, 'traces')));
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
    const hit = originalPositionFor(map, { line: f.lineNumber + 1, column: f.columnNumber ?? 0 });
    if (hit.source) return { url: hit.source.replace(/^\.\.\//, 'maplibre/'), line: hit.line, name: hit.name || f.functionName };
  }
  return { url: u, line: (f.lineNumber ?? 0) + 1, name: f.functionName };
};
fs.mkdirSync(TRACE_DIR, { recursive: true });
let server = null;
if (!arg('url')) {
  server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
}
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const mean = (xs) => { const s = xs.filter((x) => x != null); return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null; };
const tbt = (tasks) => tasks.reduce((sum, t) => sum + Math.max(0, t.d - 50), 0);

const OBSERVER = () => {
  const q = window.__q588 = {
    long: [], loaf: [], raf: [], renders: [], placements: [], worker: [],
    gl: { compile: 0, link: 0, programs: 0, firstDraw: null, each: [] },
    style: null, layers: null, patch: { at: null, done: false },
  };
  const now = () => performance.now();
  new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({
      s: Math.round(e.startTime), d: Math.round(e.duration),
      scripts: (e.scripts || []).map((x) => ({ u: (x.sourceURL || '').replace(/^https?:\/\/[^/]+/, ''), d: Math.round(x.duration), f: x.sourceFunctionName || '', i: x.invoker || '' })),
    }))).observe({ type: 'long-animation-frame', buffered: true });
  } catch { q.noLoaf = true; }
  // The map worker's own stopwatch is only in ?timing; these records are empty
  // without it. Kept so a run with ?timing reports worker busy/job spans.
  try { new BroadcastChannel('map-timing').onmessage = ({ data }) => q.worker.push(data); } catch {}
  let last = now();
  const tick = (t) => { q.raf.push({ s: Math.round(t), gap: Math.round(t - last) }); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);

  // GL program setup on the page's own context (the head prewarm is another
  // worker, reported separately as window.warmed).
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
      proto[name] = function (...a) {
        const t = now(); const r = orig.apply(this, a); const d = now() - t;
        if (name === 'compileShader' || name === 'getShaderParameter') q.gl.compile += d; else q.gl.link += d;
        if (name === 'linkProgram') { q.gl.programs++; const e = programOf.get(a[0]); if (e) { e.at = t; q.gl.each.push(e); } }
        if (name === 'linkProgram' || name === 'getProgramParameter') { const e = programOf.get(a[0]); if (e) e.ms += d; }
        return r;
      };
    }
    const draw = proto.drawElements;
    proto.drawElements = function (...a) { if (q.gl.firstDraw === null) q.gl.firstDraw = now(); return draw.apply(this, a); };
  };
  wrap(window.WebGL2RenderingContext?.prototype);
  wrap(window.WebGLRenderingContext?.prototype);

  const patchMaplibre = (m) => {
    if (m.Style?.prototype && !m.Style.prototype.__q588) {
      const proto = m.Style.prototype;
      proto.__q588 = true;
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
    if (m.Map?.prototype && !m.Map.prototype.__q588) {
      const proto = m.Map.prototype;
      proto.__q588 = true;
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

function profileSummary(profile, startWall, timeOrigin, phases) {
  const ts = profile.timeDeltas || [];
  const dt = {}, dtWin = {}, dtPhase = {};
  let t = 0;
  const phaseAt = (at) => {
    for (const [name, [a, b]] of Object.entries(phases)) if (at >= a && at < b) return name;
    return null;
  };
  (profile.samples || []).forEach((id, i) => {
    t += ts[i] || 0;
    const at = startWall + t / 1000;
    const d = (ts[i] || 0) / 1000;
    dt[id] = (dt[id] || 0) + d;
    if (at >= timeOrigin) dtWin[id] = (dtWin[id] || 0) + d;
    const ph = phaseAt(at - timeOrigin);
    if (ph) (dtPhase[ph] ??= {})[id] = (dtPhase[ph][id] || 0) + d;
  });
  const agg = (d) => {
    const byFn = {}, byUrl = {};
    for (const n of profile.nodes || []) {
      const ms = d[n.id] || 0; if (!ms) continue;
      const f = n.callFrame; const loc = sourceOf(f); const u = loc.url || (f.functionName ? `(${f.functionName})` : '(inlined)');
      byUrl[u] = (byUrl[u] || 0) + ms;
      const k = `${loc.name || '(anon)'} ${u}:${loc.line}`;
      byFn[k] = (byFn[k] || 0) + ms;
    }
    const top = (o, n = 30) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ k, ms: Math.round(v) }));
    return { byUrl: top(byUrl, 20), byFn: top(byFn), totalMs: Math.round(Object.values(d).reduce((a, b) => a + b, 0)) };
  };
  return {
    all: agg(dt), window: agg(dtWin),
    phases: Object.fromEntries(Object.entries(dtPhase).map(([k, v]) => [k, agg(v)])),
    samplingInterval: profile.samplingInterval, startTime: profile.startTime, startWall,
  };
}

const browser = await chromium.launch({ args: chromiumArgs() });
const results = { when: new Date().toISOString(), base: BASE, cpu: CPU, viewport: [390, 844], runs: [] };
const stop = async (code) => { await browser.close().catch(() => {}); if (server) server.kill(); process.exit(code); };

for (const themeName of THEMES) {
  for (let rep = 1; rep <= RUNS; rep++) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      browserName: 'chromium', colorScheme: themeName === 'dark' ? 'dark' : 'light',
    });
    // First visit installs the worker and saves the build's files and tile ranges.
    const first = await ctx.newPage();
    first.on('pageerror', (e) => console.log('FIRST PAGEERROR', e.message));
    await first.goto(PAGE_URL, { waitUntil: 'commit', timeout: 90000 });
    await first.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 50 });
    await first.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
    await first.waitForTimeout(3500);
    const saved = await first.evaluate(async () => {
      const names = (await caches.keys()).filter((n) => n.startsWith('sheets-p-') || n.startsWith('sheets-t') || n.startsWith('sheets-pmtiles'));
      let n = 0; for (const key of names) n += (await (await caches.open(key)).keys()).length;
      return { caches: names, entries: n, controlled: Boolean(navigator.serviceWorker?.controller) };
    }).catch((e) => ({ error: String(e) }));
    await first.close();

    // Return visit: measured. Cache warm, CPU slowed like the issue's phone run.
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
    await page.addInitScript(OBSERVER);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    const startWall = Date.now();
    await cdp.send('Profiler.start');
    await page.goto(PAGE_URL, { waitUntil: 'commit', timeout: 90000 });
    await page.waitForFunction(() => performance.getEntriesByName('rtd:load')[0], null, { timeout: 90000, polling: 25 });
    await page.screenshot({ path: path.join(HERE, `shot-${themeName}-${rep}-atload.png`) }).catch(() => {});
    await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 30000, polling: 50 }).catch(() => {});
    await page.screenshot({ path: path.join(HERE, `shot-${themeName}-${rep}-settled.png`) }).catch(() => {});
    const { profile } = await cdp.send('Profiler.stop');
    const data = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
      const resources = performance.getEntriesByType('resource').map((e) => ({ n: e.name.replace(location.origin, ''), s: Math.round(e.startTime), e: Math.round(e.responseEnd), w: Math.round(e.workerStart), kb: Math.round((e.transferSize || 0) / 1024), t: e.initiatorType }));
      return {
        marks, timeOrigin: performance.timeOrigin, warmed: window.warmed ?? null,
        controlled: Boolean(navigator.serviceWorker?.controller),
        responseEnd: Math.round(nav?.responseEnd ?? 0), domInteractive: Math.round(nav?.domInteractive ?? 0),
        long: window.__q588?.long ?? [], loaf: window.__q588?.loaf ?? [], raf: window.__q588?.raf ?? [], noLoaf: window.__q588?.noLoaf ?? false,
        worker: window.__q588?.worker ?? [],
        gl: window.__q588?.gl ?? null, style: window.__q588?.style ?? null, layers: window.__q588?.layers ?? null,
        renders: window.__q588?.renders ?? [], placements: window.__q588?.placements ?? [],
        patch: window.__q588?.patch ?? null,
        resources,
      };
    });
    const m = data.marks;
    const at = (k, fallback) => (m[k] ?? fallback);
    const style = data.style ? { s: Math.round(data.style.s), e: Math.round(data.style.e), d: Math.round(data.style.d) } : null;
    const layers = data.layers ? { s: Math.round(data.layers.s), e: Math.round(data.layers.e), d: Math.round(data.layers.d) } : null;
    const styleStart = style?.s ?? at('map-made', 0);
    const styleEnd = style?.e ?? at('map-made', 0);
    const phases = {
      'module eval': [0, at('main', 0)],
      'data/camera/map': [at('main', 0), at('map-made', 0)],
      'style build': [styleStart, styleEnd],
      'first sheet draw': [styleEnd, at('load', 0)],
      'idle/settle': [at('load', 0), at('idle', at('load', 0))],
    };
    const load = at('load', 0), idle = at('idle', load);
    const inWindow = (t) => t >= at('map-made', 0) - 5 && t < load + 5;
    const winLong = data.long.filter(inWindow);
    const allLong = data.long.filter((t) => t.s < load + 5);
    const placementTotal = data.placements.filter((p) => p.s < load).reduce((a, p) => a + p.d, 0);
    const placementWin = data.placements.filter((p) => p.s >= at('map-made', 0) - 5 && p.s < load + 5);
    const renderWin = data.renders.filter((r) => r.s >= at('map-made', 0) - 5 && r.s < load + 5);
    const firstRender = data.renders.find((r) => r.s >= styleEnd - 5);
    const phaseEntry = (name) => {
      const [a, b] = phases[name];
      return { start: Math.round(a), end: Math.round(b), ms: Math.round(b - a) };
    };
    const loafTop = {};
    for (const f of data.loaf.filter((x) => inWindow(x.s))) for (const s of f.scripts) {
      const u = s.u || ''; const k = `${s.f} ${u}`;
      loafTop[k] = loafTop[k] || { ms: 0, invokers: {} };
      loafTop[k].ms += s.d; if (s.i) loafTop[k].invokers[s.i] = (loafTop[k].invokers[s.i] || 0) + s.d;
    }
    const run = {
      theme: themeName, rep, saved, controlled: data.controlled,
      marks: m, timeOrigin: data.timeOrigin, warmed: data.warmed,
      responseEnd: data.responseEnd, domInteractive: data.domInteractive,
      windowMs: load - at('map-made', 0), totalLoadMs: load, idleAfterLoad: idle - load,
      tbtWindow: Math.round(tbt(winLong)), tbtTotal: Math.round(tbt(allLong)),
      winLong: winLong.map((t) => ({ at: t.s - at('map-made', 0), ...t })), allLongCount: allLong.length,
      phases: Object.fromEntries(Object.keys(phases).map((k) => [k, phaseEntry(k)])),
      style, layers, placementTotal: Math.round(placementTotal), placementCount: data.placements.length,
      placements: placementWin.map((p) => ({ at: p.s - at('map-made', 0), d: Math.round(p.d) })),
      gl: data.gl ? { compile: Math.round(data.gl.compile), link: Math.round(data.gl.link), programs: data.gl.programs, firstDraw: data.gl.firstDraw == null ? null : Math.round(data.gl.firstDraw), eachMs: data.gl.each.map((e) => Math.round(e.ms)) } : null,
      renders: renderWin.map((r) => ({ at: r.s - at('map-made', 0), d: Math.round(r.d) })),
      renderCount: renderWin.length, firstRenderAfterStyle: firstRender ? Math.round(firstRender.s - styleEnd) : null,
      renderTotal: Math.round(renderWin.reduce((a, r) => a + r.d, 0)),
      patch: data.patch,
      loafTop: Object.entries(loafTop).sort((a, b) => b[1].ms - a[1].ms).slice(0, 15).map(([script, x]) => ({ script, ms: Math.round(x.ms), invokers: Object.entries(x.invokers).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${Math.round(v)}ms`) })),
      tiles: data.resources.filter((r) => r.n.includes('/tiles/')).slice(0, 20),
      resources: data.resources.filter((r) => /\.(m?js|json|geojson|pbf|woff2|pmtiles)$/.test(r.n)).slice(0, 60),
      worker: data.worker,
      profile: profileSummary(profile, startWall, data.timeOrigin, phases),
    };
    // A compact trace summary per run: the phase split + top functions, not the raw profile.
    fs.writeFileSync(path.join(TRACE_DIR, `${themeName}-run${rep}.json`), JSON.stringify({
      theme: themeName, rep, cpu: CPU, marks: run.marks, phases: run.phases, style, layers, gl: run.gl,
      renderCount: run.renderCount, renderTotal: run.renderTotal, firstRenderAfterStyle: run.firstRenderAfterStyle,
      placementTotal: run.placementTotal, tbtWindow: run.tbtWindow, tbtTotal: run.tbtTotal,
      warm: run.warmed, profile: { window: run.profile.window, phases: Object.fromEntries(Object.entries(run.profile.phases).map(([k, v]) => [k, v.byFn.slice(0, 15)])) },
    }, null, 1));
    console.log(JSON.stringify({ theme: themeName, rep, load, window: run.windowMs, idle: run.idleAfterLoad, style: style?.d, layers: layers?.d, glLink: run.gl?.link, renders: run.renderCount, renderMs: run.renderTotal, placement: run.placementTotal, tbtW: run.tbtWindow, patchAt: data.patch?.at, styleS: style?.s }));
    results.runs.push(run);
    await ctx.close();
  }
}
for (const themeName of THEMES) {
  const rs = results.runs.filter((r) => r.theme === themeName);
  results[`${themeName}Median`] = {
    load: median(rs.map((r) => r.totalLoadMs)), window: median(rs.map((r) => r.windowMs)), idle: median(rs.map((r) => r.idleAfterLoad)),
    tbtWindow: median(rs.map((r) => r.tbtWindow)), tbtTotal: median(rs.map((r) => r.tbtTotal)),
    moduleEval: median(rs.map((r) => r.phases['module eval'].ms)),
    dataCameraMap: median(rs.map((r) => r.phases['data/camera/map'].ms)),
    styleBuild: median(rs.map((r) => r.phases['style build'].ms)),
    firstSheetDraw: median(rs.map((r) => r.phases['first sheet draw'].ms)),
    idleSettle: median(rs.map((r) => r.phases['idle/settle'].ms)),
    layers: median(rs.map((r) => r.layers?.d)), glLink: median(rs.map((r) => r.gl?.link)), glCompile: median(rs.map((r) => r.gl?.compile)),
    renderMs: median(rs.map((r) => r.renderTotal)), renderCount: median(rs.map((r) => r.renderCount)), placement: median(rs.map((r) => r.placementTotal)),
  };
}
fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log('SUMMARY', JSON.stringify(Object.fromEntries(THEMES.map((t) => [t, results[`${t}Median`]]))));
await stop(0);
