// #1056: how long a smooth zoom shows the stretched overview on a slow phone network.
//
// During a smooth zoom the handoff keeps the last drawing that can draw until the
// incoming drawing's tiles cover the view. When the camera has crossed a drawing
// boundary but the outgoing (coarser, "overview") drawing is still the one painted,
// that drawing is overzoomed: its lines and type are stretched beyond their scale.
// This measures that time, per boundary and in total, on the slow-4G phone profile
// DESIGN.md sets (150 ms RTT, 1.6 Mbps down, 750 Kbps up, CPU slowed 4x), with
// typical 4G as the control. Cold cache: a rider's first zoom of a session.
//
//   node qa/1056-overview-slow/measure.mjs [--url http://127.0.0.1:8788]
//     [--out qa/1056-overview-slow] [--runs 2] [--duration 6000] [--cpu 4]
//
// One sweep per run: from the opening drawing (z10) to z16, linear easing. Every
// render frame records the handoff's own state (window.__handoffDebug) and the
// active/target drawings' loaded sheet tiles; no feature queries run per frame.
// Capture runs (slow 4G, one per theme) copy the canvas half a zoom past each
// boundary and are NOT part of the timing numbers, so the copy cannot delay a frame
// whose delay is being measured.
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
const OUT = arg('out', 'qa/1067-slow-zoom/after/timing');
const RUNS = Number(arg('runs', 2));
const DURATION = Number(arg('duration', 6000));
const CPU = Number(arg('cpu', 4));
const TAIL_CAP = Number(arg('tailCap', 120000));
const START = DRAWINGS.find((d) => d.opens)?.zoom ?? 10;
const END = 16;
const BOUNDARIES = DRAWINGS.map(({ zoom }) => zoom).filter((z) => z > START && z <= END);
// The phone network profiles: DESIGN.md's slow 4G and its typical 4G.
const NETWORKS = {
  slow4g: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 },
  typical4g: { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 },
};
const CAPTURE_AT = BOUNDARIES.map((b) => +(b + 0.5).toFixed(2));
const PROFILES = arg('profiles', Object.keys(NETWORKS).join(',')).split(',');
const THEMES = arg('themes', 'light,dark').split(',');
const CAPTURES = arg('captures', '1') !== '0';
const zoomOf = (id) => DRAWINGS.find((d) => d.id === id)?.zoom ?? null;

mkdirSync(join(OUT, 'runs'), { recursive: true });
mkdirSync(join(OUT, 'shots'), { recursive: true });

const browser = await chromium.launch({ args: chromiumArgs() });

