// Issue #967: first-visit load, the MapLibre gate and what starts after it.
//
// Derived from qa/589-measure/measure.mjs (the #589 contention harness) so the
// numbers stay comparable with qa/loadspeed-1214 and qa/live-load-1218.
//
// Cold first visit in a fresh Chromium context (empty HTTP cache; service worker
// allowed so the page registers it exactly as a real first visit does, but the
// measured visit is the one before it controls anything). 390x844, deviceScaleFactor 2,
// mobile+touch, CPU throttled 4x, CDP network emulation. Two network profiles:
//   fast4g  DevTools/Lighthouse preset: 1.6 Mbps down, 750 Kbps up, 150 ms RTT
//           (the qa/loadspeed-1214 profile; the baseline this job re-measures locally)
//   typical DESIGN.md Quality floor: 9 Mbps down, 170 ms RTT (network only; CPU stays 4x)
//
// For each run it records, aligned to the navigation start:
//   - page marks rtd:main / rtd:map-made / rtd:load / rtd:idle, FCP, TTFB (responseStart)
//   - the full CDP Network waterfall cut at rtd:load (start/response/failed/finish, bytes)
//   - Resource Timing for the same window (decoded size, delivery type, initiator)
//   - Long Tasks + LoAF between FCP and rtd:load (TBT window = sum(max(0,d-50)))
//   - request groups: module-graph (modulepreload + js), early tiles (tiles/*),
//     glyphs, font, document, data (meta/sheets/programs), other
//   - per-request contention facts: each early request's start/end vs the module
//     graph's last finish and vs rtd:main / rtd:map-made / rtd:load
//   - a 390x844 screenshot at rtd:load (evidence the marks mean a drawn sheet)
//   - window.warmed (shader-warm worker) when present
//   - with --return, one reload in the same context after the worker is active,
//     recording the return visit's marks too
//
// Usage: node qa/967-load/measure.mjs [--url http://127.0.0.1:8788]
//        [--reps 5] [--themes light,dark] [--profiles fast4g,typical]
//        [--out qa/967-load/raw.json] [--shots qa/967-load/shots]
//        [--cpu 4] [--no-shots] [--return]
// Serve public/ with qa/perf/serve-range.mjs (byte ranges for the PMTiles archives).
// Browser flags come from qa/perf/browser-args.mjs (real Mac GPU by default).
// Measurement only: no production code is changed, nothing is blocked or delayed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const has = (name) => process.argv.includes(`--${name}`);
const REPS = Number(arg('reps', 5));
const THEMES = arg('themes', 'light,dark').split(',');
const PROFILES = arg('profiles', 'fast4g,typical').split(',');
const CPU = Number(arg('cpu', 4));
const BASE = arg('url', `http://127.0.0.1:${process.env.PORT || 8790}`).replace(/\/$/, '');
const OUT = path.resolve(arg('out', path.join(HERE, 'raw.json')));
const SHOTS = has('no-shots') ? null : path.resolve(arg('shots', path.join(HERE, 'shots')));
const RETURN = has('return');
const NET = {
  fast4g: { latency: 150, downloadThroughput: (1.6e6) / 8, uploadThroughput: (750e3) / 8 },
  typical: { latency: 170, downloadThroughput: (9e6) / 8, uploadThroughput: (3e6) / 8 },
};
const median = (xs) => {
  const s = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};
const groupOf = (urlPath, cdpType, initiatorType) => {
  const p = urlPath.split('?')[0];
  if (p === '/' || p === '/index.html') return 'document';
  if (p.includes('/tiles/') || p.endsWith('.pmtiles')) return 'tiles';
  if (p.includes('/glyphs/')) return 'glyphs';
  if (p.endsWith('.woff2')) return 'font';
  if (p === '/data/meta.json' || p === '/data/sheets.json' || p === '/data/programs.json') return 'data';
  if (p.endsWith('.mjs') || p.endsWith('.js') || initiatorType === 'script' || cdpType === 'Script') return 'modules';
  if (p.endsWith('.css')) return 'style';
  return 'other';
};

const OBSERVER = () => {
  window.__m589 = { ready: null, idle: null, lt: [], loaf: [] };
  addEventListener('sheetsready', () => { window.__m589.ready = performance.now(); }, { once: true });
  addEventListener('sheetsidle', () => { window.__m589.idle = performance.now(); }, { once: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m589.lt.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m589.loaf.push({
      s: Math.round(e.startTime), d: Math.round(e.duration),
      scripts: (e.scripts || []).map((x) => ({ u: (x.sourceURL || '').replace(/^https?:\/\/[^/]+/, ''), d: Math.round(x.duration), f: x.sourceFunctionName || '', i: x.invoker || '' })),
    }))).observe({ type: 'long-animation-frame', buffered: true });
  } catch { window.__m589.noLoaf = true; }
};

