// Paired A/B of the opening window (`rtd:map-made` -> `rtd:load`) on return visits.
// Two static roots are served side by side; each gets its own warmed browser context,
// and the measured return visits alternate A,B / B,A so machine-load drift cancels in
// the paired difference instead of swinging the batch median (the reason the #588
// batches needed ±40% error bars). The profile is the accepted one: 390x844, dsf 2,
// mobile+touch, Chromium (real GPU on the Mac), CDP CPU slowdown 4x, light and dark.
//
// Per visit it records the page marks, long tasks, and MapLibre _load/_createLayers/
// _render/_updatePlacement spans, plus a screenshot at `rtd:load` and at idle, so the
// drawing can be compared pixel by pixel with the same view of the other root.
//
//   node qa/return-compute/ab.mjs --a <public dir> --b <public dir> [--runs 5]
//        [--themes light,dark] [--cpu 4] [--out qa/.scratch/return-compute/ab.json]
//        [--shots qa/.scratch/return-compute/shots]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { loadImage, createCanvas } from '@napi-rs/canvas';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const A_DIR = path.resolve(arg('a', ''));
const B_DIR = path.resolve(arg('b', ''));
const RUNS = Number(arg('runs', 5));
const THEMES = arg('themes', 'light,dark').split(',');
// Fast 4G, the loadspeed-1214 profile (DevTools/Lighthouse preset): 1.6 Mbps down,
// 750 Kbps up, 150 ms RTT. --net off runs the bare local server instead.
const NET_ON = arg('net', 'fast4g') !== 'off';
const NET = { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
const CPU = Number(arg('cpu', 4));
const OUT = path.resolve(arg('out', path.join(ROOT, 'qa/.scratch/return-compute/ab.json')));
const SHOTS = path.resolve(arg('shots', path.join(ROOT, 'qa/.scratch/return-compute/shots')));
if (!A_DIR || !B_DIR) { console.error('usage: ab.mjs --a <public dir> --b <public dir>'); process.exit(2); }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

const PORT_A = 8838, PORT_B = 8839;
const URL_A = `http://127.0.0.1:${PORT_A}`, URL_B = `http://127.0.0.1:${PORT_B}`;

const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const tbt = (tasks) => Math.round(tasks.reduce((sum, t) => sum + Math.max(0, t.d - 50), 0));

// Runs in the page before any of its own script: the same observations profile.mjs makes,
// trimmed to the window's own work.
const OBSERVER = () => {
  const q = window.__q = { long: [], renders: [], placements: [], style: null, layers: null };
  const now = () => performance.now();
  new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true });
  const patch = (m) => {
    const proto = m.Style?.prototype;
    if (proto && !proto.__q) {
      proto.__q = true;
      const load = proto._load;
      if (load) proto._load = function (...a) { const s = now(); q.style = { s }; try { return load.apply(this, a); } finally { q.style.e = now(); q.style.d = now() - s; } };
      const create = proto._createLayers;
      if (create) proto._createLayers = function (...a) { const s = now(); q.layers = { s }; try { return create.apply(this, a); } finally { q.layers.e = now(); q.layers.d = now() - s; } };
      const place = proto._updatePlacement;
      if (place) proto._updatePlacement = function (...a) { const s = now(); try { return place.apply(this, a); } finally { q.placements.push({ s: Math.round(s), d: now() - s }); } };
    }
    const map = m.Map?.prototype;
    if (map && !map.__q) {
      map.__q = true;
      const render = map._render;
      if (render) map._render = function (...a) { const s = now(); try { return render.apply(this, a); } finally { q.renders.push({ s: Math.round(s), d: now() - s }); } };
      const fire = map.fire;
      if (fire) map.fire = function (...a) { if (this.style && !q.patched) { q.patched = true; patch(m); } return fire.apply(this, a); };
    }
  };
  import('/vendor/maplibre-gl.mjs').then((m) => patch(m)).catch(() => {});
};

async function serve(root, port, tag) {
  const p = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve.mjs'), root, String(port)], { stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return p; } catch {} await new Promise((r) => setTimeout(r, 150)); }
  throw new Error(`server ${tag} did not start on ${port}`);
}

