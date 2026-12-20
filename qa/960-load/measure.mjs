// Issue #960: live site load speed, first visit and return visit, on a throttled phone.
//
// Measures the LIVE site (--url, else RTD_SITE_URL, else the repository's documented
// live site) in Chromium at 390x844, mobile + touch, CPU slowed 4x, network emulated as
// DevTools "Fast 4G" (1.6 Mbps down, 750 Kbps up, 150 ms RTT). Each pair is one fresh
// browser context: a cold first visit (empty HTTP cache, no service worker yet; the visit
// registers it as a real one does) followed, in the same context, by a return visit with
// the service worker and its caches warm. 5 pairs per theme.
//
// Per visit it records, from navigation start:
//   - TTFB (responseStart) and FCP (the poster's first paint; the poster is the HTML's
//     own SVG, so FCP is its paint)
//   - the page's own marks rtd:main, rtd:map-made, rtd:load (the opening sheet drawn),
//     rtd:idle (every drawing installed)
//   - "first tap answers": once the opening sheet is drawn, a real touch tap at the map
//     centre every 700 ms until the bottom sheet (#card) appears; the page records the
//     exact first-visible time in a rAF loop. Reported as the tap's answer time and the
//     tap-to-answer latency.
//   - every Resource Timing entry (nav-relative start/response/end, transfer and body
//     bytes, delivery type, workerStart), so bytes, requests, the 10 largest transfers
//     and the requests in flight at first paint are facts, not estimates
//   - long tasks (TBT between FCP and rtd:load) and page/console errors
//   - on the return visit, the service worker's own timing of the navigation
//
// No production code changes; no throttling beyond the profile above. A measurement,
// not a check. Usage:
//   node qa/960-load/measure.mjs [--url URL] [--pairs 5] [--themes light,dark]
//        [--out qa/960-load/raw.json] [--shots qa/.scratch/960-load/shots]
//        [--evidence]   (one extra screenshot pass per theme: poster, drawn, idle)
// The site address is never written to the output: only paths are recorded.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromiumArgs } from '../perf/browser-args.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const has = (name) => process.argv.includes(`--${name}`);
const START = (arg('url') || process.env.RTD_SITE_URL || 'https://rtd-system-map.pages.dev').replace(/\/$/, '');
const PAIRS = Number(arg('pairs', 5));
const THEMES = arg('themes', 'light,dark').split(',');
const OUT = path.resolve(arg('out', path.join(HERE, 'raw.json')));
const SHOTS = path.resolve(arg('shots', path.join(ROOT, 'qa/.scratch/960-load/shots')));
const EVIDENCE = has('evidence');
const CPU = 4;
const NET = { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
fs.mkdirSync(SHOTS, { recursive: true });

const median = (xs) => {
  const s = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};
const spread = (xs) => {
  const s = xs.filter((x) => x != null && Number.isFinite(x));
  return s.length ? [Math.min(...s), Math.max(...s)] : null;
};
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

// The documented live address answers with a 301 to the rider-facing domain. A real
// visitor goes to the rider-facing domain directly, so resolve the redirect once, at
// run time (the address stays out of every file), and measure that.
async function resolveSite(start) {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: 'manual' });
    if (res.status < 300 || res.status >= 400) return { url, hops: hop };
    const next = res.headers.get('location');
    if (!next) return { url, hops: hop };
    url = new URL(next, url).href;
  }
  return { url, hops: 4 };
}

const OBSERVER = () => {
  window.__m960 = { ready: null, idle: null, cardAt: null, taps: [], lt: [], loaf: [], paint: [] };
  const now = () => performance.now();
  addEventListener('sheetsready', () => { if (window.__m960.ready == null) window.__m960.ready = now(); }, { once: true });
  addEventListener('sheetsidle', () => { if (window.__m960.idle == null) window.__m960.idle = now(); }, { once: true });
  addEventListener('pointerdown', () => window.__m960.taps.push(now()), true);
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m960.lt.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m960.loaf.push({ s: e.startTime, d: e.duration }))).observe({ type: 'long-animation-frame', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m960.paint.push({ n: e.name, t: e.startTime }))).observe({ type: 'paint', buffered: true }); } catch {}
  // The card is the page's answer to a tap. Watch it from the first frame: the first
  // moment it is visible is the answer, recorded in the page so polling cannot blur it.
  const watch = () => {
    const c = document.querySelector('#card');
    if (c && !c.hidden && window.__m960.cardAt == null && c.getBoundingClientRect().height > 0) window.__m960.cardAt = now();
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
};

