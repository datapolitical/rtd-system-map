// #1067: why a smooth zoom on a phone network shows the stretched overview.
//
// Same sweep as qa/1056-overview-slow/measure.mjs (opening view loaded first,
// then a 6 s linear ease z10 -> z16 on the phone profile), plus the network
// waterfall from CDP so the cause can be read, not guessed:
//
//   - every /tiles/*.pmtiles request: archive, Range header, start and end,
//     bytes, and whether it was cancelled or failed;
//   - per frame: window.__handoffDebug() (active/target/best/needed), and for
//     every drawing's ground/sheet/routes manager: used, loaded, total, and
//     the tile ids with their state (so a dropped-and-re-created tile shows).
//
//   node qa/1067-slow-zoom/measure.mjs [--url http://127.0.0.1:8788]
//     [--out qa/1067-slow-zoom] [--profiles slow4g,typical4g] [--themes light]
//     [--duration 6000] [--cpu 4] [--tailCap 45000]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (arg('url', process.env.URL ?? 'http://127.0.0.1:8788')).replace(/\/$/, '');
const OUT = arg('out', 'qa/1067-slow-zoom');
const DURATION = Number(arg('duration', 6000));
const CPU = Number(arg('cpu', 4));
const TAIL_CAP = Number(arg('tailCap', 45000));
const START = DRAWINGS.find((d) => d.opens)?.zoom ?? 10;
const END = 16;
const NETWORKS = {
  slow4g: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 },
  typical4g: { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 },
  // The control: no network throttling (CDP -1 is "no limit").
  fast: { latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
};
const PROFILES = arg('profiles', 'slow4g').split(',');
const THEMES = arg('themes', 'light').split(',');

mkdirSync(join(OUT, 'runs'), { recursive: true });
const browser = await chromium.launch({ args: chromiumArgs() });

