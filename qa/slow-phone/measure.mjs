// #1178: what a mid-range Android phone gets, not a desktop runner: one phone
// profile (390x844 Chromium), the CPU slowed 4x (CDP), and the existing slow-4G
// profile (150 ms, 1.6 Mbps down, 750 Kbps up). One page per run, in this order:
//
//   1. first visit: a fresh context, empty cache, service worker not installed
//      yet, from goto to the page's own ready mark (`sheetsready`): time, bytes
//      and requests, long tasks over 50 ms and their total, the CPU profile's
//      top functions (what runs on the main thread before ready) and the
//      long-animation-frame scripts by name.
//   2. first pan and first pinch right after ready (touch, through CDP), with
//      the frame gaps in each gesture window (p50/p90) and its long tasks.
//   3. tap a station: from the touch to the frame that paints the card
//      (`#card` shown with its title), at z12 over downtown.
//   4. return visit: the same page reloaded, now controlled by the service
//      worker, same throttling, to the same ready mark.
//
// It is a measurement, not a check: nothing here runs in CI. Run it against
// the dev server (npm run dev, PORT) for the main build and against the live
// site (RTD_SITE_URL) for what riders get:
//
//   node qa/slow-phone/measure.mjs --label local --url http://127.0.0.1:8788 --runs 7 --out qa/slow-phone/runs
//   RTD_SITE_URL=... node qa/slow-phone/measure.mjs --label live --url "$RTD_SITE_URL" --runs 7 --out qa/slow-phone/runs
//
// Each run is written as its own JSON file (`<label>-<n>.json`, a run link in
// REPORT.md); <label>-summary.json holds the median and range of each number.
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const URL_ = (arg('url') || process.env.URL || 'http://127.0.0.1:8788').replace(/\/$/, '');
const LABEL = arg('label', 'local');
const RUNS = Number(arg('runs', 7));
const OUT = path.resolve(arg('out', 'qa/slow-phone/runs'));
const CPU = Number(arg('cpu', 4));
// The slow-4G profile the site's other slow-phone sweeps use (qa/1067-slow-zoom/measure.mjs).
const SLOW4G = { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
// The floor's own link (DESIGN.md "Speed": 170 ms, 9 Mbps), as a control beside the slow-4G sweep.
const TYPICAL4G = { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 };
const NETWORK = arg('network', 'slow4g');
const NET = NETWORK === 'typical4g' ? TYPICAL4G : SLOW4G;
const DOWNTOWN = { lat: 39.747, lon: -104.993 };
mkdirSync(OUT, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const pct = (xs, q) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : null; };
const range = (xs) => { const s = xs.filter((x) => x != null); return s.length ? [Math.min(...s), Math.max(...s)] : null; };
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const short = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '');

const { defaultBrowserType, ...phone } = devices['iPhone 14'];
const browser = await chromium.launch({ args: chromiumArgs() });
const renderer = await browser.newContext({ viewport: { width: 390, height: 844 } }).then(async (c) => {
  const p = await c.newPage();
  const r = await p.evaluate(() => { try { const g = document.createElement('canvas').getContext('webgl2'); const x = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER); } catch (e) { return String(e); } });
  await c.close();
  return r;
});
console.log(`GL: ${renderer}`);

