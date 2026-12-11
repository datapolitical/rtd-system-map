// First-visit load measurement (issue: first visit speed). Cold context, service worker blocked,
// phone-sized Chromium. Per profile and repetition it records: first byte, first paint, the
// moment the first sheet is drawn (the page's own `sheetsready`, the same "ready" as loadlog.js),
// bytes and requests up to that moment, the longest chain of requests that led to it, and main
// thread blocking time (long tasks over 50 ms, between first paint and ready).
//
//   node qa/perf/first-visit.mjs <url> [reps=3] [outfile]
//
// Profiles: open (no throttling), 4g (9 Mbit/s down, 60 ms added round trip), 4g+cpu4 (the same
// with the CPU slowed 4x, a mid-range phone). Prints a median table; the full waterfalls go to
// outfile (JSON). Browser: Playwright's Chromium, or CHROMIUM=/path. Not a check: a measurement.
import { chromium, devices } from 'playwright';
import { writeFileSync } from 'node:fs';

const url = process.argv[2];
const reps = Number(process.argv[3] || 3);
const out = process.argv[4];
if (!url) { console.error('usage: first-visit.mjs <url> [reps] [outfile]'); process.exit(2); }
const PROFILES = {
  open: { net: null, cpu: 1 },
  '4g': { net: { latency: 60, down: 9e6 / 8, up: 3e6 / 8 }, cpu: 1 },
  '4g+cpu4': { net: { latency: 60, down: 9e6 / 8, up: 3e6 / 8 }, cpu: 4 },
};
const only = process.env.PROFILES ? process.env.PROFILES.split(',') : Object.keys(PROFILES);
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

async function once(browser, p) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  if (p.net) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: p.net.latency, downloadThroughput: p.net.down, uploadThroughput: p.net.up });
  if (p.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    const init = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null);
    reqs.set(e.requestId, { url: e.request.url, t0: e.timestamp, init, itype: e.initiator?.type, bytes: 0, end: null, type: e.type });
  });
  cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) { r.status = e.response.status; r.proto = e.response.protocol; r.tResp = e.timestamp; r.enc = e.response.headers['content-encoding'] || ''; } });
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; } });
  await page.addInitScript(() => {
    window.__m = { ready: null, lt: [] };
    const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  });
  const wall0 = Date.now();
  await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 90000, polling: 50 });
  const m = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
    return { ttfb: n.responseStart, fcp: fcp?.startTime ?? null, ready: window.__m.ready, lt: window.__m.lt, t0: performance.timeOrigin };
  });
  const wall = Date.now() - wall0;
  // Requests that had finished by ready (timestamps are seconds on the monotonic clock; align to the first request).
  const all = [...reqs.values()];
  const base = Math.min(...all.map((r) => r.t0));
  const rel = (t) => (t == null ? null : Math.round((t - base) * 1000));
  const rows = all.map((r) => ({ url: r.url.replace(/^https?:\/\/[^/]+/, (h) => (h.includes('localhost') || h.includes('127.0.0.1') ? '' : h.replace(/^https?:\/\//, ''))), init: r.init && r.init.replace(/^https?:\/\/[^/]+/, ''), itype: r.itype, type: r.type, s: rel(r.t0), resp: rel(r.tResp), e: rel(r.end), kb: Math.round(r.bytes / 102.4) / 10, enc: r.enc, proto: r.proto, status: r.status }));
  const done = rows.filter((r) => r.e != null && r.e <= m.ready + 5);
  // Chain: follow `init` to the request that named it (parser-initiated ones start at the page).
  const byUrl = new Map(rows.map((r) => [r.url, r]));
  const depth = (r, seen = new Set()) => { if (!r.init || seen.has(r.url)) return 1; const par = byUrl.get(r.init); if (!par || par === r) return 1; seen.add(r.url); return 1 + depth(par, seen); };
  let longest = null;
  for (const r of done) { const d = depth(r); if (!longest || d > longest.d || (d === longest.d && r.e > longest.r.e)) longest = { d, r }; }
  const chain = []; { let r = longest?.r; const seen = new Set(); while (r && !seen.has(r.url)) { chain.unshift(`${r.url} ${r.s}-${r.e}ms`); seen.add(r.url); r = r.init && byUrl.get(r.init); } }
  const tbt = m.lt.filter(([s]) => s >= (m.fcp ?? 0) && s <= m.ready).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
  const renderer = await page.evaluate(() => { try { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); } catch (e) { return String(e); } });
  await ctx.close();
  return { renderer, ttfb: Math.round(m.ttfb), fcp: m.fcp == null ? null : Math.round(m.fcp), ready: Math.round(m.ready), wall, kb: Math.round(done.reduce((a, r) => a + r.kb, 0)), n: done.length, chainDepth: longest?.d ?? 0, chain, tbt: Math.round(tbt), longTasks: m.lt.length, waterfall: done.sort((a, b) => a.s - b.s) };
}

// CHROME_ARGS='--use-angle=metal --enable-gpu' (space separated) picks the GL backend: headless Chromium
// otherwise falls back to SwiftShader (software GL), which adds about a second that a phone's GPU does not.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: process.env.CHROME_ARGS ? process.env.CHROME_ARGS.split(' ') : [] });
const result = {};
for (const name of only) {
  result[name] = [];
  for (let i = 0; i < reps; i++) result[name].push(await once(browser, PROFILES[name]));
}
await browser.close();
const keys = ['ttfb', 'fcp', 'ready', 'kb', 'n', 'chainDepth', 'tbt'];
console.log(`first visit: ${url} (median of ${reps}; ms, KB, count) GL: ${result[only[0]][0].renderer}`);
console.log(['profile', ...keys].join('\t'));
for (const name of only) console.log([name, ...keys.map((k) => median(result[name].map((r) => r[k])))].join('\t'));
for (const name of only) console.log(`${name} ready each run: ${result[name].map((r) => r.ready).join(', ')}`);
if (out) writeFileSync(out, JSON.stringify(result, null, 1));
