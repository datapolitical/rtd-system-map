// Issue #1064: a cold pinch (the first gesture after load) ending on a blank frame.
//
//   node qa/handoff-1064/cold-pinch.mjs [--theme light|dark] [--reps 5] [--place Alameda|Boulder]
//                                       [--cpu 4] [--out qa/.scratch/handoff-1064]
//
// Point it at a running server (npm run dev) with URL=http://127.0.0.1:8788.
// Mirrors qa/checks/zoom-handoff.spec.mjs's cold pinch exactly: the same cold-cache
// 9 Mbps throttled network, the same opening at z8.75, the same 18-step pinch to
// z16, and the same transit-ink query. For every rendered frame from the gesture's
// start until the map is idle, it records the handoff's active drawing and whether
// that drawing's tiles are loaded, so a blank frame says whether the active
// drawing had no tiles, had tiles that were not uploaded, or had tiles but drew
// nothing. Blank frames are saved as PNGs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (process.env.URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const opts = {
  theme: arg('theme', 'light'),
  reps: Number(arg('reps', '1')),
  place: arg('place', 'Alameda'),
  cpu: Number(arg('cpu', '0')),
  ready: arg('ready', 'load'),
  shot: Number(arg('shot', 'NaN')),
  out: arg('out', 'qa/.scratch/handoff-1064'),
};
const network = { offline: false, latency: 400, downloadThroughput: 9e6 / 8, uploadThroughput: 750e3 / 8 };
const places = {
  Alameda: { file: 'stations', name: 'Alameda Station' },
  Boulder: { file: 'facilities', name: 'Downtown Boulder Station' },
};
const start = 8.75;
const end = 16;

