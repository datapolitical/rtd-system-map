// The interaction speed check (#471): is the map smooth while it is in use?
// Budgets are DESIGN.md "Quality floor" > "Smooth in use". Runs as a Mac job (the Mac's GPU, CPU slowed 4x):
//   node qa/perf/interaction.mjs [--modes network,live,go] [--zooms 11,14.5,16] [--cpu 4] [--out FILE] [--url URL] [--theme light|dark] [--dump-long]
// Without --url it serves public/ itself (PORT, default 8788). The feed is recorded, not live: a WebSocket stand-in
// sends vehicles from qa/fade-review/recorded, and moves them a little on every push, so runs repeat.
// Exit 0 when every budget holds, 1 when one breaks (the JSON lists each), 2 when the check itself could not run.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from './browser-args.mjs';
import { port as envPort } from '../../scripts/lib/ports.mjs';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';
import { vehiclesFrom, SCHEMA, deltaMessage, emptyState } from '../../public/js/realtime.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const MODES = arg('modes', 'network,live,go').split(',');
const ZOOMS = arg('zooms', '11,14.5,16').split(',').map(Number);
const CPU = Number(arg('cpu', 4));
const OUT = path.resolve(arg('out', path.join(ROOT, 'qa/.scratch/interaction/result.json')));
const REFRESHES = Number(arg('refreshes', 12)); // one minute at one every 5 s
const DOWNTOWN = { lat: 39.7470, lon: -104.9930 };
const BUDGET = { longTaskMs: 50, refreshMs: 16, cameraMoves: 1 };
const RECORDING = path.join(ROOT, 'qa/fade-review/recorded/VehiclePosition-2026-10-13T1650-MDT.pb');
const THEME = arg('theme', 'light'); // 'light' or 'dark'
const DUMP_LONG = process.argv.includes('--dump-long'); // record the script breakdown of each long task flagged ours (#901): a diagnostic only, budgets and counting unchanged
const TRACE = process.argv.includes('--trace-renders'); // attribute each render to the source update before it: a diagnostic only

// ---- the recorded feed: rows in the relay's column order, moved a little on every push
const recorded = vehiclesFrom(decodeFeed(new Uint8Array(fs.readFileSync(RECORDING))));
const rows0 = recorded.list.filter((r) => Number.isFinite(r[4]) && Number.isFinite(r[5]));

// Build the initial state (snapshot) from the recorded feed
let prevState = emptyState();
prevState = {
  ...prevState,
  seq: 1,
  at: Math.floor(Date.now() / 1000),
  vehicles: { at: prevState.at, list: rows0 },
  alerts: { at: prevState.at, list: [] },
};

// Generate a proper delta message for step N
// step=0 is the initial snapshot; step>=1 are updates with changed positions
const feedMessage = (step, kind = 'update') => {
  const nowS = Math.floor(Date.now() / 1000);
  const list = rows0.map((r) => {
    const m = (step % 2) * 80, b = ((r[6] ?? 0) * Math.PI) / 180; // 80 m along its heading on odd steps, back on even ones
    const lat = r[5] + (m * Math.cos(b)) / 111195, lon = r[4] + (m * Math.sin(b)) / (111195 * Math.cos((r[5] * Math.PI) / 180));
    const row = [...r]; row[4] = Math.round(lon * 1e5) / 1e5; row[5] = Math.round(lat * 1e5) / 1e5; row[7] = nowS; return row;
  });

  const nextState = {
    seq: step + 1,
    at: nowS,
    vehicles: { at: nowS, list },
    alerts: { at: nowS, list: [] },
    problem: null,
  };

  if (step === 0) {
    // First message is a snapshot
    prevState = nextState;
    return JSON.stringify({ v: SCHEMA, kind: 'snapshot', seq: 1, at: nowS, vehicles: { at: nowS, list }, alerts: { at: nowS, list: [] } });
  } else {
    // Subsequent messages are deltas
    const msg = deltaMessage(prevState, nextState);
    prevState = nextState;
    return JSON.stringify(msg);
  }
};

