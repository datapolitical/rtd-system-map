// #1128 first-visit load inventory, reused for #1131's before/after: what a cold visit downloads and runs before the
// opening sheet is ready, with bytes by type, JS coverage (unused bytes), a CPU profile
// by script, and every request with its initiator.
//
//   node qa/1131-load-after-ready/measure.mjs [--url=http://127.0.0.1:8790/] [--reps=1]
//        [--themes=light,dark] [--profiles=typical,fast4g] [--coverage] [--shots=DIR]
//        [--out=qa/1128-first-load/raw.json]
//
// Phone profile: 390x844, Chromium, CPU 4x, CDP network throttling.
//   typical = DESIGN.md Speed floor: 9 Mbps down / 3 Mbps up / 170 ms RTT
//   fast4g  = strict 4G (#587/#589): 1.6 Mbps down / 750 Kbps up / 150 ms RTT
// "ready" is the page's own `sheetsready` (the rtd:load mark). Service workers are
// blocked: a real first visit registers one only after ready (main.js), so nothing
// before ready differs, and a blocked worker keeps the measurement deterministic.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromiumArgs } from '../perf/browser-args.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const URL_ = opt('url', 'http://127.0.0.1:8790/');
const REPS = Number(opt('reps', 1));
const THEMES = opt('themes', 'light,dark').split(',');
const PROFILES = opt('profiles', 'typical,fast4g').split(',');
const COVERAGE = flag('coverage');
const SHOTS = opt('shots', new URL('shots/', import.meta.url).pathname);
const OUT = opt('out', new URL('raw.json', import.meta.url).pathname);
mkdirSync(SHOTS, { recursive: true });

