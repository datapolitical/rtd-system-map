// Issue #904: what keeps map.isStyleLoaded() false through a continuous zoom sweep?
//
//   node qa/904-style-loaded/probe.mjs --browser chromium --theme light [--sweeps full-out,full-in,band,cross]
//        [--variant normal|no-warm|target-only] [--shots] [--out qa/904-style-loaded/results/...]
//
// Serves public/ on PORT (default 8788), opens Union Station at z15, waits for idle, then
// runs 2 s easeTo sweeps (linear easing) while sampling every rAF frame:
//   - map.isStyleLoaded(), split into the terms of Style.loaded(): _loaded,
//     _updatedSources, imageManager.isLoaded() (sprite), and every tile manager's
//     loaded() (source loaded, used, _updated, in-view tile states; glyphs are a tile
//     dependency, counted through the tiles that are not loaded);
//   - the handoff's own debug state (active/target/needed/best);
//   - frame intervals (rAF), map._render() duration (main thread), setTimeout(0)
//     delay (how late a task, e.g. a tap handler, runs), Long Animation Frames;
//   - setStyle/addLayer/removeLayer counts.
// --variant patches the served drawing-handoff.js in the browser only (no file changes):
//   no-warm drops warm(), target-only drops every speculative drawing (needed = target).
// --shots runs one extra sweep and saves PNGs at 25/50/75%.
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PORT = Number(process.env.PORT || 8788);
const UNION = { lat: 39.7536, lon: -105.00067 };

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const has = (name) => process.argv.includes(`--${name}`);

const BROWSER = arg('browser', 'chromium');
const THEME = arg('theme', 'light');
const VARIANT = arg('variant', 'normal');
const FREEZE_KEEPOUT = has('freeze-keepout');
const KEEPOUT_EVERY = Number(arg('keepout-every', 0));
const SHOTS = has('shots');
const OUT = path.resolve(arg('out', path.join(HERE, 'results', `${BROWSER}-${THEME}-${VARIANT}.json`)));

const SWEEPS = {
  'full-out': { from: 15, to: 11, duration: 2000 },
  'full-in': { from: 11, to: 15, duration: 2000 },
  band: { from: 11.2, to: 11.6, duration: 2000 },
  cross: { from: 11.8, to: 12.2, duration: 2000 },
};
const SWEEP_NAMES = arg('sweeps', 'full-out,full-in,band,cross').split(',');

function serve(root, port) {
  const child = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), root, String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const url = `http://127.0.0.1:${port}`;
  const wait = async () => {
    const t0 = Date.now();
    while (Date.now() - t0 < 20_000) {
      try { if ((await fetch(`${url}/index.html`)).ok) return { child, url }; } catch { /* not up */ }
      await new Promise((r) => setTimeout(r, 200));
    }
    child.kill();
    throw new Error(`server did not start on ${port}: ${log.slice(-400)}`);
  };
  return wait();
}

