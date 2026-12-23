// Return-visit measurement (issue #1229).
//
// Measures the live site on a phone profile (Chromium): a cold first visit,
// a return visit 1 minute later, and a return visit 1 day later, with the
// browser profile (HTTP cache, service worker and Cache Storage) kept and the
// browser's real-time clock moved forward by an LD_PRELOAD shim (faketime.c).
// Records bytes/requests per resource type actually downloaded, served from
// cache, or revalidated (304), time to ready, and the cache headers the site
// sends. The site address is read from RTD_SITE_URL (or --url=...) and is
// never written to the output.
//
//   RTD_SITE_URL=https://... node qa/return-visit/measure.mjs \
//     [--reps=10] [--profiles=typical,slow4g] [--out=qa/return-visit/raw.json]
//
// Profiles (CDP network emulation, CPU 4x):
//   typical = 9 Mbps down / 3 Mbps up / 170 ms RTT (DESIGN.md Quality floor)
//   slow4g  = 1.6 Mbps down / 750 Kbps up / 150 ms RTT (DevTools Fast 4G)
// Phone: 390x844, DPR 2, mobile + touch, Chromium (Pixel 7 UA).
import { chromium, devices } from 'playwright';
import { execFileSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromiumArgs } from '../perf/browser-args.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SCRATCH = path.join(ROOT, 'qa/.scratch/return-visit');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const siteRaw = opt('url', process.env.RTD_SITE_URL);
if (!siteRaw) {
  console.error('usage: RTD_SITE_URL=https://... node qa/return-visit/measure.mjs [--reps=10] [--profiles=typical,slow4g] [--out=FILE]');
  process.exit(2);
}
const SITE = new URL(siteRaw);
const ORIGIN = SITE.origin;
const SITE_PATH = SITE.pathname || '/';
const REPS = Number(opt('reps', 10));
const PROFILE_NAMES = opt('profiles', 'typical,slow4g').split(',').map((s) => s.trim()).filter(Boolean);
const OUT = opt('out', path.join(HERE, 'raw.json'));
const QUIET_MS = Number(opt('quiet-ms', 900));
const NO_ACTIVITY_WAIT_MS = Number(opt('no-activity-ms', 2500));
const MAX_SETTLE_MS = Number(opt('max-settle-ms', 30000));

const PROFILES = {
  typical: { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8, cpu: 4 },
  slow4g: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8, cpu: 4 },
};

const VISITS = [
  { name: 'first', offsetSecs: 0 },
  { name: 'return1m', offsetSecs: 60 },
  { name: 'return1d', offsetSecs: 86400 },
];

const PHONE_UA = devices['Pixel 7'].userAgent;
const PHONE = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: PHONE_UA,
};

const CATEGORIES = [
  'html', 'js-first', 'js-other', 'vendor-js', 'vendor-css', 'vendor-font', 'glyphs',
  'tiles-pmtiles', 'tiles-pbf', 'data-json', 'data-geojson', 'assets', 'sw', 'rum', 'other',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensureShim() {
  mkdirSync(SCRATCH, { recursive: true });
  const src = path.join(HERE, 'faketime.c');
  const so = path.join(SCRATCH, 'faketime.so');
  let stale = !existsSync(so);
  if (!stale) stale = statSync(src).mtimeMs > statSync(so).mtimeMs;
  if (stale) {
    execFileSync('cc', ['-shared', '-fPIC', '-O2', '-o', so, src, '-ldl'], { stdio: 'inherit' });
  }
  return so;
}

function pathOf(raw, origin = ORIGIN) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.origin === origin) return u.pathname + u.search;
    return 'external' + u.pathname;
  } catch {
    return null;
  }
}

function categorize(raw, origin = ORIGIN) {
  let u;
  try { u = new URL(raw); } catch { return 'other'; }
  const p = u.pathname;
  if (u.origin !== origin) {
    return /beacon\.min\.js$/.test(p) || p.includes('/cdn-cgi/') ? 'rum' : 'other';
  }
  if (p.startsWith('/cdn-cgi/')) return 'rum';
  if (p === '/' || p === '/index.html') return 'html';
  if (p === '/js/sheets/first.js') return 'js-first';
  if (p.startsWith('/js/')) return 'js-other';
  if (p.startsWith('/vendor/glyphs/')) return 'glyphs';
  if (p.startsWith('/vendor/') && /\.(mjs|js)$/.test(p)) return 'vendor-js';
  if (p.startsWith('/vendor/') && p.endsWith('.css')) return 'vendor-css';
  if (p.startsWith('/vendor/') && /\.(woff2?|ttf|otf)$/.test(p)) return 'vendor-font';
  if (p.startsWith('/tiles/') && p.endsWith('.pmtiles')) return 'tiles-pmtiles';
  if (/^\/tiles\/[^/]+\/\d+\/\d+\/\d+$/.test(p) || p.endsWith('.pbf')) return 'tiles-pbf';
  if (p.startsWith('/data/') && p.endsWith('.json')) return 'data-json';
  if (p.startsWith('/data/') && p.endsWith('.geojson')) return 'data-geojson';
  if (p.startsWith('/icons/') || p.startsWith('/poster/') || p.startsWith('/share/')
    || p === '/manifest.webmanifest' || p === '/og.png' || p === '/favicon.ico') return 'assets';
  if (p === '/sw.js') return 'sw';
  if (p.startsWith('/vendor/')) return 'vendor-js';
  return 'other';
}