async function once(browser, { theme, profileName, rep }) {
  const net = NET[profileName];
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    browserName: 'chromium', colorScheme: theme === 'dark' ? 'dark' : 'light',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: net.latency, downloadThroughput: net.downloadThroughput, uploadThroughput: net.uploadThroughput });
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.addInitScript(OBSERVER);
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    const initUrl = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null);
    reqs.set(e.requestId, {
      requestId: e.requestId, url: e.request.url, method: e.request.method,
      range: e.request.headers?.Range || e.request.headers?.range || null,
      t0: e.timestamp, init: initUrl, itype: e.initiator?.type, type: e.type, bytes: 0, end: null, failed: null,
    });
  });
  cdp.on('Network.responseReceived', (e) => {
    const r = reqs.get(e.requestId); if (!r) return;
    r.status = e.response.status; r.proto = e.response.protocol; r.tResp = e.timestamp;
    r.enc = e.response.headers['content-encoding'] || '';
    r.fromSW = Boolean(e.response.fromServiceWorker);
    r.mime = e.response.mimeType || '';
  });
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; } });
  cdp.on('Network.loadingFailed', (e) => { const r = reqs.get(e.requestId); if (r) { r.failed = e.errorText; r.end = e.timestamp; r.canceled = e.canceled; } });

  await page.goto(BASE + '/', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__m589 && window.__m589.ready != null, null, { timeout: 120000, polling: 25 });
  // Let idle land (bounded) so rtd:idle and the warm worker are observable; the
  // contention window itself is cut at rtd:load.
  await page.waitForFunction(() => window.__m589.idle != null, null, { timeout: 20000, polling: 50 }).catch(() => {});
  await page.waitForTimeout(150);

  const shot = SHOTS ? path.join(SHOTS, `${profileName}-${theme}-rep${rep}.png`) : null;
  if (shot) await page.screenshot({ path: shot }).catch((e) => errors.push(`screenshot: ${e.message}`));

  const data = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
    const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
    const resources = performance.getEntriesByType('resource').map((e) => ({
      n: e.name.replace(location.origin, ''), s: Math.round(e.startTime), resp: Math.round(e.responseStart),
      e: Math.round(e.responseEnd), w: Math.round(e.workerStart), dur: Math.round(e.duration),
      enc: Math.round(e.encodedBodySize || 0), dec: Math.round(e.decodedBodySize || 0), tr: Math.round(e.transferSize || 0),
      del: e.deliveryType || (e.transferSize === 0 && (e.workerStart > 0 || e.encodedBodySize > 0 || e.decodedBodySize > 0) ? 'cache?' : ''), it: e.initiatorType || '',
    }));
    return {
      timeOrigin: performance.timeOrigin,
      nav: nav ? {
        responseStart: Math.round(nav.responseStart), responseEnd: Math.round(nav.responseEnd),
        domInteractive: Math.round(nav.domInteractive), domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
        load: Math.round(nav.loadEventEnd), workerStart: Math.round(nav.workerStart || 0),
        fetchStart: Math.round(nav.fetchStart), requestStart: Math.round(nav.requestStart),
      } : null,
      fcp: fcp ? Math.round(fcp.startTime) : null,
      marks, warmed: window.warmed ?? null,
      controlled: Boolean(navigator.serviceWorker?.controller),
      viewport: [innerWidth, innerHeight],
      resources,
      obs: { lt: window.__m589?.lt ?? [], loaf: window.__m589?.loaf ?? [], noLoaf: window.__m589?.noLoaf ?? false },
      ua: navigator.userAgent,
      gl: (() => { try { const g = document.createElement('canvas').getContext('webgl2'); const ext = g.getExtension('WEBGL_debug_renderer_info'); return ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'; } catch (e) { return String(e); } })(),
    };
  }).catch((e) => { errors.push(`evaluate: ${e.message}`); return null; });

  // Return visit (#967): the same context, so the service worker saves the
  // first visit's files; reload once the worker is active and record the same
  // marks. The context is the cache, so this is a warm visit.
  let ret = null;
  if (RETURN) {
    await page.evaluate(() => Promise.race([navigator.serviceWorker?.ready, new Promise((r) => setTimeout(r, 8000))])).catch(() => {});
    await page.waitForTimeout(500);
    await page.reload({ waitUntil: 'commit', timeout: 120000 });
    await page.waitForFunction(() => window.__m589 && window.__m589.ready != null, null, { timeout: 120000, polling: 25 });
    await page.waitForFunction(() => window.__m589.idle != null, null, { timeout: 20000, polling: 50 }).catch(() => {});
    ret = await page.evaluate(() => ({
      marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])),
      controlled: Boolean(navigator.serviceWorker?.controller),
    }));
  }


  const all = [...reqs.values()];
  const base = all.length ? Math.min(...all.map((r) => r.t0)) : 0;
  const rel = (t) => (t == null ? null : Math.round((t - base) * 1000));
  const readyMs = data?.marks?.load ?? null;
  const rows = all.map((r) => {
    let p = r.url;
    try { p = new URL(r.url).pathname; } catch {}
    return {
      url: p, group: groupOf(p, r.type, r.itype), type: r.type, itype: r.itype,
      init: r.init ? (() => { try { return new URL(r.init).pathname; } catch { return r.init; } })() : null,
      s: rel(r.t0), resp: rel(r.tResp), e: rel(r.end), kb: Math.round((r.bytes || 0) / 1024 * 10) / 10,
      bytes: r.bytes || 0, status: r.status ?? null, enc: r.enc || '', proto: r.proto || '',
      range: r.range, fromSW: Boolean(r.fromSW), failed: r.failed || null, canceled: Boolean(r.canceled),
    };
  });
  const done = rows.filter((r) => r.e != null && readyMs != null && r.e <= readyMs + 5);
  const byGroup = {};
  for (const g of ['document', 'modules', 'style', 'data', 'tiles', 'glyphs', 'font', 'other']) {
    const rs = done.filter((r) => r.group === g);
    byGroup[g] = {
      n: rs.length, kb: Math.round(rs.reduce((a, r) => a + r.bytes, 0) / 102.4) / 10,
      firstStart: rs.length ? Math.min(...rs.map((r) => r.s)) : null,
      lastEnd: rs.length ? Math.max(...rs.map((r) => r.e)) : null,
      maxDur: rs.length ? Math.max(...rs.map((r) => r.e - r.s)) : null,
    };
  }
  const modLastEnd = byGroup.modules.lastEnd;
  const early = done.filter((r) => ['tiles', 'glyphs', 'font'].includes(r.group));
  const lt = data?.obs?.lt ?? [];
  const fcp = data?.fcp ?? 0;
  const tbtWin = lt.filter((t) => t.s >= fcp && (readyMs == null || t.s <= readyMs)).reduce((a, t) => a + Math.max(0, t.d - 50), 0);
  const loafTop = {};
  for (const f of (data?.obs?.loaf ?? []).filter((x) => x.s >= fcp && (readyMs == null || x.s <= readyMs))) {
    for (const s of f.scripts) {
      const k = `${s.f} ${s.u}`;
      loafTop[k] = loafTop[k] || { ms: 0, invokers: {} };
      loafTop[k].ms += s.d; if (s.i) loafTop[k].invokers[s.i] = (loafTop[k].invokers[s.i] || 0) + s.d;
    }
  }
  const run = {
    theme, profile: profileName, rep, cpu: CPU, net,
    marks: data?.marks ?? {}, fcp, nav: data?.nav ?? null, timeOrigin: data?.timeOrigin ?? null,
    gl: data?.gl ?? null, warmed: data?.warmed ?? null, controlled: data?.controlled ?? null,
    viewport: data?.viewport ?? null, ua: data?.ua ?? null, errors,
    windowMs: readyMs != null && data.marks['map-made'] != null ? readyMs - data.marks['map-made'] : null,
    totalLoadMs: readyMs, idleMs: data?.marks?.idle ?? null,
    mainMs: data?.marks?.main ?? null, mapMadeMs: data?.marks?.['map-made'] ?? null,
    moduleEvalMs: data?.marks?.main ?? null,
    dataCameraMapMs: data?.marks?.main != null && data?.marks?.['map-made'] != null ? data.marks['map-made'] - data.marks.main : null,
    firstSheetDrawMs: readyMs != null && data?.marks?.['map-made'] != null ? readyMs - data.marks['map-made'] : null,
    tbtWindow: Math.round(tbtWin), longCount: lt.filter((t) => t.s >= fcp && (readyMs == null || t.s <= readyMs)).length,
    longTasks: lt.filter((t) => t.s >= fcp && (readyMs == null || t.s <= readyMs)).slice(0, 40),
    loafTop: Object.entries(loafTop).sort((a, b) => b[1].ms - a[1].ms).slice(0, 12).map(([script, x]) => ({ script, ms: Math.round(x.ms), invokers: Object.entries(x.invokers).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${Math.round(v)}ms`) })),
    noLoaf: data?.obs?.noLoaf ?? false,
    byGroup, totalKb: Math.round(done.reduce((a, r) => a + r.bytes, 0) / 102.4) / 10, totalN: done.length,
    moduleGraphLastEnd: modLastEnd,
    earlyStillRunningAtMain: early.filter((r) => data?.marks?.main != null && r.e > data.marks.main).length,
    earlyStillRunningAtMapMade: early.filter((r) => data?.marks?.['map-made'] != null && r.e > data.marks['map-made']).length,
    earlyAllDoneBeforeLoad: early.every((r) => readyMs == null || r.e <= readyMs + 5),
    waterfall: done.sort((a, b) => a.s - b.s),
    allRequests: rows.sort((a, b) => a.s - b.s),
    resources: data?.resources ?? [],
    shot: shot ? path.relative(ROOT, shot) : null,
    ret,
  };
  await ctx.close();
  return run;
}

// Serve public/ ourselves so the measurement does not depend on wrangler's
// range handling (wrangler answers PMTiles range requests with 200 whole-file;
// Cloudflare Pages in production answers 206). serve-range.mjs is the repo's
// range-capable static server; we start it on PORT (8790) unless --url points
// elsewhere, and stop only the exact child we spawned.
let server = null;
const urlArgGiven = process.argv.includes('--url');
if (!urlArgGiven) {
  server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(process.env.PORT || 8790)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let up = false;
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/'); if (r.ok) { up = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!up) { console.error(`range server did not come up on ${BASE}`); if (server) server.kill(); process.exit(1); }
}
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ args: chromiumArgs() });
const results = {
  when: new Date().toISOString(), base: BASE, commit: null, cpu: CPU,
  viewport: [390, 844], profiles: PROFILES, themes: THEMES, reps: REPS,
  renderer: null, runs: [],
};
try {
  const { execFileSync } = await import('node:child_process');
  results.commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim();
} catch {}
for (const profileName of PROFILES) {
  for (const theme of THEMES) {
    for (let rep = 1; rep <= REPS; rep++) {
      const run = await once(browser, { theme, profileName, rep });
      results.runs.push(run);
      if (!results.renderer) results.renderer = run.gl;
      console.log(JSON.stringify({
        profile: profileName, theme, rep, load: run.totalLoadMs, main: run.mainMs,
        mapMade: run.mapMadeMs, window: run.windowMs, tbt: run.tbtWindow,
        tilesKb: run.byGroup.tiles.kb, glyphKb: run.byGroup.glyphs.kb, fontKb: run.byGroup.font.kb,
        modKb: run.byGroup.modules.kb, totalKb: run.totalKb, n: run.totalN,
        earlyAtMain: run.earlyStillRunningAtMain, errs: run.errors,
      }));
    }
  }
}
await browser.close();
if (server) { server.kill(); server = null; }

const med = (runs, f) => median(runs.map(f));
results.medians = {};
for (const profileName of PROFILES) {
  for (const theme of THEMES) {
    const rs = results.runs.filter((r) => r.profile === profileName && r.theme === theme);
    results.medians[`${profileName}-${theme}`] = {
      n: rs.length,
      fcp: med(rs, (r) => r.fcp), ttfb: med(rs, (r) => r.nav?.responseStart),
      main: med(rs, (r) => r.mainMs), mapMade: med(rs, (r) => r.mapMadeMs),
      load: med(rs, (r) => r.totalLoadMs), idle: med(rs, (r) => r.idleMs),
      window: med(rs, (r) => r.windowMs), tbt: med(rs, (r) => r.tbtWindow),
      totalKb: med(rs, (r) => r.totalKb), totalN: med(rs, (r) => r.totalN),
      modulesKb: med(rs, (r) => r.byGroup.modules.kb), modulesLastEnd: med(rs, (r) => r.byGroup.modules.lastEnd),
      tilesKb: med(rs, (r) => r.byGroup.tiles.kb), tilesLastEnd: med(rs, (r) => r.byGroup.tiles.lastEnd),
      glyphsKb: med(rs, (r) => r.byGroup.glyphs.kb), glyphsLastEnd: med(rs, (r) => r.byGroup.glyphs.lastEnd),
      fontKb: med(rs, (r) => r.byGroup.font.kb), fontLastEnd: med(rs, (r) => r.byGroup.font.lastEnd),
      dataKb: med(rs, (r) => r.byGroup.data.kb),
      earlyAtMain: med(rs, (r) => r.earlyStillRunningAtMain),
      earlyAtMapMade: med(rs, (r) => r.earlyStillRunningAtMapMade),
      loadSpread: rs.map((r) => r.totalLoadMs),
      mainSpread: rs.map((r) => r.mainMs),
      ...(RETURN ? { retMain: med(rs, (r) => r.ret?.marks?.main), retMapMade: med(rs, (r) => r.ret?.marks?.['map-made']), retLoad: med(rs, (r) => r.ret?.marks?.load), retControlled: rs.map((r) => r.ret?.controlled) } : {}),
    };
  }
}
fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log('MEDIANS ' + JSON.stringify(results.medians, null, 1));
console.log(`wrote ${OUT} (${results.runs.length} runs, renderer ${results.renderer})`);