// The in-page half: instrument, then run sweeps on demand.
const INSTRUMENT = () => {
  const map = window.sheetsMap;
  const style = map.style;
  const P = (window.__probe904 = {
    frames: [], renders: [], timers: [], loaf: [],
    adds: { setStyle: 0, addLayer: 0, removeLayer: 0, styleAddLayer: 0, styleRemoveLayer: 0 },
  });
  const wrap = (obj, name, key) => {
    const f = obj[name];
    if (typeof f !== 'function') return;
    obj[name] = function (...a) { P.adds[key]++; return f.apply(this, a); };
  };
  wrap(map, 'setStyle', 'setStyle');
  wrap(map, 'addLayer', 'addLayer');
  wrap(map, 'removeLayer', 'removeLayer');
  wrap(style, 'addLayer', 'styleAddLayer');
  wrap(style, 'removeLayer', 'styleRemoveLayer');

  const managerIds = Object.keys(style.tileManagers);

  // Time each tile manager's update (this wraps the handoff's own wrapper, installed at
  // style.load) so a sweep's cost can be attributed to the drawings that asked for it.
  P.managerMs = {};
  P.managerCalls = {};
  for (const id of managerIds) {
    const m = style.tileManagers[id];
    const update = m.update.bind(m);
    m.update = (...a) => {
      const t0 = performance.now();
      try { return update(...a); } finally {
        P.managerMs[id] = (P.managerMs[id] ?? 0) + (performance.now() - t0);
        P.managerCalls[id] = (P.managerCalls[id] ?? 0) + 1;
      }
    };
  }

  const render = map._render;
  map._render = function (ts) {
    const t0 = performance.now();
    const r = render.call(this, ts);
    P.renders.push({ t: t0, ms: performance.now() - t0, z: map.getZoom(), moving: map.isMoving() });
    return r;
  };

  // Split a frame into style recalculation, tile/source update, placement and painting.
  P.updateMs = []; P.paintMs = []; P.styleMs = []; P.placementMs = [];
  const styleUpdate = style.update.bind(style);
  style.update = (...a) => {
    const t0 = performance.now();
    try { return styleUpdate(...a); } finally { P.styleMs.push(performance.now() - t0); }
  };
  const placement = style._updatePlacement.bind(style);
  style._updatePlacement = (...a) => {
    const t0 = performance.now();
    try { return placement(...a); } finally { P.placementMs.push(performance.now() - t0); }
  };
  const updateSources = style._updateSources;
  style._updateSources = (...a) => {
    const t0 = performance.now();
    try { return updateSources(...a); } finally { P.updateMs.push(performance.now() - t0); }
  };
  const paint = map.painter.render.bind(map.painter);
  map.painter.render = (...a) => {
    const t0 = performance.now();
    try { return paint(...a); } finally { P.paintMs.push(performance.now() - t0); }
  };

  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => P.loaf.push({ s: e.startTime, d: e.duration, renderStart: e.renderStart, styleLayout: e.styleAndLayoutStart })))
      .observe({ type: 'long-animation-frame' });
  } catch { P.noLoaf = true; }

  const stateCounts = (m) => {
    const c = {};
    for (const tile of m._inViewTiles.getAllTiles()) c[tile.state] = (c[tile.state] ?? 0) + 1;
    return c;
  };

  // The keepout overlay rewrites its GeoJSON while the map moves (watchKeepout, every
  // 120 ms); count the rewrites, and let --freeze-keepout stop them for an A/B run.
  P.setData = { calls: 0, skipped: 0, frozen: false, throttle: 0, last: 0 };
  const keepout = map.getSource?.('keep-off-controls');
  if (keepout && typeof keepout.setData === 'function') {
    const setData = keepout.setData.bind(keepout);
    keepout.setData = (data) => {
      P.setData.calls++;
      if (P.setData.frozen) return;
      const now = performance.now();
      // Throttle only while moving; moveend's final draw (not moving) always runs.
      if (P.setData.throttle && map.isMoving() && now - P.setData.last < P.setData.throttle) { P.setData.skipped++; return; }
      P.setData.last = now;
      return setData(data);
    };
  }

  P.sample = () => {
    const t = performance.now();
    const dbg = window.__handoffDebug?.() ?? {};
    const frame = {
      t,
      z: map.getZoom(),
      moving: map.isMoving(),
      loaded: map.isStyleLoaded(),
      parts: {
        styleLoaded: style._loaded,
        updatedSources: Object.keys(style._updatedSources),
        updatedLayers: Object.keys(style._updatedLayers ?? {}).length,
        changed: !!style._changed,
        glyphsDidChange: !!style._glyphsDidChange,
        changedImages: Object.keys(style._changedImages ?? {}).length,
        imageLoaded: style.imageManager.isLoaded(),
      },
      dbg: { active: dbg.active, target: dbg.target, atEdge: dbg.atEdge, needed: dbg.needed, best: dbg.best, activeAfter: dbg.activeAfter },
      symbols: style._order.reduce((n, id) => { const l = style._layers[id]; return n + (l.type === 'symbol' && !l.isHidden(map.getZoom()) ? 1 : 0); }, 0),
      used: [],
      failing: [],
    };
    for (const id of managerIds) {
      const m = style.tileManagers[id];
      if (m.used) frame.used.push(id);
      if (m.loaded()) continue;
      const source = m._source?.loaded?.();
      frame.failing.push({
        id,
        used: !!m.used,
        reason: !m._sourceLoaded ? 'source-not-loaded' : !source ? 'source-reloading' : !m._updated ? 'not-updated' : 'tiles-loading',
        sourceErrored: !!m._sourceErrored,
        sourceLoaded: !!m._sourceLoaded,
        source,
        updated: !!m._updated,
        tiles: m.used ? stateCounts(m) : null,
      });
    }
    P.frames.push(frame);
  };

  // One sweep: sample every frame, time every render, and time a 0 ms task per frame
  // (its delay is how long a tap waiting behind the frame's work would wait).
  P.run = async ({ from, to, duration }) => {
    P.frames = []; P.renders = []; P.timers = []; P.loaf = [];
    P.setData.calls = 0;
    P.managerMs = {}; P.managerCalls = {};
    P.updateMs = []; P.paintMs = []; P.styleMs = []; P.placementMs = [];
    let raf = 0;
    const loop = () => { P.sample(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);

    let running = true;
    const timer = () => {
      const s = performance.now();
      setTimeout(() => {
        P.timers.push({ s, delay: performance.now() - s });
        if (running) timer();
      }, 0);
    };
    timer();

    map.jumpTo({ zoom: from });
    // Start from a settled view so the sweep's own churn is what the samples show.
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      const check = () => (map.isStyleLoaded() && map.areTilesLoaded() && !map.isMoving() ? finish() : setTimeout(check, 100));
      check();
      setTimeout(finish, 15_000);
    });
    // Frame intervals of the settled view just before the sweep: the display's own cadence.
    const settleFrames = P.frames.filter((f) => f.t > performance.now() - 400);
    const baselineIntervals = settleFrames.slice(1).map((f, i) => f.t - settleFrames[i].t);
    const started = performance.now();
    P.frames = [];
    P.renders = [];
    P.timers = [];
    P.loaf = [];
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      map.easeTo({ zoom: to, duration, easing: (t) => t, essential: true });
      map.once('moveend', finish);
      setTimeout(finish, duration + 4000);
    });
    const ended = performance.now();
    running = false;
    cancelAnimationFrame(raf);
    await new Promise((r) => setTimeout(r, 150));

    const settleFrom = performance.now();
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      const check = () => (map.isStyleLoaded() && !map.isMoving() ? finish() : setTimeout(check, 16));
      check();
      setTimeout(finish, 8000);
    });
    const settleMs = performance.now() - settleFrom;
    return { started, ended, baselineIntervals, frames: P.frames, renders: P.renders, timers: P.timers, loaf: P.loaf, adds: P.adds, settleMs, setData: { ...P.setData }, managerMs: { ...P.managerMs }, managerCalls: { ...P.managerCalls }, updateMs: P.updateMs, paintMs: P.paintMs, styleMs: P.styleMs, placementMs: P.placementMs };
  };

  return { managerIds, managers: managerIds.length };
};

