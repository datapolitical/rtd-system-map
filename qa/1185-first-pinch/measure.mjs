// #1185: the first pinch after ready, on a slower phone.
//
//   PORT=8790 node qa/1185-first-pinch/measure.mjs [--cpu 4] [--theme light] [--reps 3]
//     [--url http://127.0.0.1:8790] [--wait 300] [--out FILE]
//
// Opens the site at the opening view, waits for "ready" (sheetsReady = the first
// drawn sheet), waits `--wait` ms more, then makes a two-finger pinch with CDP
// touch events. A second pinch follows once the map settles, so the first one can
// be compared with a later one on the same page. Records long tasks (with their
// LoAF script attribution), frame gaps, and what the handoff/program prewarm were
// doing at the time.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = (arg('url', `http://127.0.0.1:${process.env.PORT ?? 8790}`)).replace(/\/$/, '');
const CPU = Number(arg('cpu', '4'));
const THEME = arg('theme', 'light');
const REPS = Number(arg('reps', '3'));
const WAIT = Number(arg('wait', '300'));
const OUT = arg('out', '');
const HASH = arg('hash', '');
const PREJUMP = arg('prejump', '');
const FAULTS = arg('faults', 'on') !== 'off';
const PINCHES = Number(arg('pinches', '2'));
const STEPS = Number(arg('steps', '8'));
const NET = arg('net', 'none');
const SHOTS = arg('shots', '');
const PREPINCH = arg('prepinch', '');
const FROM = Number(arg('from', '40'));
const TO = Number(arg('to', '100'));

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

const browser = await chromium.launch({ args: chromiumArgs() });
const each = async (fn) => {
  const reps = [];
  for (let rep = 1; rep <= REPS; rep++) reps.push(await fn(rep));
  return reps;
};
const r1 = (n) => Math.round(n * 10) / 10;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };

async function pinch(context, page, { center = { x: 195, y: 400 }, from = 40, to = 100, steps = 8 } = {}) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const taskMs = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
  const tasks0 = await taskMs();
  const points = (half) => [{ x: center.x - half, y: center.y, id: 1 }, { x: center.x + half, y: center.y, id: 2 }];
  const t0 = await page.evaluate(() => { window.__pinchMark = { start: performance.now(), end: null }; return window.__pinchMark.start; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
  for (let i = 1; i <= steps; i++) {
    const half = from + ((to - from) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(half) });
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // The frames that apply the last zoom step come just after touchend.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const t1 = await page.evaluate(() => { window.__pinchMark.end = performance.now(); return window.__pinchMark.end; });
  const tasks = (await taskMs()) - tasks0;
  await cdp.detach();
  return { t0, t1, tasks: Math.round(tasks), span: Math.round(t1 - t0) };
}

async function read(page, t0, t1) {
  await page.waitForTimeout(250);
  return page.evaluate(({ t0, t1 }) => {
    const q = window.__q;
    const frames = q.raf.filter((t) => t >= t0 && t <= t1 + 300);
    const gaps = frames.slice(1).map((t, i) => t - frames[i]);
    const firstParty = (scripts) => scripts.filter((s) => s.u && s.u.startsWith(location.origin) && !/\/vendor\//.test(s.u));
    const fpMs = (e) => firstParty(e.scripts).reduce((t, s) => t + s.d, 0);
    const inWindow = (e) => e.s < t1 + 100 && e.s + e.d > t0;
    const loaf = q.loaf.filter(inWindow);
    const long = q.long.filter(inWindow).map((e) => {
      const over = loaf.filter((x) => x.s <= e.s + e.d && x.s + x.d >= e.s);
      const best = over.length ? over.reduce((a, b) => (fpMs(b) > fpMs(a) ? b : a)) : null;
      return {
        at: Math.round(e.s - t0), ms: Math.round(e.d),
        oursMs: best ? Math.round(fpMs(best)) : 0,
        by: best ? [...new Set(firstParty(best.scripts).sort((a, b) => b.d - a.d).map((s) => `${(s.u || '').replace(location.origin, '')} ${s.f || s.i || ''}`.trim()))].slice(0, 6) : [],
        all: best ? [...new Set(best.scripts.filter((s) => s.u).sort((a, b) => b.d - a.d).map((s) => `${(s.u || '').replace(location.origin, '')} ${s.f || s.i || ''} ${Math.round(s.d)}`.trim()))].slice(0, 8) : [],
      };
    });
    const marks = q.marks.filter((m) => m.t >= t0 && m.t <= t1 + 100);
    return {
      frames: frames.length,
      p50: gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor((gaps.length - 1) * 0.5)] : 0,
      p90: gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor((gaps.length - 1) * 0.9)] : 0,
      p95: gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor((gaps.length - 1) * 0.95)] : 0,
      max: gaps.length ? Math.max(...gaps) : 0,
      over50: gaps.filter((g) => g > 50).length,
      long: long.length,
      longest: Math.max(0, ...long.map((l) => l.ms)),
      tasks: long,
      marks,
      idleCb: q.idleCb.filter((c) => c.s >= t0 && c.s <= t1 + 500),
      zoom: q.zoom,
    };
  }, { t0, t1 });
}

