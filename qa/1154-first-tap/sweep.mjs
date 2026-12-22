// #1154 risk check: a continuous zoom into a drawing that installs lazily must
// not show a blank or a pop-in. One variant per invocation (the paired wrapper
// swaps public/js/sheets/main.js and first.js between runs), so the same runner
// measures base and branch.
//
//   URL=http://127.0.0.1:8788 node qa/1154-first-tap/sweep.mjs \
//     --theme light --input wheel|pinch|ease --throttle none|slow4g \
//     --from 10 --to 16 --duration 6000 --reps 2 --out qa/.scratch/1154-sweep/base
//
// Point it at a static server (qa/perf/serve-range.mjs public 8788). It opens
// the page at the sweep's start zoom, settles, then drives a continuous zoom
// while a render listener records, for every frame, the transit ink of the
// active band and of every drawing, the handoff's needed/installed state and
// each drawing's sheet tile state. Screenshots are taken at the band
// crossings. A zero-ink frame is a blank; an ink dip below the settled ink at
// the same zoom, with the tiles loaded, is a pop-in.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (process.env.URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const opts = {
  theme: arg('theme', 'light'),
  input: arg('input', 'ease'),
  throttle: arg('throttle', 'none'),
  from: Number(arg('from', '10')),
  to: Number(arg('to', '16')),
  duration: Number(arg('duration', '6000')),
  reps: Number(arg('reps', '2')),
  out: arg('out', 'qa/.scratch/1154-sweep/run'),
};
mkdirSync(opts.out, { recursive: true });
const phone = { ...devices['iPhone 14'], browserName: 'chromium' };
const browser = await chromium.launch({ args: chromiumArgs() });
const runs = [];
try {
  for (let rep = 1; rep <= opts.reps; rep++) {
    const context = await browser.newContext({ ...phone, serviceWorkers: 'block', colorScheme: opts.theme });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (opts.throttle === 'slow4g') {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 170,
        downloadThroughput: Math.round((1.6 * 1024 * 1024) / 8), uploadThroughput: Math.round((750 * 1024) / 8),
      });
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const settled = () => page.waitForFunction(() => {
      const map = window.sheetsMap;
      return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
    }, null, { timeout: 180_000 });
    const { hub } = await (await page.request.get(`${BASE}/data/sheets.json`)).json();
    await page.goto(`${BASE}/?theme=${opts.theme}#${opts.from}/${hub[1]}/${hub[0]}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await settled();
    await page.waitForTimeout(800); // let post-ready idle work finish
    // Start the per-frame record.
    await page.evaluate(() => {
      const map = window.sheetsMap;
      const { ids } = window.sheetsZooms;
      const ink = (layers) => { try { return map.queryRenderedFeatures({ layers }).length; } catch { return -1; } };
      const frames = (window.__sweepFrames = []);
      const measure = () => {
        if (!map.isZooming() && !map.isMoving()) return;
        const dbg = window.__handoffDebug?.() ?? {};
        const installed = ids.filter((id) => !!map.getLayer(`rail-${id}`));
        const layers = installed.flatMap((id) => [`rail-${id}`, `bus-${id}`]);
        const tileState = (id) => {
          const tm = map.style.tileManagers[`sheet-${id}`];
          if (!tm) return null;
          const tiles = tm.getIds().map((k) => tm.getTileByID(k));
          return { used: !!tm.used, n: tiles.length, data: tiles.filter((t) => t.hasData()).length, loaded: tiles.filter((t) => t.state === 'loaded').length };
        };
        frames.push({
          t: Math.round(performance.now()),
          z: Math.round(map.getZoom() * 1000) / 1000,
          allInk: ink(layers),
          activeInk: dbg.active !== undefined && map.getLayer(`rail-${dbg.active}`) ? ink([`rail-${dbg.active}`, `bus-${dbg.active}`]) : -1,
          active: dbg.active, target: dbg.target, needed: dbg.needed ?? [], activeAfter: dbg.activeAfter ?? null,
          installed,
          tiles: Object.fromEntries(ids.map((id) => [id, tileState(id)])),
        });
      };
      map.on('render', measure);
      window.__sweepStop = () => map.off('render', measure);
    });
    // Drive the input from Node so screenshots can be taken alongside.
    const shots = [];
    const shot = async (tag) => {
      const file = join(opts.out, `${opts.theme}-${opts.input}-${opts.throttle}-r${rep}-${tag}.png`);
      await page.screenshot({ path: file });
      shots.push(file);
    };
    const start = Date.now();
    const zoomNow = () => page.evaluate(() => window.sheetsMap.getZoom());
    if (opts.input === 'ease') {
      await page.evaluate(([to, duration]) => { const m = window.sheetsMap; m.easeTo({ zoom: to, duration, easing: (t) => t }); }, [opts.to, opts.duration]);
    } else if (opts.input === 'wheel') {
      await page.mouse.move(195, 422);
      const deadline = start + opts.duration * 3;
      while (Date.now() < deadline) {
        if ((await zoomNow()) >= opts.to) break;
        await page.mouse.wheel(0, -240);
        await page.waitForTimeout(120);
      }
    } else if (opts.input === 'pinch') {
      const points = (half) => [{ x: 195 - half, y: 422, id: 1 }, { x: 195 + half, y: 422, id: 2 }];
      let half = 40;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(half) });
      const deadline = start + opts.duration * 3;
      while (Date.now() < deadline) {
        if ((await zoomNow()) >= opts.to) break;
        half += 10;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(half) });
        await page.waitForTimeout(120);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    // Screenshot the run at a few points while/after it moves.
    for (const tag of ['t25', 't50', 't75']) {
      const wait = Math.max(0, Math.round((opts.duration * Number(tag.slice(1)) / 100) - (Date.now() - start)));
      await page.waitForTimeout(wait);
      await shot(tag);
    }
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && !m.isZooming(); }, null, { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await shot('end');
    const frames = await page.evaluate(() => { window.__sweepStop?.(); return window.__sweepFrames; });
    // Settled reference: ink at the end zoom with every drawing drawn.
    const endZoom = await page.evaluate(() => window.sheetsMap.getZoom());
    const zero = frames.filter((f) => f.allInk === 0);
    // A pop-in: a frame whose all-drawings ink is far below the max seen at a
    // nearby zoom while its tiles are loaded. Report the worst dip per band.
    let worstDip = { ratio: 1, frame: null };
    for (const f of frames) {
      const near = frames.filter((g) => Math.abs(g.z - f.z) < 0.25);
      const best = Math.max(...near.map((g) => g.allInk), 0);
      if (best > 0 && f.allInk / best < worstDip.ratio) worstDip = { ratio: f.allInk / best, frame: { z: f.z, allInk: f.allInk, best } };
    }
    runs.push({
      rep, theme: opts.theme, input: opts.input, throttle: opts.throttle, startZoom: opts.from, endZoom,
      reached: endZoom >= opts.to - 0.5,
      frames: frames.length, zeroFrames: zero.length, zeroZooms: zero.map((f) => f.z),
      zeroDetail: zero.slice(0, 10).map((f) => ({ z: f.z, active: f.active, activeAfter: f.activeAfter, target: f.target, needed: f.needed, installed: f.installed, tiles: f.tiles, activeInk: f.activeInk })),
      worstDip: { ratio: Math.round(worstDip.ratio * 1000) / 1000, frame: worstDip.frame },
      errors, shots,
    });
    await context.close();
  }
} finally {
  await browser.close();
}
writeFileSync(join(opts.out, `run-${Date.now()}.json`), JSON.stringify(runs, null, 1));
console.log(JSON.stringify(runs.map(({ zeroDetail, ...r }) => r), null, 1));
process.exit(0);