const HEADER_KEYS = [
  'cache-control', 'etag', 'last-modified', 'content-type', 'content-encoding',
  'content-length', 'content-range', 'vary', 'cf-cache-status', 'accept-ranges', 'expires',
];

function lowerHeaders(h) {
  const out = {};
  if (!h) return out;
  for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = v;
  return out;
}
function selectedHeaders(h) {
  const low = lowerHeaders(h);
  const out = {};
  for (const k of HEADER_KEYS) if (low[k] != null) out[k] = low[k];
  return out;
}
function mergeHeaders(a, b) {
  return { ...lowerHeaders(a), ...lowerHeaders(b) };
}
function headerValue(h, name) {
  const low = lowerHeaders(h);
  return low[name.toLowerCase()] ?? null;
}
function requestRange(headers) {
  const low = lowerHeaders(headers);
  return low.range || low.Range || null;
}

function newRow({ source, visit, id, url, method = 'GET', type, t, wall, wallTime, headers, initiator, swFn, targetType }) {
  return {
    source, visit, id, url, method, type, t, wall, wallTime,
    path: pathOf(url), cat: categorize(url),
    range: requestRange(headers), reqHeaders: lowerHeaders(headers),
    initiator: initiator || null, swFn: swFn || null, targetType: targetType || source,
    respStatus: null, extraStatus: null, status: null,
    respHeaderBytes: null, decodedBytes: 0,
    perfStatus: null, perfCached: false,
    headers: {}, respHeaders: null, extraHeaders: null,
    bytes: 0, end: null, tResp: null,
    fromDiskCache: false, fromServiceWorker: false, fromPrefetchCache: false, servedFromCache: false,
    failed: null,
  };
}

function attachRowHandlers(rows, send) {
  return (m) => {
    if (!m.method) return;
    const p = m.params;
    if (m.method === 'Network.requestWillBeSent') {
      if (!rows.has(p.requestId)) {
        const frame = p.initiator?.stack?.callFrames?.[0];
        let swFn = null;
        if (frame?.url) {
          try {
            const u = new URL(frame.url);
            if (u.pathname.endsWith('/sw.js')) swFn = frame.functionName || '';
          } catch { /* blob/worker script */ }
        }
        rows.set(p.requestId, newRow({
          source: send.source, visit: send.getVisit(), id: p.requestId, url: p.request.url,
          method: p.method, type: p.type, t: p.timestamp, wall: Date.now(), wallTime: p.wallTime ?? null,
          headers: p.request.headers, initiator: p.initiator?.type || null, swFn,
          targetType: send.targetType,
        }));
      }
      send.onEvent?.();
    } else if (m.method === 'Network.requestWillBeSentExtraInfo') {
      const r = rows.get(p.requestId);
      if (r) {
        r.reqHeaders = mergeHeaders(r.reqHeaders, p.headers);
        if (!r.range) r.range = requestRange(p.headers);
      }
    } else if (m.method === 'Network.responseReceived') {
      const r = rows.get(p.requestId);
      if (r) {
        r.respStatus = p.response.status;
        r.status = p.response.status;
        if (typeof p.response.encodedDataLength === 'number' && p.response.encodedDataLength >= 0) {
          r.respHeaderBytes = p.response.encodedDataLength;
        }
        r.respHeaders = selectedHeaders(p.response.headers);
        r.headers = mergeHeaders(r.headers, r.respHeaders);
        r.tResp = p.timestamp;
        r.fromDiskCache = !!p.response.fromDiskCache;
        r.fromServiceWorker = !!p.response.fromServiceWorker;
        r.fromPrefetchCache = !!p.response.fromPrefetchCache;
      }
      send.onEvent?.();
    } else if (m.method === 'Network.responseReceivedExtraInfo') {
      const r = rows.get(p.requestId);
      if (r) {
        r.extraStatus = p.statusCode;
        r.extraHeaders = selectedHeaders(p.headers);
        r.headers = mergeHeaders(r.headers, r.extraHeaders);
      }
      send.onEvent?.();
    } else if (m.method === 'Network.dataReceived') {
      const r = rows.get(p.requestId);
      if (r) r.decodedBytes += p.dataLength || 0;
    } else if (m.method === 'Network.requestServedFromCache') {
      const r = rows.get(p.requestId);
      if (r) r.servedFromCache = true;
    } else if (m.method === 'Network.loadingFinished') {
      const r = rows.get(p.requestId);
      if (r) { r.bytes = p.encodedDataLength || 0; r.end = p.timestamp; }
      send.onEvent?.();
    } else if (m.method === 'Network.loadingFailed') {
      const r = rows.get(p.requestId);
      if (r) { r.failed = p.errorText || 'failed'; r.end = p.timestamp; }
      send.onEvent?.();
    }
  };
}

