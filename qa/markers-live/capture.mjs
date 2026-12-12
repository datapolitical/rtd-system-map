// Bus marker comparison (?marker=12 arrow banner vs ?marker=15 compact round) on the real map.
// Remove existing PNGs for a fresh capture. With PORT and LIVE_PORT exported, start
// npm run dev and npm run dev:live, then run:
//   RERECORD=1 node qa/markers-live/capture.mjs
// REAL vehicle positions are recorded once from the live relay and frozen, so all four shots of a
// view (2 markers x 2 themes) show the same buses. View centres are derived from the site's served
// route-stops.geojson (names / modes), picking the candidate with the most real buses in view.
// The rotation sheet uses INJECTED test points (not vehicles), captioned as such.
// Chromium, 390x844 CSS px, deviceScaleFactor 2, screenshots scaled to CSS px.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const OUT = path.resolve(HERE, '../.scratch/markers-live');
const PUB = HERE; // PNGs are committed beside the script
fs.mkdirSync(OUT, { recursive: true });
const { defaultBrowserType, ...phone } = devices['iPhone 14'];
const W = 390, H = 844;

const stops = (await (await fetch(`${BASE}/data/route-stops.geojson`)).json()).features;
const centroid = (fs_) => [fs_.reduce((a, f) => a + f.geometry.coordinates[0], 0) / fs_.length, fs_.reduce((a, f) => a + f.geometry.coordinates[1], 0) / fs_.length];
const named = (re, mode) => stops.filter((f) => re.test(f.properties.name) && (!mode || f.properties.mode === mode));

// Candidate centres per view.
const downtown = centroid([...named(/^Civic Center Station/), ...named(/Union Station/)].slice(0, 400));
const colfax = named(/Colfax/).filter((_, i) => i % 2 === 0).map((f) => f.geometry.coordinates);
const us36 = named(/^US 36 &/).map((f) => f.geometry.coordinates).filter((_, i) => i % 2 === 0);
const air = stops.filter((f) => f.properties.mode === 'rail' && /Airport|Pena/i.test(f.properties.name)).map((f) => f.geometry.coordinates);
const airC = centroid(stops.filter((f) => f.properties.mode === 'rail' && /^40th \/ Airport|^61st/.test(f.properties.name)));
const civic = centroid(named(/^Civic Center Station/));

// Web-mercator px per degree at a zoom (512px tiles): is a bus inside a 390x844 view?
const inView = (c, p, z) => {
  const s = 512 * 2 ** z, mx = (l) => (l + 180) / 360 * s, my = (la) => (0.5 - Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) / (2 * Math.PI)) * s;
  return Math.abs(mx(p[0]) - mx(c[0])) < W / 2 - 14 && Math.abs(my(p[1]) - my(c[1])) < H / 2 - 40;
};