const GROUP = (p, it) => {
  const q = p.split('?')[0];
  if (q === '/' || q === '/index.html') return 'document';
  if (q.includes('/tiles/')) return 'tiles';
  if (q.includes('/glyphs/')) return 'glyphs';
  if (q.endsWith('.woff2')) return 'font';
  if (q.startsWith('/data/')) return 'data';
  if (q.endsWith('.mjs') || q.endsWith('.js') || it === 'script') return 'modules';
  if (q.endsWith('.css')) return 'style';
  if (q.includes('/cdn-cgi/')) return 'rum';
  return 'other';
};

async function readVisit(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paint = Object.fromEntries(performance.getEntriesByType('paint').map((e) => [e.name, Math.round(e.startTime * 10) / 10]));
    const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime * 10) / 10]));
    const resources = performance.getEntriesByType('resource').map((e) => ({
      n: e.name.replace(location.origin, ''),
      s: Math.round(e.startTime * 10) / 10,
      rs: Math.round(e.responseStart * 10) / 10,
      e: Math.round(e.responseEnd * 10) / 10,
      tr: Math.round(e.transferSize || 0),
      enc: Math.round(e.encodedBodySize || 0),
      dec: Math.round(e.decodedBodySize || 0),
      del: e.deliveryType || '',
      w: Math.round(e.workerStart || 0),
      it: e.initiatorType || '',
      proto: e.nextHopProtocol || '',
    }));
    const sw = (async () => {
      try {
        const hit = await (await caches.open('sheets-state')).match(location.origin + '/__sheets-timing');
        return hit ? await hit.json() : null;
      } catch { return null; }
    })();
    return sw.then((timing) => ({
      url: location.pathname + location.search,
      controlled: Boolean(navigator.serviceWorker?.controller),
      nav: nav ? {
        responseStart: Math.round(nav.responseStart * 10) / 10,
        requestStart: Math.round(nav.requestStart * 10) / 10,
        redirectStart: Math.round(nav.redirectStart * 10) / 10,
        redirectEnd: Math.round(nav.redirectEnd * 10) / 10,
        domInteractive: Math.round(nav.domInteractive * 10) / 10,
        loadEnd: Math.round(nav.loadEventEnd * 10) / 10,
        transferSize: Math.round(nav.transferSize || 0),
        encodedBodySize: Math.round(nav.encodedBodySize || 0),
        workerStart: Math.round(nav.workerStart || 0),
        type: nav.type,
      } : null,
      fcp: paint['first-contentful-paint'] ?? null,
      paints: paint,
      marks,
      resources,
      obs: window.__m960,
      swTiming: timing,
      gl: (() => { try { const g = document.createElement('canvas').getContext('webgl2'); const x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'; } catch (e) { return String(e); } })(),
      viewport: [innerWidth, innerHeight],
      ua: navigator.userAgent,
    }));
  });
}