/** One run: a fresh context, then the four measurements in order on one page. */
async function run(n) {
  const context = await browser.newContext({ ...phone, colorScheme: 'light' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const q = (window.__q = { ready: null, long: [], loaf: [], raf: [] });
    performance.setResourceTimingBufferSize?.(2000);
    new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true });
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({ s: e.startTime, d: e.duration, scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, f: x.sourceFunctionName, i: x.invoker, d: x.duration })) }))).observe({ type: 'long-animation-frame', buffered: true });
    } catch { q.noLoaf = true; }
    const mark = () => { if (q.ready == null) q.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
    const tick = (t) => { q.raf.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => { if (!reqs.has(e.requestId)) reqs.set(e.requestId, { url: e.request.url, fromSW: false, fromDisk: false }); });
  cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) { r.fromSW = !!e.response.fromServiceWorker; r.fromDisk = !!e.response.fromDiskCache; r.status = e.response.status; } });

  /** What the page did up to its ready mark: the same fields for the first and the return visit. */
  const visit = async () => {
    await page.waitForFunction(() => window.__q?.ready != null, null, { timeout: 180000, polling: 50 });
    await wait(300); // let the observers deliver the entries of the last task
    const v = await page.evaluate(() => {
      const q = window.__q, ready = q.ready;
      const nav = performance.getEntriesByType('navigation')[0] || {};
      const fcp = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint')?.startTime ?? null;
      const res = performance.getEntriesByType('resource').filter((r) => r.responseEnd <= ready);
      const sum = (k) => res.reduce((a, r) => a + (r[k] || 0), 0);
      const long = q.long.filter((e) => e.s < ready);
      const loaf = q.loaf.filter((e) => e.s < ready);
      const byScript = {};
      for (const e of loaf) for (const s of e.scripts) if (s.d) {
        const inv = s.f || s.i || '';
        const k = `${s.u ? s.u.replace(/^https?:\/\/[^/]+/, '') : '(inline)'} ${/^https?:\/\//.test(inv) ? inv.replace(/^https?:\/\/[^/]+/, '') : inv}`.trim();
        byScript[k] = (byScript[k] || 0) + s.d;
      }
      const origin = location.origin;
      const firstParty = (e) => e.scripts.filter((s) => s.u && s.u.startsWith(origin) && !/\/vendor\//.test(s.u)).reduce((a, s) => a + s.d, 0);
      return {
        ready: Math.round(ready), fcp: fcp == null ? null : Math.round(fcp), ttfb: Math.round(nav.responseStart ?? 0),
        requests: res.length, kbTransfer: Math.round(sum('transferSize') / 102.4) / 10, kbEncoded: Math.round(sum('encodedBodySize') / 102.4) / 10,
        topFiles: res.slice().sort((a, b) => b.transferSize - a.transferSize).slice(0, 10).map((r) => `${Math.round(r.transferSize / 102.4) / 10} KB  ${r.name.replace(/^https?:\/\/[^/]+/, '')}`),
        fromSW: res.filter((r) => r.transferSize === 0 && r.encodedBodySize > 0).length,
        longTasks: { count: long.length, totalMs: Math.round(long.reduce((a, e) => a + e.d, 0)), maxMs: Math.round(Math.max(0, ...long.map((e) => e.d))), over50Ms: Math.round(long.reduce((a, e) => a + Math.max(0, e.d - 50), 0)) },
        loaf: { count: loaf.length, totalMs: Math.round(loaf.reduce((a, e) => a + e.d, 0)), firstPartyMs: Math.round(loaf.reduce((a, e) => a + firstParty(e), 0)) },
        scripts: Object.entries(byScript).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, ms]) => `${Math.round(ms)} ms  ${k}`),
        controlled: Boolean(navigator.serviceWorker?.controller), noLoaf: Boolean(q.noLoaf),
      };
    });
    v.fromSWRequests = [...reqs.values()].filter((r) => r.fromSW).length;
    return v;
  };

  // ---- 1. first visit, with a CPU profile from goto to ready
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 400 });
  await cdp.send('Profiler.start');
  await page.goto(`${URL_}/?qa=1`, { waitUntil: 'commit', timeout: 180000 });
  const first = await visit();
  {
    const { profile } = await cdp.send('Profiler.stop');
    const dt = {};
    profile.samples.forEach((id, i) => { dt[id] = (dt[id] || 0) + (profile.timeDeltas[i] || 0); });
    const by = {};
    for (const node of profile.nodes) { const ms = (dt[node.id] || 0) / 1000; if (!ms) continue; const f = node.callFrame; const u = short(f.url); const k = `${f.functionName || '(anon)'} ${u || '(browser)'}:${f.lineNumber + 1}`; by[k] = (by[k] || 0) + ms; }
    first.profileTop = Object.entries(by).filter(([k]) => !k.startsWith('(idle)')).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, ms]) => `${Math.round(ms)} ms  ${k}`);
    first.profileTotalMs = Math.round(Object.values(by).reduce((a, b) => a + b, 0));
    first.profileIdleMs = Math.round(by['(idle) (browser):0'] || 0);
  }

  // ---- 2. first pan and first pinch after ready (touch, CDP), frame gaps in each window
  const now = () => page.evaluate(() => performance.now());
  const windowOf = (t0, t1) => page.evaluate(({ t0, t1 }) => {
    const q = window.__q, f = q.raf.filter((t) => t >= t0 && t <= t1);
    const gaps = f.slice(1).map((t, i) => t - f[i]);
    const long = q.long.filter((e) => e.s < t1 && e.s + e.d > t0);
    const loaf = q.loaf.filter((e) => e.s < t1 && e.s + e.d > t0);
    const origin = location.origin;
    const ours = (e) => e.scripts.filter((s) => s.u && s.u.startsWith(origin) && !/\/vendor\//.test(s.u)).sort((a, b) => b.d - a.d);
    const name = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '');
    return {
      frames: f.length, gaps,
      longTasks: long.length, longestMs: Math.round(Math.max(0, ...long.map((e) => e.d))),
      culprits: [...new Set(loaf.flatMap((e) => e.scripts.length ? ours(e) : []).slice(0, 3).map((s) => `${name(s.u)} ${s.f || s.i || ''}`.trim()))].slice(0, 4),
    };
  }, { t0, t1 });
  const stats = (w) => ({ frames: w.frames, p50: r1(median(w.gaps)), p90: r1(pct(w.gaps, 0.9)), max: r1(Math.max(0, ...w.gaps)), over50: w.gaps.filter((g) => g > 50).length, longTasks: w.longTasks, longestMs: w.longestMs, culprits: w.culprits });
  const touch = async (points, ms = 16) => { for (const p of points) { await cdp.send('Input.dispatchTouchEvent', p); await wait(ms); } };
  const gesture = async (moves) => {
    const t0 = await now();
    await moves();
    await wait(500); // the glide a pan or pinch leaves
    return windowOf(t0, await now());
  };
  const pan = await gesture(async () => {
    await touch([{ type: 'touchStart', touchPoints: [{ x: 300, y: 420, id: 1 }] }]);
    for (let i = 1; i <= 20; i++) await touch([{ type: 'touchMove', touchPoints: [{ x: 300 - (340 * i) / 20, y: 420, id: 1 }] }]);
    await touch([{ type: 'touchEnd', touchPoints: [] }]);
  });
  const pinch = await gesture(async () => {
    const y = 420, open = (gap) => [{ x: 195 - gap / 2, y, id: 1 }, { x: 195 + gap / 2, y, id: 2 }];
    await touch([{ type: 'touchStart', touchPoints: open(40) }]);
    for (let i = 1; i <= 20; i++) await touch([{ type: 'touchMove', touchPoints: open(40 + (120 * i) / 20) }]);
    await touch([{ type: 'touchEnd', touchPoints: [] }]);
  });

  // ---- 3. tap a station: touch to the frame that paints the card, at z12 over downtown
  await page.evaluate(({ lat, lon }) => { window.sheetsMap.jumpTo({ center: [lon, lat], zoom: 12 }); }, DOWNTOWN);
  await page.waitForFunction(() => window.sheetsMap.loaded() && !window.sheetsMap.isMoving(), null, { timeout: 120000, polling: 100 });
  await wait(500);
  const target = await page.evaluate(() => {
    const m = window.sheetsMap;
    // Each drawing has its own station layer (station-<n>): ask the ones in this style.
    const layers = m.getStyle().layers.map((l) => l.id).filter((id) => /^station-\d/.test(id) && !id.startsWith('station-divider'));
    for (const f of m.queryRenderedFeatures({ layers })) {
      if (f.geometry.type !== 'Point') continue;
      const p = m.project(f.geometry.coordinates);
      if (p.x > 60 && p.x < 330 && p.y > 140 && p.y < 560) return { x: Math.round(p.x), y: Math.round(p.y), name: f.properties.name ?? null };
    }
    return null;
  });
  let tap = null;
  if (target) {
    await page.evaluate(() => {
      const card = document.querySelector('#card');
      window.__cardAt = null;
      const note = () => { if (!card.hidden && card.querySelector('#card-title')?.textContent && window.__cardAt == null) window.__cardAt = performance.now(); };
      new MutationObserver(note).observe(card, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      note();
    });
    const tTap = await now();
    await touch([{ type: 'touchStart', touchPoints: [{ x: target.x, y: target.y, id: 1 }] }, { type: 'touchEnd', touchPoints: [] }], 10);
    await page.waitForFunction(() => window.__cardAt != null, null, { timeout: 30000, polling: 20 });
    const r = await page.evaluate(() => ({ at: window.__cardAt, raf: window.__q.raf, title: document.querySelector('#card-title')?.textContent ?? null }));
    const painted = r.raf.find((t) => t >= r.at) ?? null;
    tap = { ms: painted == null ? null : Math.round(painted - tTap), station: target.name, card: r.title };
  } else tap = { ms: null, station: null, card: null, note: 'no station in the middle of the view' };

  // ---- 4. return visit: the same page again, through the service worker. The worker is
  // registered once the opening has drawn and saves the page's files when the map is idle
  // (public/js/sheets/main.js), so wait for that before reloading, or the "return" is just
  // a cache reload with no worker behind it.
  const settled = await page.waitForFunction(() => window.sheetsAll != null, null, { timeout: 120000, polling: 200 }).then(() => true, () => false);
  const swReady = await page.evaluate(() => Promise.race([navigator.serviceWorker?.ready.then(() => true) ?? false, new Promise((r) => setTimeout(() => r(false), 30000))])).catch(() => false);
  const saved = await page.evaluate(async () => {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      let hasRoot = false;
      for (const name of await caches.keys()) if (name.startsWith('sheets-p-')) hasRoot ||= (await (await caches.open(name)).keys()).some((k) => new URL(k.url).pathname === '/');
      if (hasRoot) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
    return false;
  }).catch(() => false);
  await page.reload({ waitUntil: 'commit', timeout: 180000 });
  const ret = await visit();

  await context.close();
  return { n, first, pan: stats(pan), pinch: stats(pinch), tap, return: ret, returnSetup: { settled, swReady, saved } };
}