async function open(browser, theme, marker) {
  const context = await browser.newContext({ ...phone, viewport: { width: W, height: H }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('live', 'on'); } catch {} });
  await page.goto(`${BASE}/?qa=1&theme=${theme}${marker ? `&marker=${marker}` : ''}#13/${downtown[1]}/${downtown[0]}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 90_000 });
  if (await page.evaluate(() => document.querySelector('#live-button')?.getAttribute('aria-pressed')) !== 'true') await page.click('#live-button');
  await page.waitForFunction(() => Boolean(window.sheetsMap.getSource('live-vehicles')), null, { timeout: 90_000 });
  await page.waitForFunction(() => Boolean(window.sheetsLive?.qa), null, { timeout: 90_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap.loaded(), null, { timeout: 90_000 }).catch(() => {});
  page.__errors = errors;
  return { context, page };
}
const settle = async (page) => {
  await page.waitForFunction(() => { const m = window.sheetsMap; return m && !m.isMoving() && m.loaded(); }, null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(800);
};
const isFrozen = (page, prefix) => page.evaluate((p) => { const f = window.sheetsMap.querySourceFeatures('live-vehicles'); return f.length > 0 && f.every((x) => String(x.properties.id).startsWith(p)); }, prefix);

const browser = await chromium.launch();
const report = { base: BASE, shots: [] };
try {
  // 1. record real vehicles
  const snapPath = path.join(OUT, 'real-snapshot.json');
  let snap;
  if (fs.existsSync(snapPath) && !process.env.RERECORD) snap = JSON.parse(fs.readFileSync(snapPath, 'utf8')); // resume: same frozen positions
  else {
    const { context, page } = await open(browser, 'light', null);
    await page.waitForFunction((min) => (window.sheetsMap.getSource('live-vehicles')?.serialize().data?.features?.length ?? 0) >= min, Number(process.env.MIN_VEHICLES || 50), { timeout: 180_000 });
    await page.waitForTimeout(3000);
    const data = await page.evaluate(() => JSON.parse(JSON.stringify(window.sheetsMap.getSource('live-vehicles').serialize().data)));
    for (const f of data.features) f.properties.id = `frozen-${f.properties.id}`;
    snap = { recordedAt: new Date().toISOString(), data };
    fs.writeFileSync(snapPath, JSON.stringify(snap));
    await context.close();
  }
  const feats = snap.data.features;
  report.recordedAt = snap.recordedAt;
  report.vehicles = { total: feats.length, bus: feats.filter((f) => f.properties.mode === 'bus').length, rail: feats.filter((f) => f.properties.mode === 'rail').length };
  report.busRoutes = {};
  for (const { properties: { mode, route } } of feats) {
    if (mode === 'bus') report.busRoutes[route] = (report.busRoutes[route] ?? 0) + 1;
  }
  console.log('recorded', report.vehicles);

  const best = (cands, z, mode) => {
    let top = null, n = -1;
    for (const c of cands) { const k = feats.filter((f) => (!mode || f.properties.mode === mode) && inView(c, f.geometry.coordinates, z)).length; if (k > n) { n = k; top = c; } }
    return { c: top, n };
  };
  const pickC = (cands, z, mode) => best(cands, z, mode).c;
  const V = [
    { name: 'downtown', c: downtown, zooms: [13, 14, 15] },
    { name: 'colfax', c: pickC(colfax, 14), zooms: [14, 15] },
    { name: 'us36', c: pickC(us36, 13), zooms: [13, 14] },
    { name: 'aline', c: pickC(air.length ? [airC, ...air] : [airC], 14), zooms: [14] },
    { name: 'downtown-low', c: downtown, zooms: [11], file: 'downtown' },
  ];
  for (const v of V) {
    const counts = Object.fromEntries(v.zooms.map((z) => {
      const visible = feats.filter((f) => inView(v.c, f.geometry.coordinates, z));
      return [z, { bus: visible.filter((f) => f.properties.mode === 'bus').length, rail: visible.filter((f) => f.properties.mode === 'rail').length }];
    }));
    report[v.name] = { center: v.c, counts };
  }

  // 2. view shots
  const missing = [];
  for (const theme of ['light', 'dark']) for (const marker of ['12', '15']) {
    const { context, page } = await open(browser, theme, marker);
    for (const v of V) for (const z of v.zooms) {
      if (z === 11 && theme === 'dark') continue;
      const file = `${v.file ?? v.name}-z${z}-m${marker}-${theme}.png`;
      if (fs.existsSync(path.join(PUB, file))) { report.shots.push(file); continue; }
      await page.evaluate(({ c, z }) => {
        window.sheetsMap.jumpTo({ center: c, zoom: z });
      }, { c: v.c, z });
      await page.keyboard.press('Escape');
      await settle(page);
      let ok = false;
      for (let a = 0; a < 6 && !ok; a++) {
        await page.evaluate(async ({ d, theme }) => {
          const { railInk } = await import('/js/sheets/style.js');
          const dir = await (await fetch('/data/directory.json')).json();
          const col = new Map(dir.routes.map((r) => [r.route, r.color]));
          for (const f of d.features) if (f.properties.mode === 'rail' && col.get(f.properties.route)) f.properties.ink = railInk(theme, col.get(f.properties.route)).ink;
          return window.sheetsLive.qa.drawSnapshot(d);
        }, { d: snap.data, theme });
        await settle(page);
        if (!await isFrozen(page, 'frozen-')) continue;
        const buf = await page.screenshot({ scale: 'css' });
        if (!await isFrozen(page, 'frozen-')) continue;
        fs.writeFileSync(path.join(PUB, file), buf); ok = true; console.log('shot', file);
        report.shots.push(file);
      }
      if (!ok) missing.push(file);
    }
    if (page.__errors.length) console.log('page errors', theme, marker, page.__errors);
    await context.close();
  }

  // 3. rotation sheet: INJECTED points
  const routes = ['15', 'FF', '15L', '120X', 'FreeRide'];
  const bearings = Array.from({ length: 12 }, (_, row) => row * 30);
  report.rotation = {};
  const injectedCount = (page) => page.evaluate((expected) => {
    const map = window.sheetsMap;
    const sourceIds = new Set(map.querySourceFeatures('live-vehicles').map((feature) => String(feature.properties.id)));
    if (sourceIds.size !== expected || [...sourceIds].some((id) => !id.startsWith('injected-'))) return null;
    const layers = map.getStyle().layers.filter(({ id }) => /^live-buses(-|$)/.test(id)).map(({ id }) => id);
    const rendered = map.queryRenderedFeatures({ layers }).map((feature) => String(feature.properties.id));
    return rendered.every((id) => sourceIds.has(id)) ? new Set(rendered).size : null;
  }, routes.length * bearings.length);
  for (const theme of ['light', 'dark']) for (const marker of ['12', '15']) {
    const file = `rotation-m${marker}-${theme}.png`;
    if (fs.existsSync(path.join(PUB, file))) { report.shots.push(file); continue; }
    const { context, page } = await open(browser, theme, marker);
    await page.evaluate((center) => {
      window.sheetsMap.jumpTo({ center, zoom: 16 });
    }, civic);
    await page.keyboard.press('Escape');
    await settle(page);
    let ok = false;
    for (let a = 0; a < 6 && !ok; a++) {
      await page.evaluate(({ routes, bearings, theme }) => {
        const m = window.sheetsMap;
        const x = (column) => 76 + column * 65;
        const y = (row) => 136 + row * 53;
        const features = bearings.flatMap((bearing, row) => routes.map((route, column) => {
          const { lng, lat } = m.unproject([x(column), y(row)]);
          return {
            type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] },
            properties: { id: `injected-${row}-${column}`, route, mode: 'bus', bearing, off: false },
          };
        }));
        window.sheetsLive.qa.drawSnapshot({ type: 'FeatureCollection', features });

        document.getElementById('inj-cap')?.remove();
        const box = document.createElement('div'); box.id = 'inj-cap';
        box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999;font:600 10px/1.1 system-ui;';
        const col = theme === 'dark' ? '#fff' : '#000', bg = theme === 'dark' ? 'rgba(0,0,0,.65)' : 'rgba(255,255,255,.8)';
        const title = document.createElement('div');
        title.textContent = 'INJECTED test points, not real vehicles';
        title.style.cssText = `position:absolute;left:8px;top:8px;padding:3px 6px;background:#c00;color:#fff;font:700 11px system-ui;`;
        box.append(title);
        const label = (value, left, top) => {
          const d = document.createElement('div');
          d.textContent = value;
          d.style.cssText = `position:absolute;left:${left}px;top:${top}px;transform:translate(-50%,-50%);color:${col};background:${bg};border-radius:3px;padding:2px 4px`;
          box.append(d);
        };
        label('Bearing', 25, 100);
        routes.forEach((route, column) => label(route, x(column), 100));
        bearings.forEach((bearing, row) => label(`${bearing}°`, 25, y(row)));
        document.body.append(box);
      }, { routes, bearings, theme });
      await settle(page);
      const rendered = await injectedCount(page);
      if (rendered === null) continue;
      const buf = await page.screenshot({ scale: 'css' });
      if (await injectedCount(page) !== rendered) continue;
      fs.writeFileSync(path.join(PUB, file), buf); console.log('shot', file); report.shots.push(file);
      report.rotation[file] = { rendered, injected: routes.length * bearings.length };
      ok = true;
    }
    if (!ok) missing.push(file);
    await context.close();
  }
  report.missing = missing;
} finally { await browser.close(); }
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
if (report.missing.length) process.exitCode = 1;
