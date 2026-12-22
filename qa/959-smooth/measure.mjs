// Issue #959: frame times during a pan, pinch-zoom, fling and theme switch on the LIVE site,
// phone profile (390x844), Chromium, CPU slowed 4x. A measurement, not a check.
//
//   node qa/959-smooth/measure.mjs [--url URL] [--runs 3] [--themes light,dark]
//                                  [--only pan-downtown,pinch-union,pinch-alameda,fling,theme-switch]
//                                  [--out qa/959-smooth/raw.json] [--shots qa/.scratch/959-shots]
//
// URL: --url, else RTD_SITE_URL, else the repository's documented live site (scripts/build-data.mjs).
// The script never writes a server address: read the report's "Site" line instead.
// Station coordinates for the two pinch views come from public/data/route-stops.geojson, not from here.
// Each run is a fresh browser context (empty cache, no service worker) so runs do not inherit state.
// Per frame: requestAnimationFrame timestamps; per long task and long animation frame: the browser's
// PerformanceObserver entries, with every script's source file and function.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };

const BASE = (arg('url') ?? process.env.RTD_SITE_URL ?? 'https://rtd-system-map.pages.dev').replace(/\/$/, '');
const RUNS = Number(arg('runs', 3));
const CPU = 4;
const THEMES = arg('themes', 'light,dark').split(',');
const ONLY = arg('only')?.split(',');
const OUT = path.resolve(ROOT, arg('out', 'qa/959-smooth/raw.json'));
const RESUME = process.argv.includes('--resume');
const SHOTS = path.resolve(ROOT, arg('shots', 'qa/.scratch/959-shots'));
const PHONE = { width: 390, height: 844 };