// Aggregate one sweep's raw samples into the numbers the report quotes.
function summarize(run) {
  const frames = run.frames.filter((f) => f.t >= run.started && f.t <= run.ended);
  const inWindow = (xs) => xs.filter((x) => x.t >= run.started && x.t <= run.ended);
  const renders = inWindow(run.renders);
  const timers = run.timers.filter((x) => x.s >= run.started && x.s <= run.ended);
  const loaf = run.loaf.filter((x) => x.s + x.d >= run.started && x.s <= run.ended);
  const intervals = frames.slice(1).map((f, i) => f.t - frames[i].t);
  const renderMs = renders.map((r) => r.ms);
  const timerDelay = timers.map((r) => r.delay);
  const stat = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
    return {
      n: xs.length,
      mean: +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2),
      p50: +q(0.5).toFixed(2),
      p95: +q(0.95).toFixed(2),
      max: +s[s.length - 1].toFixed(2),
    };
  };
  const unloaded = frames.filter((f) => !f.loaded).length;
  const reason = { styleLoaded: 0, updatedSources: 0, image: 0, tileManagers: 0 };
  const failIds = {};
  const usedCounts = [];
  const failingUsedIds = {};
  const failReasons = {};
  for (const f of frames) {
    if (f.loaded) continue;
    if (!f.parts.styleLoaded) reason.styleLoaded++;
    if (f.parts.updatedSources.length) reason.updatedSources++;
    if (!f.parts.imageLoaded) reason.image++;
    if (f.failing.length) reason.tileManagers++;
    for (const x of f.failing) {
      failIds[x.id] = (failIds[x.id] ?? 0) + 1;
      if (x.used) failingUsedIds[x.id] = (failingUsedIds[x.id] ?? 0) + 1;
      failReasons[x.reason] = (failReasons[x.reason] ?? 0) + 1;
    }
  }
  for (const f of frames) usedCounts.push(f.used.length);
  // Frames where the handoff's active drawing changed from the one before.
  const switches = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1].dbg.activeAfter ?? frames[i - 1].dbg.active;
    const b = frames[i].dbg.activeAfter ?? frames[i].dbg.active;
    if (a !== b) switches.push({ t: frames[i].t, from: a, to: b, interval: frames[i].t - frames[i - 1].t, render: renders.find((r) => r.t >= frames[i].t)?.ms ?? null, z: frames[i].z });
  }
  const switchT = new Set(switches.map((s) => s.t));
  const near = (t) => switches.some((s) => Math.abs(s.t - t) <= 40);
  const switchIntervals = intervals.filter((d, i) => near(frames[i + 1].t));
  const otherIntervals = intervals.filter((d, i) => !near(frames[i + 1].t));
  const pending = { max: 0, sumFrames: 0 };
  for (const f of frames) {
    let n = 0;
    for (const x of f.failing) if (x.tiles) for (const [state, count] of Object.entries(x.tiles)) if (state !== 'loaded' && state !== 'errored') n += count;
    pending.max = Math.max(pending.max, n);
    pending.sumFrames += n;
  }
  return {
    frames: frames.length,
    seconds: +((run.ended - run.started) / 1000).toFixed(2),
    unloadedShare: frames.length ? +(unloaded / frames.length).toFixed(3) : null,
    reasonFrames: reason,
    failIds,
    failingUsedIds,
    failReasons,
    usedManagers: stat(usedCounts),
    visibleSymbols: stat(frames.map((f) => f.symbols)),
    pendingTiles: { maxPerFrame: pending.max, meanPerFrame: frames.length ? +(pending.sumFrames / frames.length).toFixed(1) : 0 },
    baselineMs: stat(run.baselineIntervals ?? []),
    intervalMs: stat(intervals),
    renderMs: stat(renderMs),
    updateMs: stat(run.updateMs ?? []),
    paintMs: stat(run.paintMs ?? []),
    styleMs: stat(run.styleMs ?? []),
    placementMs: stat(run.placementMs ?? []),
    timerDelayMs: stat(timerDelay),
    longFrames: { over33: intervals.filter((d) => d > 33).length, over50: intervals.filter((d) => d > 50).length },
    loaf: { n: loaf.length, maxMs: loaf.length ? +Math.max(...loaf.map((x) => x.d)).toFixed(1) : 0, totalMs: +loaf.reduce((a, x) => a + x.d, 0).toFixed(1) },
    switches: switches.length,
    atSwitch: { interval: stat(switchIntervals), render: stat(renders.filter((r) => near(r.t)).map((r) => r.ms)) },
    awayFromSwitch: { interval: stat(otherIntervals), render: stat(renders.filter((r) => !near(r.t)).map((r) => r.ms)) },
    adds: run.adds,
    setDataCalls: run.setData?.calls ?? 0,
    setDataSkipped: run.setData?.skipped ?? 0,
    // Total update() ms per tile manager, biggest first (a 2 s sweep).
    managerMs: Object.entries(run.managerMs ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, ms]) => [id, +ms.toFixed(1)]),
    settleMs: +run.settleMs.toFixed(0),
  };
}