function median(values) {
  const a = values.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  const v = a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  return Math.round(v * 10) / 10;
}
function p90(values) {
  const a = values.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  return Math.round(a[Math.min(a.length - 1, Math.ceil(0.9 * a.length) - 1)] * 10) / 10;
}

function emptyWindow() {
  return {
    requests: 0, downloadedRequests: 0, downloadedBytes: 0,
    revalidatedRequests: 0, revalidatedBytes: 0,
    cachedRequests: 0, failedRequests: 0,
  };
}
function addRow(win, row) {
  win.requests += 1;
  if (row.outcome === 'downloaded') { win.downloadedRequests += 1; win.downloadedBytes += row.bytes || 0; }
  else if (row.outcome === 'revalidated') { win.revalidatedRequests += 1; win.revalidatedBytes += row.bytes || 0; }
  else if (row.outcome === 'cached') win.cachedRequests += 1;
  else win.failedRequests += 1;
}
function aggregate(rows) {
  const windows = {
    all: { total: emptyWindow(), site: emptyWindow(), byCategory: {} },
    toReady: { total: emptyWindow(), site: emptyWindow(), byCategory: {} },
    afterReady: { total: emptyWindow(), site: emptyWindow(), byCategory: {} },
  };
  for (const row of rows) {
    const wins = ['all', row.phase];
    for (const w of wins) {
      const win = windows[w];
      addRow(win.total, row);
      if (row.cat !== 'rum') addRow(win.site, row);
      if (!win.byCategory[row.cat]) win.byCategory[row.cat] = emptyWindow();
      addRow(win.byCategory[row.cat], row);
    }
  }
  for (const w of Object.values(windows)) {
    for (const v of [w.total, w.site, ...Object.values(w.byCategory)]) {
      v.networkBytes = v.downloadedBytes + v.revalidatedBytes;
    }
  }
  return windows;
}

function outcomeOfRow(row) {
  const status = row.extraStatus ?? row.respStatus ?? row.perfStatus ?? row.status;
  if (row.failed) return { outcome: 'failed', status: null };
  if (status === 304) return { outcome: 'revalidated', status: 304 };
  if (row.fromDiskCache || row.servedFromCache || row.perfCached) return { outcome: 'cached', status };
  if (status == null) return { outcome: 'failed', status: null };
  // A worker target can hide the conditional request: Chrome's HTTP cache
  // revalidates (wire 304, headers only) and reports the merged response as a
  // 200 with decoded body but no body bytes on the wire.
  if (row.respStatus === 200 && row.extraStatus == null && row.decodedBytes > 0
      && row.respHeaderBytes != null && row.bytes > 0 && row.bytes <= row.respHeaderBytes + 8) {
    return { outcome: 'revalidated', status: 304 };
  }
  return { outcome: 'downloaded', status };
}

