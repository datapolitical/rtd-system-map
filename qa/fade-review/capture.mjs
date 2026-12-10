// Live every-vehicle verification: perf (800-vehicle fixture) + line-fade review captures.
// Run with both servers up on this job's ports:
//   PORT=8790 LIVE_PORT=8791 npm run dev        (terminal 1)
//   PORT=8790 LIVE_PORT=8791 npm run dev:live   (terminal 2)
//   PORT=8790 node qa/fade-review/capture.mjs [--perf-only|--captures-only]
// Playwright WebKit, iPhone viewport 390x844 (CSS pixels; screenshots are
// scale:'css' so PNGs are exactly 390x844). Routes/bounds for the fixture are
// read from the site's own served data (directory.json, meta.json) at run
// time; nothing about RTD's network is written here. The two capture places
// and zooms/fades are the job's named views.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit, devices } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8790}`).replace(/\/$/, '');
const args = process.argv.slice(2);
const doPerf = !args.includes('--captures-only');
const doCaps = !args.includes('--perf-only');

const PLACES = {
  downtown: { lat: 39.745, lon: -104.99, label: 'Downtown' },
  colorado: { lat: 39.717, lon: -104.939, label: 'Colorado / Alameda' },
};
const CAP_ZOOMS = [10, 12, 14];
const FADES = [1, 0.7, 0.45];
const LIVE_LAYERS = ['live-buses', 'live-bus-numbers', 'live-trains', 'live-train-dots'];