const clean = (x) => (x ? { s: Math.round(x.s), e: Math.round(x.e), d: Math.round(x.d) } : null);

async function measure(ctx, base, label, theme, rep) {
  const page = await ctx.newPage();
  await page.addInitScript(OBSERVER);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  if (NET_ON) {
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET });
  }
  await page.goto(base + '/', { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => performance.getEntriesByName('rtd:load')[0], null, { timeout: 120000, polling: 25 });
  const atLoad = await page.screenshot();
  await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 60000, polling: 50 }).catch(() => {});
  const atIdle = await page.screenshot();
  const data = await page.evaluate(() => {
    const marks = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]));
    const fcp = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint');
    const q = window.__q ?? {};
    return { marks, fcp: fcp ? Math.round(fcp.startTime) : null, long: q.long ?? [], renders: q.renders ?? [], placements: q.placements ?? [], style: q.style ?? null, layers: q.layers ?? null };
  });
  await page.close();
  const { marks: m } = data;
  const load = m.load ?? null, made = m['map-made'] ?? null;
  const inWin = (t) => made != null && load != null && t.s >= made - 5 && t.s < load + 5;
  const renderWin = data.renders.filter(inWin), placeWin = data.placements.filter(inWin);
  const toReady = data.long.filter((t) => t.s >= (data.fcp ?? 0) && t.s < (load ?? Infinity));
  const shotBase = `${label}-${theme}-${rep}`;
  fs.writeFileSync(path.join(SHOTS, `${shotBase}-load.png`), atLoad);
  fs.writeFileSync(path.join(SHOTS, `${shotBase}-idle.png`), atIdle);
  return {
    label, theme, rep, load, made, window: load != null && made != null ? load - made : null,
    fcp: data.fcp, tbtReady: tbt(toReady), longCount: toReady.length,
    style: clean(data.style), layers: clean(data.layers),
    renderCount: renderWin.length, renderTotal: Math.round(renderWin.reduce((a, r) => a + r.d, 0)),
    placementTotal: Math.round(placeWin.reduce((a, p) => a + p.d, 0)), placementCount: placeWin.length,
    renders: renderWin.map((r) => ({ at: r.s - made, d: Math.round(r.d) })),
    shot: shotBase,
  };
}

async function diffPng(p, q) {
  const [a, b] = await Promise.all([loadImage(p), loadImage(q)]);
  if (a.width !== b.width || a.height !== b.height) return { changed: -1, of: 0, max: 255, size: `${a.width}x${a.height} vs ${b.width}x${b.height}` };
  const ca = createCanvas(a.width, a.height).getContext('2d'); ca.drawImage(a, 0, 0);
  const cb = createCanvas(b.width, b.height).getContext('2d'); cb.drawImage(b, 0, 0);
  const da = ca.getImageData(0, 0, a.width, a.height).data, db = cb.getImageData(0, 0, b.width, b.height).data;
  let n = 0, max = 0;
  for (let i = 0; i < da.length; i += 4) {
    const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
    if (d > 0) n++; if (d > max) max = d;
  }
  return { changed: n, of: da.length / 4, max };
}

const servers = [await serve(A_DIR, PORT_A, 'A'), await serve(B_DIR, PORT_B, 'B')];
const browser = await chromium.launch({ args: [] });
const results = { when: new Date().toISOString(), a: A_DIR, b: B_DIR, cpu: CPU, runs: [] };
const contexts = [];
const stop = async (code) => { await browser.close().catch(() => {}); for (const s of servers) s.kill(); process.exit(code); };