// ---- data-derived places (public/data is part of the checkout; RTD's own stops, not typed in)
const stops = JSON.parse(await readFile(path.join(ROOT, 'public/data/route-stops.geojson'), 'utf8')).features;
const stopAt = (name) => {
  const f = stops.find((x) => x.properties?.name === name);
  if (!f) throw new Error(`route-stops.geojson has no stop "${name}"`);
  const [lon, lat] = f.geometry.coordinates;
  return { lat, lon };
};
const UNION = stopAt('Union Station');
const ALAMEDA = stopAt('W Alameda Ave & S Broadway');
const DOWNTOWN = { lat: 39.7470, lon: -104.9930 }; // the downtown view qa/perf/interaction.mjs pans over
const ZOOM = { downtown: 14, pinchStart: 10 };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- gestures. Each opens at `view`, applies CPU 4x, samples an idle baseline, then runs `act`.
const ACTS = {
  'pan-downtown': {
    view: { ...DOWNTOWN, zoom: ZOOM.downtown },
    prepare: ({ page }) => page.mouse.move(25, 400),
    idleWait: 4000,
    async act({ page }) {
      const x0 = 25, y0 = 400, dx = 340, N = 10;
      await page.evaluate(() => { window.__q.t0 = performance.now(); window.__vwReset(); });
      await page.mouse.down();
      for (let i = 1; i <= N; i++) { await page.mouse.move(x0 + (dx * i) / N, y0); await wait(16); }
      await page.mouse.up();
      await page.evaluate(() => { window.__q.release = { center: window.sheetsMap.getCenter().toArray(), zoom: window.sheetsMap.getZoom() }; });
    },
    settle: 900,
  },
  'pinch-union': {
    view: { ...UNION, zoom: ZOOM.pinchStart },
    idleWait: 5000,
    async act({ page, cdp }) {
      await page.evaluate(() => { window.__q.t0 = performance.now(); window.__vwReset(); });
      await cdp.send('Input.synthesizePinchGesture', { x: 195, y: 422, scaleFactor: 64, relativeSpeed: 5000, gestureSourceType: 'touch' });
    },
    settle: 600,
  },
  'pinch-alameda': {
    view: { ...ALAMEDA, zoom: ZOOM.pinchStart },
    idleWait: 5000,
    async act({ page, cdp }) {
      await page.evaluate(() => { window.__q.t0 = performance.now(); window.__vwReset(); });
      await cdp.send('Input.synthesizePinchGesture', { x: 195, y: 422, scaleFactor: 64, relativeSpeed: 5000, gestureSourceType: 'touch' });
    },
    settle: 600,
  },
  fling: {
    view: { ...DOWNTOWN, zoom: ZOOM.downtown },
    prepare: ({ page }) => page.mouse.move(45, 430),
    idleWait: 4000,
    async act({ page }) {
      const x0 = 45, y0 = 430, dx = 290, N = 7;
      await page.evaluate(() => { window.__q.t0 = performance.now(); window.__vwReset(); });
      await page.mouse.down();
      for (let i = 1; i <= N; i++) { await page.mouse.move(x0 + (dx * i) / N, y0); await wait(12); }
      await page.mouse.up();
      await page.evaluate(() => { window.__q.release = { center: window.sheetsMap.getCenter().toArray(), zoom: window.sheetsMap.getZoom() }; });
    },
    settle: 2200,
  },
  'theme-switch': {
    view: { ...DOWNTOWN, zoom: ZOOM.downtown },
    idleWait: 0,
    async prepare({ page }) {
      await page.evaluate(() => { const r = document.querySelector('#theme-toggle').getBoundingClientRect(); window.__q.box = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    },
    async act({ page, cdp, theme }) {
      const next = theme === 'dark' ? 'light' : 'dark';
      const box = await page.evaluate(() => window.__q.box);
      await page.evaluate(() => { window.__q.t0 = performance.now(); window.__vwReset(); });
      // a real pointer press on the toggle, sent without Playwright's slow actionability polling
      const send = (type, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', buttons, clickCount: 1 });
      await send('mousePressed', 1);
      await send('mouseReleased', 0);
      await page.waitForFunction((next) => document.documentElement.dataset.theme === next && window.__q.themeIdle === true && window.sheetsMap.isStyleLoaded(), next, { timeout: 180000 });
    },
    settle: 600,
  },
};

const r1 = (n) => Math.round(n * 10) / 10;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const pct = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };

const manifest = await fetch(`${BASE}/deploy-manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const browser = await chromium.launch();
await mkdir(SHOTS, { recursive: true });

const phone = { ...devices['iPhone 14'], viewport: PHONE };
delete phone.defaultBrowserType;

// ---- instrument the page from the first byte
const INIT = () => {
  const q = window.__q = { raf: [], frames: [], long: [], loaf: [], renders: 0, moves: [], idles: [], t0: null, release: null, ptr: [], themeIdle: false };
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend']) {
    window.addEventListener(t, (e) => { if (e.isTrusted) q.ptr.push([t, Math.round(performance.now()), Math.round(e.clientX), Math.round(e.clientY)]); }, { capture: true, passive: true });
  }
  // the theme switch is complete when the map is idle after the attribute changes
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
        s: e.startTime, d: e.duration, renderStart: e.renderStart, styleAndLayoutStart: e.styleAndLayoutStart,
        blocking: e.blockingDuration,
        scripts: (e.scripts || []).map((x) => ({
          u: x.sourceURL, f: x.sourceFunctionName, inv: x.invoker, invType: x.invokerType, pos: x.sourceCharPosition,
          d: x.duration, exec: x.executionStart, fdl: x.forcedStyleAndLayoutDuration,
        })),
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

/** Reads the page's records for a window of performance.now() time. */
async function readWindow(page, t0, t1, keepScripts = false) {
  return page.evaluate(({ t0, t1, keepScripts }) => {
    const q = window.__q, origin = location.origin;
    const f = q.raf.filter((t) => t >= t0 && t <= t1);
    const gaps = f.slice(1).map((t, i) => t - f[i]);
    const sorted = [...gaps].sort((a, b) => a - b);
    const qx = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);
    const frames = q.frames.filter((x) => x[0] >= t0 && x[0] <= t1);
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
        top: scripts.slice(0, keepScripts ? 8 : 3).map((s) => ({ what: fmt(s), ms: Math.round(s.d * 10) / 10, cat: cat(s.u), inv: s.invType || s.inv || '' })),
        oursTop: scripts.filter((s) => cat(s.u) === 'ours').slice(0, 4).map((s) => ({ what: fmt(s), ms: Math.round(s.d * 10) / 10 })),
      };
    });
    // per-frame scripts inside the window (each LoAF is one frame): where the main thread went
    const scriptTotals = { ours: 0, vendor: 0, 'third-party': 0, inline: 0 };
    let maxOursFrame = 0, oursNames = {};
    for (const e of inWin) {
      const ms = sums(e.scripts);
      for (const k of Object.keys(scriptTotals)) scriptTotals[k] += ms[k];
      maxOursFrame = Math.max(maxOursFrame, ms.ours);
      for (const s of e.scripts) if (cat(s.u) === 'ours') { const k = fmt(s); oursNames[k] = (oursNames[k] || 0) + s.d; }
    }
    const ptr = q.ptr.filter((x) => x[1] >= t0 && x[1] <= t1);
    const ptrKind = (k) => ptr.filter((x) => x[0] === k);
    return {
      events: {
        down: ptrKind('pointerdown').length + ptrKind('touchstart').length,
        move: ptrKind('pointermove').length + ptrKind('touchmove').length,
        up: ptrKind('pointerup').length + ptrKind('touchend').length,
        spanMs: ptr.length ? ptr[ptr.length - 1][1] - ptr[0][1] : 0,
      },
      frames: f.length, samples: gaps.length,
      gapMs: {
        median: Math.round(qx(0.5) * 10) / 10, p95: Math.round(qx(0.95) * 10) / 10,
        longest: Math.round(Math.max(0, ...gaps) * 10) / 10, over50: gaps.filter((g) => g > 50).length,
      },
      movingFrames: frames.filter((x) => x[1]).length,
      zoomMin: frames.length ? Math.min(...frames.map((x) => x[2])) : null,
      zoomMax: frames.length ? Math.max(...frames.map((x) => x[2])) : null,
      renders: q.renders, noLoaf: !!q.noLoaf,
      scriptMs: Object.fromEntries(Object.entries(scriptTotals).map(([k, v]) => [k, Math.round(v * 10) / 10])),
      maxOursFrameMs: Math.round(maxOursFrame * 10) / 10,
      oursByFunction: Object.fromEntries(Object.entries(oursNames).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, Math.round(v * 10) / 10])),
      longTasks,
    };
  }, { t0, t1, keepScripts });
}

let result = null;
if (RESUME) { try { result = JSON.parse(await readFile(OUT, 'utf8')); } catch {} }
if (!result) result = {
  at: new Date().toISOString(), issue: 959, cpu: CPU,
  device: { profile: 'iPhone 14 (Chromium)', viewport: PHONE, deviceScaleFactor: phone.deviceScaleFactor, mobile: phone.isMobile, touch: phone.hasTouch },
  manifest, url: BASE, gestures: {}, runs: [],
};
result.manifest = manifest;
const total = Object.entries(ACTS).filter(([n]) => !ONLY || ONLY.includes(n)).length * THEMES.length * RUNS;
let done = result.runs.length;

for (const [name, g] of Object.entries(ACTS)) {
  if (ONLY && !ONLY.includes(name)) continue;
  result.gestures[name] = { view: g.view, runs: [] };
  for (const theme of THEMES) {
    for (let run = 1; run <= RUNS; run++) {
      const prior = result.runs.find((r) => r.gesture === name && r.theme === theme && r.run === run);
      if (prior) { result.gestures[name].runs.push(prior); continue; }
      const context = await browser.newContext({ ...phone, viewport: PHONE, colorScheme: theme, deviceScaleFactor: phone.deviceScaleFactor });
      const page = await context.newPage();
      await quietFaults(page);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route(/^https:\/\/(static\.)?cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
      await page.addInitScript(INIT);
      const url = `${BASE}/#${g.view.zoom}/${g.view.lat}/${g.view.lon}`;
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForFunction(() => window.sheetsMap?.loaded?.() && window.sheetsReady, null, { timeout: 120000 });
      await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 120000 });
      // The live site's fault watcher (#305) installs after sheetsready; wait so every run measures it.
      await page.waitForFunction(() => !!window.__faultReporter, null, { timeout: 30000 }).catch(() => {});
      const faultsLoaded = await page.evaluate(() => !!window.__faultReporter);
      await wait(1200);
      const cdp = await context.newCDPSession(page);
      // Time the map's view-query / style-edit API so work our listeners start inside MapLibre's own
      // render callbacks is counted (a LoAF script entry only names the outer callback).
      await page.evaluate(() => {
        const m = window.sheetsMap;
        const METHODS = ['queryRenderedFeatures', 'getStyle', 'querySourceFeatures', 'setFilter', 'getFilter', 'project', 'setStyle', 'setPaintProperty'];
        window.__vw = {};
        for (const fn of METHODS) {
          const orig = m[fn].bind(m);
          m[fn] = function (...a) {
            const s = performance.now(), moving = m.isMoving();
            try { return orig(...a); }
            finally {
              const d = performance.now() - s;
              const r = window.__vw[fn] ??= { n: 0, ms: 0, max: 0, movingN: 0, movingMs: 0, movingMax: 0 };
              r.n++; r.ms += d; r.max = Math.max(r.max, d);
              if (moving) { r.movingN++; r.movingMs += d; r.movingMax = Math.max(r.movingMax, d); }
            }
          };
        }
        window.__vwReset = () => { window.__vw = {}; };
        window.__vwRead = () => {
          const out = {};
          for (const [k, v] of Object.entries(window.__vw)) out[k] = {
            n: v.n, ms: Math.round(v.ms * 10) / 10, max: Math.round(v.max * 10) / 10,
            movingN: v.movingN, movingMs: Math.round(v.movingMs * 10) / 10, movingMax: Math.round(v.movingMax * 10) / 10,
          };
          return out;
        };
      });
      const renderer = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
      // idle baseline with the CPU already slowed: the runner's own frame ceiling
      await wait(300);
      const b0 = await page.evaluate(() => performance.now());
      await wait(1000);
      await page.evaluate(() => { window.__q.baselineEnd = performance.now(); });
      const b1 = await page.evaluate(() => window.__q.baselineEnd);
      const baseline = await readWindow(page, b0, b1);
      const verify0 = await page.evaluate(() => ({ center: window.sheetsMap.getCenter().toArray(), zoom: window.sheetsMap.getZoom(), theme: document.documentElement.dataset.theme }));

      if (g.prepare) await g.prepare({ page });
      // One CPU profile per gesture and theme (run 1) names the functions inside the long tasks.
      let profiling = false;
      if (run === 1) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
        await cdp.send('Profiler.start');
        profiling = true;
      }
      await g.act({ page, cdp, theme });
      await page.evaluate(() => { window.__q.settleFrom = performance.now(); });
      // wait for motion (and the style, for theme-switch) to stop
      for (let i = 0; i < 400; i++) {
        const idle = await page.evaluate(() => !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded());
        if (idle) break;
        await wait(50);
      }
      const moveEnd = await page.evaluate(() => performance.now());
      const duringVw = await page.evaluate(() => { const x = window.__vwRead(); window.__vwReset(); return x; });
      // let a settling idle land (label collision work runs on idle), but never wait forever on software GL
      if (g.idleWait) await page.waitForFunction(() => (window.__q.idles || []).some((t) => t >= window.__q.settleFrom), null, { timeout: g.idleWait }).catch(() => {});
      await wait(g.settle);
      const t1 = await page.evaluate(() => performance.now());
      const settleVw = await page.evaluate(() => window.__vwRead());
      let profile = null;
      if (profiling) {
        const { profile: prof } = await cdp.send('Profiler.stop');
        const nodes = new Map(prof.nodes.map((n) => [n.id, n]));
        const parent = new Map();
        for (const n of prof.nodes) for (const ch of n.children || []) parent.set(ch, n.id);
        const dt = {};
        prof.samples.forEach((id, i) => { dt[id] = (dt[id] || 0) + (prof.timeDeltas[i] || 0); });
        const keyOf = (n) => { const f = n.callFrame; return `${f.functionName || '(anon)'} ${(f.url || '').replace(/^https?:\/\/[^/]+/, '')}:${f.lineNumber + 1}`; };
        const catOf = (n) => { const u = n.callFrame.url || ''; if (/\/vendor\//.test(u)) return 'vendor'; if (/\/js\//.test(u)) return 'ours'; if (/^https?:/.test(u)) return 'third-party'; return 'native'; };
        const selfMs = {}, stackOurs = {}, selfCat = { ours: 0, vendor: 0, 'third-party': 0, native: 0 };
        for (const [id, us] of Object.entries(dt)) {
          const n = nodes.get(Number(id)); if (!n) continue;
          const ms = us / 1000;
          const k = keyOf(n); selfMs[k] = (selfMs[k] || 0) + ms;
          selfCat[catOf(n)] += ms;
          const seen = new Set(); let cur = n;
          while (cur) {
            if (catOf(cur) === 'ours') { const kk = keyOf(cur); if (!seen.has(kk)) { seen.add(kk); stackOurs[kk] = (stackOurs[kk] || 0) + ms; } }
            cur = nodes.get(parent.get(cur.id));
          }
        }
        const rr = (v) => Math.round(v * 10) / 10;
        const top = (obj, n, filter = () => true) => Object.entries(obj).filter(([k]) => filter(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([fn, ms]) => ({ fn, ms: rr(ms) }));
        profile = {
          samples: prof.samples.length,
          selfCatMs: Object.fromEntries(Object.entries(selfCat).map(([k, v]) => [k, rr(v)])),
          selfTop: top(selfMs, 12),
          selfOurs: top(selfMs, 12, (k) => / \/js\//.test(k)),
          stackOurs: top(stackOurs, 12),
        };
      }
      const { t0, release } = await page.evaluate(() => ({ t0: window.__q.t0, release: window.__q.release }));
      const during = await readWindow(page, t0, moveEnd, true);
      const settle = await readWindow(page, moveEnd, t1);
      const verify1 = await page.evaluate(() => ({ center: window.sheetsMap.getCenter().toArray(), zoom: window.sheetsMap.getZoom(), theme: document.documentElement.dataset.theme }));
      const shot = path.join(SHOTS, `${name}-${theme}-${run}.png`);
      await page.screenshot({ path: shot });

      const row = {
        gesture: name, theme, run, url: page.url(), renderer, errors, faultsLoaded,
        baseline: { gapMs: baseline.gapMs, frames: baseline.frames, scriptMs: baseline.scriptMs },
        during,
        settling: { gapMs: settle.gapMs, frames: settle.frames, longTasks: settle.longTasks, scriptMs: settle.scriptMs, maxOursFrameMs: settle.maxOursFrameMs },
        viewWork: { during: duringVw, settling: settleVw },
        windowMs: { toMoveEndMs: Math.round(moveEnd - t0), totalMs: Math.round(t1 - t0) },
        verify: (() => {
          const rel = release || verify0;
          return {
            before: verify0, release: release ? { center: release.center, zoom: release.zoom } : null, after: verify1,
            movedDeg: Math.round(Math.hypot(verify1.center[0] - verify0.center[0], verify1.center[1] - verify0.center[1]) * 1e5) / 1e5,
            glideDeg: release ? Math.round(Math.hypot(verify1.center[0] - release.center[0], verify1.center[1] - release.center[1]) * 1e5) / 1e5 : null,
            zoomDelta: Math.round((verify1.zoom - verify0.zoom) * 100) / 100,
            themeTo: verify1.theme,
          };
        })(),
        ...(profile ? { profile } : {}),
        shot: path.relative(ROOT, shot),
      };
      result.runs.push(row);
      result.gestures[name].runs.push(row);
      await mkdir(path.dirname(OUT), { recursive: true });
      await writeFile(OUT, JSON.stringify(result, null, 1) + '\n');
      done++;
      const lt = during.longTasks.length + settle.longTasks.length;
      const ours = [...during.longTasks, ...settle.longTasks].filter((l) => l.ours).length;
      console.log(`PROGRESS ${done}/${total} ${name} ${theme} #${run}: ${row.windowMs.toMoveEndMs} ms, frames ${during.frames}, gap med ${during.gapMs.median} p95 ${during.gapMs.p95} max ${during.gapMs.longest} >50 ${during.gapMs.over50} (idle med ${baseline.gapMs.median}); long ${lt} (ours ${ours}); ms ours ${during.scriptMs.ours} vendor ${during.scriptMs.vendor}; zoomΔ ${row.verify.zoomDelta} moved ${row.verify.movedDeg} glide ${row.verify.glideDeg}`);
      await context.close();
    }
  }
}

// ---- summaries
const summary = {};
for (const [name, g] of Object.entries(result.gestures)) {
  if (!g.runs.length) continue;
  const duringLong = g.runs.flatMap((r) => r.during.longTasks);
  const settleLong = g.runs.flatMap((r) => r.settling.longTasks);
  const by = {};
  for (const r of g.runs) {
    const k = r.theme; by[k] ??= { meds: [], p95s: [], maxs: [], over50: [], frames: [], longestLong: [], oursLong: 0, oursMs: [], maxOursFrameMs: [], baselineMed: [], settleLong: 0, settleOursMs: [] };
    by[k].meds.push(r.during.gapMs.median); by[k].p95s.push(r.during.gapMs.p95); by[k].maxs.push(r.during.gapMs.longest); by[k].over50.push(r.during.gapMs.over50);
    by[k].frames.push(r.during.frames); by[k].longestLong.push(Math.max(0, ...r.during.longTasks.map((l) => l.ms)));
    by[k].oursLong += r.during.longTasks.filter((l) => l.ours).length; by[k].oursMs.push(r.during.scriptMs.ours); by[k].maxOursFrameMs.push(r.during.maxOursFrameMs);
    by[k].baselineMed.push(r.baseline.gapMs.median); by[k].settleLong += r.settling.longTasks.filter((l) => l.ours).length; by[k].settleOursMs.push(r.settling.scriptMs.ours);
  }
  summary[name] = {
    runs: g.runs.length,
    median: median(g.runs.map((r) => r.during.gapMs.median)),
    p95: median(g.runs.map((r) => r.during.gapMs.p95)),
    longestFrame: Math.max(...g.runs.map((r) => r.during.gapMs.longest)),
    framesOver50: g.runs.reduce((a, r) => a + r.during.gapMs.over50, 0),
    frames: g.runs.reduce((a, r) => a + r.during.frames, 0),
    idleMedian: median(g.runs.map((r) => r.baseline.gapMs.median)),
    longTasks: duringLong.length, longTasksOurs: duringLong.filter((l) => l.ours).length,
    longestLongMs: Math.max(0, ...duringLong.map((l) => l.ms)),
    settleLongTasks: settleLong.length, settleLongTasksOurs: settleLong.filter((l) => l.ours).length,
    duringOursMs: g.runs.map((r) => r.during.scriptMs.ours), duringVendorMs: g.runs.map((r) => r.during.scriptMs.vendor),
    maxOursInOneFrameMs: Math.max(...g.runs.map((r) => r.during.maxOursFrameMs)),
    byTheme: by,
  };
}
const allLong = result.runs.flatMap((r) => [
  ...r.during.longTasks.map((l) => ({ phase: 'during', gesture: r.gesture, theme: r.theme, run: r.run, ...l })),
  ...r.settling.longTasks.map((l) => ({ phase: 'settling', gesture: r.gesture, theme: r.theme, run: r.run, ...l })),
]).sort((a, b) => b.ms - a.ms);
result.summary = summary;
result.worstLongTasks = allLong.slice(0, 20);

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(result, null, 1) + '\n');
console.log(`\nwrote ${path.relative(ROOT, OUT)}`);
console.log(JSON.stringify(summary, (k, v) => (k === 'byTheme' ? undefined : v), null, 1));
console.log('\nworst long tasks:');
for (const l of result.worstLongTasks.slice(0, 12)) console.log(`  ${l.ms} ms (${l.phase} ${l.gesture} ${l.theme} #${l.run}, oursMs ${l.oursMs} -> ${l.ours}): ${l.top.map((s) => `${s.what} ${s.ms}`).join(' | ')}`);
await browser.close();
