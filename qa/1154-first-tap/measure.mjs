// First tap after the map is ready (#1154): how long is it before the tap is handled, and what
// is the main thread doing then?
//   1. Serves public/ on PORT (8788) with range support (qa/perf/serve-range.mjs).
//   2. Chromium on the Mac's real GPU (qa/perf/browser-args.mjs), iPhone 14 size, CPU slowed (--cpu).
//   3. Waits for sheetsready (the first drawn sheet), then sends exactly one real touch tap
//      --delay ms later, and records in the page:
//      event-timing entries for that tap (input delay = processingStart - startTime, duration),
//      long tasks and long-animation-frame entries around it, when the map's click handler ran,
//      when the card opened, resource timing for the tap-time modules, and the named marks.
// Usage: node qa/1154-first-tap/measure.mjs [--cpu 4] [--theme light|dark] [--delay 0]
//        [--out FILE] [--settle 3000] [--limit 120]
// Prints a summary; the full record goes to --out (default qa/.scratch/1154/run.json).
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
const CPU = Number(arg('cpu', 1));
const THEME = arg('theme', 'light');
const DELAY = Number(arg('delay', 0));
const SETTLE = Number(arg('settle', 3000));
const LIMIT = Number(arg('limit', 120)) * 1000;
const OUT = path.resolve(arg('out', path.join(ROOT, `qa/.scratch/1154/run-cpu${CPU}-${THEME}-d${DELAY}.json`)));
const PROFILE = process.argv.includes('--profile');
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
  log(`context ready, cpu ${CPU}x, theme ${THEME}, tap ${DELAY} ms after sheetsready`);

  await page.addInitScript(() => {
    const q = (window.__tapq = { taps: [], events: [], long: [], loaf: [], handles: [], card: [], imports: [], marks: [] });
    const now = () => performance.now();
    addEventListener('sheetsready', () => performance.mark('qa:sheetsready'), { once: true });
    addEventListener('pointerdown', (e) => q.taps.push({ t: e.timeStamp, x: Math.round(e.clientX), y: Math.round(e.clientY), type: e.pointerType }), { capture: true, passive: true });
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => q.events.push({ name: e.name, s: e.startTime, p: e.processingStart, d: e.duration }))).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch {}
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true }); } catch {}
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({
        s: e.startTime, d: e.duration, blocking: e.blockingDuration, render: e.renderStart, layout: e.styleAndLayoutStart, firstUI: e.firstUIEventTimestamp,
        scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, f: x.sourceFunctionName, d: x.duration, inv: x.invoker, invType: x.invokerType })).sort((a, b) => b.d - a.d),
      }))).observe({ type: 'long-animation-frame', buffered: true });
    } catch { q.noLoaf = true; }
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (/pick|say|live-phrases|key|locate|address|faults|departures/.test(e.name)) q.imports.push({ name: e.name, start: e.startTime, end: e.responseEnd, dur: e.duration }); })).observe({ type: 'resource', buffered: true });
    } catch {}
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

  await page.goto(`${BASE}/?qa=1`, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000, polling: 'raf' });
  if (DELAY > 0) await page.waitForTimeout(DELAY);
  if (PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start'); }
  const tapAt = Date.now();
  log('tapping');
  await page.touchscreen.tap(195, 422).catch(() => {});
  await page.waitForTimeout(SETTLE);
  const profile = PROFILE ? await cdp.send('Profiler.stop') : null;
  const record = await page.evaluate(() => {
    const q = window.__tapq;
    return {
      ...q,
      marks: performance.getEntriesByType('mark').filter((m) => /^rtd:|^qa:/.test(m.name)).map((m) => ({ name: m.name, t: m.startTime })),
      nav: performance.getEntriesByType('navigation').map((n) => ({ start: n.startTime, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, response: n.responseStart })),
      counts: window.__layerCounts ?? null,
      gl: (() => { try { const c = document.createElement('canvas').getContext('webgl2'); const x = c.getExtension('WEBGL_debug_renderer_info'); return x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER); } catch (e) { return String(e); } })(),
    };
  });
  record.tapWall = tapAt;
  const r1 = (n) => Math.round(n * 10) / 10;
  const readyAt = record.marks.find((m) => m.name === 'qa:sheetsready')?.t ?? record.marks.find((m) => m.name === 'rtd:load')?.t ?? 0;
  const tap = record.taps[0];
  const around = record.events.filter((e) => e.s >= (tap?.t ?? 0) - 50 && e.s <= (tap?.t ?? 0) + 1500);
  const cardOpen = record.card.find((c) => !c.hidden);
  const summary = {
    cpu: CPU, theme: THEME, delay: DELAY, gl: record.gl,
    sheetsready: r1(readyAt),
    tapAt: tap ? r1(tap.t) : null, tapAfterReady: tap ? r1(tap.t - readyAt) : null,
    tapEvents: around.map((e) => ({ name: e.name, at: r1(e.s), inputDelay: r1(e.p - e.s), dur: r1(e.d) })),
    clickHandlerAt: record.handles.map(r1),
    cardOpenedAt: cardOpen ? r1(cardOpen.t) : null,
    tapToCard: tap && cardOpen ? r1(cardOpen.t - tap.t) : null,
    longTasksNearTap: record.long.filter((l) => l.s + l.d >= (tap?.t ?? 0) - 100 && l.s <= (tap?.t ?? 0) + 1500).map((l) => `${r1(l.s)}: ${r1(l.d)} ms`),
    loafNearTap: record.loaf.filter((l) => l.s + l.d >= (tap?.t ?? 0) - 100 && l.s <= (tap?.t ?? 0) + 1500).map((l) => ({ s: r1(l.s), d: r1(l.d), blocking: r1(l.blocking || 0), firstUI: l.firstUI == null ? null : r1(l.firstUI), scripts: l.scripts.slice(0, 4).map((s) => `${r1(s.d)} ${s.u?.replace(/^.*\/public\//, '') || '?'} ${s.f || ''}`) })),
    imports: record.imports.map((i) => `${i.name.replace(/^.*\/public\//, '')} ${r1(i.start)}-${r1(i.end)}`),
    marks: record.marks.map((m) => `${m.name} ${r1(m.t)}`),
  };
  if (profile) {
    const byId = new Map(profile.profile.nodes.map((n) => [n.id, n]));
    const self = new Map();
    for (const id of profile.profile.samples) {
      const n = byId.get(id); if (!n) continue;
      const cf = n.callFrame;
      const key = `${(cf.url || '').replace(/^.*\/public\//, '')} ${cf.functionName || '(anonymous)'}`;
      self.set(key, (self.get(key) || 0) + 0.25);
    }
    summary.topSelf = [...self].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, ms]) => `${r1(ms)} ms ${k}`);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ ...record, summary }, null, 1));
  log(`record written to ${OUT}`);
  console.log(JSON.stringify(summary, null, 1));
  await stop(0);
} catch (error) {
  console.error(error);
  await stop(2);
}