const reps = await each(async (rep) => {
  const context = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, serviceWorkers: 'block', colorScheme: THEME });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const q = window.__q = { long: [], loaf: [], raf: [], marks: [], zoom: [], idleCb: [] };
    const ric = window.requestIdleCallback?.bind(window);
    if (ric) window.requestIdleCallback = (cb, opts) => ric((deadline) => { const t = performance.now(); try { return cb(deadline); } finally { window.__q.idleCb.push({ s: t, ms: performance.now() - t, src: String(cb).replace(/\s+/g, ' ').slice(0, 110) }); } }, opts);
    new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true });
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({ s: e.startTime, d: e.duration, scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, d: x.duration, f: x.sourceFunctionName, i: x.invoker })) }))).observe({ type: 'long-animation-frame', buffered: true });
    } catch { q.noLoaf = true; }
    let last = '';
    const tick = (t) => {
      q.raf.push(t);
      try {
        const map = window.sheetsMap;
        if (map) {
          const zoom = Math.round(map.getZoom() * 1000) / 1000;
          const warm = window.__programWarm?.state?.();
          const debug = window.__handoffDebug?.();
          const key = `${zoom}|${debug?.active}|${debug?.target}|${debug?.rest}|${debug?.settling}|${warm?.queued}|${warm?.pending}`;
          if (key !== last) {
            last = key;
            q.marks.push({ t: Math.round(t), zoom, active: debug?.active ?? null, target: debug?.target ?? null, rest: debug?.rest ?? null, settling: debug?.settling ?? null, layers: map.getStyle()?.layers?.length ?? 0, queued: warm?.queued ?? null, pending: warm?.pending ?? null });
          }
        }
      } catch { /* best effort */ }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto(`${BASE}/?theme=${THEME}${FAULTS ? '' : '&faults=off'}${HASH}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 120000 });
  if (PREJUMP) {
    const back = await page.evaluate(() => window.sheetsMap.getZoom());
    await page.evaluate((zoom) => { window.sheetsMap.jumpTo({ zoom }); }, Number(PREJUMP));
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 120000 });
    await page.evaluate((zoom) => { window.sheetsMap.jumpTo({ zoom }); }, back);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 120000 });
  }
  await page.waitForTimeout(WAIT);
  const cdp = await context.newCDPSession(page);
  if (NET !== 'none') {
    await cdp.send('Network.enable');
    const profile = NET === 'slow' ? { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 } : { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 750e3 / 8 };
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...profile });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  if (PREPINCH) {
    await pinch(context, page, { from: FROM, to: Number(PREPINCH) });
    await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 60000 });
    await page.waitForTimeout(800);
  }
  const windows = [];
  for (let i = 0; i < PINCHES; i++) {
    if (i) { await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 60000 }); await page.waitForTimeout(800); }
    const w = await pinch(context, page, { from: FROM, to: TO, steps: STEPS });
    w.read = await read(page, w.t0, w.t1);
    if (SHOTS && i === 0) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${THEME}-pinch-end.png` });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/${THEME}-rest.png` });
    }
    windows.push(w);
  }
  const out = {};
  for (let i = 0; i < windows.length; i++) out[i ? `p${i + 1}` : 'first'] = { ...windows[i].read, taskMs: windows[i].tasks, span: windows[i].span };
  await context.close();
  return out;
});

const summary = {
  cpu: CPU, theme: THEME, wait: WAIT, reps: reps.length,
  first: {
    long: median(reps.map((r) => r.first.long)), taskMs: median(reps.map((r) => r.first.taskMs)), longest: median(reps.map((r) => r.first.longest)),
    over50: median(reps.map((r) => r.first.over50)), p90: r1(median(reps.map((r) => r.first.p90))), p95: r1(median(reps.map((r) => r.first.p95))),
  },
  second: {
    long: median(reps.map((r) => (r.p2 ?? r.first).long)), longest: median(reps.map((r) => (r.p2 ?? r.first).longest)),
    over50: median(reps.map((r) => (r.p2 ?? r.first).over50)), p95: r1(median(reps.map((r) => (r.p2 ?? r.first).p95))),
  },
  reps,
};
if (OUT) { mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, JSON.stringify(summary, null, 1)); }
console.log(JSON.stringify({ cpu: summary.cpu, theme: summary.theme, first: summary.first, second: summary.second }, null, 1));
console.log(JSON.stringify(reps.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.tasks]))), null, 1));
await browser.close();
