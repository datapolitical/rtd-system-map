// End-of-gesture pictures for the cold pinch handoff (Alameda and Boulder,
// both themes). The map is opened at the widest drawing on a throttled, cold
// connection, pinched to zoom 16, and the canvas is copied on the first render
// after the gesture ends (and once it settles). Each picture records the transit
// features it drew, so a blank frame is a recorded number, not a guess.
//
//   node qa/handoff-893/capture-end.mjs --out DIR [--url http://127.0.0.1:8788]
//
// Writes <place>-<theme>-end.png and <place>-<theme>-settled.png plus index.json.
// Exits 1 if the end-of-gesture picture has no transit ink.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = (arg('url', process.env.URL ?? 'http://127.0.0.1:8788')).replace(/\/$/, '');
const OUT = arg('out', 'qa/.scratch/handoff-893');
const start = 8.75;
const end = 16;
const network = { offline: false, latency: 400, downloadThroughput: 9e6 / 8, uploadThroughput: 750e3 / 8 };
const places = {
  Alameda: { file: 'stations', name: 'Alameda Station' },
  Boulder: { file: 'facilities', name: 'Downtown Boulder Station' },
};
const commit = process.env.CHECK_BUILD_COMMIT ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

const browser = await chromium.launch({ args: chromiumArgs() });
const index = {};
let blankEnds = 0;
mkdirSync(OUT, { recursive: true });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ ...devices['iPhone 14'], browserName: 'chromium', colorScheme: theme, serviceWorkers: 'block' });
    for (const [place, location] of Object.entries(places)) {
      const page = await context.newPage();
      const response = await page.request.get(`${BASE}/data/${location.file}.geojson`);
      if (!response.ok()) throw new Error(`${location.file}.geojson: ${response.status()}`);
      const station = (await response.json()).features.find(({ properties }) => properties.name === location.name);
      if (!station) throw new Error(`${location.name} is not in the built data`);
      const [lon, lat] = station.geometry.coordinates;
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', network);
      await page.goto(`${BASE}/?theme=${theme}#${start}/${lat}/${lon}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120_000 });
      await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
      const shots = await page.evaluate(async ({ start, end }) => {
        const map = window.sheetsMap;
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) throw new Error('pinch inertia is still enabled');
        const canvas = map.getCanvas();
        const layers = map.getStyle().layers;
        const transit = layers.filter(({ id, type }) => type === 'line' && /^(rail|bus)-/.test(id)).map(({ id }) => id);
        const ink = () => { try { return map.queryRenderedFeatures({ layers: transit }).length; } catch { return -1; } };
        const copy = () => {
          const c = document.createElement('canvas');
          c.width = canvas.clientWidth;
          c.height = canvas.clientHeight;
          c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
          return c.toDataURL('image/png').split(',')[1];
        };
        const shots = {};
        let wanted = null;
        const onRender = () => {
          if (!wanted) return;
          const dbg = window.__handoffDebug?.() ?? {};
          const state = (set, id) => {
            const tm = map.style.tileManagers[`${set}-${id}`];
            const ts = tm.getIds().map((key) => tm.getTileByID(key));
            return { used: !!tm.used, n: ts.length, data: ts.filter((t) => t.hasData()).length, hold: ts.filter((t) => t.holdingForSymbolFade()).length };
          };
          const ids = [...new Set([0, dbg.active, dbg.activeAfter, dbg.target])].filter((id) => id !== undefined);
          shots[wanted] = { png: copy(), ink: ink(), zoom: map.getZoom(), active: dbg.active, activeAfter: dbg.activeAfter, target: dbg.target, best: dbg.best, needed: dbg.needed,
            resting: !map.isMoving(), tiles: Object.fromEntries(ids.map((id) => [id, Object.fromEntries(['ground', 'sheet', 'routes'].map((set) => [set, state(set, id)]))])) };
          wanted = null;
        };
        map.on('render', onRender);
        const frame = () => new Promise(requestAnimationFrame);
        const target = map.getCanvasContainer();
        const box = canvas.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const spread = (type, distance) => {
          const touches = distance === 0 ? [] : [-1, 1].map((sign, identifier) => new Touch({ identifier, target, clientX: x + sign * distance / 2, clientY: y }));
          target.dispatchEvent(new TouchEvent(type, { touches, targetTouches: touches, bubbles: true, cancelable: true }));
        };
        const from = map.getZoom();
        const delta = end - from + 0.00001;
        const distance = 2;
        spread('touchstart', distance);
        for (let step = 1; step <= 18; step++) {
          spread('touchmove', distance * 2 ** (delta * step / 18));
          await frame();
        }
        await frame();
        spread('touchend', 0);
        // The end of the gesture: the next rendered frame, and the settled one.
        wanted = 'end';
        map.triggerRepaint();
        await frame();
        await frame();
        await new Promise((resolve) => { map.once('idle', resolve); map.triggerRepaint(); });
        wanted = 'settled';
        map.triggerRepaint();
        await frame();
        await frame();
        map.off('render', onRender);
        return shots;
      }, { start, end });
      for (const [name, shot] of Object.entries(shots)) {
        const file = `${place.toLowerCase()}-${theme}-${name}.png`;
        writeFileSync(join(OUT, file), Buffer.from(shot.png, 'base64'));
        index[`${place}-${theme}-${name}`] = { file, ink: shot.ink, zoom: shot.zoom, active: shot.active, activeAfter: shot.activeAfter, target: shot.target, best: shot.best, needed: shot.needed, resting: shot.resting, tiles: shot.tiles };
        if (name === 'end' && !(shot.ink > 0)) blankEnds++;
      }
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ commit, network, start, end, shots: index }, null, 1));
console.log(JSON.stringify({ commit, shots: index }, null, 1));
process.exit(blankEnds ? 1 : 0);
