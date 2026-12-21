// Load-speed measurement of the LIVE site (task 2026-12-14, qa/loadspeed-1214;
// copied unchanged for #1109 except that SITE is read from RTD_SITE_URL so no
// real address is committed; this copy lands its outputs in qa/1113-load/).
// Phone profile: 390x844, Chromium, CPU 4x slowdown, "Fast 4G" throttling
// (Lighthouse/DevTools preset: 1.6 Mbps down, 750 Kbps up, 150 ms RTT).
// Cases: first visit (empty cache, fresh context), return visit through the
// service worker (second page in the same context), second return visit
// (third page). Light and dark (colorScheme). 5 runs each = 30 measured loads.
//
// Per load it records, from the page's own Performance entries (the same marks
// js/loadlog.js uses): first byte (navigation responseStart), first paint
// (first-contentful-paint), the rtd: marks (main = module running, map-made,
// load = first sheet drawn i.e. sheetsready, idle), plus a wall-clock
// sheetsready stamp from an init script. Request waterfall comes from CDP
// Network events (start/response/finish, encoded bytes, fromDisk/fromSW),
// aligned to the first request, cut at map-ready.
//
// Usage: node qa/1113-load/measure-visit.mjs [--pilot] [--throttle=off] [--typical]
// Output: qa/1113-load/$OUT_NAME (default raw-typical.json / raw-fast4g.json), plus console medians.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromiumArgs } from '../perf/browser-args.mjs';

const SITE = process.env.RTD_SITE_URL;
if (!SITE) throw new Error('Set RTD_SITE_URL to the site to measure');
const OUT_DIR = new URL('.', import.meta.url).pathname;
const SHOTS = `${OUT_DIR}screenshots`;
mkdirSync(SHOTS, { recursive: true });

const args = process.argv.slice(2);
const pilot = args.includes('--pilot');
const throttleOff = args.some((a) => a === '--throttle=off');
const REPS = pilot ? 1 : 5;
const THEMES = pilot ? ['light'] : ['light', 'dark'];
const CASES = pilot ? ['first', 'return', 'second'] : ['first', 'return', 'second'];

// "Fast 4G" preset (DevTools/Lighthouse): 1.6 Mbps down, 750 Kbps up, 150 ms RTT.
// --typical is DESIGN.md's Speed-floor profile: 9 Mbps down, 3 Mbps up, 170 ms.
const FAST4G = { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
const TYPICAL4G = { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 };
const typical = args.includes('--typical');
const NET = typical ? TYPICAL4G : FAST4G;
const OUT_NAME = process.env.OUT_NAME ?? (typical ? 'raw-typical.json' : 'raw-fast4g.json');

const median = (a) => {
  const s = a.filter((x) => x != null).sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const spread = (a) => {
  const s = a.filter((x) => x != null).sort((x, y) => x - y);
  return s.length ? { min: s[0], max: s[s.length - 1], median: s[Math.floor(s.length / 2)] } : null;
};
const round = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v));

const CAT = (url, type) => {
  let p = '';
  try { p = new URL(url).pathname; } catch { return 'other'; }
  if (type === 'Document') return 'document';
  if (/\.m?js($|\?)/.test(p) || type === 'Script') return 'script';
  if (/\.css($|\?)/.test(p) || type === 'Stylesheet') return 'style';
  if (/\/tiles\//.test(p)) return 'tiles';
  if (/glyphs/.test(p)) return 'glyphs';
  if (/\.(woff2?|ttf|otf)$/.test(p) || type === 'Font') return 'font';
  if (/\/data\//.test(p)) return 'data';
  if (/\.(png|jpe?g|svg|ico|webmanifest)$/.test(p) || type === 'Image') return 'image';
  return 'other';
};

async function setupPage(ctx, netOn) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  if (netOn) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: NET.latency, downloadThroughput: NET.downloadThroughput, uploadThroughput: NET.uploadThroughput });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!reqs.has(e.requestId)) reqs.set(e.requestId, { id: e.requestId, url: e.request.url, type: e.type, t0: e.timestamp, resp: null, end: null, bytes: 0, status: null, proto: null, fromDisk: false, fromSW: false, fail: null });
  });
  cdp.on('Network.responseReceived', (e) => {
    const r = reqs.get(e.requestId);
    if (r) { r.resp = e.timestamp; r.status = e.response.status; r.proto = e.response.protocol; r.fromDisk = !!e.response.fromDiskCache; r.fromSW = !!e.response.fromServiceWorker; }
  });
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId);
    if (r) { r.end = e.timestamp; r.bytes = e.encodedDataLength; }
  });
  cdp.on('Network.loadingFailed', (e) => {
    const r = reqs.get(e.requestId);
    if (r) { r.fail = e.errorText; r.end = e.timestamp; }
  });
  await page.addInitScript(() => {
    window.__ls = { ready: null, all: null, lt: [] };
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__ls.lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch {}
    const mark = () => { if (window.__ls.ready == null) window.__ls.ready = performance.now(); };
    if (window.sheetsReady) mark();
    else addEventListener('sheetsready', mark, { once: true });
    addEventListener('sheetsidle', () => { window.__ls.all = performance.now(); }, { once: true });
  });
  return { page, reqs };
}