function buildVisitRows(pageRows, allSessions, visitName, navT, readyRelMs, perfEntries = []) {
  const rawPage = [...pageRows.values()].filter((r) => r.visit === visitName && r.path);
  // Browser-internal resource timing fills in a few page requests CDP sees
  // without a response/body (the MapLibre worker script load is the main one:
  // the page target sees only its headers, the worker target starts after the
  // script fetch; performance entries have the real transferSize).
  const perfUnused = perfEntries.map((e) => ({ ...e, path: pathOf(e.name), used: false }));
  for (const r of rawPage) {
    if (r.fromServiceWorker) continue;
    const missing = (r.respStatus == null && r.extraStatus == null) || !(r.bytes > 0);
    if (!missing) continue;
    const rowStartMs = Math.round((r.t - navT) * 1000);
    let best = null;
    for (const e of perfUnused) {
      if (e.used || !e.path || e.path !== r.path) continue;
      if (e.responseStatus == null || e.responseStatus < 200) continue;
      const d = Math.abs((e.startTime ?? 0) - rowStartMs);
      if (!best || d < best.d) best = { e, d };
    }
    if (!best) continue;
    const e = best.e;
    e.used = true;
    if (r.respStatus == null && r.extraStatus == null) r.perfStatus = e.responseStatus;
    if (e.transferSize === 0) {
      if (!r.fromDiskCache && !r.servedFromCache) r.perfCached = true;
    } else if (!(r.bytes > 0)) {
      r.bytes = e.transferSize;
    }
  }
  const rawTargets = [];
  for (const s of allSessions) {
    for (const r of s.rows.values()) {
      if (r.visit !== visitName || !r.path) continue;
      // The service worker's own script registration fetch is browser-internal:
      // its response events never arrive, so drop the header-only stub.
      if (r.source === 'service_worker' && r.path === '/sw.js'
          && r.respStatus == null && r.extraStatus == null) continue;
      rawTargets.push(r);
    }
  }
  const swTargets = rawTargets.filter((r) => r.source === 'service_worker');
  const workerTargets = rawTargets.filter((r) => r.source === 'worker');
  const consumed = new Set();
  const out = [];

  const timeMs = (t) => Math.round((t - navT) * 1000);
  const phaseOf = (endT, startT) => {
    const end = endT != null ? timeMs(endT) : timeMs(startT);
    return end <= readyRelMs + 5 ? 'toReady' : 'afterReady';
  };

  function emit(row, outcome, status, extra = {}) {
    const startMs = timeMs(row.t);
    const endMs = row.end != null ? timeMs(row.end) : startMs;
    out.push({
      cat: row.cat,
      path: row.path,
      range: row.range || null,
      type: row.type || null,
      source: row.source,
      via: extra.via || row.source,
      outcome,
      status,
      respStatus: row.respStatus ?? null,
      extraStatus: row.extraStatus ?? null,
      perfStatus: row.perfStatus ?? null,
      respHeaderBytes: row.respHeaderBytes ?? null,
      decodedBytes: row.decodedBytes || 0,
      failed: row.failed || null,
      bytes: outcome === 'cached' || outcome === 'failed' ? 0 : Math.round(row.bytes || 0),
      startMs,
      endMs,
      phase: phaseOf(row.end, row.t),
      fromServiceWorker: !!row.fromServiceWorker,
      fromDiskCache: !!row.fromDiskCache,
      matchedRequester: extra.matchedRequester || null,
      swFn: row.swFn || null,
      headers: row.headers || {},
    });
  }

  function findSwMatch(requester) {
    const rRange = (requester.range || '').trim();
    const rPath = requester.path;
    let best = null;
    for (const t of swTargets) {
      if (consumed.has(t)) continue;
      if (t.path !== rPath) continue;
      const tRange = (t.range || '').trim();
      if (rRange && tRange && rRange !== tRange) continue;
      const dt = Math.abs((t.t ?? 0) - (requester.t ?? 0));
      if (dt > 0.5) continue;
      const isFetchHandler = t.swFn === 'saved' || t.swFn === 'rangeResponse';
      if (!isFetchHandler && dt > 0.05) continue;
      const score = (isFetchHandler ? 0 : 1) * 10 + dt;
      if (!best || score < best.score) best = { row: t, score };
    }
    return best?.row || null;
  }

  // Page requests and dedicated-worker requests: if the SW answered them,
  // merge them with the SW's own network fetch when there was one; otherwise
  // they were served from Cache Storage with no network at all.
  const requesters = [...rawPage, ...workerTargets];
  for (const r of requesters) {
    if (r.fromServiceWorker) {
      const match = findSwMatch(r);
      if (match) {
        consumed.add(match);
        const { outcome, status } = outcomeOfRow(match);
        emit(match, outcome, status, { via: 'sw-network', matchedRequester: r.source });
      } else {
        emit(r, 'cached', r.respStatus ?? r.status ?? null, { via: 'sw-cache' });
      }
    } else {
      const { outcome, status } = outcomeOfRow(r);
      emit(r, outcome, status, { via: r.source });
    }
  }
  // SW's own background fetches (keep/revalidate) not tied to a page request.
  for (const t of swTargets) {
    if (consumed.has(t)) continue;
    const { outcome, status } = outcomeOfRow(t);
    emit(t, outcome, status, { via: 'sw-background' });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

async function capturePageCache(page) {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const out = {};
    for (const n of names) {
      const c = await caches.open(n);
      const keys = await c.keys();
      out[n] = keys.map((r) => {
        const u = new URL(r.url);
        return u.pathname + u.search;
      });
    }
    return out;
  });
}

