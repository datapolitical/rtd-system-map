// Issue #323 verification captures: a picked line's stops, and a stop's next-arrivals card,
// on the continuous map at phone and desktop sizes, in both themes, from real built RTD data.
// The pick link is what a tap on the line's card produces. The last rows tap a drawn line first.
// Run with the local map on PORT=8788: `node qa/323-route-stops/capture.mjs`
import { chromium } from '@playwright/test';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const out = here('./');
await mkdir(out, { recursive: true });

const stopsData = JSON.parse(await readFile(here('../../public/data/route-stops.geojson'), 'utf8'));
const tokens = (text) => String(text ?? '').split(/[\s,]+/).filter(Boolean);
const stopRoutes = (f) => tokens(f.properties.mode === 'rail' ? f.properties.lines : f.properties.routes);
const rank = (mode) => {
  const counts = new Map();
  for (const f of stopsData.features) if (f.properties.mode === mode) for (const r of stopRoutes(f)) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
};
const busRoute = rank('bus'), railRoute = rank('rail');
const served = (mode, route) => stopsData.features.filter((f) => f.properties.mode === mode && stopRoutes(f).includes(route));
const median = (values) => { const v = [...values].sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
const medoid = (features) => {
  const lons = features.map((f) => f.geometry.coordinates[0]), lats = features.map((f) => f.geometry.coordinates[1]);
  const [lon, lat] = [median(lons), median(lats)];
  return features.reduce((best, f) => {
    const d = Math.hypot(f.geometry.coordinates[0] - lon, f.geometry.coordinates[1] - lat);
    return !best || d < best.d ? { f, d } : best;
  }, null).f;
};
const targetOf = (mode) => mode === 'bus' ? busRoute : railRoute;
const stopOf = (mode) => {
  const fs = served(mode, targetOf(mode));
  if (mode === 'bus') return medoid(fs);
  // The rail stop with the most of its line's other stations within about 3.5 km,
  // so a phone screen holds a run of stations rather than a lone one.
  return fs.reduce((best, f) => {
    const [lon, lat] = f.geometry.coordinates;
    const near = fs.filter((g) => Math.hypot(g.geometry.coordinates[0] - lon, g.geometry.coordinates[1] - lat) < 0.035).length;
    return !best || near > best.near ? { f, near } : best;
  }, null).f;
};

const pixelStats = async (buffer, x, y, radius = 6) => {
  const img = await loadImage(buffer);
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const lum = (xx, yy) => {
    const i = Math.max(0, Math.min(img.width - 1, Math.round(xx))), j = Math.max(0, Math.min(img.height - 1, Math.round(yy)));
    const d = ctx.getImageData(i, j, 1, 1).data;
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * lin(d[0]) + 0.7152 * lin(d[1]) + 0.0722 * lin(d[2]);
  };
  let lo = 1, hi = 0;
  for (let j = y - radius; j <= y + radius; j++) for (let i = x - radius; i <= x + radius; i++) { const l = lum(i, j); lo = Math.min(lo, l); hi = Math.max(hi, l); }
  return { max: +hi.toFixed(3), min: +lo.toFixed(3), contrast: +((hi + 0.05) / (lo + 0.05)).toFixed(2) };
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const views = [
  { name: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
];
const manifest = [];
const tap = (page, view, x, y) => view.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

async function open(view, theme, mode, target, stop) {
  const context = await browser.newContext({ ...view, deviceScaleFactor: 1, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(({ theme }) => { localStorage.setItem('live', 'off'); localStorage.setItem('theme', theme); }, { theme });
  const [lon, lat] = stop.geometry.coordinates;
  await page.goto(`${base}/?theme=${theme}#14.0/${lat}/${lon}/${mode}/${encodeURIComponent(target)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const map = window.sheetsMap;
    return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
  }, null, { timeout: 90_000 });
  await page.waitForFunction(() => window.sheetsMap.queryRenderedFeatures({ layers: ['route-stops'] }).length > 0, null, { timeout: 30_000 });
  await page.waitForTimeout(400);
  return { context, page, errors };
}

async function linePoint(page, mode, target) {
  return page.evaluate(({ mode, target }) => {
    const map = window.sheetsMap, n = 3, width = innerWidth, height = innerHeight;
    const layer = mode === 'bus' ? `pick-bus-${n}` : `rail-${n}`;
    if (!map.getLayer(layer)) return null;
    for (const f of map.queryRenderedFeatures({ layers: [layer] })) {
      if (mode === 'bus' ? !String(f.properties.routes ?? '').split(/,\s*/).includes(target) : f.properties.route !== target) continue;
      const paths = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const path of paths) for (let i = 1; i < path.length; i++) {
        const at = path[i].map((v, j) => (v + path[i - 1][j]) / 2);
        const p = map.project(at);
        if (p.x > 80 && p.x < width - 80 && p.y > 150 && p.y < height - 240) return { x: p.x, y: p.y };
      }
    }
    return null;
  }, { mode, target });
}

async function stopPoint(page, mode, target) {
  return page.evaluate(({ mode, target }) => {
    const map = window.sheetsMap, width = innerWidth, height = innerHeight;
    const fs = map.queryRenderedFeatures({ layers: ['route-stops'] }).filter((f) => f.properties.mode === mode
      && String(mode === 'rail' ? f.properties.lines : f.properties.routes).split(/[\s,]+/).includes(target));
    const cx = width / 2, cy = (height - 170) / 2;
    return fs.map((f) => { const p = map.project(f.geometry.coordinates); return { x: p.x, y: p.y, key: f.properties.key }; })
      .filter((p) => p.x > 28 && p.x < width - 28 && p.y > 110 && p.y < height - 120)
      .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0] ?? null;
  }, { mode, target });
}

async function arrivals(page, mode, target) {
  await page.waitForFunction(() => {
    const card = document.querySelector('#card');
    return card && !card.hidden && card.classList.contains('arrival') && !card.querySelector('.departures')?.textContent.includes('Loading');
  }, null, { timeout: 45_000 });
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => {
    const card = document.querySelector('#card');
    return {
      pick: window.sheetsPick,
      card: card.innerText.replace(/\s+/g, ' ').trim(),
      cardRect: (({ x, y, width, height }) => ({ x, y, width, height }))(card.getBoundingClientRect()),
      stops: window.sheetsMap.queryRenderedFeatures({ layers: ['route-stops'] }).length,
      theme: document.documentElement.dataset.theme ?? null,
    };
  });
  if (state.pick?.mode !== mode || state.pick?.route !== target) throw new Error(`${mode} ${target}: stop tap cleared the pick`);
  if (!/NEXT DEPARTURES/i.test(state.card)) throw new Error(`${mode} ${target}: stop card has no next departures`);
  return state;
}

try {
  for (const mode of ['bus', 'rail']) for (const theme of ['light', 'dark']) for (const view of views) {
    const target = targetOf(mode), stop = stopOf(mode);
    const { context, page, errors } = await open(view, theme, mode, target, stop);
    const lineAt = await linePoint(page, mode, target);
    const lineShot = await page.screenshot();
    await writeFile(here(`./${mode}-${view.name}-${theme}-line.png`), lineShot);
    const point = await stopPoint(page, mode, target);
    if (!point) throw new Error(`${mode} ${target}: no visible stop`);
    await tap(page, view, point.x, point.y);
    const state = await arrivals(page, mode, target);
    const stopShot = await page.screenshot();
    await writeFile(here(`./${mode}-${view.name}-${theme}-stop.png`), stopShot);
    const row = { mode, route: target, viewport: view.name, theme, lineAt, stopAt: point, ...state,
      stopRing: await pixelStats(stopShot, point.x, point.y),
      lineInk: lineAt ? await pixelStats(lineShot, lineAt.x, lineAt.y, 4) : null,
      pageErrors: errors,
      files: { line: `${mode}-${view.name}-${theme}-line.png`, stop: `${mode}-${view.name}-${theme}-stop.png` } };
    manifest.push(row);
    console.log(`${mode} ${view.name} ${theme}: route ${target}, ${row.stops} stops drawn, ring ${row.stopRing.contrast}:1, line ${row.lineInk?.contrast}:1, "${state.card.slice(0, 44)}"`);
    await context.close();
  }

  // The rider's actual first tap: from no pick, tap the drawn line; it picks its only route.
  for (const view of views.filter((v) => v.name === 'desktop')) for (const theme of ['light', 'dark']) {
    const target = busRoute, stop = stopOf('bus');
    const [lon, lat] = stop.geometry.coordinates;
    const context = await browser.newContext({ ...view, deviceScaleFactor: 1, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(({ theme }) => { localStorage.setItem('live', 'off'); localStorage.setItem('theme', theme); }, { theme });
    await page.goto(`${base}/?theme=${theme}#14.3/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const map = window.sheetsMap;
      return window.sheetsReady && map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
    }, null, { timeout: 90_000 });
    const line = await page.evaluate(({ target }) => {
      const map = window.sheetsMap, width = innerWidth, height = innerHeight;
      for (const f of map.queryRenderedFeatures({ layers: ['bus-3'] })) {
        if (!String(f.properties.routes ?? '').split(/,\s*/).includes(target)) continue;
        const paths = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
        for (const path of paths) for (let i = 1; i < path.length; i++) {
          const at = path[i].map((v, j) => (v + path[i - 1][j]) / 2);
          const p = map.project(at);
          if (p.x < 80 || p.x > width - 80 || p.y < 150 || p.y > height - 240) continue;
          // A tap means the nearest stop first, so do not choose a point on a drawn stop.
          const stopLayers = ['stop', 'pick-stop', 'group-stop', 'pick-letter', 'stop-letter'].map((id) => `${id}-3`).filter((id) => map.getLayer(id));
          const box = [[p.x - 24, p.y - 24], [p.x + 24, p.y + 24]];
          if (stopLayers.length && map.queryRenderedFeatures(box, { layers: stopLayers }).length) continue;
          return { x: p.x, y: p.y };
        }
      }
      return null;
    }, { target });
    if (!line) throw new Error(`${view.name}: no drawn bus line to tap`);
    await tap(page, view, line.x, line.y);
    await page.waitForFunction(() => document.querySelector('#card') && !document.querySelector('#card').hidden, null, { timeout: 15_000 });
    const chip = page.locator(`#card button[data-mode="bus"][data-route="${target}"]`).first();
    if (await chip.count()) await chip.click();
    await page.waitForTimeout(400);
    await page.waitForFunction(() => window.sheetsMap.queryRenderedFeatures({ layers: ['route-stops'] }).length > 0, null, { timeout: 30_000 });
    await page.waitForTimeout(400);
    const point = await stopPoint(page, 'bus', target);
    if (!point) throw new Error(`${view.name} ${theme}: no stop after tapping the line`);
    await tap(page, view, point.x, point.y);
    const state = await arrivals(page, 'bus', target);
    const shot = await page.screenshot();
    await writeFile(here(`./line-tap-${view.name}-${theme}-stop.png`), shot);
    manifest.push({ flow: 'tap-line-first', mode: 'bus', route: target, viewport: view.name, theme, lineTapAt: line, stopAt: point, ...state,
      stopRing: await pixelStats(shot, point.x, point.y), pageErrors: errors,
      files: { stop: `line-tap-${view.name}-${theme}-stop.png` } });
    console.log(`tap-line ${view.name} ${theme}: route ${target}, ${state.stops} stops drawn, card "${state.card.slice(0, 44)}"`);
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(here('./manifest.json'), JSON.stringify({ busRoute, railRoute, generated: new Date().toISOString(), rows: manifest }, null, 1));
console.log(`wrote ${manifest.length} rows to qa/323-route-stops`);
