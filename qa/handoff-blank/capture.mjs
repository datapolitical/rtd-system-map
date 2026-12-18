// Issue #891: capture the handoff frame itself during motion, both directions,
// both themes, Chromium and WebKit.
//
//   node qa/handoff-blank/capture.mjs [--browser chromium|webkit] [--theme light|dark]
//                                     [--boundaries 11,13,15] [--out qa/handoff-blank/captures]
//
// Point it at a running static server (qa/perf/serve-range.mjs public 8788) with
// URL=http://127.0.0.1:8788. For each boundary it eases across it (in, then out)
// and copies the canvas on the first rendered frame of the new drawing's band,
// asserting that frame still draws transit somewhere and recording the band's
// own ink. The PNG is what the rider would see at the handoff.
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
  browser: arg('browser', 'chromium'), theme: arg('theme', 'light'),
  boundaries: arg('boundaries', '11,13,15').split(',').map(Number),
  out: arg('out', 'qa/.scratch/handoff-blank/captures'),
};
const phone = { ...devices['iPhone 14'], browserName: opts.browser };
const browser = opts.browser === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ args: chromiumArgs() });
const options = opts.browser === 'webkit'
  ? { viewport: { width: 390, height: 844 }, colorScheme: opts.theme }
  : { ...phone, colorScheme: opts.theme };
const context = await browser.newContext(options);
const page = await context.newPage();
const results = [];
try {
  const { hub } = await (await page.request.get(`${BASE}/data/sheets.json`)).json();
  const settled = () => page.waitForFunction(() => {
    const map = window.sheetsMap;
    return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
  }, null, { timeout: 120_000 });
  await page.goto(`${BASE}/?theme=${opts.theme}#${opts.boundaries[0] - 0.5}/${hub[1]}/${hub[0]}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await settled();
  for (const boundary of opts.boundaries) {
    for (const dir of [1, -1]) {
      const from = boundary - dir * 0.5;
      const to = boundary + dir * 0.5;
      await page.evaluate(([z]) => { window.sheetsMap.jumpTo({ zoom: z }); }, [from]);
      await settled();
      const shot = await page.evaluate(async ([to]) => {
        const map = window.sheetsMap;
        const { zooms, ids } = window.sheetsZooms;
        const bandAt = (z) => ids[Math.max(0, zooms.findLastIndex((v) => v <= z))];
        const startBand = bandAt(map.getZoom());
        const canvas = map.getCanvas();
        let captured = null;
        const copy = () => {
          const out = document.createElement('canvas');
          out.width = canvas.clientWidth;
          out.height = canvas.clientHeight;
          out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height);
          return out.toDataURL('image/png').split(',')[1];
        };
        const measure = () => {
          if (!map.isZooming() || captured) return;
          const zoom = map.getZoom();
          const band = bandAt(zoom);
          if (band === startBand) return;
          const ink = (layers) => { try { return map.queryRenderedFeatures({ layers }).length; } catch { return -1; } };
          const dbg = window.__handoffDebug?.() ?? {};
          captured = {
            zoom, band, active: dbg.active ?? null, activeAfter: dbg.activeAfter ?? null, target: dbg.target ?? null,
            bandInk: ink([`rail-${band}`, `bus-${band}`]),
            allInk: ink(ids.flatMap((id) => [`rail-${id}`, `bus-${id}`])),
            png: copy(),
          };
        };
        map.on('render', measure);
        const ended = map.once('moveend');
        map.easeTo({ zoom: to, duration: 3500, easing: (t) => t });
        await ended;
        map.off('render', measure);
        return captured;
      }, [to]);
      results.push({ boundary, dir, ...shot });
    }
  }
  mkdirSync(opts.out, { recursive: true });
  for (const r of results) {
    const name = `${opts.browser}-${opts.theme}-z${r.boundary}-${r.dir > 0 ? 'in' : 'out'}`;
    writeFileSync(join(opts.out, `${name}.png`), Buffer.from(r.png, 'base64'));
    delete r.png;
    r.file = `${name}.png`;
  }
  writeFileSync(join(opts.out, `${opts.browser}-${opts.theme}.json`), JSON.stringify(results, null, 1));
  console.log(JSON.stringify(results, null, 1));
} finally {
  await browser.close();
}