async function visit(browser, ctx, { theme, pair, kind, label }) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.addInitScript(OBSERVER);

  await page.goto(SITE + '/', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__m960?.ready != null, null, { timeout: 120000, polling: 50 });
  const readyAt = await page.evaluate(() => window.__m960.ready);

  // The first tap that can answer is the first one after the opening sheet is drawn.
  // Tap the map centre; the page records the moment the card becomes visible. No page
  // evaluate between taps: with the main thread busy a probe would wait behind it, while
  // the tap itself queues and lands as soon as the page can take it (the page timestamps
  // the pointerdown it actually received).
  let tapAnswer = null;
  let firstTap = null;
  let tapCount = 0;
  let cardText = null;
  for (let i = 0; i < 9; i++) {
    await page.touchscreen.tap(195, 422).catch(() => {});
    tapCount++;
    await page.waitForTimeout(700);
    const at = await page.evaluate(() => window.__m960.cardAt).catch(() => null);
    if (at != null) { tapAnswer = at; break; }
  }
  if (tapAnswer != null) {
    firstTap = await page.evaluate(() => window.__m960.taps[0] ?? null).catch(() => null);
    cardText = await page.evaluate(() => { const c = document.querySelector('#card'); return c && !c.hidden ? c.innerText.slice(0, 120).replace(/\s+/g, ' ') : null; }).catch(() => null);
  }
  await page.waitForFunction(() => window.__m960?.idle != null, null, { timeout: 30000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(250);

  const shot = path.join(SHOTS, `${label}-${theme}-rep${pair}.png`);
  await page.screenshot({ path: shot }).catch((e) => errors.push(`screenshot: ${e.message}`));

  const data = await readVisit(page);
  // Saved copies for the return visit: the page saves after idle. Wait until the root
  // and the module graph are in the worker's cache (bounded).
  let saved = null;
  if (kind === 'first') {
    saved = await page.waitForFunction(async () => {
      try {
        const names = (await caches.keys()).filter((n) => n.startsWith('sheets-p-'));
        if (!names.length) return null;
        const c = await caches.open(names[0]);
        const keys = await c.keys();
        const paths = keys.map((r) => new URL(r.url).pathname);
        return paths.includes('/') && paths.filter((p) => p.endsWith('.js') || p.endsWith('.mjs')).length >= 8 ? { keys: keys.length, modules: paths.filter((p) => p.endsWith('.js') || p.endsWith('.mjs')).length } : null;
      } catch { return null; }
    }, null, { timeout: 15000, polling: 250 }).then((h) => h.jsonValue()).catch(() => null);
    await page.waitForTimeout(2500); // let the worker finish saving and its revalidation settle
  }
  await page.close();
  return { kind, theme, pair, label, readyAt: r1(readyAt), tapAnswer: r1(tapAnswer), firstTap: r1(firstTap), tapLatency: r1(tapAnswer != null && firstTap != null ? tapAnswer - firstTap : null), tapCount, cardText, saved, errors, ...data, shot: path.relative(ROOT, shot) };
}

// One extra pass per theme with screenshots during load: the poster at 600 ms, the
// drawn sheet at ready, the settled map at idle. Not part of the measured runs.
async function evidence(browser, theme) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const shots = {};
  await page.goto(SITE + '/', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForTimeout(600);
  shots.poster = path.join(SHOTS, `evidence-${theme}-poster.png`);
  await page.screenshot({ path: shots.poster });
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000, polling: 50 });
  shots.ready = path.join(SHOTS, `evidence-${theme}-ready.png`);
  await page.screenshot({ path: shots.ready });
  await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 30000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(250);
  shots.idle = path.join(SHOTS, `evidence-${theme}-idle.png`);
  await page.screenshot({ path: shots.idle });
  const marks = await page.evaluate(() => ({ fcp: performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint')?.startTime ?? null, marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name, Math.round(m.startTime)])) }));
  await ctx.close();
  return { theme, marks, shots: Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, path.relative(ROOT, v)])) };
}

const resolved = await resolveSite(START);
const SITE = resolved.url.replace(/\/$/, '');
const browser = await chromium.launch({ args: chromiumArgs() });
const runs = [];
const evidenceRuns = [];
for (const theme of THEMES) {
  for (let pair = 1; pair <= PAIRS; pair++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme });
    try {
      const first = await visit(browser, ctx, { theme, pair, kind: 'first', label: 'first' });
      const ret = await visit(browser, ctx, { theme, pair, kind: 'return', label: 'return' });
      runs.push(first, ret);
      console.log(JSON.stringify({ theme, pair, first: { fcp: first.fcp, ready: first.marks.load, idle: first.marks.idle, tap: first.tapAnswer, tapLat: first.tapLatency, req: first.resources.length + 1, kb: Math.round((first.resources.reduce((a, r) => a + r.tr, 0) + (first.nav?.transferSize || 0)) / 1024) }, ret: { fcp: ret.fcp, ready: ret.marks.load, idle: ret.marks.idle, tap: ret.tapAnswer, tapLat: ret.tapLatency, req: ret.resources.length + 1, kb: Math.round((ret.resources.reduce((a, r) => a + r.tr, 0) + (ret.nav?.transferSize || 0)) / 1024), ctrl: ret.controlled } }));
    } catch (e) {
      console.error(`pair ${theme} ${pair} failed: ${e.message}`);
      runs.push({ theme, pair, failed: e.message });
    } finally {
      await ctx.close().catch(() => {});
    }
  }
}
if (EVIDENCE) for (const theme of THEMES) evidenceRuns.push(await evidence(browser, theme));
await browser.close();

const meta = {
  issue: 960,
  at: new Date().toISOString(),
  site: 'live site, resolved from the documented address at run time (address not written)',
  redirectHops: resolved.hops,
  profile: { viewport: '390x844', deviceScaleFactor: 2, mobile: true, touch: true, cpu: CPU, network: 'Fast 4G: 1.6 Mbps down, 750 Kbps up, 150 ms RTT' },
  pairs: PAIRS,
  themes: THEMES,
  gl: runs.find((r) => r.gl)?.gl ?? null,
};
fs.writeFileSync(OUT, JSON.stringify({ meta, evidence: evidenceRuns, runs }, null, 1));
console.log(`wrote ${OUT} (${runs.length} visits)`);