const NET = {
  typical: { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 },
  fast4g: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 },
};
const CAT = (url, type) => {
  let p = '';
  try { p = new URL(url).pathname; } catch { return 'other'; }
  if (type === 'Document') return 'document';
  if (/\/tiles\/[^/]+\.pmtiles$/.test(p) || /\/tiles\/archives\.json$/.test(p)) return 'tiles';
  if (/\/tiles\//.test(p)) return 'tiles';
  if (/glyphs/.test(p)) return 'glyphs';
  if (/\.(woff2?|ttf|otf)$/.test(p) || type === 'Font') return 'font';
  if (/\.css($|\?)/.test(p) || type === 'Stylesheet') return 'style';
  if (/\.m?js($|\?)/.test(p) || type === 'Script') return 'script';
  if (/\/data\//.test(p) || /\.(json|geojson)($|\?)/.test(p)) return 'data';
  if (/\.(png|jpe?g|svg|ico|webmanifest)($|\?)/.test(p) || type === 'Image') return 'image';
  return 'other';
};
const short = (u) => String(u ?? '').replace(/^https?:\/\/[^/]+/, '');

async function once(browser, profile, theme, rep) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: theme, serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const net = NET[profile];
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...net });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.addInitScript(() => {
    window.__m = { ready: null, lt: [], marks: {} };
    const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([Math.round(e.startTime), Math.round(e.duration)])))
      .observe({ type: 'longtask', buffered: true });
  });

  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!reqs.has(e.requestId)) reqs.set(e.requestId, {
      id: e.requestId, url: e.request.url, type: e.type, t0: e.timestamp,
      init: e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null),
      itype: e.initiator?.type, priority: e.priority ?? null, range: e.request.headers?.Range ?? null,
      resp: null, end: null, bytes: 0, status: null, proto: null, mime: null, fromCache: false, fromSW: false, fail: null,
    });
  });
  cdp.on('Network.requestWillBeSentExtraInfo', (e) => {
    const r = reqs.get(e.requestId);
    if (r && r.range == null) r.range = e.headers?.Range ?? e.headers?.range ?? null;
  });
  cdp.on('Network.responseReceived', (e) => {
    const r = reqs.get(e.requestId); if (!r) return;
    r.status = e.response.status; r.proto = e.response.protocol; r.mime = e.response.mimeType;
    r.tResp = e.timestamp; r.fromCache = !!e.response.fromDiskCache; r.fromSW = !!e.response.fromServiceWorker;
    r.enc = e.response.headers['content-encoding'] || e.response.headers['Content-Encoding'] || '';
    r.cache = e.response.headers['cache-control'] || e.response.headers['Cache-Control'] || '';
  });
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; } });
  cdp.on('Network.loadingFailed', (e) => { const r = reqs.get(e.requestId); if (r) { r.fail = e.errorText; r.end = e.timestamp; } });

  const scripts = new Map();
  if (COVERAGE) {
    await cdp.send('Debugger.enable');
    cdp.on('Debugger.scriptParsed', (e) => scripts.set(e.scriptId, { url: e.url, startLine: e.startLine, endLine: e.endLine }));
  }

  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  if (COVERAGE) await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  await cdp.send('Profiler.start');

  await page.goto(URL_, { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 120000, polling: 25 });

  const { profile: cpuProfile } = await cdp.send('Profiler.stop');
  let cov = null;
  const scriptLen = new Map();
  if (COVERAGE) {
    cov = (await cdp.send('Profiler.takePreciseCoverage')).result;
    for (const s of cov) {
      if (!scripts.has(s.scriptId)) continue;
      try { scriptLen.set(s.scriptId, (await cdp.send('Debugger.getScriptSource', { scriptId: s.scriptId })).scriptSource.length); } catch {}
    }
  }
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
    return {
      ready: window.__m.ready, ttfb: nav?.responseStart ?? null, fcp: fcp?.startTime ?? null,
      marks: performance.getEntriesByType('mark').map((x) => [x.name, Math.round(x.startTime)]),
      measures: performance.getEntriesByType('measure').map((x) => [x.name, Math.round(x.startTime), Math.round(x.duration)]),
      paint: performance.getEntriesByType('paint').map((x) => [x.name, Math.round(x.startTime)]),
      lt: window.__m.lt, timeOrigin: performance.timeOrigin,
      resources: performance.getEntriesByType('resource').map((e) => ({
        name: e.name.replace(/^https?:\/\/[^/]+/, ''), initiatorType: e.initiatorType,
        startTime: Math.round(e.startTime), duration: Math.round(e.duration),
        transferSize: e.transferSize, encodedBodySize: e.encodedBodySize, decodedBodySize: e.decodedBodySize,
      })),
      early: Object.keys(window.__pmtilesEarly ?? {}),
      warmed: [...(window.__pmtilesWarmed?.keys?.() ?? [])].map(String),
      shaderWarm: window.warmed ?? null,
      dom: { nodes: document.getElementsByTagName('*').length },
    };
  });
  const shot = `${SHOTS}/${profile}-${theme}-r${rep}.png`;
  await page.screenshot({ path: shot });
  await ctx.close();

  const all = [...reqs.values()];
  const base = Math.min(...all.map((r) => r.t0));
  const rel = (t) => (t == null ? null : Math.round((t - base) * 1000));
  const rows = all.map((r) => ({
    url: short(r.url), type: r.type, cat: CAT(r.url, r.type), init: short(r.init), itype: r.itype,
    priority: r.priority, range: r.range, s: rel(r.t0), resp: rel(r.tResp), e: rel(r.end),
    kb: Math.round(r.bytes / 102.4) / 10, bytes: r.bytes, status: r.status, proto: r.proto, enc: r.enc, fail: r.fail,
  }));
  const ready = Math.round(m.ready);
  const before = rows.filter((r) => r.e != null && r.e <= ready + 5);
  const bytesByType = {};
  for (const r of before) bytesByType[r.cat] = (bytesByType[r.cat] ?? 0) + r.bytes;
  const countByType = {};
  for (const r of before) countByType[r.cat] = (countByType[r.cat] ?? 0) + 1;

  // JS coverage, aggregated by script URL. Precise coverage ranges are function/block
  // ranges with a count; the union of ranges with count > 0 is the executed bytes.
  // The script's source length is read from the debugger (getScriptSource); unused =
  // length - covered. Transfer bytes come from resource timing's encodedBodySize.
  let coverage = null;
  let coverageDetail = null;
  if (cov) {
    const encoded = new Map(m.resources.map((r) => [r.name, r.encodedBodySize]));
    const byUrl = new Map();
    const detail = [];
    for (const s of cov) {
      const info = scripts.get(s.scriptId);
      const url = short(s.url || info?.url || '');
      const length = scriptLen.get(s.scriptId) ?? 0;
      // V8 ranges are nested and a child overrides its parent: assign the shortest
      // (innermost) range first so an uncalled function inside a called one stays unused.
      const ranges = [];
      for (const f of s.functions) for (const r of f.ranges) ranges.push(r);
      ranges.sort((a, b) => (a.endOffset - a.startOffset) - (b.endOffset - b.startOffset));
      const counts = new Int32Array(length).fill(-1);
      for (const r of ranges) {
        const count = r.count > 0 ? 1 : 0;
        for (let i = r.startOffset; i < Math.min(r.endOffset, length); i++) if (counts[i] === -1) counts[i] = count;
      }
      let used = 0;
      for (let i = 0; i < length; i++) if (counts[i] === 1) used++;
      const key = url || `(inline @${info?.startLine ?? '?'})`;
      detail.push({ url: key, startLine: info?.startLine ?? null, length, used });
      const cur = byUrl.get(key) ?? { url: key, sourceBytes: 0, usedBytes: 0, transferred: 0, scripts: 0 };
      cur.sourceBytes += length; cur.usedBytes += used; cur.transferred += encoded.get(url) ?? 0; cur.scripts += 1;
      byUrl.set(key, cur);
    }
    coverage = [...byUrl.values()].map((x) => ({ ...x, unusedBytes: x.sourceBytes - x.usedBytes, unusedPct: x.sourceBytes ? Math.round((100 * (x.sourceBytes - x.usedBytes)) / x.sourceBytes) : 0 }))
      .sort((a, b) => b.unusedBytes - a.unusedBytes);
    coverageDetail = detail.sort((a, b) => b.length - a.length);
  }

  // CPU self time by script URL and function (same accounting as qa/perf/first-visit-prof.mjs).
  const dt = {}; const ts = cpuProfile.timeDeltas;
  cpuProfile.samples.forEach((id, i) => { dt[id] = (dt[id] || 0) + (ts[i] || 0); });
  const byUrl = {}, byFn = {};
  for (const n of cpuProfile.nodes) {
    const ms = (dt[n.id] || 0) / 1000; if (!ms) continue;
    const f = n.callFrame; const u = short(f.url) || `(${f.functionName || 'native'})`;
    byUrl[u] = (byUrl[u] || 0) + ms;
    const k = `${f.functionName || '(anon)'} ${u}:${f.lineNumber + 1}`; byFn[k] = (byFn[k] || 0) + ms;
  }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ name: k, ms: Math.round(v) }));

  return {
    profile, theme, rep, ready, ttfb: Math.round(m.ttfb), fcp: Math.round(m.fcp),
    marks: m.marks, measures: m.measures, paint: m.paint, longTasks: m.lt,
    tbt: Math.round(m.lt.filter(([s]) => s >= (m.fcp ?? 0) && s <= ready).reduce((a, [, d]) => a + Math.max(0, d - 50), 0)),
    requests: rows.sort((a, b) => a.s - b.s), beforeReady: before.length,
    bytes: { total: before.reduce((a, r) => a + r.bytes, 0), byType: bytesByType, countByType },
    coverage, coverageDetail, cpu: { byUrl: top(byUrl, 20), byFn: top(byFn, 30) },
    earlyWarmedTiles: m.early.length, warmedRanges: m.warmed.length, shaderWarm: m.shaderWarm, shot,
  };
}

const browser = await chromium.launch({ args: chromiumArgs() });
const runs = [];
for (const profile of PROFILES) for (const theme of THEMES) for (let i = 0; i < REPS; i++) {
  const r = await once(browser, profile, theme, i + 1);
  runs.push(r);
  console.log(`${profile} ${theme} r${i + 1}: ready ${r.ready} ms, ${Math.round(r.bytes.total / 102.4) / 10} KB in ${r.beforeReady} req, TBT ${r.tbt} ms, TTFB ${r.ttfb}, FCP ${r.fcp}`);
}
await browser.close();
writeFileSync(OUT, JSON.stringify({ url: URL_, generated: new Date().toISOString(), runs }, null, 1));
console.log(`wrote ${OUT}`);