async function collect(page, reqs, label) {
  const t = await page.evaluate(() => {
    const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v));
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const paint = performance.getEntriesByType('paint');
    const fcp = paint.find((p) => p.name === 'first-contentful-paint');
    const fmp = paint.find((p) => p.name === 'first-meaningful-paint');
    const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
    const longTasks = (window.__ls?.lt && window.__ls.lt.length ? window.__ls.lt : performance.getEntriesByType('longtask')).map((e) => Array.isArray(e) ? { s: e[0], d: e[1] } : { s: Math.round(e.startTime), d: Math.round(e.duration) });
    return {
      nav: { workerStart: r1(nav.workerStart), fetchStart: r1(nav.fetchStart), requestStart: r1(nav.requestStart), responseStart: r1(nav.responseStart), responseEnd: r1(nav.responseEnd), domInteractive: r1(nav.domInteractive), domContentLoaded: r1(nav.domContentLoadedEventEnd), loadEventEnd: r1(nav.loadEventEnd), transferSize: nav.transferSize ?? null, encodedBodySize: nav.encodedBodySize ?? null, decodedBodySize: nav.decodedBodySize ?? null, type: nav.type ?? null },
      fcp: fcp ? Math.round(fcp.startTime) : null,
      fmp: fmp ? Math.round(fmp.startTime) : null,
      marks,
      longTasks,
      readyInit: window.__ls?.ready != null ? Math.round(window.__ls.ready) : null,
      idleInit: window.__ls?.all != null ? Math.round(window.__ls.all) : null,
      controlled: Boolean(navigator.serviceWorker?.controller),
      theme: document.documentElement.dataset.theme ?? null,
      screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
      warmed: window.warmed ?? null,
      href: location.href.replace(/^https?:\/\/[^/]+/, '<RTD_SITE_URL>'),
    };
  }).catch((e) => ({ error: String(e) }));
  const readyMs = t.marks?.load ?? t.readyInit ?? null;
  const all = [...reqs.values()];
  const base = all.length ? Math.min(...all.map((r) => r.t0)) : 0;
  const rel = (v) => (v == null ? null : Math.round((v - base) * 1000));
  const rows = all.map((r) => ({
    url: r.url.replace(/^https?:\/\/[^/]+/, ''),
    type: r.type, cat: CAT(r.url, r.type),
    s: rel(r.t0), resp: rel(r.resp), e: rel(r.end),
    dur: r.end != null ? Math.round((r.end - r.t0) * 1000) : null,
    kb: Math.round((r.bytes || 0) / 102.4) / 10,
    bytes: r.bytes || 0,
    status: r.status, proto: r.proto, fromDisk: r.fromDisk, fromSW: r.fromSW, fail: r.fail,
  }));
  const done = rows.filter((r) => r.e != null && readyMs != null && r.e <= readyMs + 5);
  const sum = (list) => ({
    n: list.length,
    kb: Math.round(list.reduce((a, r) => a + r.bytes, 0) / 1024),
  });
  const byCat = {};
  for (const r of done) {
    byCat[r.cat] ??= { n: 0, kb: 0, bytes: 0 };
    byCat[r.cat].n++; byCat[r.cat].bytes += r.bytes; byCat[r.cat].kb = Math.round(byCat[r.cat].bytes / 1024);
  }
  const tbt = (t.longTasks || []).filter((l) => l.s >= (t.fcp ?? 0) && readyMs != null && l.s <= readyMs).reduce((a, l) => a + Math.max(0, l.d - 50), 0);
  return {
    label, ...t,
    readyMs,
    requestsToReady: sum(done),
    requestsAll: sum(rows),
    byCat,
    tbtMs: Math.round(tbt),
    longTasksToReady: (t.longTasks || []).filter((l) => readyMs != null && l.s <= readyMs),
    waterfall: rows.slice().sort((a, b) => (a.s ?? 0) - (b.s ?? 0)),
    slowest: rows.slice().sort((a, b) => (b.dur || 0) - (a.dur || 0)).slice(0, 15),
  };
}

