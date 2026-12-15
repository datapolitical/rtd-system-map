// Issue #588 load-speed measurement: return visits at 390x844 Chromium, CPU 4x.
// Each rep: fresh context -> first visit (installs the service worker, linger) ->
// return visit in the same context (measured). Records the page marks
// (rtd:main / rtd:map-made / rtd:load / rtd:idle), long tasks and
// long-animation-frame script attribution inside map-made -> rtd:load, a CDP CPU
// profile of the return visit (optional, --profile), and a settled opening
// screenshot per run.
//   node qa/588-load/run.mjs --label before [--runs 5] [--themes light,dark] [--profile] [--out qa/588-load/before.json]
// Serves public/ itself on PORT (default 8788) unless --url is given.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port as envPort } from '../../scripts/lib/ports.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const has = (name) => process.argv.includes(`--${name}`);
const LABEL = arg('label', 'before');
const RUNS = Number(arg('runs', 5));
const THEMES = arg('themes', 'light,dark').split(',');
const OUT = path.resolve(arg('out', path.join(HERE, `${LABEL}.json`)));
const PROFILE = has('profile');
const CPU = Number(arg('cpu', 4));
const PORT = envPort('PORT', 8788);
const BASE = (arg('url', `http://127.0.0.1:${PORT}`)).replace(/\/$/, '');
let server = null;
if (!arg('url')) {
  server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
}
const stop = async (browser, code) => { await browser?.close().catch(() => {}); if (server) server.kill(); process.exit(code); };
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const tbt = (tasks) => tasks.reduce((sum, t) => sum + Math.max(0, t.d - 50), 0);

const browser = await chromium.launch({ args: chromiumArgs() });
const results = { label: LABEL, when: new Date().toISOString(), base: BASE, cpu: CPU, viewport: [390, 844], runs: [] };

const OBSERVER = () => {
  const q = window.__q588 = { long: [], loaf: [], raf: [] };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => q.loaf.push({
      s: Math.round(e.startTime), d: Math.round(e.duration),
      scripts: (e.scripts || []).map((x) => ({ u: x.sourceURL, d: Math.round(x.duration), f: x.sourceFunctionName || '', i: x.invoker || '' })),
    }))).observe({ type: 'long-animation-frame', buffered: true });
  } catch { q.noLoaf = true; }
  let last = performance.now();
  const tick = (t) => { q.raf.push({ s: Math.round(t), gap: Math.round(t - last) }); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
};

function profileSummary(profile, winEpochMs, wallStartMs) {
  const ts = profile.timeDeltas || [];
  // Sample i is at wallStartMs + (startTime + cumulative deltas - startTime), in epoch ms.
  const dt = {}, dtWin = {};
  let t = 0;
  (profile.samples || []).forEach((id, i) => {
    t += ts[i] || 0;
    const atMs = wallStartMs + t / 1000;
    dt[id] = (dt[id] || 0) + (ts[i] || 0) / 1000;
    if (winEpochMs && atMs >= winEpochMs[0] && atMs < winEpochMs[1]) dtWin[id] = (dtWin[id] || 0) + (ts[i] || 0) / 1000;
  });
  const agg = (d) => {
    const byFn = {}, byUrl = {};
    for (const n of profile.nodes || []) {
      const ms = d[n.id] || 0; if (!ms) continue;
      const f = n.callFrame; const u = (f.url || '(' + f.functionName + ')').replace(/^https?:\/\/[^/]+/, '') || '(inlined)';
      byUrl[u] = (byUrl[u] || 0) + ms;
      const k = `${f.functionName || '(anon)'} ${u}:${(f.lineNumber ?? 0) + 1}`;
      byFn[k] = (byFn[k] || 0) + ms;
    }
    const top = (o, n = 24) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ k, ms: Math.round(v) }));
    return { byUrl: top(byUrl), byFn: top(byFn), totalMs: Math.round(Object.values(d).reduce((a, b) => a + b, 0)) };
  };
  return { all: agg(dt), win: winEpochMs ? agg(dtWin) : null, startTime: profile.startTime, wallStartMs };
}