async function runVisit({ ctx, visit, profile, offsetFile }) {
  const current = { visit: visit.name };
  writeFileSync(offsetFile + '.tmp', String(visit.offsetSecs));
  renameSync(offsetFile + '.tmp', offsetFile);
  await sleep(160);

  const targetActivity = { lastWall: Date.now() };
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: profile.latency,
    downloadThroughput: profile.downloadThroughput,
    uploadThroughput: profile.uploadThroughput,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });

  // Attach to the page's workers and service worker before they start, so
  // their own network events (not just the page's) are all recorded. Auto-attach
  // with waitForDebuggerOnStart pauses each new target until Network.enable is
  // on, then resumes it.
  const targetSessions = [];
  const pending = new Map();
  let nextId = 1;
  const sendTo = (sessionId, method, params = {}) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) }).catch(reject);
    });
  };
  cdp.on('Target.receivedMessageFromTarget', ({ sessionId, message }) => {
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error))); else p.resolve(msg.result);
      return;
    }
    targetSessions.find((s) => s.sessionId === sessionId)?.onMessage(msg);
  });
  const attachTarget = async (sessionId, targetInfo) => {
    if (targetSessions.some((s) => s.sessionId === sessionId)) return;
    const rows = new Map();
    const session = {
      sessionId, targetId: targetInfo.targetId, type: targetInfo.type,
      url: pathOf(targetInfo.url), rows, onMessage: null,
    };
    session.onMessage = attachRowHandlers(rows, {
      source: targetInfo.type,
      getVisit: () => current.visit,
      onEvent: () => { targetActivity.lastWall = Date.now(); },
      targetType: targetInfo.type,
    });
    targetSessions.push(session);
    try {
      await sendTo(sessionId, 'Network.enable');
      await sendTo(sessionId, 'Network.setCacheDisabled', { cacheDisabled: false });
      await sendTo(sessionId, 'Runtime.runIfWaitingForDebugger');
    } catch { /* target vanished */ }
  };
  cdp.on('Target.attachedToTarget', ({ sessionId, targetInfo }) => {
    attachTarget(sessionId, targetInfo).catch(() => {});
  });
  cdp.on('Target.detachedFromTarget', ({ sessionId }) => {
    const i = targetSessions.findIndex((s) => s.sessionId === sessionId);
    if (i >= 0) targetSessions.splice(i, 1);
  });
  await cdp.send('Target.setAutoAttach', {
    autoAttach: true, waitForDebuggerOnStart: true, flatten: false,
    filter: [{ type: 'worker' }, { type: 'service_worker' }],
  });

  await page.addInitScript(() => {
    window.__rv = { ready: null, idle: null, longtasks: [] };
    const marks = () => performance.getEntriesByType('mark');
    const find = (name) => marks().find((m) => m.name === name)?.startTime ?? null;
    addEventListener('sheetsready', () => {
      window.__rv.ready = find('rtd:load') ?? performance.now();
    }, { once: true });
    addEventListener('sheetsidle', () => {
      window.__rv.idle = find('rtd:idle') ?? performance.now();
    }, { once: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__rv.longtasks.push([Math.round(e.startTime), Math.round(e.duration)]);
    }).observe({ type: 'longtask', buffered: true });
  });

  const pageRows = new Map();
  const onPageEvent = attachRowHandlers(pageRows, {
    source: 'page', getVisit: () => current.visit, onEvent: () => { targetActivity.lastWall = Date.now(); },
  });
  for (const [ev, fn] of [
    ['Network.requestWillBeSent', onPageEvent],
    ['Network.requestWillBeSentExtraInfo', onPageEvent],
    ['Network.responseReceived', onPageEvent],
    ['Network.responseReceivedExtraInfo', onPageEvent],
    ['Network.requestServedFromCache', onPageEvent],
    ['Network.loadingFinished', onPageEvent],
    ['Network.loadingFailed', onPageEvent],
  ]) cdp.on(ev, (params) => fn({ method: ev, params }));

  const navWall = Date.now();
  await page.goto(SITE.href, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__rv && window.__rv.ready != null, null, { timeout: 180000, polling: 25 });
  const readyWall = Date.now();
  await page.waitForFunction(() => window.__rv && window.__rv.idle != null, null, { timeout: 180000, polling: 25 });
  const idleWall = Date.now();

  // Let the worker finish saving on a first visit (keep, sequential) or
  // checking for a new build on a return visit (revalidate, batches of 6),
  // and wait for Cache Storage to stop changing.
  const settleStart = Date.now();
  let lastSig = null;
  let stablePolls = 0;
  let timedOut = false;
  while (Date.now() - settleStart < MAX_SETTLE_MS) {
    await sleep(300);
    let cacheInfo = null;
    try { cacheInfo = await capturePageCache(page); } catch { /* page closing */ }
    const sig = JSON.stringify(cacheInfo ?? {});
    if (sig === lastSig) stablePolls += 1; else { stablePolls = 0; lastSig = sig; }
    const hasPageRoot = Object.entries(cacheInfo ?? {}).some(([n, keys]) => n.startsWith('sheets-p-') && keys.includes(SITE_PATH === '' ? '/' : SITE_PATH));
    let sinceIdle = 0;
    for (const s of targetSessions) {
      for (const r of s.rows.values()) {
        if (r.visit === visit.name && r.wall >= idleWall) sinceIdle += 1;
      }
    }
    const quietFor = Date.now() - Math.max(targetActivity.lastWall, idleWall);
    const afterIdle = Date.now() - idleWall;
    if (hasPageRoot && stablePolls >= 2 && quietFor >= QUIET_MS && (sinceIdle > 0 || afterIdle >= NO_ACTIVITY_WAIT_MS)) break;
    if (Date.now() - settleStart >= MAX_SETTLE_MS - 1) timedOut = true;
  }
  const settleEndWall = Date.now();
  const settleTimedOut = Date.now() - settleStart >= MAX_SETTLE_MS - 50;

  const m = await page.evaluate(() => {
    const marks = Object.fromEntries(performance.getEntriesByType('mark').map((x) => [x.name, x.startTime]));
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
    return {
      marks,
      ready: window.__rv?.ready ?? marks['rtd:load'] ?? null,
      idle: window.__rv?.idle ?? marks['rtd:idle'] ?? null,
      ttfb: nav?.responseStart ?? null,
      fcp: fcp?.startTime ?? null,
      longtasks: window.__rv?.longtasks ?? [],
      timeOrigin: performance.timeOrigin,
      now: Date.now(),
      dateIso: new Date().toISOString(),
      navType: nav?.type ?? null,
      workerStart: nav?.workerStart ?? null,
      resources: performance.getEntriesByType('resource').map((e) => ({
        name: e.name,
        initiatorType: e.initiatorType,
        transferSize: e.transferSize,
        encodedBodySize: e.encodedBodySize,
        decodedBodySize: e.decodedBodySize,
        responseStatus: e.responseStatus,
        startTime: e.startTime,
      })),
    };
  });
  const pageNowWall = Date.now();
  const clockSkewSecs = Math.round((m.now - pageNowWall) / 1000);

  // Snapshot rows before closing this page/visit.
  const pageSnapshot = new Map();
  for (const [id, r] of pageRows) pageSnapshot.set(id, { ...r, headers: { ...r.headers } });
  const targetSnapshot = [];
  for (const s of targetSessions) {
    for (const r of s.rows.values()) {
      if (r.visit === visit.name) targetSnapshot.push({ ...r, headers: { ...r.headers } });
    }
  }

  const docRow = [...pageSnapshot.values()].find((r) => r.type === 'Document')
    ?? [...pageSnapshot.values()].sort((a, b) => (a.t ?? 0) - (b.t ?? 0))[0];
  const navT = docRow?.t ?? Math.min(...[...pageSnapshot.values()].map((r) => r.t ?? 0));
  const readyMs = Math.round(m.ready ?? 0);
  const idleMs = Math.round(m.idle ?? 0);
  const docWallTime = docRow?.wallTime ?? (docRow?.wall != null ? docRow.wall / 1000 : null);
  const readyRelMs = docWallTime != null && m.timeOrigin != null
    ? Math.round(m.timeOrigin + (m.ready ?? 0) - docWallTime * 1000)
    : readyMs;

  // buildVisitRows takes session objects; give it snapshot-only view.
  const snapSessions = [{
    rows: new Map(targetSnapshot.map((r, i) => [i, r])),
    source: null,
  }];
  // Separate by source because targetSnapshot flattened sessions; mark source already on row.
  const rows = buildVisitRows(pageSnapshot, snapSessions, visit.name, navT, readyRelMs, m.resources ?? []);
  const windows = aggregate(rows);

  const marks = {};
  for (const [k, v] of Object.entries(m.marks)) marks[k] = Math.round(v);
  const tbt = m.longtasks
    .filter(([s]) => s >= (m.fcp ?? 0) && s <= (m.ready ?? 0))
    .reduce((a, [, d]) => a + Math.max(0, d - 50), 0);

  const result = {
    visit: visit.name,
    offsetSecs: visit.offsetSecs,
    clockSkewSecs,
    dateIso: m.dateIso,
    ttfbMs: m.ttfb == null ? null : Math.round(m.ttfb),
    fcpMs: m.fcp == null ? null : Math.round(m.fcp),
    mainMs: marks['rtd:main'] ?? null,
    mapMadeMs: marks['rtd:map-made'] ?? null,
    readyMs,
    idleMs,
    tbtMs: Math.round(tbt),
    settleMs: settleEndWall - idleWall,
    settleTimedOut,
    navType: m.navType,
    workerStart: m.workerStart == null ? null : Math.round(m.workerStart),
    longtasks: m.longtasks,
    rows,
    windows,
  };

  await page.close();
  await sleep(120);
  return result;
}