async function waitForSaved(page) {
  // Poll until the service worker's page cache holds the root document.
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const n = await page.evaluate(async () => {
      try {
        let count = 0, hasRoot = false;
        for (const name of await caches.keys()) {
          if (!name.startsWith('sheets-p-')) continue;
          const keys = await (await caches.open(name)).keys();
          count += keys.length;
          if (keys.some((k) => new URL(k.url).pathname === '/')) hasRoot = true;
        }
        return { count, hasRoot };
      } catch (e) { return { count: -1, hasRoot: false, err: String(e) }; }
    }).catch(() => ({ count: -1, hasRoot: false }));
    if (n.hasRoot) return n;
    await new Promise((r) => setTimeout(r, 500));
  }
  return { count: -1, hasRoot: false };
}

const glArgs = chromiumArgs();
console.log('GL args:', JSON.stringify(glArgs));
const browser = await chromium.launch({ args: glArgs });
const renderer = await browser.newContext({ viewport: { width: 390, height: 844 } }).then(async (c) => {
  const p = await c.newPage();
  const r = await p.evaluate(() => { try { const g = document.createElement('canvas').getContext('webgl2'); const x = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER); } catch (e) { return String(e); } });
  await c.close();
  return r;
});
console.log('WebGL renderer:', renderer);

const results = { url: '<RTD_SITE_URL>', profile: throttleOff ? '390x844, CPU 4x, no network throttle (pilot)' : typical ? '390x844, Chromium, CPU 4x, typical 4G (9 Mbps down / 3 Mbps up / 170 ms RTT)' : '390x844, Chromium, CPU 4x, Fast 4G (1.6 Mbps down / 750 Kbps up / 150 ms RTT)', renderer, glArgs, cases: {} };

for (const theme of THEMES) {
  for (const kase of CASES) {
    results.cases[`${theme}-${kase}`] = [];
  }
}
for (let rep = 1; rep <= REPS; rep++) {
  for (const theme of THEMES) {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
        colorScheme: theme,
      });
      const netOn = !throttleOff;
      // Case "first": fresh context, empty cache. Seeding visit doubles as the
      // measured first visit; return/second are pages 2 and 3 in same context.
      const seq = [];
      for (const label of ['first', 'return', 'second']) {
        const { page, reqs } = await setupPage(ctx, netOn);
        const wall0 = Date.now();
        await page.goto(SITE, { waitUntil: 'commit', timeout: 120000 });
        await page.waitForFunction(() => window.__ls && window.__ls.ready != null, null, { timeout: 120000, polling: 50 });
        const shot = `${SHOTS}/${theme}-${label}-rep${rep}.png`;
        await page.screenshot({ path: shot }).catch(() => {});
        const rec = await collect(page, reqs, `${theme}-${label}-rep${rep}`);
        rec.screenshot = shot;
        rec.wallMs = Date.now() - wall0;
        seq.push(rec);
        console.log(`${theme} ${label} rep${rep}: TTFB=${rec.nav?.responseStart} FCP=${rec.fcp} main=${rec.marks?.main} map-made=${rec.marks?.['map-made']} load=${rec.marks?.load} idle=${rec.marks?.idle} ready=${rec.readyMs} KB=${rec.requestsToReady?.kb} n=${rec.requestsToReady?.n} ctrl=${rec.controlled}`);
        if (label === 'first') {
          // Wait for idle, then linger so the SW keep pass finishes before returning.
          await page.waitForFunction(() => window.__ls && window.__ls.all != null, null, { timeout: 120000, polling: 100 }).catch(() => {});
          await page.waitForTimeout(2000);
          rec.saved = await waitForSaved(page);
          console.log(`  saved after first: ${JSON.stringify(rec.saved)}`);
        } else if (label === 'return') {
          await page.waitForFunction(() => window.__ls && window.__ls.all != null, null, { timeout: 120000, polling: 100 }).catch(() => {});
          rec.saved = await waitForSaved(page);
        }
        await page.close();
        results.cases[`${theme}-${label}`].push(rec);
      }
      await ctx.close();
    }
    writeFileSync(`${OUT_DIR}${OUT_NAME}.partial`, JSON.stringify(results, null, 1));
  }
await browser.close();
writeFileSync(`${OUT_DIR}${OUT_NAME}`, JSON.stringify(results, null, 1));
// Medians summary
for (const [key, runs] of Object.entries(results.cases)) {
  const pick = (f) => runs.map(f);
  console.log(key, JSON.stringify({
    ttfb: spread(pick((r) => r.nav?.responseStart)),
    fcp: spread(pick((r) => r.fcp)),
    main: spread(pick((r) => r.marks?.main)),
    mapMade: spread(pick((r) => r.marks?.['map-made'])),
    sheet: spread(pick((r) => r.marks?.load)),
    ready: spread(pick((r) => r.readyMs)),
    idle: spread(pick((r) => r.marks?.idle)),
    kb: spread(pick((r) => r.requestsToReady?.kb)),
    n: spread(pick((r) => r.requestsToReady?.n)),
    tbt: spread(pick((r) => r.tbtMs)),
  }));
}
console.log('Wrote', `${OUT_DIR}${OUT_NAME}`);