const runs = [];
for (let i = 1; i <= RUNS; i++) {
  const r = await run(i);
  runs.push(r);
  writeFileSync(path.join(OUT, `${LABEL}-${i}.json`), JSON.stringify(r, null, 1));
  console.log(`${LABEL} ${i}/${RUNS}: first ready ${r.first.ready} ms, ${r.first.kbTransfer} KB; pan p50 ${r.pan.p50} p90 ${r.pan.p90}; pinch p50 ${r.pinch.p50} p90 ${r.pinch.p90}; tap ${r.tap.ms} ms; return ${r.return.ready} ms (sw ${JSON.stringify(r.returnSetup)})`);
}
await browser.close();

const pick = (f) => runs.map(f);
const summary = {
  label: LABEL, runs: RUNS, cpu: CPU, profile: { ...NET, name: NETWORK }, at: new Date().toISOString(),
  renderer,
  first: Object.fromEntries(['ready', 'fcp', 'ttfb', 'requests', 'kbTransfer', 'kbEncoded'].map((k) => [k, { median: median(pick((r) => r.first[k])), range: range(pick((r) => r.first[k])) }])),
  firstLongTaskMs: { median: median(pick((r) => r.first.longTasks.totalMs)), range: range(pick((r) => r.first.longTasks.totalMs)) },
  firstLoafMs: { median: median(pick((r) => r.first.loaf.totalMs)), range: range(pick((r) => r.first.loaf.totalMs)) },
  returnReady: { median: median(pick((r) => r.return.ready)), range: range(pick((r) => r.return.ready)) },
  returnKb: { median: median(pick((r) => r.return.kbTransfer)), range: range(pick((r) => r.return.kbTransfer)) },
  returnLongTaskMs: { median: median(pick((r) => r.return.longTasks.totalMs)), range: range(pick((r) => r.return.longTasks.totalMs)) },
  panP50: { median: median(pick((r) => r.pan.p50)), range: range(pick((r) => r.pan.p50)) },
  panP90: { median: median(pick((r) => r.pan.p90)), range: range(pick((r) => r.pan.p90)) },
  pinchP50: { median: median(pick((r) => r.pinch.p50)), range: range(pick((r) => r.pinch.p50)) },
  pinchP90: { median: median(pick((r) => r.pinch.p90)), range: range(pick((r) => r.pinch.p90)) },
  tapMs: { median: median(pick((r) => r.tap.ms)), range: range(pick((r) => r.tap.ms)) },
};
writeFileSync(path.join(OUT, `${LABEL}-summary.json`), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