for (const themeName of THEMES) {
  for (let rep = 1; rep <= RUNS; rep++) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      browserName: 'chromium',
      colorScheme: themeName === 'dark' ? 'dark' : 'light',
    });
    // First visit: install the worker and its saved copies.
    const first = await ctx.newPage();
    first.on('pageerror', (e) => console.log('FIRST PAGEERROR', e.message));
    await first.goto(BASE + '/', { waitUntil: 'commit', timeout: 90000 });
    await first.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 50 });
    await first.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
    await first.waitForTimeout(3000);
    const firstInfo = await first.evaluate(async () => {
      const names = (await caches.keys()).filter((n) => n.startsWith('sheets-p-'));
      let saved = 0; for (const n of names) saved += (await (await caches.open(n)).keys()).length;
      return { saved, controlled: Boolean(navigator.serviceWorker?.controller) };
    }).catch((e) => ({ error: String(e) }));
    await first.close();

    // Return visit: measured, CPU slowed 4x.
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
    await page.addInitScript(OBSERVER);
    if (has('hold')) await page.addInitScript(() => { try { localStorage.setItem('hold588', '1'); } catch {} });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    let prof = null, profWallStart = null;
    if (PROFILE || rep === 1) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
      await cdp.send('Profiler.start');
      profWallStart = Date.now();
    }
    await page.goto(BASE + '/', { waitUntil: 'commit', timeout: 90000 });
    await page.waitForFunction(() => performance.getEntriesByName('rtd:load')[0], null, { timeout: 90000, polling: 25 });
    const atLoad = await page.evaluate(() => {
      const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
      return { marks, controlled: Boolean(navigator.serviceWorker?.controller), timeOrigin: performance.timeOrigin };
    });
    if (cdp) { try { prof = (await cdp.send('Profiler.stop')).profile; } catch {} }
    await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
    await page.waitForTimeout(1200);
    const shotPath = path.join(HERE, `${LABEL}-${themeName}-run${rep}.png`);
    await page.screenshot({ path: shotPath });
    const data = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
      const resources = performance.getEntriesByType('resource').map((e) => ({ n: e.name.replace(location.origin, ''), s: Math.round(e.startTime), e: Math.round(e.responseEnd), w: Math.round(e.workerStart), kb: Math.round((e.transferSize || 0) / 1024) }));
      return {
        marks, workerStart: Math.round(nav?.workerStart ?? 0), responseEnd: Math.round(nav?.responseEnd ?? 0),
        domInteractive: Math.round(nav?.domInteractive ?? 0),
        long: window.__q588?.long ?? [], loaf: window.__q588?.loaf ?? [], raf: window.__q588?.raf ?? [], noLoaf: window.__q588?.noLoaf ?? false,
        dbg: window.__dbg588 ?? null,
        settled: (() => { const m = window.sheetsMap; if (!m) return null; const out = {}; for (const [name, tm] of Object.entries(m.style.tileManagers)) { const ids = tm.getIds(); if (ids.length) out[name] = [...new Set(ids.map((id) => tm.getTileByID(id)?.tileID.canonical.z))]; } return { zoom: m.getZoom(), managers: out }; })(),
        resources,
      };
    });
    const { marks } = data;
    const winStart = marks['map-made'] ?? 0, winEnd = marks.load ?? 0;
    const inWindow = (t) => t.s >= winStart - 5 && t.s < winEnd + 5;
    const winLong = data.long.filter(inWindow);
    const allLong = data.long.filter((t) => t.s < winEnd + 5);
    const byScript = {};
    for (const f of data.loaf.filter(inWindow)) for (const s of f.scripts) {
      const u = (s.u || '').replace(/^https?:\/\/[^/]+/, '');
      const k = `${s.f} ${u}`;
      byScript[k] = byScript[k] || { ms: 0, u, f, invokers: {} };
      byScript[k].ms += s.d; if (s.i) byScript[k].invokers[s.i] = (byScript[k].invokers[s.i] || 0) + s.d;
    }
    const loafTop = Object.values(byScript).sort((a, b) => b.ms - a.ms).slice(0, 15)
      .map((x) => ({ script: x.k, ms: Math.round(x.ms), invokers: Object.entries(x.invokers).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${Math.round(v)}ms`) }));
    const run = {
      theme: themeName, rep, firstSaved: firstInfo.saved ?? null, controlledAtLoad: atLoad.controlled,
      marks, windowMs: winEnd - winStart, totalLoadMs: winEnd,
      tbtTotal: Math.round(tbt(allLong)), tbtWindow: Math.round(tbt(winLong)),
      winLong: winLong.map((t) => ({ at: t.s - winStart, ...t })),
      allLongCount: allLong.length, loafTop, noLoaf: data.noLoaf,
      workerStart: data.workerStart, domInteractive: data.domInteractive, responseEnd: data.responseEnd,
      dbg: data.dbg ? { renders: data.dbg.renders, held: data.dbg.held, renderCount: data.dbg.renders.length, placement: Math.round(data.dbg.placement), paint: Math.round(data.dbg.paint), sources: Math.round(data.dbg.sources), styleUpdate: Math.round(data.dbg.styleUpdate), renderTotal: Math.round(data.dbg.renderTotal), phases: data.dbg.phases, loadSrc: Math.round(data.dbg.loadSrc), loadLayers: Math.round(data.dbg.loadLayers) } : null,
      settled: data.settled ?? null,
      tiles: (data.resources || []).filter((r) => r.n.includes('/tiles/') || r.n.includes('glyphs')).map((r) => ({ n: r.n.replace('/tiles/', 'T/'), s: r.s, e: r.e, kb: r.kb })),
      loafWin: data.loaf.filter((t) => t.s >= winStart - 5 && t.s < winEnd + 5),
      profile: prof && rep === 1 ? profileSummary(prof, atLoad.timeOrigin ? [atLoad.timeOrigin + winStart, atLoad.timeOrigin + winEnd] : null, profWallStart) : undefined,
      screenshot: path.relative(ROOT, shotPath),
    };
    console.log(JSON.stringify({ theme: themeName, rep, windowMs: run.windowMs, load: winEnd, tbtWindow: run.tbtWindow, tbtTotal: run.tbtTotal, winLong: run.winLong, loafTop: run.loafTop.slice(0, 6) }));
    results.runs.push(run);
    await ctx.close();
  }
}
for (const themeName of THEMES) {
  const rs = results.runs.filter((r) => r.theme === themeName);
  results[`${themeName}MedianWindowMs`] = median(rs.map((r) => r.windowMs));
  results[`${themeName}MedianTbtWindow`] = median(rs.map((r) => r.tbtWindow));
  results[`${themeName}MedianTbtTotal`] = median(rs.map((r) => r.tbtTotal));
}
fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log('SUMMARY', JSON.stringify({ lightWindow: results.lightMedianWindowMs, darkWindow: results.darkMedianWindowMs, lightTbtW: results.lightMedianTbtWindow, darkTbtW: results.darkMedianTbtWindow, lightTbtT: results.lightMedianTbtTotal, darkTbtT: results.darkMedianTbtTotal }));
await stop(browser, 0);