// ---- the site
const own = !arg('url') && !process.env.CHECK_URL;
let server = null;
const PORT = envPort('PORT', 8788);
const BASE = (arg('url') || process.env.CHECK_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
if (own) {
  server = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 200)); }
}
const stop = async (browser, code) => { await browser?.close().catch(() => {}); server?.kill(); process.exit(code); };

const { defaultBrowserType, ...phone } = devices['iPhone 14'];
const browser = await chromium.launch({ args: chromiumArgs() });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const pct = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };
const r1 = (n) => Math.round(n * 10) / 10;

/** A page at `mode` with the recorded feed behind it, the CPU slowed, the map at the downtown view. */
async function open({ location, timing = false }) {
  const context = await browser.newContext({ ...phone, serviceWorkers: 'block', colorScheme: THEME, ...(location ? { geolocation: { latitude: DOWNTOWN.lat, longitude: DOWNTOWN.lon, accuracy: 20 }, permissions: ['geolocation'] } : {}) });
  const page = await context.newPage();
  const sockets = new Set();
  let step = 0;
  await page.routeWebSocket(/\/live\/stream/, (ws) => {
    if (/for=card/.test(ws.url())) return; // stop predictions: nothing to say
    sockets.add(ws); ws.onClose(() => sockets.delete(ws));
    ws.send(feedMessage(step, 'snapshot'));
  });
  const push = async () => { step++; const m = feedMessage(step); for (const ws of sockets) ws.send(m); };
  await page.addInitScript((timing) => {
    const q = window.__q = { long: [], loaf: [], raf: [], moves: [], renders: 0, renderTs: [], setData: [], idles: 0, idleTs: [] };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true });
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({ s: e.startTime, d: e.duration, scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, d: x.duration, f: x.sourceFunctionName, i: x.invoker })) }))).observe({ type: 'long-animation-frame', buffered: true });
    } catch { q.noLoaf = true; }
    // Main-thread time of the work a feed update starts: the message handler, and every timer callback (ours: Live's refresh, Go's
    // update) that runs after it. Rendering is not in it: it shows in the frame gaps. Timed in the page, so the CPU slowdown counts.
    q.work = [];
    if (timing) { // only in the refresh page: wrapping a callback hides which script it came from, which the long-task culprits need
    const timed = (kind, f) => (typeof f !== 'function' ? f : function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { q.work.push({ t, ms: performance.now() - t, kind }); } });
    const d = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'onmessage');
    if (d) Object.defineProperty(WebSocket.prototype, 'onmessage', { configurable: true, get() { return d.get.call(this); }, set(f) { d.set.call(this, timed('message', f)); } });
    else { // a routed WebSocket (page.routeWebSocket) has no native descriptor: time its handlers through addEventListener
      const k = Symbol('onmessage'), add = WebSocket.prototype.addEventListener;
      Object.defineProperty(WebSocket.prototype, 'onmessage', { configurable: true, get() { return this[k]?.f ?? null; }, set(f) { if (this[k]) this.removeEventListener('message', this[k].w); this[k] = typeof f === 'function' ? { f, w: timed('message', f) } : null; if (this[k]) add.call(this, 'message', this[k].w); } });
    }
    for (const name of ['setTimeout', 'setInterval']) { const o = window[name].bind(window); window[name] = (f, ...r) => o(timed('timer', f), ...r); }
    }
    const tick = (t) => { q.raf.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }, timing);
  await page.goto(`${BASE}/?qa=1`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsMap?.loaded?.(), null, { timeout: 120000 });
  await page.evaluate(({ lat, lon }) => {
    const m = window.sheetsMap;
    m.jumpTo({ center: [lon, lat], zoom: 12 });
    m.on('movestart', () => window.__q.moves.push({ t: performance.now(), z: Math.round(m.getZoom() * 100) / 100 }));
    m.on('render', () => { window.__q.renders++; window.__q.renderTs.push(performance.now()); });
    m.on('idle', () => { window.__q.idles++; window.__q.idleTs.push(performance.now()); });
    const SEL = ['#finder .bar', '#steps', '#theme-toggle', '#locate-toggle', '#mode-control', '#locate-status', '#live-status', '#live-button', '#go-line', '.go-panel', '#key', '#key-toggle', '#key-panel', '#credit'];
    window.__rects = () => Object.fromEntries(SEL.map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return [s, r ? [Math.round(r.width), Math.round(r.height), Math.round(r.left), Math.round(r.top)].join(',') : null]; }).filter(([, v]) => v));
  }, DOWNTOWN);
  await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 60000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const taskMs = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
  return { context, page, push, taskMs, sockets };
}