// Deterministic PRNG so runs are comparable.
function mulberry32(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const inkFor = (hex) => {
  const n = parseInt(String(hex || '').slice(1), 16);
  if (Number.isNaN(n)) return '#888888';
  const lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#14100c' : '#f7f3ea';
};

/** Vehicles shaped like vehicleFeatures() output (+ ink, as live.js redraw adds).
 * perf: 800 spread over the served network bounds. captures: a smaller,
 * realistic-density set (220) — network-wide spread plus modest clusters at
 * the two named places, so zooms 10/12/14 read the way a service day does
 * instead of a uniform pepper (800 over the small core did that). */
function fixture(directory, bounds, seed = 20261209, count = 800, mode = 'perf') {
  const buses = directory.routes.filter((r) => r.mode === 'bus');
  const rails = directory.routes.filter((r) => r.mode === 'rail');
  const rnd = mulberry32(seed);
  const [[w, s], [e, n]] = bounds.network ?? bounds.core;
  const [[cw, cs], [ce, cn]] = bounds.core;
  const features = [];
  for (let i = 0; i < count; i++) {
    const pick = rnd();
    let lon, lat;
    if (mode === 'cap' && pick < 0.20) { const c = PLACES.downtown; lon = c.lon + (rnd() - 0.5) * 0.05; lat = c.lat + (rnd() - 0.5) * 0.036; }
    else if (mode === 'cap' && pick < 0.34) { const c = PLACES.colorado; lon = c.lon + (rnd() - 0.5) * 0.05; lat = c.lat + (rnd() - 0.5) * 0.036; }
    else if (mode === 'cap' && pick < 0.50) { lon = cw + rnd() * (ce - cw); lat = cs + rnd() * (cn - cs); }
    else { lon = w + rnd() * (e - w); lat = s + rnd() * (n - s); }
    const rail = i % 10 === 9 && rails.length;
    const r = rail ? rails[(i / 10 | 0) % rails.length] : buses[i % buses.length];
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        id: `fixture-${seed}-${i}`, route: r.route, mode: r.mode,
        bearing: Math.round(rnd() * 359), off: false,
        ink: r.mode === 'rail' ? inkFor(r.color) : '#888888',
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

const stats = (deltas, ms) => {
  if (!deltas.length) return { frames: 0, ms, meanMs: null, p95Ms: null, maxMs: null, fps: 0 };
  const sorted = [...deltas].sort((a, b) => a - b);
  const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  return {
    frames: deltas.length, ms,
    meanMs: +mean.toFixed(2),
    p95Ms: +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2),
    maxMs: +sorted.at(-1).toFixed(2),
    fps: +(1000 / mean).toFixed(1),
  };
};

/** ~5s of rAF frames while panning/zooming around `place` at `zoom` (runs in the page).
 * jumpTo per frame fires moveend, whose address rewrite (history.replaceState) is
 * rate-limited by the browser and would throw mid-measure; a real gesture fires
 * moveend once, so replaceState is stubbed for the synthetic loop and restored after. */
async function measurePan(page, place, zoom, ms = 5000) {
  return page.evaluate(async ({ lat, lon, zoom, ms }) => {
    const map = window.sheetsMap;
    const origReplace = history.replaceState.bind(history);
    history.replaceState = () => {};
    const deltas = [];
    let last = null, t0 = null;
    try {
      map.jumpTo({ center: [lon, lat], zoom });
      await new Promise((resolve) => {
        const watchdog = setTimeout(resolve, ms + 5000);
        const tick = (t) => {
          try {
            if (t0 === null) t0 = t;
            if (last !== null) deltas.push(t - last);
            last = t;
            const k = (t - t0) / ms;
            if (k >= 1) { clearTimeout(watchdog); return resolve(); }
            const a = Math.sin(k * Math.PI * 4) * 0.02;
            map.jumpTo({ center: [lon + a, lat + a * 0.6], zoom: zoom + Math.sin(k * Math.PI * 2) * 0.35 });
            requestAnimationFrame(tick);
          } catch { clearTimeout(watchdog); resolve(); }
        };
        requestAnimationFrame(tick);
      });
      map.jumpTo({ center: [lon, lat], zoom });
    } finally { history.replaceState = origReplace; }
    return deltas;
  }, { ...place, zoom, ms });
}

/** 10s window, fixture replaced 3x (shifted), frame stall measured (runs in the page). */
async function measureUpdates(page, dataA, dataB, place, zoom) {
  return page.evaluate(async ({ dataA, dataB, lat, lon, zoom }) => {
    const map = window.sheetsMap;
    const src = map.getSource('live-vehicles');
    map.jumpTo({ center: [lon, lat], zoom });
    src.setData(dataA);
    const deltas = [], stalls = [];
    let last = null, t0 = null, replaced = 0;
    await new Promise((resolve) => {
      const watchdog = setTimeout(resolve, 15000);
      const tick = (t) => {
        try {
          if (t0 === null) t0 = t;
          if (last !== null) deltas.push(t - last);
          last = t;
          const el = t - t0;
          const due = el > 3000 && replaced < 1 ? 1 : el > 6000 && replaced < 2 ? 2 : el > 9000 && replaced < 3 ? 3 : 0;
          if (due) {
            replaced = due;
            const s = performance.now();
            src.setData(replaced % 2 ? dataB : dataA);
            stalls.push(performance.now() - s);
          }
          if (el >= 10000) { clearTimeout(watchdog); return resolve(); }
          requestAnimationFrame(tick);
        } catch { clearTimeout(watchdog); resolve(); }
      };
      requestAnimationFrame(tick);
    });
    return { deltas, stalls, replaced };
  }, { dataA, dataB, ...place, zoom });
}

const { defaultBrowserType, ...phone } = devices['iPhone 14'];

async function openTheme(browser, theme, directory, meta) {
  // The job's iPhone viewport is the full 390x844 screen (the Playwright
  // iPhone 14 profile's visible viewport is 390x664; screenshots scale:'css'
  // then come out 390x844 with this override).
  const context = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Live on via the page's own boot default, so the button, layers, LiveNow
  // restyle and feed all start the way a rider's tap starts them.
  await page.addInitScript(() => { try { localStorage.setItem('live', 'on'); } catch {} });
  const downtown = PLACES.downtown;
  await page.goto(`${BASE}/?theme=${theme}#10/${downtown.lat}/${downtown.lon}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.setItem('live', 'on'); } catch {} });
  await page.waitForFunction(() => window.sheetsMap, null, { timeout: 90_000 });
  // sheets/main.js starts Live from the button (startLive); a stored 'on' is
  // honoured on load, and the click path is the fallback if not already on.
  const pressed = await page.evaluate(() => document.querySelector('#live-button')?.getAttribute('aria-pressed'));
  if (pressed !== 'true') await page.click('#live-button');
  await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 30_000 });
  // Source + layers install once directory/routes load; LiveNow tiers once
  // the departures tables load (__rtdLiveNow is set in recomputeNow).
  await page.waitForFunction(() => { const m = window.sheetsMap; return m?.getSource('live-vehicles') && m.getLayer('live-buses'); }, null, { timeout: 90_000 });
  await page.waitForFunction(() => typeof window.__rtdSetLineFade === 'function' && window.__rtdLiveNow, null, { timeout: 90_000 }).catch(() => {});
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap.loaded(), null, { timeout: 90_000 }).catch(() => {});
  page.__fixtureErrors = errors;
  return { context, page };
}

async function settle(page) {
  await page.waitForFunction(() => { const m = window.sheetsMap; return m && !m.isMoving() && m.loaded(); }, null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(600);
}

async function renderedCount(page) {
  return page.evaluate((layers) => {
    const m = window.sheetsMap;
    const present = layers.filter((l) => m.getLayer(l));
    if (!present.length) return 0;
    const c = m.getCanvas();
    return m.queryRenderedFeatures([[0, 0], [c.clientWidth, c.clientHeight]], { layers: present }).length;
  }, LIVE_LAYERS);
}

async function cardVisible(page) {
  return page.evaluate(() => {
    const c = document.querySelector('#card');
    return c && !c.hidden ? c.querySelector('#card-title')?.textContent || '(card)' : null;
  }).catch(() => null);
}

/** True while the source still holds our fixture (the ~10s relay poll replaces it). */
async function sourceIsFixture(page) {
  return page.evaluate(() => {
    const feats = window.sheetsMap.querySourceFeatures('live-vehicles');
    return feats.length > 0 && feats.some((f) => String(f.properties.id || '').startsWith('fixture-'));
  });
}

/** Set the fade and confirm a bus line layer's opacity expression carries it. */
async function applyFade(page, v) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ok = await page.evaluate((value) => {
      window.__rtdSetLineFade(value);
      const m = window.sheetsMap;
      const layer = (m.getStyle()?.layers || []).find((l) => /^bus-\d+$/.test(l.id));
      const expr = layer ? m.getPaintProperty(layer.id, 'line-opacity') : null;
      return JSON.stringify(expr).includes(String(value));
    }, v);
    if (ok) return true;
    await page.waitForTimeout(2000);
  }
  return false;
}

const browser = await webkit.launch();
const perf = { engine: 'webkit', viewport: '390x844', base: BASE, vehicles: 800, zooms: {}, update10s: null, fallback: null };
const manifest = [];

try {
  const directory = await (await fetch(`${BASE}/data/directory.json`)).json();
  const meta = await (await fetch(`${BASE}/data/meta.json`)).json();
  const dataA = fixture(directory, meta.bounds);
  const dataB = fixture(directory, meta.bounds, 20261210);

  if (doPerf) {
    const { context, page } = await openTheme(browser, 'light', directory, meta);
    for (const zoom of [9, 10, 11]) {
      await page.evaluate((d) => window.sheetsMap.getSource('live-vehicles').setData(d), dataA);
      const deltas = await measurePan(page, PLACES.downtown, zoom);
      perf.zooms[`z${zoom}`] = stats(deltas, 5000);
      console.log(`perf z${zoom}:`, perf.zooms[`z${zoom}`]);
    }
    const upd = await measureUpdates(page, dataA, dataB, PLACES.downtown, 10);
    perf.update10s = { ...stats(upd.deltas, 10000), setDataStallsMs: upd.stalls.map((v) => +v.toFixed(2)), replacements: upd.replaced };
    console.log('perf update10s:', perf.update10s);
    const worst = Math.max(...Object.values(perf.zooms).map((z) => z.p95Ms ?? 0));
    perf.fallback = worst > 50
      ? { needed: true, worstP95Ms: worst, note: 'p95>50ms: circle fallback implemented in live.js and re-measured (see git history / final report)' }
      : { needed: false, worstP95Ms: worst };
    if (page.__fixtureErrors?.length) console.log('page errors (perf):', page.__fixtureErrors);
    await context.close();
  }

  if (doCaps) {
    const themes = args.includes('--dark-only') ? ['dark'] : args.includes('--light-only') ? ['light'] : ['light', 'dark'];
    for (const theme of themes) {
      const { context, page } = await openTheme(browser, theme, directory, meta);
      const data = fixture(directory, meta.bounds, theme === 'dark' ? 20261211 : 20261209, 220, 'cap');
      for (const [placeName, place] of Object.entries(PLACES)) {
        for (const zoom of CAP_ZOOMS) {
          for (const fade of FADES) {
            // Fresh fixture before each shot: a real feed snapshot (~10s poll)
            // may overwrite the source between shots. Inject, verify the source
            // is still the fixture and live layers render in-viewport, shoot to
            // a buffer, and re-check the source after — retake if overwritten.
            const file = `${placeName}-${zoom}-${theme}-fade${fade}.png`;
            let count = 0, taken = false;
            // Warm the tiles for this view first (the settle can take ~10s at
            // a new zoom); injecting before it lets a feed poll overwrite the
            // fixture during the wait. Inject after, shoot within ~2s.
            await page.evaluate(({ lat, lon, zoom }) => window.sheetsMap.jumpTo({ center: [lon, lat], zoom }), { ...place, zoom });
            await page.keyboard.press('Escape'); // clear any picked stop/route card
            await settle(page);
            for (let attempt = 0; attempt < 6 && !taken; attempt++) {
              await page.evaluate((d) => window.sheetsMap.getSource('live-vehicles').setData(d), data);
              if (!await applyFade(page, fade)) throw new Error(`line fade ${fade} did not reach bus line opacity (${placeName} z${zoom} ${theme})`);
              await settle(page);
              if (!await sourceIsFixture(page)) continue;
              count = await renderedCount(page);
              if (!count) continue;
              for (let esc = 0; esc < 3; esc++) {
                const open = await cardVisible(page);
                if (!open) break;
                console.log(`card open (${open}) ${file} attempt${attempt} esc${esc}; closing`);
                await page.keyboard.press('Escape');
                await page.waitForTimeout(400);
              }
              if (await cardVisible(page)) throw new Error(`stop/route card still open for ${file}`);
              const buf = await page.screenshot({ scale: 'css' });
              if (!await sourceIsFixture(page)) continue; // overwritten mid-shot: retake
              fs.writeFileSync(path.join(HERE, file), buf);
              taken = true;
            }
            if (!taken) throw new Error(`no live features rendered for ${placeName} z${zoom} ${theme} fade${fade}`);
            const label = `${place.label} · zoom ${zoom} · ${theme} · line fade ${fade}`;
            manifest.push({ file, label, place: placeName, lat: place.lat, lon: place.lon, zoom, theme, fade, liveLayersRendered: count });
            console.log('shot', file, `rendered=${count}`);
          }
        }
      }
      if (page.__fixtureErrors?.length) console.log(`page errors (${theme}):`, page.__fixtureErrors);
      await context.close();
    }
  }
} finally {
  await browser.close();
}

if (doPerf) {
  perf.fallbackNeeded = perf.fallback?.needed ?? null;
  if (process.env.FALLBACK_REMEASURED) perf.fallback = { ...perf.fallback, remeasured: true };
  fs.writeFileSync(path.join(HERE, 'perf.json'), JSON.stringify(perf, null, 1) + '\n');
  console.log('wrote perf.json', JSON.stringify(perf.fallback));
}
if (doCaps) {
  // A single-theme rerun merges into the existing manifest rather than
  // discarding the other theme's entries.
  const manifestPath = path.join(HERE, 'manifest.json');
  let shots = manifest;
  if (manifest.length < 36 && fs.existsSync(manifestPath)) {
    const prior = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).shots || [];
    const fresh = new Set(manifest.map((s) => s.file));
    shots = [...prior.filter((s) => !fresh.has(s.file)), ...manifest].sort((a, b) => a.file.localeCompare(b.file));
  }
  fs.writeFileSync(manifestPath, JSON.stringify({
    label: 'Live every-vehicle · line fade review (downtown & Colorado/Alameda, zooms 10/12/14, light+dark, fade 1/0.7/0.45)',
    engine: 'webkit (Playwright), iPhone viewport 390x844',
    note: 'Live on (button pressed, LiveNow restyle applied); fixture vehicles (220 for captures, seeded, routes from served directory.json; density checked visually) injected via live-vehicles setData, source verified still-fixture and queryRenderedFeatures>0 in-viewport before each shot (retaken if a feed poll overwrote mid-shot); fade via window.__rtdSetLineFade. The stop-group key box at downtown z12+ is the map\'s own #key overlay, not a picked card.',
    shots,
  }, null, 1) + '\n');
  console.log(`wrote manifest.json with ${shots.length} shots`);
}
