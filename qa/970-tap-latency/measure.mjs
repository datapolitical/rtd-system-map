// Tap latency during and just after load (#970): how late does a tap answer, and what blocks it?
//   1. Serves public/ on PORT (8788) with range support (qa/perf/serve-range.mjs).
//   2. Chromium on the Mac's real GPU (qa/perf/browser-args.mjs), iPhone 14 size, CPU slowed (--cpu 4).
//   3. Taps the map on a ring from the first moments of the load through 8 s after it, and records, in the page:
//      event-timing entries for each tap (input delay = processingStart - startTime, and duration),
//      long tasks and long-animation-frame entries with their scripts, when the map's own click handler ran,
//      when the card appeared, and the named marks (rtd:main, rtd:map-made, rtd:load, rtd:idle).
//   4. A CDP CPU profile of the same window, summarised by script and function (self time).
// Usage: node qa/970-tap-latency/measure.mjs [--cpu 4] [--theme light|dark] [--out FILE] [--settle 6000] [--limit 150]
// Prints a summary; the full record goes to --out (default qa/.scratch/970/run.json).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port } from '../../scripts/lib/ports.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const CPU = Number(arg('cpu', 4));
const THEME = arg('theme', 'light');
const SETTLE = Number(arg('settle', 6000));
const LIMIT = Number(arg('limit', 150)) * 1000; // whole run, so a stuck page cannot hold the job
const OUT = path.resolve(arg('out', path.join(ROOT, 'qa/.scratch/970/run.json')));
const PROFILE_OUT = arg('profile-out', null); // optional: keep the raw CDP CPU profile for line-level attribution
const PORT = port('PORT', 8788);
const BASE = `http://127.0.0.1:${PORT}`;
const log = (s) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

log(`serving public/ on ${PORT}`);
const server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 100)); }

log('launching chromium (real GPU)');
const browser = await chromium.launch({ args: chromiumArgs() });
let done = false;
const watchdog = setTimeout(() => {
  if (done) return;
  console.error(`watchdog: ${LIMIT / 1000}s limit reached; stopping`);
  try { browser.process()?.kill('SIGKILL'); } catch {}
  try { server.kill(); } catch {}
  process.exit(3);
}, LIMIT);
const stop = async (code) => { done = true; clearTimeout(watchdog); await browser.close().catch(() => {}); server.kill(); process.exit(code); };