const modeButton = { network: '#network-button', live: '#live-button', go: '#go-button' };
const sourceOf = (mode) => (mode === 'go' ? 'live-go' : 'live-vehicles');

async function setMode(h, mode) {
  await h.page.click(modeButton[mode]);
  if (mode !== 'network') {
    await h.page.waitForFunction((src) => (window.sheetsMap.getSource(src)?.serialize?.().data?.features?.length ?? 0) > 0, sourceOf(mode), { timeout: 90000 });
  }
  await quiet(h.page, 2500);
  if (TRACE) await h.page.evaluate(() => {
    for (const id of ['live-vehicles', 'live-alerts', 'live-go', 'keep-off-controls']) {
      const s = window.sheetsMap.getSource(id);
      if (!s || s.__traced) continue;
      s.__traced = true;
      const orig = s.setData.bind(s);
      s.setData = (d) => { window.__q.setData.push({ id, t: performance.now() }); return orig(d); };
    }
  });
}
/** Waits until the map has not started a move for `ms` and is not moving. */
async function quiet(page, ms) {
  for (let i = 0; i < 120; i++) {
    const idle = await page.evaluate((span) => { const q = window.__q, last = q.moves.at(-1)?.t ?? 0; return !window.sheetsMap.isMoving() && performance.now() - last > span; }, ms);
    if (idle) return;
    await wait(250);
  }
}
async function view(h, zoom) {
  await h.page.evaluate(({ lat, lon, zoom }) => { window.sheetsMap.jumpTo({ center: [lon, lat], zoom }); }, { ...DOWNTOWN, zoom });
  await quiet(h.page, 1200);
}

