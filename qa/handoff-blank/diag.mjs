// Issue #891: one-frame blank at drawing handoffs during a continuous zoom.
//
//   node qa/handoff-blank/diag.mjs [--browser chromium|webkit] [--theme light|dark]
//                                  [--reps 3] [--from 8.75] [--to 16.5] [--duration 7000]
//                                  [--out qa/handoff-blank/out]
//
// Point it at a running static server (qa/perf/serve-range.mjs public 8788) with
// URL=http://127.0.0.1:8788. It mirrors steps.spec's setup exactly (the iPhone 14
// device profile, open the page, jump to the sweep's start at the hub, settle,
// then the same linear ease) and, for every rendered frame while zooming,
// records the handoff's own state (active / target / best / atEdge / needed /
// activeAfter), the band drawing's ink through the same rail-<id>/bus-<id>
// query the spec uses, and each drawing's sheet and ground tile state, so a
// zero-ink frame can be told apart: a late switch (band hidden while the
// outgoing draws), a premature switch (band active, tiles not loaded), or a
// query artifact.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices, webkit } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (process.env.URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const opts = {
  browser: arg('browser', 'chromium'), theme: arg('theme', 'light'), reps: Number(arg('reps', '3')),
  from: Number(arg('from', 'NaN')), to: Number(arg('to', '16.5')), duration: Number(arg('duration', '7000')),
  extra: Number(arg('extra', '0')),
  out: arg('out', 'qa/.scratch/handoff-blank/out'),
};
const phone = { ...devices['iPhone 14'], browserName: opts.browser };
const browser = opts.browser === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ args: chromiumArgs() });
const runs = [];
try {
  for (let rep = 1; rep <= opts.reps; rep++) {
    // The iPhone 14 profile is WebKit's; the repo's checks run it as Chromium. A real
    // WebKit run uses a plain phone viewport so its GPU process stays within memory.
    const options = opts.browser === 'webkit'
      ? { viewport: { width: 390, height: 844 }, colorScheme: opts.theme }
      : { ...phone, colorScheme: opts.theme };
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const settled = () => page.waitForFunction(() => {
      const map = window.sheetsMap;
      return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
    }, null, { timeout: 120_000 });
    // Exactly the spec's open(): one navigation straight to the sweep's start.
    const { hub } = await (await page.request.get(`${BASE}/data/sheets.json`)).json();
    const start = Number.isFinite(opts.from) ? opts.from : 8.75;
    await page.goto(`${BASE}/?theme=${opts.theme}#${start}/${hub[1]}/${hub[0]}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await settled();
    // Let any idle work after load (deferred modules, program prewarm) finish,
    // to tell a startup race apart from the handoff itself.
    if (opts.extra) await page.waitForTimeout(opts.extra);
    // State just before the sweep: did resting already stage the next drawings?
    const rest = await page.evaluate(() => {
      const map = window.sheetsMap;
      const { ids } = window.sheetsZooms;
      const st = (id) => {
        const tm = map.style.tileManagers[`sheet-${id}`];
        const tiles = tm.getIds().map((k) => tm.getTileByID(k));
        return { used: !!tm.used, n: tiles.length, data: tiles.filter((t) => t.hasData()).length };
      };
      return { debug: window.__handoffDebug?.() ?? null, zoom: map.getZoom(), tiles: Object.fromEntries(ids.map((id) => [id, st(id)])) };
    });
    const { frames, trace } = await page.evaluate(async ([to, duration]) => {
      const map = window.sheetsMap;
      const { zooms, ids } = window.sheetsZooms;
      const state = (set, id) => {
        const tm = map.style.tileManagers[`${set}-${id}`];
        const tiles = tm.getIds().map((key) => tm.getTileByID(key));
        return {
          used: !!tm.used,
          n: tiles.length,
          data: tiles.filter((t) => t.hasData()).length,
          loaded: tiles.filter((t) => t.state === 'loaded').length,
          hold: tiles.filter((t) => t.holdingForSymbolFade()).length,
        };
      };
      // Per tile: the states it held, in order, with the frame they changed at.
      const trace = {};
      const present = {};
      const traceTiles = () => {
        for (const id of ids) {
          const tm = map.style.tileManagers[`sheet-${id}`];
          const seen = new Set();
          for (const key of tm.getIds()) {
            seen.add(key);
            const tile = tm.getTileByID(key);
            const t = (trace[`${id}|${key}`] ??= []);
            const last = t.at(-1);
            const now = `${tile.state}${tile.hasData() ? '+' : '-'}`;
            if (!last || last[1] !== now) t.push([frames.length, now]);
          }
          for (const key of present[id] ?? []) if (!seen.has(key)) (trace[`${id}|${key}`] ??= []).push([frames.length, 'gone']);
          present[id] = seen;
        }
      };
      const frames = [];
      const measure = () => {
        if (!map.isZooming()) return;
        const at = map.getZoom();
        const band = ids[Math.max(0, zooms.findLastIndex((z) => z <= at))];
        const ink = (layers) => { try { return map.queryRenderedFeatures({ layers }).length; } catch { return -1; } };
        const dbg = window.__handoffDebug?.() ?? {};
        traceTiles();
        frames.push({
          z: Math.round(at * 1000) / 1000,
          band,
          ink: ink([`rail-${band}`, `bus-${band}`]),
          activeInk: ink([`rail-${dbg.active}`, `bus-${dbg.active}`]),
          allInk: ink(ids.flatMap((id) => [`rail-${id}`, `bus-${id}`])),
          dbg: { active: dbg.active, target: dbg.target, best: dbg.best ?? null, atEdge: !!dbg.atEdge, needed: dbg.needed ?? [], activeAfter: dbg.activeAfter ?? null },
          railMinzoom: map.getLayer(`rail-${band}`)?.minzoom,
          tiles: Object.fromEntries(ids.map((id) => [id, state('sheet', id)])),
          ground: Object.fromEntries(ids.map((id) => [id, state('ground', id)])),
          used: ids.filter((id) => map.style.tileManagers[`sheet-${id}`].used),
          styleLoaded: map.isStyleLoaded(),
        });
      };
      map.on('render', measure);
      const ended = map.once('moveend');
      map.easeTo({ zoom: to, duration, easing: (t) => t });
      await ended;
      map.off('render', measure);
      return { frames, trace };
    }, [opts.to, opts.duration]);
    const zero = frames.filter((f) => !f.ink);
    runs.push({
      rep, rest, frames: frames.length, zeroFrames: zero.length, zeroZooms: zero.map((f) => f.z),
      zeroDetail: zero.map((f) => ({
        z: f.z, band: f.band, active: f.dbg.active, activeAfter: f.dbg.activeAfter, target: f.dbg.target, best: f.dbg.best, atEdge: f.dbg.atEdge,
        bandSheet: f.tiles[f.band], bandGround: f.ground[f.band], bandRailMinzoom: f.railMinzoom,
        activeInk: f.activeInk, allInk: f.allInk, used: f.used, styleLoaded: f.styleLoaded,
      })),
      errors,
      framesAll: frames, trace,
    });
    await context.close();
  }
  mkdirSync(opts.out, { recursive: true });
  const name = `${opts.browser}-${opts.theme}`;
  writeFileSync(join(opts.out, `${name}.json`), JSON.stringify(runs.map(({ framesAll, ...run }) => run)));
  writeFileSync(join(opts.out, `${name}-frames.json`), JSON.stringify(runs.map((r) => r.framesAll)));
  writeFileSync(join(opts.out, `${name}-trace.json`), JSON.stringify(runs.map((r) => r.trace)));
  console.log(JSON.stringify(runs.map(({ framesAll, ...run }) => run), null, 1));
} finally {
  await browser.close();
}