async function runRep({ profileName, profile, rep, shim }) {
  const profileDir = mkdtempSync(path.join(SCRATCH, 'profile-'));
  const offsetFile = path.join(profileDir, 'offset');
  writeFileSync(offsetFile, '0');
  const ctx = await chromium.launchPersistentContext(profileDir, {
    ...PHONE,
    serviceWorkers: 'allow',
    args: chromiumArgs(),
    env: { ...process.env, LD_PRELOAD: shim, FAKE_OFFSET_FILE: offsetFile },
  });
  const browser = ctx.browser();
  for (const p of ctx.pages()) await p.close();

  const visits = [];
  for (const visit of VISITS) {
    const r = await runVisit({ ctx, visit, profile, offsetFile });
    visits.push(r);
    const t = r.windows;
    console.log(
      `  ${profileName} rep ${rep + 1}/${REPS} ${visit.name}: ready=${r.readyMs}ms idle=${r.idleMs}ms ` +
      `down=${(t.all.total.downloadedBytes / 1024).toFixed(1)}KB(${t.all.total.downloadedRequests}) ` +
      `304=${t.all.total.revalidatedRequests} cached=${t.all.total.cachedRequests} ` +
      `afterReadyDown=${(t.afterReady.total.downloadedBytes / 1024).toFixed(1)}KB ` +
      `settle=${r.settleMs}ms${r.settleTimedOut ? ' TIMEOUT' : ''} clock+${r.clockSkewSecs}s`,
    );
  }
  await browser.close();
  rmSync(profileDir, { recursive: true, force: true });
  return visits;
}

function collectPaths(visits) {
  const picks = {};
  for (const v of visits) {
    for (const r of v.rows) {
      if (r.outcome === 'cached' && r.cat !== 'html' && r.cat !== 'tiles-pmtiles') {
        // still useful if only cached, but prefer network rows
      }
      if (!picks[r.cat]) picks[r.cat] = { path: r.path, range: r.range };
    }
  }
  return picks;
}

