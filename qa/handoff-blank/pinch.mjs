// Issue #891 regression measure: a pinch at Union Station.
//
//   node qa/handoff-blank/pinch.mjs [--browser chromium|webkit] [--reps 3] [--out FILE]
//
// Point it at a running static server (qa/perf/serve-range.mjs public 8788) with
// URL=http://127.0.0.1:8788. Each rep opens Union Station at z11, settles, then
// pinches in (CDP touch events, reduced motion so it stops at touchend) and
// records the frame intervals during the gesture, how many rendered frames drew
// no transit at all, and the zoom it reached. Prints per-rep values and medians.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium, devices, webkit } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (process.env.URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const opts = { browser: arg('browser', 'chromium'), reps: Number(arg('reps', '3')), out: arg('out', '') };
const phone = { ...devices['iPhone 14'], browserName: opts.browser };
const browser = opts.browser === 'webkit' ? await webkit.launch() : await chromium.launch({ args: chromiumArgs() });
const context = await browser.newContext(opts.browser === 'webkit'
  ? { viewport: { width: 390, height: 844 } }
  : phone);
const page = await context.newPage();
const reps = [];
try {
  const stations = await (await page.request.get(`${BASE}/data/stations.geojson`)).json();
  // The station's full name is "Union Station Transit Center"; its label is "Union Station".
  const union = stations.features.find(({ properties }) =>
    properties.label === 'Union Station' || /^Union Station\b/.test(properties.name ?? ''));
  if (!union) throw new Error('Union Station is not in the built stations');
  const [lon, lat] = union.geometry.coordinates;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (let rep = 1; rep <= opts.reps; rep++) {
    await page.goto(`${BASE}/#11/${lat}/${lon}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => {
      const map = window.sheetsMap;
      return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
    }, null, { timeout: 120_000 });
    await page.evaluate(() => {
      const map = window.sheetsMap;
      const { ids } = window.sheetsZooms;
      const gaps = [];
      let last = performance.now();
      let blank = 0;
      let drawn = 0;
      const ink = () => { try { return map.queryRenderedFeatures({ layers: ids.flatMap((id) => [`rail-${id}`, `bus-${id}`]) }).length; } catch { return -1; } };
      const onRender = () => {
        const now = performance.now();
        if (window.__pinchStart == null || now < window.__pinchStart || now > window.__pinchEnd) { last = now; return; }
        gaps.push(now - last);
        last = now;
        drawn++;
        if (ink() === 0) blank++;
      };
      map.on('render', onRender);
      window.__pinch = { gaps, get blank() { return blank; }, get drawn() { return drawn; }, zoom0: map.getZoom() };
      window.__pinchStart = null;
      window.__pinchEnd = null;
    });
    const cdp = await context.newCDPSession(page);
    const points = (half) => [{ x: 195 - half, y: 400, id: 1 }, { x: 195 + half, y: 400, id: 2 }];
    await page.evaluate(() => { window.__pinchStart = performance.now(); window.__pinchEnd = Infinity; });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(45) });
    for (const half of [52, 58, 64, 70, 76]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(half) });
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // The frames that apply the last zoom step come just after touchend: close the
    // window after two more frames, not at the event itself.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.evaluate(() => { window.__pinchEnd = performance.now(); });
    await cdp.detach();
    await page.waitForFunction(() => !window.sheetsMap.isMoving(), null, { timeout: 60_000 });
    const r = await page.evaluate(() => {
      const { gaps, blank, drawn, zoom0 } = window.__pinch;
      const sorted = [...gaps].sort((a, b) => a - b);
      return {
        zoom0, zoom1: window.sheetsMap.getZoom(), drawn, blank,
        meanGapMs: Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length),
        p95GapMs: Math.round(sorted[Math.floor((sorted.length - 1) * 0.95)]),
        maxGapMs: Math.round(sorted.at(-1)),
        over50: gaps.filter((g) => g > 50).length,
      };
    });
    reps.push(r);
  }
  const median = (values) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
  const summary = {
    browser: opts.browser,
    reps,
    median: {
      meanGapMs: median(reps.map((r) => r.meanGapMs)), p95GapMs: median(reps.map((r) => r.p95GapMs)),
      over50: median(reps.map((r) => r.over50)), blank: median(reps.map((r) => r.blank)),
    },
  };
  if (opts.out) { mkdirSync(dirname(opts.out), { recursive: true }); writeFileSync(opts.out, JSON.stringify(summary, null, 1)); }
  console.log(JSON.stringify(summary, null, 1));
} finally {
  await browser.close();
}