// Browser-only patch of the handoff, by request interception of the bundled first.js (the
// source file is untouched). The bundle is minified, so the anchors are its exact snippets.
const BUNDLE_PATCHES = {
  'no-warm': [
    ['o()&&A&&nc($,x,a,A)', '!1&&nc($,x,a,A)'],
  ],
  'target-only': [
    ['let x=Ge(h.zoom),$=new Set([a,x])', 'let x=Ge(h.zoom),$=new Set([x])'],
    ['if(b){for(let N of I)if(Math.abs(h.zoom-N.zoom)<le){$.add(N);let ue=I[I.indexOf(N)-1];ue&&$.add(ue)}}', ''],
    ['a.whole&&$.add(I[1])', ''],
    ['o()&&A&&nc($,x,a,A)', '!1&&nc($,x,a,A)'],
  ],
  'warm-one': [
    ['I.slice(Math.max(0,a-1),a+3)', 'I.slice(Math.max(0,a-1),a+2)'],
  ],
  // Warm only on the frame the target drawing changes, not every moving frame.
  'warm-once': [
    ['o()&&A&&nc($,x,a,A)', 'o()&&A&&(x!==window.__warmT&&(window.__warmT=x,nc($,x,a,A)))'],
  ],
  'cover-1': [
    ['var ac=(e,t)=>e.whole||t>=e.zoom-1.75', 'var ac=(e,t)=>e.whole||t>=e.zoom-1'],
  ],
  'no-whole-warm': [
    ['n&&(e.add(I[0]),e.add(I[1]))', '0'],
  ],
};

