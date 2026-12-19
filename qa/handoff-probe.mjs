// What a drawing handoff costs, and whether it throws.
//
//   node qa/handoff-probe.mjs [--url URL] [--sweeps 4] [--out FILE]
//
// Serves public/ (unless --url) and opens Chromium at Union Station on a phone
// viewport with the real GPU. Warm-up: settle at z15. Then, per sweep, one 2 s
// easeTo out (z15 -> z11) and one back in, recording every rAF frame's time,
// zoom, isStyleLoaded(), active/target drawing and whether the camera sits in a
// drawing's fade window (atEdge). It also wraps setStyle/addLayer/removeLayer to
// count them: if a handoff really rebuilds the style, that count is not zero.
//
// It answers two questions:
//  - why isStyleLoaded() is false at a handoff: which MapLibre calls run, how
//    long it stays false, and whether frames in that time are slower or dropped;
//  - whether the MapLibre page error `Cannot read properties of undefined
//    (reading 'updateData')` reproduces: every pageerror/console error is kept,
//    across all sweeps.
//
// Prints one JSON object (and writes it with --out).
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from './perf/browser-args.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const SWEEPS = Number(arg('sweeps', 4));
const OUT = arg('out', null);
const PORT = Number(process.env.PORT ?? 8788);
const UNION = { lat: 39.75291, lon: -105.00006 };
let BASE = arg('url', process.env.CHECK_URL ?? '');
let server = null;
if (!BASE) {
  BASE = `http://127.0.0.1:${PORT}`;
  server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
  process.on('exit', () => { try { server?.kill(); } catch {} });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('serve-range did not start')), 15000);
    server.stdout.on('data', (d) => { if (/serve-range/.test(String(d))) { clearTimeout(t); resolve(); } });
    server.on('exit', (code) => reject(new Error(`serve-range exited ${code}`)));
  });
}
BASE = BASE.replace(/\/$/, '');

const pct = (values, p) => { if (!values.length) return null; const a = [...values].sort((x, y) => x - y); return +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(1); };
const mean = (values) => values.length ? +(values.reduce((s, v) => s + v, 0) / values.length).toFixed(1) : null;

const browser = await chromium.launch({ args: chromiumArgs() });
const errors = [];
const result = { union: UNION, sweeps: SWEEPS, runs: [] };
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message ?? e).slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`); });
  await page.goto(`${BASE}/?theme=light#15/${UNION.lat}/${UNION.lon}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);

  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const record = await page.evaluate(async ({ direction }) => {
      const m = window.sheetsMap;
      const calls = { setStyle: 0, addLayer: 0, removeLayer: 0, updateSources: 0 };
      if (!window.__probeWrapped) {
        window.__probeWrapped = true;
        const wrap = (obj, name) => { const original = obj[name].bind(obj); obj[name] = (...args) => { window.__probeCalls[name]++; return original(...args); }; };
        window.__probeCalls = calls;
        wrap(m, 'setStyle'); wrap(m, 'addLayer'); wrap(m, 'removeLayer');
        wrap(m.style, '_updateSources');
      }
      window.__probeCalls.setStyle = 0; window.__probeCalls.addLayer = 0; window.__probeCalls.removeLayer = 0; window.__probeCalls.updateSources = 0;
      const frames = [];
      let stop = false;
      const tick = (now) => {
        const d = window.__handoffDebug?.() ?? {};
        frames.push({ t: now, zoom: m.getZoom(), styleLoaded: m.isStyleLoaded(), loaded: m.loaded(), active: d.active ?? null, target: d.target ?? null, atEdge: Boolean(d.atEdge) });
        if (!stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const from = direction === 'out' ? 15 : 11;
      const to = direction === 'out' ? 11 : 15;
      m.jumpTo({ zoom: from });
      await new Promise((r) => m.once('idle', r));
      const start = performance.now();
      m.easeTo({ zoom: to, duration: 2000, essential: true });
      await new Promise((r) => m.once('moveend', r));
      const end = performance.now();
      stop = true;
      await new Promise(requestAnimationFrame);
      const inside = frames.filter((f) => f.t >= start && f.t <= end);
      const intervals = inside.slice(1).map((f, i) => f.t - inside[i].t);
      const unloaded = inside.filter((f) => !f.styleLoaded);
      const loaded = inside.filter((f) => f.styleLoaded);
      const edge = inside.filter((f) => f.atEdge);
      const per = (list) => list.slice(1).map((f, i) => f.t - list[i].t);
      return {
        direction, durationMs: Math.round(end - start), frames: inside.length,
        calls: { ...window.__probeCalls },
        styleNotLoadedFrames: unloaded.length, styleNotLoadedShare: +(unloaded.length / inside.length).toFixed(2),
        intervals: { all: intervals.map((v) => +v.toFixed(1)), unloaded: per(unloaded).map((v) => +v.toFixed(1)), loaded: per(loaded).map((v) => +v.toFixed(1)), edge: per(edge).map((v) => +v.toFixed(1)) },
        atEdgeFrames: edge.length,
        activeDrawings: [...new Set(inside.map((f) => f.active))],
      };
    }, { direction: sweep % 2 === 0 ? 'out' : 'in' });
    record.interval = {
      all: { mean: mean(record.intervals.all), p95: pct(record.intervals.all, 0.95) },
      unloaded: { mean: mean(record.intervals.unloaded), p95: pct(record.intervals.unloaded, 0.95) },
      loaded: { mean: mean(record.intervals.loaded), p95: pct(record.intervals.loaded, 0.95) },
      edge: { mean: mean(record.intervals.edge), p95: pct(record.intervals.edge, 0.95) },
    };
    delete record.intervals;
    result.runs.push(record);
    await page.waitForTimeout(500);
  }
  result.errors = [...new Set(errors)];
  result.updateDataErrors = errors.filter((e) => /updateData/.test(e));
  await context.close();
} finally {
  await browser.close();
  server?.kill();
}
const text = JSON.stringify(result, null, 1);
console.log(text);
if (OUT) await writeFile(OUT, text);