const browser = await chromium.launch({ args: chromiumArgs() });
const context = await browser.newContext({ ...devices['iPhone 14'], browserName: 'chromium', colorScheme: opts.theme, serviceWorkers: 'block' });
const runs = [];
try {
  for (let rep = 1; rep <= opts.reps; rep++) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const station = (await (await page.request.get(`${BASE}/data/${places[opts.place].file}.geojson`)).json())
      .features.find(({ properties }) => properties.name === places[opts.place].name);
    if (!station) throw new Error(`${places[opts.place].name} is not in the built data`);
    const [lon, lat] = station.geometry.coordinates;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', network);
    if (opts.cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpu });
    await page.goto(`${BASE}/?theme=${opts.theme}#${start}/${lat}/${lon}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    // Exactly the shipped check's readiness before the pinch: the first drawn sheet.
    // `--ready idle` waits for the app's first idle instead (every drawing installed),
    // and `--ready paint` for the active drawing's tiles loaded and one frame drawn.
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 120_000 });
    if (opts.ready === 'idle') await page.waitForFunction(() => window.sheetsAll, null, { timeout: 180_000 });
    if (opts.ready === 'paint') {
      await page.waitForFunction(() => {
        const map = window.sheetsMap;
        if (!window.sheetsReady || !map || map.isMoving() || !map.isStyleLoaded()) return false;
        const active = window.__handoffDebug?.().active;
        const tm = map.style.tileManagers[`sheet-${active}`];
        const tiles = tm ? tm.getIds().map((k) => tm.getTileByID(k)) : [];
        if (!tm?.used || !tiles.length || !tiles.every((t) => t.hasData())) return false;
        try {
          return map.queryRenderedFeatures({ layers: [`rail-${active}`, `bus-${active}`] }).length > 0;
        } catch { return false; }
      }, null, { timeout: 180_000 });
    }
    await page.evaluate(() => {
      const map = window.sheetsMap;
      const { ids } = window.sheetsZooms;
      const frames = [];
      const tiles = (set, id) => {
        const tm = map.style.tileManagers[`${set}-${id}`];
        if (!tm) return null;
        const ts = tm.getIds().map((key) => tm.getTileByID(key));
        return {
          used: !!tm.used, n: ts.length, data: ts.filter((t) => t.hasData()).length,
          loaded: ts.filter((t) => t.state === 'loaded').length,
          loading: ts.filter((t) => t.state === 'loading').length,
          errored: ts.filter((t) => t.state === 'errored').length,
          hold: ts.filter((t) => t.holdingForSymbolFade()).length,
          pending: ts.filter((t) => Object.values(t.buckets).some((b) => b.uploadPending())).length,
          renderable: ts.filter((t) => t.isRenderable(false)).length,
        };
      };
      const ink = (layers) => { try { return map.queryRenderedFeatures({ layers }).length; } catch { return -1; } };
      const canvas = map.getCanvas();
      const copy = () => {
        const c = document.createElement('canvas');
        c.width = canvas.clientWidth;
        c.height = canvas.clientHeight;
        c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
        return c.toDataURL('image/png').split(',')[1];
      };
      const started = performance.now();
      const onRender = () => {
        if (window.__pinchStart == null) return;
        const dbg = window.__handoffDebug?.() ?? {};
        const at = map.getZoom();
        const band = ids[Math.max(0, window.sheetsZooms.zooms.findLastIndex((z) => z <= at))];
        const named = [...new Set([dbg.active, dbg.activeAfter, dbg.target, dbg.best, band])].filter((id) => id !== undefined && id !== null);
        const all = ink(ids.flatMap((id) => [`rail-${id}`, `bus-${id}`]));
        const gates = (id) => {
          const mine = map.getStyle().layers.filter((l) => l.id.endsWith(`-${id}`));
          return {
            rail: map.getLayer(`rail-${id}`)?.minzoom ?? null,
            bus: map.getLayer(`bus-${id}`)?.minzoom ?? null,
            roads: map.getLayer(`roads-${id}`)?.minzoom ?? null,
            name: map.getLayer(`name-${id}`)?.minzoom ?? null,
            n: mine.length,
            hidden: mine.filter((l) => l.minzoom === 24).length,
          };
        };
        const frame = {
          ms: Math.round(performance.now() - started),
          phase: window.__pinchEnd == null ? 'in' : 'after',
          z: Math.round(at * 1000) / 1000,
          band,
          all,
          activeInk: ink([`rail-${dbg.active}`, `bus-${dbg.active}`]),
          dbg: { active: dbg.active ?? null, activeAfter: dbg.activeAfter ?? null, target: dbg.target ?? null, best: dbg.best ?? null,
            needed: dbg.needed ?? [], atEdge: !!dbg.atEdge, rest: dbg.rest ?? null, settling: dbg.settling ?? null },
          styleLoaded: map.isStyleLoaded(),
          moving: map.isMoving(),
          styleLayers: map.getStyle().layers.length,
          gates: gates(dbg.active),
          tiles: Object.fromEntries(named.map((id) => [id, Object.fromEntries(['ground', 'sheet', 'routes'].map((set) => [set, tiles(set, id)]))])),
        };
        if (!all) frame.png = copy();
        else if (window.__pinch.want) { window.__pinch.finalPng = copy(); window.__pinch.want = false; }
        if (window.__shotAt != null && at >= window.__shotAt && !window.__pinch.shotPng) { window.__pinch.shotPng = copy(); window.__pinch.shotZoom = at; window.__shotAt = null; }
        frames.push(frame);
      };
      map.on('render', onRender);
      window.__pinch = { frames, want: null, finalPng: null, shotPng: null, shotZoom: null, off: () => map.off('render', onRender) };
      window.__pinchStart = null;
      window.__pinchEnd = null;
    });
    const points = (half) => [{ x: 195 - half, y: 400, id: 1 }, { x: 195 + half, y: 400, id: 2 }];
    if (Number.isFinite(opts.shot)) await page.evaluate((z) => { window.__shotAt = z; }, opts.shot);
    await page.evaluate(() => { window.__pinchStart = performance.now(); });
    const from = await page.evaluate(() => window.sheetsMap.getZoom());
    const delta = end - from + 0.00001;
    const distance = 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(distance / 2) });
    for (let step = 1; step <= 18; step++) {
      const half = distance * 2 ** (delta * step / 18) / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(half) });
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.evaluate(() => { window.__pinchEnd = performance.now(); });
    await cdp.detach();
    // Keep recording until the map is idle, then a couple of frames more: the
    // issue's blank is at the end, after the gesture.
    await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 }).catch(() => {});
    await page.evaluate(() => { window.__pinch.want = 'final'; window.sheetsMap.triggerRepaint(); return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    const result = await page.evaluate(() => {
      window.__pinch.off();
      const map = window.sheetsMap;
      const frames = window.__pinch.frames;
      const blank = frames.filter((f) => !f.all);
      const active = window.__handoffDebug?.().active;
      const tm = map.style.tileManagers[`sheet-${active}`];
      const tileList = tm ? tm.getIds().map((k) => tm.getTileByID(k)).map((t) => ({
        id: t.tileID.toString(), z: t.tileID.canonical.z, state: t.state, data: t.hasData(), renderable: t.isRenderable(false),
        buckets: Object.fromEntries(Object.entries(t.buckets).map(([id, b]) => [id, { pending: b.uploadPending() }])),
      })) : [];
      const mine = map.getStyle().layers.filter((l) => l.id.endsWith(`-${active}`)).map((l) => l.id);
      const ink = (layers) => { try { return map.queryRenderedFeatures({ layers }).length; } catch { return -1; } };
      const final = {
        zoom: map.getZoom(), active, styleLoaded: map.isStyleLoaded(), moving: map.isMoving(),
        sourceLoaded: map.getSource(`sheet-${active}`)?.loaded?.() ?? null,
        visible: tm?.getVisibleCoordinates?.(false).map((c) => c.toString()) ?? [],
        tiles: tileList,
        sourceFeatures: (() => { try { return map.querySourceFeatures(`sheet-${active}`).length; } catch (e) { return String(e); } })(),
        layerInk: Object.fromEntries(mine.map((id) => [id, ink([id])])),
      };
      return { frames, final, shotPng: window.__pinch.shotPng, shotZoom: window.__pinch.shotZoom, finalPng: window.__pinch.finalPng, blank: blank.map((f) => ({ ms: f.ms, phase: f.phase, z: f.z, band: f.band, dbg: f.dbg, tiles: f.tiles, activeInk: f.activeInk, styleLoaded: f.styleLoaded, moving: f.moving, png: f.png })) };
    });
    const dir = join(opts.out, `${opts.place.toLowerCase()}-${opts.theme}-r${rep}`);
    mkdirSync(dir, { recursive: true });
    for (const [i, frame] of result.blank.entries()) {
      if (!frame.png) continue;
      writeFileSync(join(dir, `blank-${String(i).padStart(2, '0')}-z${frame.z}-${frame.phase}.png`), Buffer.from(frame.png, 'base64'));
      delete frame.png;
    }
    if (result.finalPng) writeFileSync(join(dir, 'final.png'), Buffer.from(result.finalPng, 'base64'));
    if (result.shotPng) writeFileSync(join(dir, `at-${result.shotZoom.toFixed(2)}.png`), Buffer.from(result.shotPng, 'base64'));
    writeFileSync(join(dir, 'frames.json'), JSON.stringify({ place: opts.place, theme: opts.theme, rep, cpu: opts.cpu, ready: opts.ready, network, start, end, errors, final: result.final, frames: result.frames.map(({ png, ...f }) => f) }, null, 1));
    const summary = result.frames.reduce((s, f) => {
      s.frames++;
      if (!f.all) { s.blank++; s.blankAt.push(`${f.phase}@${f.z}:active=${f.dbg.active},after=${f.dbg.activeAfter},target=${f.dbg.target},best=${f.dbg.best}`); }
      return s;
    }, { frames: 0, blank: 0, blankAt: [] });
    runs.push({ rep, ...summary, errors });
    console.log(JSON.stringify({ rep, ...summary, errors }));
    await page.close();
  }
} finally {
  await context.close();
  await browser.close();
}
const total = runs.reduce((s, r) => ({ runs: s.runs + 1, blank: s.blank + r.blank }), { runs: 0, blank: 0 });
console.log(JSON.stringify(total));
process.exit(total.blank ? 1 : 0);