async function probeHeaders(visits) {
  const picks = collectPaths(visits);
  const specs = {
    html: { path: '/' },
    'js-first': { path: '/js/sheets/first.js' },
    'js-other': { path: '/js/sheets/main.js' },
    'vendor-js': { path: '/vendor/maplibre-gl.mjs' },
    'vendor-css': { path: '/vendor/maplibre-gl.css' },
    'vendor-font': { path: picks['vendor-font']?.path || '/vendor/overpass-latin.woff2' },
    glyphs: { path: picks.glyphs?.path || '/vendor/glyphs/Overpass%20Medium/0-255.pbf' },
    'tiles-pmtiles': { path: picks['tiles-pmtiles']?.path || '/tiles/archives.json', range: picks['tiles-pmtiles']?.range || 'bytes=0-16383' },
    'data-json': { path: picks['data-json']?.path || '/data/meta.json' },
    'data-geojson': { path: picks['data-geojson']?.path || '/data/landmarks.geojson' },
    sw: { path: '/sw.js' },
    assets: { path: picks.assets?.path || '/manifest.webmanifest' },
  };
  // Prefer the canonical path for data JSON when present.
  if (visits.some((v) => v.rows.some((r) => r.path === '/data/meta.json'))) specs['data-json'].path = '/data/meta.json';

  const one = async (spec, extraHeaders = {}) => {
    const headers = { 'accept-encoding': 'br, gzip', ...extraHeaders };
    if (spec.range) headers.range = spec.range;
    const res = await fetch(new URL(spec.path, SITE).href, { headers, redirect: 'manual' });
    const body = await res.arrayBuffer();
    const out = { status: res.status, decodedBytes: body.byteLength, headers: {} };
    for (const k of HEADER_KEYS) {
      const v = res.headers.get(k);
      if (v != null) out.headers[k] = v;
    }
    return out;
  };

  const result = {};
  for (const [label, spec] of Object.entries(specs)) {
    const base = await one(spec);
    const etag = base.headers.etag || null;
    const lm = base.headers['last-modified'] || null;
    let conditional = null;
    if (etag) conditional = await one(spec, { 'if-none-match': etag });
    else if (lm) conditional = await one(spec, { 'if-modified-since': lm });
    const entry = { path: spec.path, range: spec.range || null, base, conditional };
    if (label === 'html') {
      await sleep(1100);
      const second = await one(spec);
      const ims = lm ? await one(spec, { 'if-modified-since': lm }) : null;
      const inm = etag ? await one(spec, { 'if-none-match': etag }) : null;
      entry.second = second;
      entry.lastModifiedChanged = lm !== (second.headers['last-modified'] || null);
      entry.ifModifiedSince = ims;
      entry.ifNoneMatch = inm;
    }
    result[label] = entry;
  }
  return result;
}

async function fetchDeployManifest() {
  try {
    const res = await fetch(new URL('/deploy-manifest.json', SITE).href, { headers: { 'accept-encoding': 'gzip' } });
    if (!res.ok) return null;
    const m = await res.json();
    return { commit: m.commit ?? null, branch: m.branch ?? null, dirty: m.dirty ?? null, built: m.built ?? null, deployed: m.deployed ?? null };
  } catch { return null; }
}

function summarizeProfile(profileResult) {
  const metricFields = ['ttfbMs', 'fcpMs', 'mainMs', 'mapMadeMs', 'readyMs', 'idleMs', 'tbtMs', 'settleMs'];
  const totalFields = ['requests', 'downloadedRequests', 'downloadedBytes', 'revalidatedRequests', 'revalidatedBytes', 'cachedRequests', 'failedRequests', 'networkBytes'];
  const out = {};
  for (const visit of VISITS) {
    const list = profileResult.visits[visit.name];
    const metrics = {
      median: {}, p90: {},
    };
    for (const f of metricFields) {
      metrics.median[f] = median(list.map((v) => v[f]));
      metrics.p90[f] = p90(list.map((v) => v[f]));
    }
    const windows = {};
    for (const w of ['all', 'toReady', 'afterReady']) {
      const totals = { median: {}, p90: {} };
      const site = { median: {}, p90: {} };
      for (const f of totalFields) {
        totals.median[f] = median(list.map((v) => v.windows[w].total[f]));
        totals.p90[f] = p90(list.map((v) => v.windows[w].total[f]));
        site.median[f] = median(list.map((v) => v.windows[w].site[f]));
        site.p90[f] = p90(list.map((v) => v.windows[w].site[f]));
      }
      const categories = {};
      for (const cat of CATEGORIES) {
        const present = list.some((v) => v.windows[w].byCategory[cat]);
        if (!present) continue;
        const c = { median: {}, p90: {} };
        for (const f of totalFields) {
          c.median[f] = median(list.map((v) => v.windows[w].byCategory[cat]?.[f] ?? 0));
          c.p90[f] = p90(list.map((v) => v.windows[w].byCategory[cat]?.[f] ?? 0));
        }
        categories[cat] = c;
      }
      windows[w] = { totals, site, categories };
    }
    out[visit.name] = { metrics, windows };
  }
  return out;
}