let failed = false;
try {
  for (const theme of THEMES) {
    const mk = async (base) => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, browserName: 'chromium', colorScheme: theme });
      const warm = await ctx.newPage();
      if (NET_ON) {
        const wcdp = await ctx.newCDPSession(warm);
        await wcdp.send('Network.enable');
        await wcdp.send('Network.emulateNetworkConditions', { offline: false, ...NET });
      }
      await warm.goto(base + '/', { waitUntil: 'commit', timeout: 120000 });
      await warm.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000, polling: 50 });
      await warm.waitForFunction(() => window.sheetsAll === true, null, { timeout: 60000, polling: 50 }).catch(() => {});
      await warm.waitForTimeout(3500);
      await warm.close();
      return ctx;
    };
    const [ctxA, ctxB] = [await mk(URL_A), await mk(URL_B)];
    contexts.push(ctxA, ctxB);
    for (let rep = 1; rep <= RUNS; rep++) {
      const order = rep % 2 ? [['A', ctxA, URL_A], ['B', ctxB, URL_B]] : [['B', ctxB, URL_B], ['A', ctxA, URL_A]];
      const pair = {};
      for (const [label, ctx, url] of order) pair[label] = await measure(ctx, url, label, theme, rep);
      results.runs.push(pair);
      console.log(theme, `rep${rep}`, `A ${pair.A.window}ms`, `B ${pair.B.window}ms`, `diff ${pair.A.window - pair.B.window}ms`,
        `| style ${pair.A.style?.d}/${pair.B.style?.d} render ${pair.A.renderTotal}/${pair.B.renderTotal} place ${pair.A.placementTotal}/${pair.B.placementTotal} tbt ${pair.A.tbtReady}/${pair.B.tbtReady}`);
    }
    for (const ctx of [ctxA, ctxB]) await ctx.close();
  }
} catch (e) {
  failed = true;
  console.error('AB FAILED', e);
} finally {
  // summary and pixel comparison
  const summary = {};
  for (const theme of THEMES) {
    const rs = results.runs.filter((r) => r.A && r.B && r.A.theme === theme);
    const winA = rs.map((r) => r.A.window), winB = rs.map((r) => r.B.window);
    const diffs = rs.map((r) => r.A.window - r.B.window);
    summary[theme] = {
      aWindow: median(winA), bWindow: median(winB), pairedDiff: median(diffs),
      aTbt: median(rs.map((r) => r.A.tbtReady)), bTbt: median(rs.map((r) => r.B.tbtReady)),
      aStyle: median(rs.map((r) => r.A.style?.d)), bStyle: median(rs.map((r) => r.B.style?.d)),
      aRender: median(rs.map((r) => r.A.renderTotal)), bRender: median(rs.map((r) => r.B.renderTotal)),
      aPlace: median(rs.map((r) => r.A.placementTotal)), bPlace: median(rs.map((r) => r.B.placementTotal)),
      aRenderCount: median(rs.map((r) => r.A.renderCount)), bRenderCount: median(rs.map((r) => r.B.renderCount)),
    };
  }
  // A/A noise floor: rep1 vs rep2 of the same arm, same theme.
  const aa = {};
  for (const theme of THEMES) {
    const rs = results.runs.filter((r) => r.A && r.B && r.A.theme === theme);
    aa[theme] = {
      aWindows: rs.map((r) => r.A.window),
      bWindows: rs.map((r) => r.B.window),
      aMedianAbsoluteDeviation: median(rs.map((r) => Math.abs(r.A.window - median(rs.map((x) => x.A.window))))),
    };
  }
  const pixels = {};
  for (const theme of THEMES) {
    for (const at of ['load', 'idle']) {
      const pairs = results.runs.filter((r) => r.A && r.B && r.A.theme === theme).map((r) => [path.join(SHOTS, `${r.A.shot}-${at}.png`), path.join(SHOTS, `${r.B.shot}-${at}.png`)]);
      const ds = [];
      for (const [p, q] of pairs) ds.push(await diffPng(p, q));
      pixels[`${theme}-${at}`] = {
        maxChangedPx: Math.max(...ds.map((d) => d.changed)), minChangedPx: Math.min(...ds.map((d) => d.changed)),
        of: ds[0]?.of, maxChannelDiff: Math.max(...ds.map((d) => d.max)),
      };
    }
  }
  results.summary = summary; results.noise = aa; results.pixels = pixels;
  fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
  console.log('SUMMARY', JSON.stringify(summary));
  console.log('PIXELS', JSON.stringify(pixels));
  await stop(failed ? 1 : 0);
}