try {
  const { defaultBrowserType, ...phone } = devices['iPhone 14'];
  const context = await browser.newContext({ ...phone, serviceWorkers: 'block', colorScheme: THEME });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  log(`context ready, cpu ${CPU}x, theme ${THEME}`);

  await page.addInitScript(() => {
    const q = (window.__tapq = { taps: [], events: [], long: [], loaf: [], handles: [], card: [], raf: [] });
    const now = () => performance.now();
    addEventListener('pointerdown', (e) => q.taps.push({ t: e.timeStamp, x: Math.round(e.clientX), y: Math.round(e.clientY), type: e.pointerType }), { capture: true, passive: true });
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => q.events.push({ name: e.name, s: e.startTime, p: e.processingStart, d: e.duration }))).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch {}
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true }); } catch {}
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({
        s: e.startTime, d: e.duration, blocking: e.blockingDuration, render: e.renderStart, layout: e.styleAndLayoutStart,
        firstUI: e.firstUIEventTimestamp,
        scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, f: x.sourceFunctionName, d: x.duration, inv: x.invoker, invType: x.invokerType, forced: x.forcedStyleAndLayoutDuration })).sort((a, b) => b.d - a.d),
      }))).observe({ type: 'long-animation-frame', buffered: true });
    } catch { q.noLoaf = true; }
    const tick = (t) => { q.raf.push(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const watchMap = () => {
      const m = window.sheetsMap;
      if (m && !m.__tapWatch) { m.__tapWatch = true; m.on('click', () => q.handles.push(now())); }
      if (!window.sheetsMap) requestAnimationFrame(watchMap);
    };
    requestAnimationFrame(watchMap);
    addEventListener('DOMContentLoaded', () => {
      const card = document.getElementById('card');
      if (!card) return;
      new MutationObserver(() => q.card.push({ t: now(), hidden: card.hidden })).observe(card, { attributes: true, attributeFilter: ['hidden'] });
    });
  });

  await cdp.send('Profiler.start');
  const t0 = Date.now();
  log('navigating');
  await page.goto(`${BASE}/?qa=1`, { waitUntil: 'commit', timeout: 120000 });
  const loaded = page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 120000 }).then(() => true, () => true);
  let loadedAt = null;
  const ring = (i) => {
    const a = (i * 2.399963) % (Math.PI * 2);
    return [195 + 90 * Math.cos(a), 422 + 120 * Math.sin(a)];
  };
  let i = 0, taps = 0;
  const tap = async () => { const [x, y] = ring(i++); taps++; await page.touchscreen.tap(x, y).catch(() => {}); };
  while (loadedAt === null && Date.now() - t0 < 60000) {
    await tap();
    if (await Promise.race([loaded, new Promise((r) => setTimeout(() => r(false), 0))])) { loadedAt = Date.now(); break; }
    await new Promise((r) => setTimeout(r, 400));
  }
  log(`load complete after ${taps} taps (${((loadedAt ?? Date.now()) - t0) / 1000}s); tapping just after`);
  if (loadedAt !== null) {
    for (const after of [0, 300, 600, 1000, 1500, 2000, 3000, 4000, 6000, 8000]) {
      const wait = after - (Date.now() - loadedAt);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      await tap();
    }
  }
  log('taps done; settling');
  await page.waitForTimeout(SETTLE);
  log('stopping profile and reading the record');
  const profile = await cdp.send('Profiler.stop');
  const record = await page.evaluate(() => {
    const q = window.__tapq;
    return {
      ...q,
      marks: performance.getEntriesByType('mark').map((m) => ({ name: m.name, t: m.startTime })),
      nav: performance.getEntriesByType('navigation').map((n) => ({ start: n.startTime, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, response: n.responseStart })),
      paints: performance.getEntriesByType('paint').map((p) => ({ name: p.name, t: p.startTime })),
      gl: (() => { try { const c = document.createElement('canvas').getContext('webgl2'); const x = c.getExtension('WEBGL_debug_renderer_info'); return x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER); } catch (e) { return String(e); } })(),
    };
  });

  const r1 = (n) => Math.round(n * 10) / 10;
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const p90 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.9))] : 0; };
  // "During load" ends when the map itself is ready (rtd:load, the first drawn sheet), not at the
  // document's load event, which fires earlier.
  const loadAt = record.marks.find((m) => m.name === 'rtd:load')?.t || record.nav[0]?.load || 0;
  const delays = record.events.filter((e) => e.name === 'pointerdown' || e.name === 'pointerup' || e.name === 'click').map((e) => ({ name: e.name, at: r1(e.s), delay: r1(e.p - e.s), dur: r1(e.d) }));
  const during = delays.filter((e) => e.at < loadAt);
  const justAfter = delays.filter((e) => e.at >= loadAt && e.at < loadAt + 4000);
  const VENDOR = /\/vendor\//;
  const scriptRows = new Map();
  for (const l of record.loaf) for (const s of l.scripts) {
    if (!s.u) continue;
    const key = `${VENDOR.test(s.u) ? 'vendor' : 'ours'} ${s.u} ${s.f || '?'}`;
    const row = scriptRows.get(key) ?? { ms: 0, n: 0 };
    row.ms += s.d; row.n++;
    scriptRows.set(key, row);
  }
  const topScripts = [...scriptRows].sort((a, b) => b[1].ms - a[1].ms).slice(0, 15).map(([k, v]) => `${r1(v.ms)} ms (${v.n}) ${k.replace(BASE, '')}`);
  const byId = new Map(profile.profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  for (const id of profile.profile.samples) {
    const n = byId.get(id);
    if (!n) continue;
    const cf = n.callFrame;
    const key = `${(cf.url || '').replace(BASE, '')} ${cf.functionName || '(anonymous)'}`;
    self.set(key, (self.get(key) || 0) + 0.25);
  }
  const topSelf = [...self].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, ms]) => `${r1(ms)} ms ${k}`);
  const summary = {
    cpu: CPU, theme: THEME, gl: record.gl, loadAt: r1(loadAt), taps: record.taps.length,
    tapInputDelay: {
      duringLoad: { n: during.length, median: r1(median(during.map((e) => e.delay))), p90: r1(p90(during.map((e) => e.delay))), worst: r1(Math.max(0, ...during.map((e) => e.delay))) },
      justAfterLoad: { n: justAfter.length, median: r1(median(justAfter.map((e) => e.delay))), p90: r1(p90(justAfter.map((e) => e.delay))), worst: r1(Math.max(0, ...justAfter.map((e) => e.delay))) },
    },
    longTasks: { n: record.long.length, totalMs: r1(record.long.reduce((s, l) => s + l.d, 0)), worst: [...record.long].sort((a, b) => b.d - a.d).slice(0, 8).map((l) => `${r1(l.s)}: ${r1(l.d)} ms`) },
    loaf: { n: record.loaf.length, totalMs: r1(record.loaf.reduce((s, l) => s + l.d, 0)), blockingMs: r1(record.loaf.reduce((s, l) => s + (l.blocking || 0), 0)) },
    mapClickHandlers: record.handles.map(r1),
    card: record.card.map((c) => `${r1(c.t)} ${c.hidden ? 'closed' : 'open'}`),
    marks: record.marks.map((m) => `${m.name} ${r1(m.t)}`),
    topScripts,
    topSelf,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ ...record, summary }, null, 1));
  if (PROFILE_OUT) fs.writeFileSync(path.resolve(PROFILE_OUT), JSON.stringify(profile));
  log(`record written to ${OUT}`);
  console.log(JSON.stringify(summary, null, 1));
  await stop(0);
} catch (error) {
  console.error(error);
  await stop(2);
}