// ---- reading the page's own records for a window of performance.now() time
const now = (page) => page.evaluate(() => performance.now());
async function window_(page, t0, t1, dumpLong = false) {
  await wait(200); // observers deliver a little after the fact
  return page.evaluate(({ t0, t1, dumpLong }) => {
    const q = window.__q;
    const f = q.raf.filter((t) => t >= t0 && t <= t1 + 300);
    const gaps = f.slice(1).map((t, i) => t - f[i]);
    const loaf = q.loaf.filter((e) => e.s < t1 && e.s + e.d > t0);
    const firstParty = (scripts) => scripts.filter((s) => s.u && s.u.startsWith(location.origin) && !/\/vendor\//.test(s.u));
    const fpMs = (e) => firstParty(e.scripts).reduce((t, s) => t + s.d, 0);
    // A long task is ours when our own scripts (not vendor/) account for at least half of the 50 ms threshold of it.
    const ours = (e) => fpMs(e) >= 25;
    const long = q.long.filter((e) => e.s < t1 + 300 && e.s + e.d > t0).map((e) => {
      const over = loaf.filter((x) => x.s <= e.s + e.d && x.s + x.d >= e.s);
      const l = over[0];
      const sc = l ? l.scripts.filter((s) => s.u).sort((a, b) => b.d - a.d)[0] : null;
      const out = { ms: Math.round(e.d), ours: q.noLoaf ? true : (l ? ours(l) : false), by: sc ? `${(sc.u || '').split('/').slice(-2).join('/')} ${sc.f || sc.i || ''}`.trim() : null };
      if (dumpLong && out.ours) {
        // Every long-animation-frame entry the task overlaps, with its whole script list: the first one
        // (what `ours` above reads) can be a neighbouring frame when a task spans several (#901).
        const share = (x) => Math.round(fpMs(x));
        out.at = Math.round(e.s - t0); // ms into the gesture
        out.frames = over.map((x) => ({
          at: Math.round(x.s - t0), ms: Math.round(x.d), oursMs: share(x),
          scripts: x.scripts.filter((s) => s.u).sort((a, b) => b.d - a.d).map((s) => ({ u: s.u.replace(location.origin, ''), f: s.f || s.i || '', ms: Math.round(s.d * 10) / 10 })),
        }));
        out.firstOursMs = l ? share(l) : 0;
        out.maxOursMs = Math.max(0, ...over.map(share));
        const best = over.length ? over.reduce((a, b) => (share(b) > share(a) ? b : a)) : null;
        out.maxByName = best ? [...new Set(firstParty(best.scripts).sort((a, b) => b.d - a.d).map((s) => `${s.u.replace(location.origin, '')} ${s.f || s.i || ''}`.trim()))] : [];
      }
      return out;
    });
    return { frames: f.length, gaps, long };
  }, { t0, t1, dumpLong });
}
const gestureStats = (w) => ({
  frames: w.frames, p50: r1(median(w.gaps)), p95: r1(pct(w.gaps, 0.95)), max: r1(Math.max(0, ...w.gaps)), over50: w.gaps.filter((g) => g > 50).length,
  longTasks: w.long.length, longOurs: w.long.filter((l) => l.ours).length, longestMs: Math.max(0, ...w.long.map((l) => l.ms)), longestOursMs: Math.max(0, ...w.long.filter((l) => l.ours).map((l) => l.ms)),
  culprits: [...new Set(w.long.filter((l) => l.ours && l.by).map((l) => l.by))].slice(0, 4),
  ...(w.long.some((l) => l.frames) ? { longDump: w.long.filter((l) => l.frames) } : {}),
});

async function pan(h, dx, dy, mid = null) {
  const page = h.page, x0 = 195 - dx / 2, y0 = 340 - dy / 2, N = 40;
  await page.mouse.move(x0, y0);
  const t0 = await now(page);
  await page.mouse.down();
  for (let i = 1; i <= N; i++) {
    await page.mouse.move(x0 + (dx * i) / N, y0 + (dy * i) / N);
    await wait(16);
    if (mid && i === N / 2) await mid();
  }
  await page.mouse.up();
  await wait(700); // the glide a pan leaves
  return { t0, t1: await now(page) };
}
async function zoomBy(h, sign) {
  const page = h.page; await page.mouse.move(195, 340);
  const t0 = await now(page);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, sign * 100); await wait(50); }
  await wait(900);
  return { t0, t1: await now(page) };
}

/** Where each vehicle in the mode's source is, by id. */
const positions = (page, src) => page.evaluate((src) => {
  const d = window.sheetsMap.getSource(src)?.serialize?.().data; const out = {};
  for (const f of d?.features ?? []) out[f.properties.id] = f.geometry.coordinates;
  return out;
}, src);
const changed = (a, b) => Object.keys(a).filter((id) => b[id] && (Math.abs(a[id][0] - b[id][0]) > 1e-7 || Math.abs(a[id][1] - b[id][1]) > 1e-7)).length;

/** Vehicles just off the screen (within one screen of it) that Live knows and the mode's source does not hold. */
const missingOffscreen = (page, src) => page.evaluate((src) => {
  const m = window.sheetsMap, b = m.getBounds(), w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth();
  const live = m.getSource('live-vehicles')?.serialize?.().data?.features ?? [];
  const have = new Set((m.getSource(src)?.serialize?.().data?.features ?? []).map((f) => f.properties.id));
  const ring = live.filter(({ geometry: { coordinates: [x, y] } }) => x > b.getWest() - w && x < b.getEast() + w && y > b.getSouth() - h && y < b.getNorth() + h && !b.contains([x, y]));
  return { ring: ring.length, missing: ring.filter((f) => !have.has(f.properties.id)).length };
}, src);

const result = { at: new Date().toISOString(), cpu: CPU, theme: THEME, ...(DUMP_LONG ? { dumpLong: true } : {}), base: BASE.replace(/^https?:\/\/[^/]+/, ''), budgets: BUDGET, vehiclesInFeed: rows0.length, scenarios: [], refresh: [], entering: [], failures: [] };
const fail = (where, what) => { result.failures.push(`${where}: ${what}`); };