async function open({ theme, network }) {
  const context = await browser.newContext({
    ...devices['iPhone 14'], browserName: 'chromium', colorScheme: theme, serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const { hub } = await (await page.request.get(`${BASE}/data/sheets.json`)).json();
  const [lon, lat] = hub;
  await page.goto(`${BASE}/?theme=${theme}#${START}/${lat}/${lon}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
  }, null, { timeout: 180_000 });
  // The waterfall: one record per request, updated by its response/failure.
  const requests = [];
  const byId = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    if (e.type && e.type !== 'Fetch' && e.type !== 'XHR' && e.type !== 'Other') return;
    if (!/\.pmtiles|\.pbf|\.json/.test(e.request.url)) return;
    const rec = {
      id: e.requestId, url: e.request.url.replace(/^https?:\/\/[^/]+/, ''),
      range: e.request.headers?.Range ?? e.request.headers?.range ?? null,
      t: e.timestamp, wall: e.wallTime, method: e.request.method,
    };
    requests.push(rec);
    byId.set(e.requestId, rec);
  });
  cdp.on('Network.responseReceived', (e) => {
    const rec = byId.get(e.requestId);
    if (rec) { rec.status = e.response.status; rec.resp = e.timestamp; rec.fromDiskCache = e.response.fromDiskCache; rec.fromServiceWorker = e.response.fromServiceWorker; }
  });
  cdp.on('Network.loadingFinished', (e) => {
    const rec = byId.get(e.requestId);
    if (rec) { rec.end = e.timestamp; rec.bytes = e.encodedDataLength; }
  });
  cdp.on('Network.loadingFailed', (e) => {
    const rec = byId.get(e.requestId);
    if (rec) { rec.end = e.timestamp; rec.failed = e.errorText; rec.canceled = !!e.canceled; }
  });
  await cdp.send('Network.enable');
  // The real rider has an HTTP cache: keep it, and record cache hits, so a
  // duplicate request that is served locally is not mistaken for a download.
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...network });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  return { context, page, center: [lon, lat], requests, timeOrigin };
}

async function sweep({ page, tailCapMs }) {
  return page.evaluate(async ({ duration, end, endId, tailCapMs }) => {
    const map = window.sheetsMap;
    const managers = map.style.tileManagers;
    const tileState = (m) => {
      if (!m) return null;
      let loaded = 0, total = 0, loading = 0;
      const ids = [];
      for (const key of m.getIds()) {
        const t = m.getTileByID(key);
        if (!t || t.holdingForSymbolFade?.()) continue;
        total++;
        ids.push(`${key}:${t.state ?? '?'}${t.hasData?.() ? 'D' : ''}`);
        if (t.hasData?.()) loaded++;
        else if (t.state === 'loading') loading++;
      }
      return { used: !!m.used, loaded, total, loading, ids: ids.join(',') };
    };
    const frames = [];
    const t0 = performance.now();
    const sample = () => {
      const d = window.__handoffDebug?.() ?? {};
      const zoom = map.getZoom();
      const drawings = {};
      for (const id of [0, 1, 1.5, 2, 2.5, 3, 3.5, 4]) {
        const g = tileState(managers[`ground-${id}`]);
        const s = tileState(managers[`sheet-${id}`]);
        const r = tileState(managers[`routes-${id}`]);
        if ((g && (g.used || g.total)) || (s && (s.used || s.total)) || (r && (r.used || r.total))) {
          drawings[id] = {
            g: g && { u: g.used, l: g.loaded, n: g.total, q: g.loading },
            s: s && { u: s.used, l: s.loaded, n: s.total, q: s.loading },
            r: r && { u: r.used, l: r.loaded, n: r.total, q: r.loading },
          };
        }
      }
      frames.push({
        t: +(performance.now() - t0).toFixed(1), zoom: +zoom.toFixed(4),
        active: d.activeAfter ?? d.active ?? null, target: d.target ?? null, best: d.best ?? null,
        needed: d.needed ?? null, atEdge: !!d.atEdge, rest: d.rest ?? null, settling: d.settling ?? null,
        drawings,
      });
    };
    map.on('render', sample);
    const ended = new Promise((resolve) => map.once('moveend', resolve));
    map.easeTo({ zoom: end, duration, easing: (t) => t });
    await ended;
    const moveEndT = +(performance.now() - t0).toFixed(1);
    const deadline = performance.now() + tailCapMs;
    let stopReason = 'cap';
    while (performance.now() < deadline) {
      const d = window.__handoffDebug?.() ?? {};
      const active = d.activeAfter ?? d.active;
      if (typeof active === 'number' && active >= endId) { stopReason = 'caught-up'; break; }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const endT = +(performance.now() - t0).toFixed(1);
    map.off('render', sample);
    const final = {
      t: +(performance.now() - t0).toFixed(1), zoom: +map.getZoom().toFixed(4),
      debug: window.__handoffDebug?.() ?? null, tilesLoaded: map.areTilesLoaded?.() ?? null,
    };
    return { frames, moveEndT, endT, stopReason, final };
  }, { duration: DURATION, end: END, endId: drawingAt(END).id, tailCapMs });
}

const results = {};
try {
  for (const profile of PROFILES) {
    for (const theme of THEMES) {
      const opened = await open({ theme, network: NETWORKS[profile] });
      try {
        console.log(`${profile} ${theme}: opened; sweeping z${START} -> z${END} in ${DURATION} ms`);
        const raw = await sweep({ page: opened.page, tailCapMs: TAIL_CAP });
        // One clock for the waterfall and the frames: wallTime is epoch seconds,
        // so epoch ms minus the page's timeOrigin is the page's own clock.
        const requests = opened.requests.map((r) => ({
          ...r,
          at: +(r.wall * 1000 - opened.timeOrigin).toFixed(0),
          done: r.end ? +((r.wall + (r.end - r.t)) * 1000 - opened.timeOrigin).toFixed(0) : null,
        }));
        const file = `${profile}-${theme}`;
        writeFileSync(join(OUT, 'runs', `${file}.json`), JSON.stringify({
          profile, theme, network: NETWORKS[profile], cpu: CPU, duration: DURATION, start: START, end: END,
          center: opened.center, commit: process.env.CHECK_BUILD_COMMIT ?? null, ...raw, requests,
        }, null, 1));
        results[file] = summarize(raw, requests);
        console.log(`${profile} ${theme}: ${JSON.stringify(results[file])}`);
      } finally {
        await opened.context.close();
      }
    }
  }
} finally {
  await browser.close();
}
writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ measured: new Date().toISOString(), url: BASE, duration: DURATION, cpu: CPU, results }, null, 1));
console.log(JSON.stringify(results, null, 1));

function summarize({ frames, moveEndT, endT, stopReason, final }, requests) {
  const zoomOf = (id) => DRAWINGS.find((d) => d.id === id)?.zoom ?? null;
  const archiveOf = (url) => url.split('/').pop();
  const byArchive = {};
  for (const r of requests) {
    const a = archiveOf(r.url);
    const e = byArchive[a] ??= { requests: 0, bytes: 0, canceled: 0, failed: 0, ranges: 0, first: r.at, last: null, dup: 0, rangeSet: new Set() };
    e.requests++;
    e.bytes += r.bytes ?? 0;
    if (r.canceled) e.canceled++;
    if (r.failed && !r.canceled) e.failed++;
    const key = `${a}|${r.range}`;
    if (e.rangeSet.has(key)) e.dup++; else e.rangeSet.add(key);
    e.last = r.done ?? r.at;
  }
  for (const e of Object.values(byArchive)) { e.ranges = e.rangeSet.size; delete e.rangeSet; }
  // First frame each drawing was the active one (the handoff's own state).
  const takeovers = {};
  for (const f of frames) {
    const z = zoomOf(f.active);
    if (z !== null) takeovers[f.active] ??= +((f.t) / 1000).toFixed(2);
  }
  // Per drawing: when its manager first had a loaded tile, and how many frames it was used.
  const firstLoaded = {};
  const usedFrames = {};
  for (const f of frames) {
    for (const [id, d] of Object.entries(f.drawings)) {
      for (const k of ['g', 's', 'r']) {
        const m = d[k];
        if (!m) continue;
        if (m.u) usedFrames[`${k}-${id}`] = (usedFrames[`${k}-${id}`] ?? 0) + 1;
        if (m.l > 0) firstLoaded[`${k}-${id}`] ??= +((f.t) / 1000).toFixed(2);
      }
    }
  }
  return {
    frames: frames.length, moveEndS: +(moveEndT / 1000).toFixed(2), windowS: +(endT / 1000).toFixed(2), stopReason,
    activeTakeovers: takeovers, firstLoaded, usedFrames: Object.fromEntries(Object.entries(usedFrames).filter(([, n]) => n > 2)),
    finalActive: final.debug?.activeAfter ?? final.debug?.active, finalTilesLoaded: final.tilesLoaded,
    archives: byArchive,
  };
}
