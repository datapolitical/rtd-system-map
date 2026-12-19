// First-visit load of the local build, focused on the font and glyph downloads
// (issue #969). Phone profile: 390x844, Chromium, CPU 4x slowdown, "Fast 4G"
// throttling (1.6 Mbps down, 750 Kbps up, 150 ms RTT) - the same profile as
// qa/loadspeed-1214/measure.mjs, so the numbers compare with that report.
//
// Usage: node qa/969-font-glyph/measure.mjs [--runs=3] [--theme=light|dark]
//        [--out=qa/969-font-glyph/raw.json] [--shots=qa/969-font-glyph/shots/before]
//        [--throttle=off]
// Output: the JSON named by --out: per run, the marks, every request to
// map-ready (start/end, encoded bytes, priority), and the font/glyph subset.
// One screenshot of the opening sheet at ready per run, named by theme and run.

import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromiumArgs } from '../perf/browser-args.mjs';

const SITE = process.env.SITE_URL || 'http://127.0.0.1:8790/';
const args = process.argv.slice(2);
const opt = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;
const RUNS = Number(opt('runs', 3));
const THEME = opt('theme', 'light');
const OUT = opt('out', 'qa/969-font-glyph/raw.json');
const SHOTS = opt('shots', `qa/969-font-glyph/shots/${THEME}`);
const throttleOff = args.includes('--throttle=off');
mkdirSync(dirname(OUT), { recursive: true });
mkdirSync(SHOTS, { recursive: true });

// "Fast 4G" preset (DevTools/Lighthouse): 1.6 Mbps down, 750 Kbps up, 150 ms RTT.
const NET = { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };

const kind = (url) => {
  let p = '';
  try { p = new URL(url).pathname; } catch { return 'other'; }
  if (/glyphs/.test(p)) return 'glyph';
  if (/\.(woff2?|ttf|otf)$/.test(p)) return 'font';
  return 'other';
};
const round = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v));

const browser = await chromium.launch({ args: chromiumArgs(), headless: true });
const runs = [];
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: THEME, serviceWorkers: 'allow',
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  if (!throttleOff) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: NET.latency, downloadThroughput: NET.downloadThroughput, uploadThroughput: NET.uploadThroughput });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!reqs.has(e.requestId)) reqs.set(e.requestId, { url: e.request.url, type: e.type, start: e.timestamp, end: null, bytes: 0, status: null });
  });
  cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) r.status = e.response.status; });
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.end = e.timestamp; r.bytes = e.encodedDataLength; } });
  cdp.on('Network.loadingFailed', (e) => { const r = reqs.get(e.requestId); if (r) { r.end = e.timestamp; r.fail = e.errorText; } });
  await page.addInitScript(() => {
    window.__m = { ready: null };
    const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
  });
  await page.goto(SITE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__m?.ready != null, null, { timeout: 180000 });
  const seen = await page.evaluate(() => {
    const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v));
    const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
    return { marks, ready: r1(window.__m.ready), warmed: window.warmed ?? null, controlled: Boolean(navigator.serviceWorker?.controller) };
  });
  const shot = `${SHOTS}/ready-${THEME}-${i + 1}.png`;
  await page.screenshot({ path: shot });
  const navStart = [...reqs.values()].reduce((m, r) => Math.min(m, r.start), Infinity);
  const list = [...reqs.values()]
    .map((r) => ({ url: r.url, kind: kind(r.url), start: round((r.start - navStart) * 1000), end: round((r.end - navStart) * 1000), bytes: r.bytes, status: r.status, fail: r.fail ?? null }))
    .filter((r) => r.start <= seen.ready)
    .sort((a, b) => a.start - b.start);
  const fg = list.filter((r) => r.kind !== 'other');
  runs.push({
    at: new Date().toISOString(), theme: THEME, ...seen, shot,
    requests: list.length,
    totalKB: Math.round(list.reduce((s, r) => s + r.bytes, 0) / 1024),
    fontGlyphKB: Math.round(fg.reduce((s, r) => s + r.bytes, 0) / 1024),
    fontGlyphSpan: fg.length ? { first: Math.min(...fg.map((r) => r.start)), last: Math.max(...fg.map((r) => r.end)) } : null,
    fontGlyphs: fg, all: list,
  });
  console.log(`run ${i + 1} ${THEME}: ready ${seen.ready} ms, ${list.length} req, ${runs.at(-1).totalKB} KB total, ${runs.at(-1).fontGlyphKB} KB font+glyph ${JSON.stringify(runs.at(-1).fontGlyphSpan)}:`, fg.map((r) => `${decodeURIComponent(r.url.split('/').slice(-2).join('/'))} ${r.start}-${r.end} ${(r.bytes / 1024).toFixed(1)}KB`).join(', '));
  await ctx.close();
}
await browser.close();
writeFileSync(OUT, JSON.stringify({ site: SITE, theme: THEME, profile: throttleOff ? 'no throttle' : NET, runs }, null, 1));
console.log(`wrote ${OUT}`);
