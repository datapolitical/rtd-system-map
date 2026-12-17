// #100 / #586: route 483's picked line at Lincoln Station, z12-15, light and dark,
// plus the numeric reading of its geometry from the build's own files.
//
// The fault: when route 483 is picked, the picked line at Lincoln is RTD's source
// guide, which runs up the block, loops round, and comes back to where it started.
// It never settles on the station the street drawing reaches.
//
// Real-data captures, 390x844@2x Chromium, Live off, tiles settled. Run with a dev
// server on PORT (the job exports it):
//   node qa/100-483-lincoln/capture.mjs before
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const ROOT = path.resolve(new URL('../../', import.meta.url).pathname);
const OUT = path.join(new URL('.', import.meta.url).pathname, process.argv[2] || 'before');
await mkdir(OUT, { recursive: true });

const LINCOLN = [-104.869546, 39.545363]; // Lincoln Station, the E/R/T bar's middle
const GATE_B = [-104.86965, 39.54494];    // Lincoln Station Gate B (stop 26294), the 483's terminal
const metres = (a, b) => {
  const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  return Math.hypot((a[0] - b[0]) * 111320 * Math.cos(lat), (a[1] - b[1]) * 110540);
};
const mpp = (z) => (40075016.686 * Math.cos((LINCOLN[1] * Math.PI) / 180)) / (512 * 2 ** z);

// --- what the build drew, read from its own files -------------------------------------------
// The picked line is the sheet's route-line features. At a sheet's zoom, each path's nearest
// approach to the station and to Gate B, and whether any path is a closed loop (a curl).
async function geometry() {
  const rows = [];
  for (const [id, file, zoom] of [[2, '2', 12], [3, '3.5', 14], [4, '4', 16]]) {
    const d = JSON.parse(await readFile(path.join(ROOT, `public/data/sheet-${file}-routes.geojson`), 'utf8'));
    const parts = d.features.filter((f) => String(f.properties.routes).split(' ').includes('483'))
      .flatMap((f) => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]));
    const near = parts.filter((p) => Math.min(...p.map((c) => metres(c, LINCOLN))) < 800);
    let station = Infinity, gate = Infinity, endStation = Infinity, endGate = Infinity, loops = 0;
    for (const p of near) {
      station = Math.min(station, ...p.map((c) => metres(c, LINCOLN)));
      gate = Math.min(gate, ...p.map((c) => metres(c, GATE_B)));
      for (const e of [p[0], p.at(-1)]) { endStation = Math.min(endStation, metres(e, LINCOLN)); endGate = Math.min(endGate, metres(e, GATE_B)); }
      if (p.length > 2 && metres(p[0], p.at(-1)) < 15) loops++;
    }
    rows.push({ sheet: id, zoom, pathsNearLincoln: near.length, closedLoops: loops,
      stationMetres: +station.toFixed(1), gateBMetres: +gate.toFixed(1),
      endStationMetres: +endStation.toFixed(1), endGateBMetres: +endGate.toFixed(1),
      atZoom: { stationPx: +(station / mpp(zoom)).toFixed(1), gateBPx: +(gate / mpp(zoom)).toFixed(1),
        endStationPx: +(endStation / mpp(zoom)).toFixed(1), endGateBPx: +(endGate / mpp(zoom)).toFixed(1) } });
  }
  return rows;
}

// --- what the page shows -------------------------------------------------------------------
const shots = [12, 13, 14, 15].map((z) => ({ z, stem: `lincoln-z${z}` }));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = { base: BASE, geometry: await geometry(), shots: [] };
try {
  for (const s of shots) for (const theme of ['light', 'dark']) {
    const t0 = Date.now();
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block', browserName: 'chromium',
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { errors.push(e.message); console.log('page error:', e.message.slice(0, 300)); });
    page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text().slice(0, 300)); console.log('page console error:', m.text().slice(0, 300)); } });
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    // Loose tiles: the job has just cut them from this build, and the packed archive
    // is not what a fresh drawing should be read through.
    await page.goto(`${BASE}/?theme=${theme}&tiles=loose#${s.z}/${LINCOLN[1]}/${LINCOLN[0]}/bus/483`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.sheetsMap, null, { timeout: 90000 });
    await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 180000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const drawn = m.queryRenderedFeatures().filter((f) => ['bus', 'route-line'].includes(f.properties?.kind));
      const transit = drawn.length;
      const rings = drawn.filter((f) => f.properties.kind === 'route-line' && String(f.properties.routes).split(' ').includes('483'));
      const station = m.project([-104.869546, 39.545363]);
      const gate = m.project([-104.86965, 39.54494]);
      const style = m.getStyle();
      return { zoom: m.getZoom(), center: m.getCenter().toArray(), moving: m.isMoving(), loaded: m.areTilesLoaded(),
        ready: { sheetsReady: !!window.sheetsReady, layers: style?.layers?.length ?? 0, sources: Object.keys(style?.sources ?? {}).length },
        transit, rings483: rings.length,
        stationScreenPx: [station.x.toFixed(1), station.y.toFixed(1)],
        gateScreenPx: [gate.x.toFixed(1), gate.y.toFixed(1)], pick: window.sheetsPick ?? null };
    });
    const file = `${s.stem}-${theme}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    // The transit>0 gate: a blank map is a failed capture, never evidence.
    if (info.transit <= 0) manifest.failed = true;
    manifest.shots.push({ ...s, theme, file, ms: Date.now() - t0, errors: errors.slice(0, 5), ...info });
    console.log(`${file} zoom=${info.zoom} transit=${info.transit} rings483=${info.rings483} ready=${JSON.stringify(info.ready)} err=${errors.length} ${Date.now() - t0}ms`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest.geometry, null, 2));
  if (manifest.failed) { console.error('transit>0 gate failed: a capture drew no transit'); process.exitCode = 1; }
}