async function open({ theme, network }) {
  const context = await browser.newContext({
    ...devices['iPhone 14'], browserName: 'chromium', colorScheme: theme, serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const { hub } = await (await page.request.get(`${BASE}/data/sheets.json`)).json();
  const [lon, lat] = hub;
  // The opening view loads first, unthrottled: the measurement is the zoom a
  // rider makes once the map is on screen, not the wait for the app itself. The
  // context's cache starts empty, so only the opening drawing's tiles are held;
  // every deeper drawing the zoom asks for is a cold download on the profile.
  await page.goto(`${BASE}/?theme=${theme}#${START}/${lat}/${lon}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
  }, null, { timeout: 180_000 });
  // Now the phone's network and CPU for the zoom.
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...network });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  return { context, page, center: [lon, lat] };
}

// The sweep: one linear ease from the opening zoom to z16, sampling every render.
// `captureAt` is empty for timing runs; capture runs copy the canvas once past each
// mark and their timing is discarded.
async function sweep({ page, captureAt = [], tailCapMs = 30000 }) {
  return page.evaluate(async ({ duration, end, endId, captureAt, tailCapMs }) => {
    const map = window.sheetsMap;
    const canvas = map.getCanvas();
    const copy = document.createElement('canvas');
    copy.width = canvas.clientWidth;
    copy.height = canvas.clientHeight;
    const ctx = copy.getContext('2d');
    const tileState = (id) => {
      const m = map.style.tileManagers[`sheet-${id}`];
      if (!m) return null;
      let loaded = 0, total = 0;
      for (const key of m.getIds()) {
        const t = m.getTileByID(key);
        if (!t || t.holdingForSymbolFade?.()) continue;
        total++;
        if (t.hasData?.()) loaded++;
      }
      return { used: !!m.used, loaded, total };
    };
    const frames = [];
    const shots = {};
    const wanted = new Set(captureAt);
    const t0 = performance.now();
    const sample = () => {
      const d = window.__handoffDebug?.() ?? {};
      const active = d.activeAfter ?? d.active ?? null;
      const zoom = map.getZoom();
      frames.push({
        t: +(performance.now() - t0).toFixed(1), zoom: +zoom.toFixed(4),
        active, target: d.target ?? null, best: d.best ?? null, atEdge: !!d.atEdge,
        rest: d.rest ?? null, settling: d.settling ?? null,
        activeTiles: tileState(active), targetTiles: tileState(d.target),
      });
      for (const mark of [...wanted]) {
        if (zoom < mark) continue;
        wanted.delete(mark);
        ctx.drawImage(canvas, 0, 0, copy.width, copy.height);
        shots[mark] = {
          png: copy.toDataURL('image/png').split(',')[1],
          zoom: +zoom.toFixed(3), active, target: d.target ?? null, best: d.best ?? null,
          activeTiles: tileState(active), targetTiles: tileState(d.target),
        };
      }
    };
    map.on('render', sample);
    const ended = new Promise((resolve) => map.once('moveend', resolve));
    map.easeTo({ zoom: end, duration, easing: (t) => t });
    await ended;
    const moveEndT = +(performance.now() - t0).toFixed(1);
    // The gesture's end is not the rider's: the overview stays stretched while the
    // landing drawing's tiles arrive. Keep sampling until that drawing is the one
    // drawn, or the cap, so the tail is measured too.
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
    const snapshot = () => {
      const d = window.__handoffDebug?.() ?? {};
      return {
        t: +(performance.now() - t0).toFixed(1), zoom: +map.getZoom().toFixed(4),
        active: d.activeAfter ?? d.active ?? null, target: d.target ?? null, best: d.best ?? null,
        rest: d.rest ?? null, tilesLoaded: map.areTilesLoaded?.() ?? null,
        targetTiles: tileState(d.target), activeTiles: tileState(d.activeAfter ?? d.active),
      };
    };
    const finalState = snapshot();
    // A rider who touches the map again gets a fresh update. If the overview
    // switches on that nudge, the wait was a missing update, not the network.
    map.panBy([1, 0], { duration: 0 });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const nudgeState = snapshot();
    return { frames, moveEndT, endT, stopReason, endZoom: +map.getZoom().toFixed(4), finalState, nudgeState, shots };
  }, { duration: DURATION, end: END, endId: drawingAt(END).id, captureAt, tailCapMs });
}

// Per boundary: when the camera crossed it and when the drawing at that zoom (or
// deeper) actually became the one drawn. The gap is the stretched-overview time.
function summarize({ frames, moveEndT, endT, stopReason, endZoom, finalState, nudgeState }) {
  const usable = frames.filter((f) => zoomOf(f.active) !== null);
  const bands = BOUNDARIES.map((boundary) => {
    const cross = usable.find((f) => f.zoom >= boundary);
    if (!cross) return { boundary, crossed: false };
    const takeover = usable.find((f) => f.t >= cross.t && zoomOf(f.active) >= boundary);
    return {
      boundary, crossed: true, crossT: cross.t, crossZoom: cross.zoom,
      takeoverT: takeover?.t ?? null,
      delayMs: takeover ? Math.round(takeover.t - cross.t) : null,
      overshoot: takeover ? +(takeover.zoom - boundary).toFixed(3) : null,
      activeAtCross: cross.active, targetAtCross: cross.target,
      targetTilesAtCross: cross.targetTiles, targetTilesAtTakeover: takeover?.targetTiles ?? null,
      atEndWithoutTakeover: !takeover,
    };
  });
  let stretchedMs = 0, gestureStretchedMs = 0, tailStretchedMs = 0, longestMs = 0, longestBand = null, stretchedZoom = 0;
  for (let i = 0; i < usable.length; i++) {
    const f = usable[i];
    const next = usable[i + 1];
    const dt = (next ? next.t : endT) - f.t;
    if (!(dt > 0)) continue;
    const nominal = zoomOf(drawingAt(f.zoom).id);
    const drawn = zoomOf(f.active);
    if (drawn < nominal) {
      stretchedMs += dt;
      if (f.t < moveEndT) gestureStretchedMs += Math.min(dt, moveEndT - f.t);
      if ((next ? next.t : endT) > moveEndT) tailStretchedMs += (next ? next.t : endT) - Math.max(f.t, moveEndT);
      stretchedZoom += Math.max(0, (next ? next.zoom : f.zoom) - f.zoom);
      if (dt > longestMs) { longestMs = dt; longestBand = drawingAt(f.zoom).id; }
    }
  }
  return {
    frames: usable.length,
    endZoom,
    stopReason,
    gestureMs: moveEndT,
    windowMs: endT,
    stretchedMs: Math.round(stretchedMs),
    gestureStretchedMs: Math.round(gestureStretchedMs),
    tailStretchedMs: Math.round(tailStretchedMs),
    stretchedShare: +(stretchedMs / endT).toFixed(3),
    longestMs: Math.round(longestMs),
    longestBand,
    stretchedZoom: +stretchedZoom.toFixed(2),
    finalState,
    nudgeState,
    bands,
  };
}

const median = (values) => {
  const sorted = values.filter((v) => v != null).sort((a, b) => a - b);
  return sorted.length ? sorted[(sorted.length - 1) >> 1] : null;
};

const results = {};
try {
  for (const profile of PROFILES) {
    const network = NETWORKS[profile];
    for (const theme of THEMES) {
      const runs = [];
      for (let run = 1; run <= RUNS; run++) {
        const opened = await open({ theme, network });
        console.log(`${profile} ${theme} run ${run}: opened, sweeping ${DURATION} ms from z${START} to z${END}`);
        try {
          const raw = await sweep({ page: opened.page, tailCapMs: TAIL_CAP });
          const summary = summarize(raw);
          const file = `${profile}-${theme}-${run}`;
          writeFileSync(join(OUT, 'runs', `${file}.json`), JSON.stringify({
            profile, theme, run, network, cpu: CPU, duration: DURATION, start: START, end: END,
            center: opened.center, commit: process.env.CHECK_BUILD_COMMIT ?? null, ...summary, frames: raw.frames,
          }, null, 1));
          runs.push(summary);
          console.log(`${profile} ${theme} run ${run}: gesture ${summary.gestureMs} ms, window ${summary.windowMs} ms (${summary.stopReason}), stretched ${summary.stretchedMs} ms (${Math.round(summary.stretchedShare * 100)}%: ${summary.gestureStretchedMs} in the gesture + ${summary.tailStretchedMs} after), longest ${summary.longestMs} ms at drawing ${summary.longestBand}; boundaries ${summary.bands.map((b) => `${b.boundary}:${b.delayMs ?? 'none'}`).join(' ')}; final active=${summary.finalState?.active} tilesLoaded=${summary.finalState?.tilesLoaded}; after nudge active=${summary.nudgeState?.active} tilesLoaded=${summary.nudgeState?.tilesLoaded}`);
        } finally {
          await opened.context.close();
        }
      }
      results[`${profile}-${theme}`] = {
        runs: runs.length,
        gestureMs: median(runs.map((r) => r.gestureMs)),
        windowMs: median(runs.map((r) => r.windowMs)),
        stretchedMs: median(runs.map((r) => r.stretchedMs)),
        gestureStretchedMs: median(runs.map((r) => r.gestureStretchedMs)),
        tailStretchedMs: median(runs.map((r) => r.tailStretchedMs)),
        stretchedShare: median(runs.map((r) => r.stretchedShare)),
        longestMs: median(runs.map((r) => r.longestMs)),
        stretchedZoom: median(runs.map((r) => r.stretchedZoom)),
        bands: Object.fromEntries(BOUNDARIES.map((b, i) => [b, {
          delayMs: median(runs.map((r) => r.bands[i]?.delayMs)),
          overshoot: median(runs.map((r) => r.bands[i]?.overshoot)),
        }])),
      };
    }
  }

  // Pictures only: one slow-4G run per theme, canvas copied half a zoom past each
  // boundary. Not timed; the copies would delay the frames they are taken on.
  for (const theme of CAPTURES ? THEMES : []) {
    const opened = await open({ theme, network: NETWORKS.slow4g });
    try {
      const raw = await sweep({ page: opened.page, captureAt: CAPTURE_AT, tailCapMs: 0 });
      const index = {};
      for (const [mark, shot] of Object.entries(raw.shots)) {
        const file = `${theme}-z${mark}.png`;
        writeFileSync(join(OUT, 'shots', file), Buffer.from(shot.png, 'base64'));
        index[mark] = { file, ...shot, png: undefined };
      }
      writeFileSync(join(OUT, 'shots', `${theme}-index.json`), JSON.stringify(index, null, 1));
      console.log(`captures ${theme}: ${Object.keys(index).join(', ')}`);
    } finally {
      await opened.context.close();
    }
  }
} finally {
  await browser.close();
}

writeFileSync(join(OUT, 'summary.json'), JSON.stringify({
  measured: new Date().toISOString(), url: BASE, runs: RUNS, duration: DURATION, cpu: CPU,
  start: START, end: END, boundaries: BOUNDARIES, networks: NETWORKS, results,
}, null, 1));
console.log(JSON.stringify(results, null, 1));