async function patchHandoff(page, variant) {
  if (variant === 'normal') return;
  const patches = BUNDLE_PATCHES[variant];
  if (!patches) throw new Error(`unknown variant ${variant}`);
  await page.route('**/js/sheets/first.js', async (route) => {
    let body = await (await route.fetch()).text();
    for (const [from, to] of patches) {
      if (!body.includes(from)) throw new Error(`variant ${variant}: anchor not found in first.js: ${from.slice(0, 60)}`);
      body = body.split(from).join(to);
    }
    await route.fulfill({ status: 200, contentType: 'text/javascript', body });
  });
}

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

const launcher = { chromium, webkit }[BROWSER];
if (!launcher) throw new Error(`unknown browser ${BROWSER}`);

const { child, url } = await serve(path.join(ROOT, 'public'), PORT);
const browser = await launcher.launch(BROWSER === 'chromium' ? { args: chromiumArgs() } : {});
const out = { browser: BROWSER, version: browser.version(), theme: THEME, variant: VARIANT, freezeKeepout: FREEZE_KEEPOUT, viewport: '390x844', deviceScaleFactor: phone.deviceScaleFactor, place: UNION, at: new Date().toISOString(), sweeps: {}, errors: [] };
try {
  const context = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: THEME, serviceWorkers: 'block' });
  const page = await context.newPage();
  await stubAnalytics(page);
  await patchHandoff(page, VARIANT);
  page.on('pageerror', (e) => out.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') out.errors.push(`console: ${m.text()}`); });
  await page.goto(`${url}/?theme=${THEME}#15/${UNION.lat}/${UNION.lon}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 180_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  await page.evaluate(async () => { await document.fonts?.ready; return true; });
  out.instrument = await page.evaluate(INSTRUMENT);
  if (FREEZE_KEEPOUT) await page.evaluate(() => { window.__probe904.setData.frozen = true; });
  if (KEEPOUT_EVERY) await page.evaluate((ms) => { window.__probe904.setData.throttle = ms; }, KEEPOUT_EVERY);

  for (const name of SWEEP_NAMES) {
    const sweep = SWEEPS[name];
    if (!sweep) throw new Error(`unknown sweep ${name}`);
    const run = await page.evaluate((s) => window.__probe904.run(s), sweep);
    out.sweeps[name] = summarize(run);
    // Keep one raw trace per sweep for inspection; summaries live in the report.
    const rawDir = path.join(ROOT, 'qa/.scratch/904-style-loaded');
    await mkdir(rawDir, { recursive: true });
    await writeFile(path.join(rawDir, `${BROWSER}-${THEME}-${VARIANT}-${name}.json`), JSON.stringify(run));
    console.log(`${BROWSER} ${THEME} ${VARIANT} ${name}: unloaded ${out.sweeps[name].unloadedShare} · interval p95 ${out.sweeps[name].intervalMs?.p95} · render p95 ${out.sweeps[name].renderMs?.p95} · settle ${out.sweeps[name].settleMs} ms`);
    await page.evaluate(() => new Promise((r) => { const m = window.sheetsMap; m.jumpTo({ zoom: 15 }); const check = () => (m.isStyleLoaded() && m.areTilesLoaded() && !m.isMoving() ? r() : setTimeout(check, 100)); check(); setTimeout(r, 20_000); }));
  }

  if (SHOTS) {
    await page.evaluate(() => window.sheetsMap.jumpTo({ zoom: 15 }));
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 60_000 });
    await page.evaluate(() => { window.sheetsMap.easeTo({ zoom: 11, duration: 2000, easing: (t) => t, essential: true }); });
    for (const ms of [500, 500, 500]) {
      await page.waitForTimeout(ms);
      const z = await page.evaluate(() => window.sheetsMap.getZoom());
      await page.screenshot({ path: path.join(HERE, 'shots', `${BROWSER}-${THEME}-${VARIANT}-z${z.toFixed(2)}.png`) });
    }
    await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 15_000 });
  }

  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 1));
  console.log(`wrote ${path.relative(ROOT, OUT)}`);
} finally {
  await browser.close();
  child.kill();
}