async function main() {
  mkdirSync(SCRATCH, { recursive: true });
  mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
  const shim = ensureShim();
  const deploy = await fetchDeployManifest();
  console.log(`Measuring ${REPS} reps x profiles ${PROFILE_NAMES.join(', ')} on ${ORIGIN}${SITE_PATH}`);

  const results = {
    meta: {
      issue: 1229,
      measuredAt: new Date().toISOString(),
      script: 'qa/return-visit/measure.mjs',
      deploy,
      site: 'RTD_SITE_URL (not recorded)',
      phone: PHONE,
      profiles: Object.fromEntries(PROFILE_NAMES.map((n) => [n, PROFILES[n]])),
      visits: VISITS,
      reps: REPS,
      quietMs: QUIET_MS,
      maxSettleMs: MAX_SETTLE_MS,
    },
    headers: { probe: null },
    profiles: {},
  };

  for (const profileName of PROFILE_NAMES) {
    const profile = PROFILES[profileName];
    if (!profile) { console.error(`unknown profile ${profileName}`); process.exit(2); }
    console.log(`\n=== ${profileName} ===`);
    const visits = { first: [], return1m: [], return1d: [] };
    for (let rep = 0; rep < REPS; rep++) {
      const one = await runRep({ profileName, profile, rep, shim });
      for (const v of one) visits[v.visit].push(v);
    }
    const pr = { visits };
    pr.summary = summarizeProfile(pr);
    results.profiles[profileName] = pr;
    if (!results.headers.probe) {
      results.headers.probe = await probeHeaders(visits.first);
      results.headers.probeDeploy = deploy;
    }
    writeFileSync(OUT, JSON.stringify(results, null, 1));
  }

  // Print concise summary (medians / p90) to stdout.
  for (const profileName of PROFILE_NAMES) {
    const s = results.profiles[profileName].summary;
    console.log(`\n=== ${profileName} SUMMARY (median / p90 over ${REPS} runs) ===`);
    for (const v of ['first', 'return1m', 'return1d']) {
      const m = s[v].metrics;
      const w = s[v].windows;
      const f = (x) => `${x.median ?? '-'} / ${x.p90 ?? '-'}`;
      console.log(`${v}: ready ${m.median.readyMs}/${m.p90.readyMs}ms, ttfb ${m.median.ttfbMs}/${m.p90.ttfbMs}, fcp ${m.median.fcpMs}/${m.p90.fcpMs}, idle ${m.median.idleMs}/${m.p90.idleMs}, tbt ${m.median.tbtMs}/${m.p90.tbtMs}`);
      const fw = (t, k) => `${t.median[k] ?? '-'} / ${t.p90[k] ?? '-'}`;
      console.log(`  all: down ${fw(w.all.totals, 'downloadedBytes')}B (${fw(w.all.totals, 'downloadedRequests')} req), 304 ${fw(w.all.totals, 'revalidatedRequests')} (${fw(w.all.totals, 'revalidatedBytes')}B), cached ${fw(w.all.totals, 'cachedRequests')} req`);
      console.log(`  site (no RUM): down ${fw(w.all.site, 'downloadedBytes')}B (${fw(w.all.site, 'downloadedRequests')} req), 304 ${fw(w.all.site, 'revalidatedRequests')} (${fw(w.all.site, 'revalidatedBytes')}B), cached ${fw(w.all.site, 'cachedRequests')} req`);
      console.log(`  toReady: down ${fw(w.toReady.totals, 'downloadedBytes')}B (${fw(w.toReady.totals, 'downloadedRequests')}), 304 ${fw(w.toReady.totals, 'revalidatedRequests')} (${fw(w.toReady.totals, 'revalidatedBytes')}B), cached ${fw(w.toReady.totals, 'cachedRequests')}`);
      console.log(`  afterReady: down ${fw(w.afterReady.totals, 'downloadedBytes')}B (${fw(w.afterReady.totals, 'downloadedRequests')}), 304 ${fw(w.afterReady.totals, 'revalidatedRequests')} (${fw(w.afterReady.totals, 'revalidatedBytes')}B), cached ${fw(w.afterReady.totals, 'cachedRequests')}`);
    }
    console.log(`\n=== ${profileName} CATEGORY (median, all window) ===`);
    for (const v of ['first', 'return1m', 'return1d']) {
      const cats = s[v].windows.all.categories;
      console.log(`${v}:`);
      for (const cat of Object.keys(cats)) {
        const c = cats[cat].median;
        if ((c.requests ?? 0) === 0) continue;
        console.log(`  ${cat}: down ${(c.downloadedBytes / 1024).toFixed(1)}KB/${c.downloadedRequests}, 304 ${c.revalidatedRequests} (${(c.revalidatedBytes / 1024).toFixed(1)}KB), cached ${c.cachedRequests}`);
      }
    }
  }
  console.log(`\nWrote ${OUT}`);
}

main().catch((e) => { console.error(e?.stack || String(e)); process.exit(1); });
