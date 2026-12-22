// First tap after the map is ready (#1154), in a batch: every delay, theme and rep in one
// browser session, so a before/after pair runs on the same runner.
//   node qa/1154-first-tap/run.mjs [--cpu 4] [--reps 5] [--delays 500,1000,2000,5000]
//        [--themes light,dark] [--out qa/.scratch/1154/batch.json] [--tap 195,422]
// Serves public/ on PORT (8788). For each run: a fresh page, one real touch tap --delay ms
// after sheetsready, then records input delay (event timing processingStart - startTime),
// tap -> map click handler, tap -> card shown, tap -> first frame after the card (paint
// proxy), the resource timing of the tap-time modules, and long tasks / LoAFs around the tap.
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
const REPS = Number(arg('reps', 5));
const DELAYS = arg('delays', '500,1000,2000,5000').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const OUT = path.resolve(arg('out', path.join(ROOT, 'qa/.scratch/1154/batch.json')));
const [TX, TY] = arg('tap', '195,422').split(',').map(Number);
const PORT = port('PORT', 8788);
const BASE = `http://127.0.0.1:${PORT}`;
const log = (s) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

const server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ args: chromiumArgs() });
const records = [];
try {
  for (const theme of THEMES) for (const delay of DELAYS) for (let rep = 0; rep < REPS; rep++) {
    const { defaultBrowserType, ...phone } = devices['iPhone 14'];
    const context = await browser.newContext({ ...phone, serviceWorkers: 'block', colorScheme: theme });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await page.addInitScript(() => {
      const q = (window.__tapq = { tap: null, events: [], long: [], loaf: [], handles: [], card: [], raf: [], imports: [] });
      const now = () => performance.now();
      addEventListener('sheetsready', () => performance.mark('qa:sheetsready'), { once: true });
      addEventListener('pointerdown', (e) => { if (!q.tap) q.tap = { t: e.timeStamp, x: Math.round(e.clientX), y: Math.round(e.clientY), type: e.pointerType }; }, { capture: true, passive: true });
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => q.events.push({ name: e.name, s: e.startTime, p: e.processingStart, d: e.duration }))).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch {}
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: e.startTime, d: e.duration }))).observe({ type: 'longtask', buffered: true }); } catch {}
      try {
        new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({ s: e.startTime, d: e.duration, blocking: e.blockingDuration, scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, f: x.sourceFunctionName, d: x.duration })).sort((a, b) => b.d - a.d).slice(0, 3) }))).observe({ type: 'long-animation-frame', buffered: true });
      } catch {}
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (/pick|say|departures|live-phrases/.test(e.name)) q.imports.push({ name: e.name, start: e.startTime, end: e.responseEnd }); })).observe({ type: 'resource', buffered: true }); } catch {}
      const tick = (t) => { q.raf.push(t); if (q.raf.length < 4000) requestAnimationFrame(tick); };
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
    await page.goto(`${BASE}/?qa=1`, { waitUntil: 'commit', timeout: 120000 });
    await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000, polling: 'raf' });
    if (delay > 0) await page.waitForTimeout(delay);
    await page.touchscreen.tap(TX, TY).catch(() => {});
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const q = window.__tapq;
      const card = q.card.find((c) => !c.hidden);
      return {
        ...q,
        marks: performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:') || m.name === 'qa:sheetsready').map((m) => ({ name: m.name, t: m.startTime })),
      };
    });
    await context.close();
    const ready = r.marks.find((m) => m.name === 'qa:sheetsready')?.t ?? 0;
    const pd = r.events.find((e) => e.name === 'pointerdown');
    const card = r.card.find((c) => !c.hidden);
    const paint = card ? r.raf.find((t) => t >= card.t) ?? null : null;
    records.push({
      theme, delay, rep, ready,
      tapAfterReady: r.tap ? r.tap.t - ready : null,
      inputDelay: pd ? pd.p - pd.s : null,
      tapToHandler: r.handles[0] != null && r.tap ? r.handles[0] - r.tap.t : null,
      tapToCard: card && r.tap ? card.t - r.tap.t : null,
      tapToPaint: paint && r.tap ? paint - r.tap.t : null,
      imports: r.imports.map((i) => ({ name: i.name.split('/').pop(), start: Math.round(i.start), end: Math.round(i.end) })),
      longNearTap: r.long.filter((l) => l.s + l.d >= (r.tap?.t ?? 0) - 50 && l.s <= (r.tap?.t ?? 0) + 1000).map((l) => ({ s: Math.round(l.s), d: Math.round(l.d) })),
      loafNearTap: r.loaf.filter((l) => l.s + l.d >= (r.tap?.t ?? 0) - 50 && l.s <= (r.tap?.t ?? 0) + 1000).map((l) => ({ s: Math.round(l.s), d: Math.round(l.d), blocking: Math.round(l.blocking || 0), scripts: l.scripts.map((x) => `${Math.round(x.d)} ${x.u?.split('/').pop() || '?'} ${x.f || ''}`) })),
    });
    log(`${theme} ${delay}ms rep ${rep + 1}: input ${Math.round(records.at(-1).inputDelay ?? -1)} ms, card ${Math.round(records.at(-1).tapToCard ?? -1)} ms`);
  }
} finally {
  await browser.close();
  server.kill();
}
const round = (n) => n == null ? null : Math.round(n * 10) / 10;
const pct = (xs, p) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
const summary = {};
for (const theme of THEMES) for (const delay of DELAYS) {
  const rows = records.filter((r) => r.theme === theme && r.delay === delay);
  summary[`${theme} ${delay}ms`] = {
    n: rows.length,
    inputDelay: { p50: round(pct(rows.map((r) => r.inputDelay), 0.5)), p90: round(pct(rows.map((r) => r.inputDelay), 0.9)), worst: round(Math.max(...rows.map((r) => r.inputDelay ?? 0))) },
    tapToHandler: { p50: round(pct(rows.map((r) => r.tapToHandler), 0.5)), p90: round(pct(rows.map((r) => r.tapToHandler), 0.9)) },
    tapToCard: { p50: round(pct(rows.map((r) => r.tapToCard), 0.5)), p90: round(pct(rows.map((r) => r.tapToCard), 0.9)) },
    tapToPaint: { p50: round(pct(rows.map((r) => r.tapToPaint), 0.5)), p90: round(pct(rows.map((r) => r.tapToPaint), 0.9)) },
  };
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ cpu: CPU, tap: [TX, TY], records, summary }, null, 1));
console.log(JSON.stringify({ cpu: CPU, summary }, null, 1));