try {
  // ---- gestures: each mode at each zoom
  const h = await open({ location: true });
  for (const mode of MODES) {
    await setMode(h, mode);
    for (const zoom of ZOOMS) {
      await view(h, zoom);
      const where = `${mode} z${zoom}`;
      const row = { mode, zoom, gestures: {} };
      const src = sourceOf(mode);
      if (mode !== 'network') {
        const off = await missingOffscreen(h.page, src);
        row.offscreen = off;
        if (off.missing > 0) fail(where, `${off.missing} of ${off.ring} vehicles just off screen are not drawn before a pan`);
      }
      const before = mode === 'network' ? {} : await positions(h.page, src);
      let during = null;
      const run = async (name, p) => { const t = await p; row.gestures[name] = gestureStats(await window_(h.page, t.t0, t.t1, DUMP_LONG)); };
      await run('pan1', pan(h, 340, 0));
      await run('pan2', pan(h, 0, 300, mode === 'network' ? null : async () => { await h.push(); await wait(250); during = await positions(h.page, src); }));
      await run('pan3', pan(h, -340, 0));
      await run('zoomIn', zoomBy(h, -1));
      await run('zoomOut', zoomBy(h, 1));
      if (mode !== 'network') {
        const after = await positions(h.page, src);
        row.moved = { duringPan: changed(before, during ?? {}), afterPan: changed(before, after), vehicles: Object.keys(before).length };
        if (!row.moved.duringPan) fail(where, 'no vehicle moved during the pan when a feed update landed');
      }
      for (const [name, g] of Object.entries(row.gestures)) if (g.longOurs) fail(where, `${name}: ${g.longOurs} long task(s) from our scripts, longest ${g.longestOursMs} ms (${g.culprits.join('; ')})`);
      result.scenarios.push(row);
    }
  }
  // ---- one minute of refreshes at z14.5, in each mode that has a feed
  await h.context.close();
  const t = await open({ location: true, timing: true });
  for (const mode of MODES.filter((m) => m !== 'network')) {
    await setMode(t, mode); await view(t, 14.5);
    const costs = [], renders = [], where = [];
    const cdp = process.argv.includes('--profile') ? await t.context.newCDPSession(t.page) : null; // where the main-thread time goes: top functions by self time
    if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start'); }
    for (let i = 0; i < REFRESHES; i++) {
      const r0 = await t.page.evaluate(() => window.__q.renders), t0 = await now(t.page);
      const rects0 = TRACE ? await t.page.evaluate(() => window.__rects?.() ?? null) : null;
      await t.push(); await wait(2500);
      const w = await t.page.evaluate((t0) => window.__q.work.filter((x) => x.t >= t0 && x.t < t0 + 2500), t0);
      costs.push(w.reduce((a, x) => a + x.ms, 0)); renders.push((await t.page.evaluate(() => window.__q.renders)) - r0);
      where.push(w.sort((a, b) => b.ms - a.ms)[0]?.kind ?? '');
      if (TRACE) {
        const trace = await t.page.evaluate(({ t0, rects0 }) => {
          const q = window.__q;
          const marks = q.setData.filter((x) => x.t >= t0 && x.t < t0 + 2500);
          const rends = q.renderTs.filter((x) => x >= t0 && x < t0 + 2500);
          const rects1 = window.__rects?.() ?? {};
          const moved = Object.keys(rects1).filter((k) => rects0?.[k] !== rects1[k]).map((k) => `${k} ${rects0?.[k] ?? '-'} -> ${rects1[k]}`);
          const out = [];
          for (let i = 0; i < marks.length; i++) {
            const a = marks[i].t, b = i + 1 < marks.length ? marks[i + 1].t : Infinity;
            out.push(`${marks[i].id}@${Math.round(a - t0)}+${rends.filter((x) => x >= a && x < b).length}`);
          }
          return { renders: rends.length, marks: out, idle: q.idleTs.filter((x) => x >= t0 && x < t0 + 2500).length, at: rends.map((x) => Math.round(x - t0)), moved };
        }, { t0, rects0 });
        result.renderTrace ??= [];
        result.renderTrace.push({ mode, ...trace });
      }
      await wait(2500);
    }
    const row = { mode, refreshes: costs.length, medianMs: r1(median(costs)), p90Ms: r1(pct(costs, 0.9)), maxMs: r1(Math.max(...costs)), rendersPerUpdate: r1(renders.reduce((s, x) => s + x, 0) / renders.length) };
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop'), dt = {};
      profile.samples.forEach((id, i) => { dt[id] = (dt[id] || 0) + (profile.timeDeltas[i] || 0); });
      const by = {};
      for (const n of profile.nodes) { const ms = (dt[n.id] || 0) / 1000; if (!ms) continue; const f = n.callFrame, k = `${f.functionName || '(anon)'} ${(f.url || '').replace(/^https?:\/\/[^/]+/, '')}:${f.lineNumber + 1}`; by[k] = (by[k] || 0) + ms; }
      row.profileTop = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${Math.round(v)} ms  ${k}`);
    }
    result.refresh.push(row);
    if (row.p90Ms > BUDGET.refreshMs) fail(`${mode} refresh`, `p90 ${row.p90Ms} ms of main-thread time in handlers and timers (budget ${BUDGET.refreshMs} ms), median ${row.medianMs} ms`);
  }
  await t.context.close();
  // ---- entering Go: location on and location off
  if (MODES.includes('go')) for (const location of [true, false]) {
    const e = await open({ location });
    await e.page.evaluate(() => { window.__q.moves.length = 0; });
    await e.page.click(modeButton.go);
    await wait(1500);
    await quiet(e.page, 3000);
    const moves = await e.page.evaluate(() => window.__q.moves.length);
    result.entering.push({ location: location ? 'on' : 'off', cameraMoves: moves });
    if (moves > BUDGET.cameraMoves) fail(`entering Go, location ${location ? 'on' : 'off'}`, `${moves} camera moves (budget ${BUDGET.cameraMoves})`);
    await e.context.close();
  }
} catch (error) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ ...result, error: String(error?.stack || error) }, null, 1));
  console.error(`interaction: the check could not run: ${error?.message || error}`);
  await stop(browser, 2);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
const line = (s) => console.log(s);
line(`interaction check, CPU x${CPU}, ${rows0.length} recorded vehicles, theme: ${THEME}`);
for (const s of result.scenarios) {
  const g = Object.values(s.gestures);
  line(`  ${s.mode.padEnd(7)} z${String(s.zoom).padEnd(4)} frame gap p95 ${Math.max(...g.map((x) => x.p95))} ms, worst ${Math.max(...g.map((x) => x.max))} ms; long tasks ${g.reduce((a, x) => a + x.longTasks, 0)} (ours ${g.reduce((a, x) => a + x.longOurs, 0)}, longest ${Math.max(...g.map((x) => x.longestMs))} ms)` + (s.offscreen ? `; off-screen missing ${s.offscreen.missing}/${s.offscreen.ring}` : '') + (s.moved ? `; moved in pan ${s.moved.duringPan}/${s.moved.vehicles}` : ''));
  if (DUMP_LONG) for (const [name, x] of Object.entries(s.gestures)) for (const l of x.longDump ?? [])
    line(`    dump ${s.mode} z${s.zoom} ${name} +${l.at} ms: task ${l.ms} ms; first overlapping frame ${l.firstOursMs} ms ours, largest ${l.maxOursMs} ms (${l.maxByName.join('; ') || 'no first-party script'})`);
}
for (const r of result.refresh) line(`  ${r.mode} refresh (message + timers, 2.5 s after a push): median ${r.medianMs} ms, p90 ${r.p90Ms} ms, max ${r.maxMs} ms, ${r.rendersPerUpdate} redraws per update`);
if (TRACE) for (const x of result.renderTrace ?? []) line(`  ${x.mode} trace: ${x.renders} renders at [${x.at.join(",")}], ${x.idle} idle; ${x.marks.join(" ")}; moved: ${x.moved.join(" | ")}`);
for (const e of result.entering) line(`  entering Go, location ${e.location}: ${e.cameraMoves} camera move(s)`);
if (result.failures.length) { line(`FAILED (${result.failures.length}):`); result.failures.forEach((f) => line(`  - ${f}`)); } else line('PASSED: every budget holds');
line(`result: ${OUT}`);
await stop(browser, result.failures.length ? 1 : 0);