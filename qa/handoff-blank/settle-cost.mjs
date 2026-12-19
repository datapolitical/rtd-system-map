// Issues #922/#923: what the idle label settle costs.
//
// Measures, from `moveend` to `idle` (when MapLibre has nothing left to
// animate or paint), the milliseconds and the number of map renders after
// (a) a small zoom inside a handoff band and (b) a pure pan at rest.
// Run it against the before and the after build with the same server:
//
//   URL=http://127.0.0.1:8788 node qa/handoff-blank/settle-cost.mjs \
//       [--theme light] [--reps 6] [--out qa/.scratch/handoff-blank/settle.json]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (process.env.URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const opts = { theme: arg('theme', 'light'), reps: Number(arg('reps', '6')), out: arg('out', 'qa/.scratch/handoff-blank/settle.json') };

const browser = await chromium.launch({ args: chromiumArgs() });
const context = await browser.newContext({ ...devices['iPhone 14'], browserName: 'chromium', colorScheme: opts.theme });
const page = await context.newPage();
try {
  const stations = await (await page.request.get(`${BASE}/data/stations.geojson`)).json();
  const union = stations.features.find(({ properties }) => properties.label === 'Union Station')?.geometry.coordinates;
  if (!union) throw new Error('Union Station missing from the built stations');
  // z11 is the Union Station handoff band (z11 -> z12 drawings crossfade).
  await page.goto(`${BASE}/?theme=${opts.theme}#11/${union[1]}/${union[0]}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => {
    const map = window.sheetsMap;
    const debug = window.__handoffDebug?.();
    const atRest = !debug || !('rest' in debug) || (debug.settling == null && debug.rest != null && debug.rest === debug.active);
    return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded() && atRest;
  }, null, { timeout: 120_000 });

  // One move, from moveend (camera stops) to idle (paint and transitions done).
  // Records the debug state at moveend and at idle, if this build has it.
  const measure = (kind) => page.evaluate(async (kind) => {
    const map = window.sheetsMap;
    const idleWait = () => new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; map.off('idle', finish); resolve(); } };
      map.once('idle', finish);
      setTimeout(finish, 4000);
    });
    const run = (go) => new Promise((resolve) => {
      let renders = 0, t0 = 0;
      const atMoveEnd = () => {
        t0 = performance.now();
        const debugAtMoveEnd = window.__handoffDebug?.() ?? null;
        map.on('render', onRender);
        map.once('idle', () => {
          const ms = performance.now() - t0;
          map.off('render', onRender);
          resolve({
            ms: Math.round(ms * 10) / 10,
            renders,
            debugAtMoveEnd,
            debugAtIdle: window.__handoffDebug?.() ?? null,
          });
        });
      };
      const onRender = () => { if (t0) renders++; };
      map.once('moveend', atMoveEnd);
      go();
    });
    // Let any previous transition finish before the timed run.
    await idleWait();
    const result = kind === 'pan'
      ? await run(() => map.panBy([40, 0], { duration: 150 }))
      : await run(() => map.easeTo({ zoom: 11.08, duration: 150 }));
    // Return to the same starting rest for the next rep (not timed).
    if (kind !== 'pan') map.jumpTo({ zoom: 11 });
    await idleWait();
    return result;
  }, kind);

  const zoom = [];
  const pan = [];
  for (let i = 0; i < opts.reps; i++) {
    zoom.push(await measure('zoom'));
    pan.push(await measure('pan'));
  }
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const summary = {
    kind: 'zoom(11->11.08, ease 150ms)',
    zoomMsMedian: median(zoom.map((r) => r.ms)),
    zoomRendersMedian: median(zoom.map((r) => r.renders)),
    panMsMedian: median(pan.map((r) => r.ms)),
    panRendersMedian: median(pan.map((r) => r.renders)),
    zoom,
    pan,
  };
  mkdirSync(dirname(opts.out), { recursive: true });
  writeFileSync(opts.out, JSON.stringify(summary, null, 1));
  console.log(JSON.stringify(summary, null, 1));
} finally {
  await browser.close();
}
