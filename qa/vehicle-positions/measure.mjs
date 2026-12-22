// #1138: where Live and Go actually draw each vehicle, against where the feed says it is.
//
// For every view it records, from the page itself:
//   - the vehicle features queryRenderedFeatures returns on the vehicle layers, with their
//     source point projected to screen px, against map.project(feed lon/lat): the source offset;
//   - the ink of the marker bodies (an L pass: Live's marks alone on black) and of their
//     pointers (the same pass, pointers only), as blob centroids in CSS px: the drawn offset and
//     the pointer's own direction, against the feed's and the page's bearings.
//
// Usage: node qa/vehicle-positions/measure.mjs --url http://127.0.0.1:8788 [--out qa/vehicle-positions]
// The site must be served (npm run dev on PORT); the relay is not needed: the committed recorded
// feed (qa/screen/fixtures/live-feed.json) is replayed over the page's WebSocket, as the screen
// suite does.
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { decodePng, litMask, components } from '../screen/pixels.mjs';
import { findControls, setPass, repaint, labelLayers } from '../screen/inpage.mjs';
import { loadRecordedFeed } from '../screen/live.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VIEWPORT = { w: 390, h: 844, dpr: 3 };
const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
// The two places the issue names: downtown (Union Station) and a suburb (Boulder).
const AREAS = { downtown: { lat: 39.7536, lon: -104.9996 }, suburb: { lat: 40.0163, lon: -105.2777 } };
const ZOOMS = { live: [12, 14, 16], go: [12, 12.5, 14, 16] }; // Go's own markers start at GO_FROM 12.5; z12 shows Live's marks
const THEMES = ['light', 'dark'];
// Smoke knobs: VIEWS caps the number of views (a quick run while tuning), THEME/MODE narrow them.
const LIMIT = Number(process.env.VIEWS) || Infinity;
const THEME_FILTER = process.env.THEME ? new Set(process.env.THEME.split(',')) : null;
const MODE_FILTER = process.env.MODE ? new Set(process.env.MODE.split(',')) : null;
const ONLY = process.env.ONLY ?? null; // one view key, mode-zoom-theme-area, for a close look
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

/** Blobs of a mask, in CSS px: box, centroid and pixel count. */
function blobs(mask, w, h, dpr, minPx) {
  const { items, labels } = components(mask, w, h);
  const out = [];
  for (const it of items) {
    if (it.count < minPx * dpr * dpr) continue;
    let sx = 0, sy = 0;
    const [x0, y0, x1, y1] = it.box;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (labels[y * w + x] === it.id) { sx += x; sy += y; }
    out.push({ cx: sx / it.count / dpr, cy: sy / it.count / dpr, px: it.count, box: [x0 / dpr, y0 / dpr, (x1 - x0 + 1) / dpr, (y1 - y0 + 1) / dpr].map(r1) });
  }
  return out;
}

const angleDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
const direction = (dx, dy) => (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;

/** Camera move that keeps the mode in the address, then waits for the map to be still and drawn. */
async function setCamera(page, { zoom, lat, lon, mode }) {
  // Move the camera directly (no animation) and keep the address in step. The opening fit
  // overwrites the first hash after load, so writing the hash alone can be a no-op.
  return page.evaluate(({ zoom, lat, lon, mode }) => new Promise((ok) => {
    const m = window.sheetsMap;
    history.replaceState(null, '', `#${zoom}/${lat}/${lon}?mode=${mode}`);
    m.jumpTo({ center: [lon, lat], zoom });
    const t0 = performance.now();
    const tick = () => {
      const waited = performance.now() - t0;
      // Capture only a settled frame: the markers are re-placed as tiles arrive, and a shot taken
      // mid-handoff can read a stale anchor. Wait for the tiles (20 s cap), then a short settle.
      if ((!m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded()) || waited > 20000) {
        setTimeout(() => ok({ waited: Math.round(performance.now() - t0), tiles: m.areTilesLoaded() }), 700);
        return;
      }
      setTimeout(tick, 50);
    };
    tick();
  }), { zoom, lat, lon, mode });
}

/** What the page says it drew: each vehicle layer's rendered features (source point projected), the feed's own projections. */
function readDrawn() {
  const m = window.sheetsMap;
  const project = (c) => { const p = m.project(c); return [p.x, p.y]; };
  const rendered = {};
  for (const l of m.getStyle().layers) {
    if (l.type !== 'symbol' || (l.source !== 'live-vehicles' && l.source !== 'live-go')) continue;
    const def = m.getLayer(l.id);
    if (!def || def.visibility === 'none') continue;
    if (m.getZoom() < (def.minzoom ?? 0) || m.getZoom() >= (def.maxzoom ?? 24)) continue;
    try {
      const fs = m.queryRenderedFeatures({ layers: [l.id] });
      if (fs.length) rendered[l.id] = fs.filter((f) => f.geometry?.type === 'Point').map((f) => ({ props: { ...f.properties }, at: project(f.geometry.coordinates) }));
    } catch { /* layer not queryable yet */ }
  }
  const feed = window.__feedProbe.latest;
  const rows = feed.vehicles.list.map((v) => ({ id: String(v[0]), route: String(v[1]), bearing: v[6], at: project([v[4], v[5]]), lon: v[4], lat: v[5] }));
  return { zoom: m.getZoom(), centre: m.getCenter().toArray(), rows, rendered };
}

/** One view: camera, drawn features, body and pointer ink. Returns plain data plus the map capture. */
async function runView(page, { zoom, lat, lon, mode, theme, area, outDir }) {
  const t0 = Date.now();
  const cam = await setCamera(page, { zoom, lat, lon, mode });
  const tCam = Date.now();
  const settled = cam?.tiles !== false;
  const drawn = await page.evaluate(readDrawn);
  const shot = await page.screenshot();
  const tShot = Date.now();
  await page.evaluate(setPass, { mode: 'L', keep: 'body' });
  await page.evaluate(repaint);
  const bodyPng = await page.screenshot();
  await page.evaluate(setPass, { mode: 'restore' });
  await page.evaluate(setPass, { mode: 'L', keep: 'tip' });
  await page.evaluate(repaint);
  const tipPng = await page.screenshot();
  await page.evaluate(setPass, { mode: 'restore' });
  await page.evaluate(repaint);
  const tPass = Date.now();

  const dpr = VIEWPORT.dpr;
  const body = await decodePng(bodyPng), tip = await decodePng(tipPng);
  const bodyBlobs = blobs(litMask(body, 24), body.w, body.h, dpr, 6);
  const tipBlobs = blobs(litMask(tip, 24), tip.w, tip.h, dpr, 3);
  const W = body.w / dpr, H = body.h / dpr;
  // A capsule is about 30 px wide and its pointer reaches ~15 px more: nearer the edge the mark is clipped and its centroid says nothing.
  const onScreen = (p) => p[0] > 45 && p[0] < W - 45 && p[1] > 45 && p[1] < H - 45;

  // The layer each vehicle was drawn in, and its properties (bearing, tip scale/offset).
  const byId = new Map();
  for (const [layer, fs] of Object.entries(drawn.rendered)) for (const f of fs) {
    const id = String(f.props.id ?? f.props.route);
    if (!byId.has(id) || /tips?$/.test(layer)) byId.set(id, { layer, ...f });
  }
  const rows = [];
  for (const v of drawn.rows) {
    if (!onScreen(v.at)) continue;
    const f = byId.get(v.id);
    const srcOffset = f ? Math.hypot(f.at[0] - v.at[0], f.at[1] - v.at[1]) : null;
    // The nearest body blob, and whether another vehicle's expected point is as near to it (a merged blob).
    const near = bodyBlobs.map((b) => ({ b, d: Math.hypot(b.cx - v.at[0], b.cy - v.at[1]) })).sort((a, b) => a.d - b.d)[0];
    const candidates = drawn.rows.filter((o) => Math.hypot(o.at[0] - v.at[0], o.at[1] - v.at[1]) < 40);
    // Touching marks merge into one blob: if the blob is also near another vehicle's point (within 10 px
    // of this one's distance), its centroid is between them and says nothing about either.
    const shared = !!near && near.d < 30 && candidates.some((o) => o !== v && Math.hypot(near.b.cx - o.at[0], near.b.cy - o.at[1]) < near.d + 10);
    const inkOffset = near && near.d <= 30 && !shared ? Math.hypot(near.b.cx - v.at[0], near.b.cy - v.at[1]) : null;
    // Pointer: the tip blob nearest this vehicle's point; its direction from the point is the drawn heading.
    const tipNear = tipBlobs.map((b) => ({ b, d: Math.hypot(b.cx - v.at[0], b.cy - v.at[1]) })).sort((a, b) => a.d - b.d)[0];
    const pointer = tipNear && tipNear.d <= 30 ? { dist: tipNear.d, bearing: direction(tipNear.b.cx - v.at[0], tipNear.b.cy - v.at[1]), px: tipNear.b.px } : null;
    rows.push({
      id: v.id, route: v.route, layer: f?.layer ?? null,
      at: v.at.map(r1), feedBearing: v.bearing, drawnBearing: f && Number.isFinite(Number(f.props.bearing)) && f.props.headingKnown !== false && f.props.headingKnown !== 'false' ? Number(f.props.bearing) : null,
      tip: f?.props.tip != null ? Number(f.props.tip) : null, tipOffY: f?.props.tipOffY != null ? Number(f.props.tipOffY) : null,
      srcOffset: srcOffset == null ? null : r1(srcOffset), inkOffset: inkOffset == null ? null : r1(inkOffset), shared, noBlob: !near || near.d > 30, bodyBlob: near?.b ?? null, pointer,
    });
  }
  await mkdir(outDir, { recursive: true });
  const key = `${mode}-${zoom}-${theme}-${area}`;
  await writeFile(path.join(outDir, `${key}.png`), shot);
  if (ONLY) { await writeFile(path.join(outDir, `${key}-body.png`), bodyPng); await writeFile(path.join(outDir, `${key}-tip.png`), tipPng); }
  const tEnd = Date.now();
  console.log(`  ${key}: ${rows.length} vehicles, ${(tEnd - t0) / 1000}s (camera ${(tCam - t0) / 1000}s, shot ${(tShot - tCam) / 1000}s, passes ${(tPass - tShot) / 1000}s, read ${(tEnd - tPass) / 1000}s)${cam?.tiles ? '' : ' (tiles still loading)'}`);
  return { mode, zoom, theme, area, centre: [lat, lon], settled, rows, blobs: bodyBlobs.length, tips: tipBlobs.length, shot: `${key}.png` };
}

async function open(browser, { url, theme, mode, camera, replay }) {
  const context = await browser.newContext({ viewport: { width: VIEWPORT.w, height: VIEWPORT.h }, deviceScaleFactor: VIEWPORT.dpr, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.routeWebSocket('**/live/stream*', (ws) => { ws.send(JSON.stringify(replay.snapshot)); });
  await page.addInitScript((snapshot) => { window.__feedProbe = { latest: snapshot, seen: 1, recorded: true }; }, replay.snapshot);
  const hash = `#${camera.zoom}/${camera.lat}/${camera.lon}?mode=${mode}`;
  await page.goto(`${url.replace(/\/$/, '')}/?theme=${theme}&qa=1${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsLive && window.sheetsLive.on, null, { timeout: 60_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  // Wait until every feed vehicle the map knows is in the drawn source.
  await page.waitForFunction(() => {
    const d = window.sheetsMap.getSource('live-vehicles')?.serialize?.().data;
    const feed = window.__feedProbe?.latest;
    return d?.features?.length && feed?.vehicles?.list?.length && d.features.length >= Math.min(feed.vehicles.list.length, 1) && d.features.length > 0;
  }, null, { timeout: 60_000 });
  await page.evaluate((l) => { window.__scrLabels = l; }, await page.evaluate(labelLayers));
  await page.evaluate(findControls, { hide: true });
  await page.evaluate(repaint);
  return { context, page, errors };
}

const arg = (a, n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };

async function main(argv) {
  const url = arg(argv, '--url');
  if (!url) { console.error('--url is required (the dev server on PORT)'); return 2; }
  const out = path.resolve(arg(argv, '--out') ?? path.join(ROOT, 'qa/vehicle-positions'));
  const shots = path.join(ROOT, 'qa/.scratch/vehicle-positions/shots');
  const replay = await loadRecordedFeed();
  console.log(`#1138: replaying ${replay.snapshot.vehicles.list.length} recorded vehicles, captured ${replay.capturedAt}; ${url}`);
  const browser = await chromium.launch({ args: GPU_ARGS });
  const views = [];
  try {
    for (const theme of THEMES) {
      if (THEME_FILTER && !THEME_FILTER.has(theme)) continue;
      for (const mode of ['live', 'go']) {
        if (MODE_FILTER && !MODE_FILTER.has(mode)) continue;
        const first = AREAS.downtown;
        const { context, page, errors } = await open(browser, { url, theme, mode, camera: { zoom: 12, ...first }, replay });
        try {
          for (const zoom of ZOOMS[mode]) {
            for (const [area, c] of Object.entries(AREAS)) { if (views.length >= LIMIT) break; if (!ONLY || ONLY === `${mode}-${zoom}-${theme}-${area}`) views.push(await runView(page, { zoom, ...c, mode, theme, area, outDir: shots })); }
            for (const v of replay.snapshot.vehicles.list) { if (views.length >= LIMIT) break; if (!ONLY || ONLY === `${mode}-${zoom}-${theme}-vehicle-${v[0]}`) views.push(await runView(page, { zoom, lat: v[5], lon: v[4], mode, theme, area: `vehicle-${v[0]}`, outDir: shots })); }
            console.log(`${mode} ${theme} z${zoom}: ${views.reduce((n, v) => n + v.rows.length, 0)} vehicle readings so far`);
          }
        } finally {
          if (errors.length) console.log(`${mode} ${theme} page errors: ${errors.slice(0, 3).join(' | ')}`);
          await context.close();
        }
      }
    }
  } finally { await browser.close(); }

  // Summary: per mode, zoom and theme, the source and ink offsets and the heading differences.
  const summary = [];
  for (const mode of ['live', 'go']) for (const zoom of ZOOMS[mode]) for (const theme of THEMES) {
    const rows = views.filter((v) => v.mode === mode && v.zoom === zoom && v.theme === theme && v.settled !== false).flatMap((v) => v.rows.map((r) => ({ ...r, area: v.area })));
    const unsettled = views.filter((v) => v.mode === mode && v.zoom === zoom && v.theme === theme && v.settled === false).length;
    const stat = (xs) => {
      if (!xs.length) return null;
      const s = [...xs].sort((a, b) => a - b), p95 = s[Math.max(0, Math.ceil(s.length * 0.95) - 1)];
      return { n: s.length, max: r2(s.at(-1)), p95: r2(p95), median: r2(s[Math.floor(s.length / 2)]), mean: r2(s.reduce((a, b) => a + b, 0) / s.length) };
    };
    const withPointer = rows.filter((r) => r.pointer && r.drawnBearing != null);
    summary.push({
      mode, zoom, theme, vehicles: rows.length, unsettledViews: unsettled,
      srcOffset: stat(rows.map((r) => r.srcOffset).filter((x) => x != null)),
      inkOffset: stat(rows.map((r) => r.inkOffset).filter((x) => x != null)),
      shared: rows.filter((r) => r.shared).length,
      noBlob: rows.filter((r) => r.inkOffset == null && !r.shared && r.noBlob).length,
      pointerVsDrawn: stat(withPointer.map((r) => angleDiff(r.pointer.bearing, r.drawnBearing))),
      pointerVsFeed: stat(withPointer.map((r) => angleDiff(r.pointer.bearing, r.feedBearing))),
      feedVsDrawn: stat(rows.filter((r) => r.drawnBearing != null).map((r) => angleDiff(r.feedBearing, r.drawnBearing))),
    });
  }
  // The five largest ink offsets, with the view each came from.
  const flat = views.filter((v) => v.settled !== false).flatMap((v) => v.rows.filter((r) => r.inkOffset != null).map((r) => ({ ...r, view: { mode: v.mode, zoom: v.zoom, theme: v.theme, area: v.area, shot: v.shot } })));
  // The worst five vehicles: one view each (the largest offset), so a tie does not fill the list with one bus.
  const perVehicle = new Map();
  for (const r of [...flat].sort((a, b) => b.inkOffset - a.inkOffset)) if (!perVehicle.has(r.id)) perVehicle.set(r.id, r);
  const worst = [...perVehicle.values()].slice(0, 5);
  const doc = { version: 1, made: new Date().toISOString(), url, commit: process.env.GIT_COMMIT ?? null, replay: { recorded: true, capturedAt: replay.capturedAt, vehicles: replay.snapshot.vehicles.list.length, alerts: replay.snapshot.alerts.list.length }, viewport: VIEWPORT, summary, worst: worst.map((w) => ({ id: w.id, route: w.route, inkOffset: w.inkOffset, srcOffset: w.srcOffset, pointerVsDrawn: w.pointer && w.drawnBearing != null ? r1(angleDiff(w.pointer.bearing, w.drawnBearing)) : null, view: w.view, at: w.at })), views };
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, 'measurements.json'), JSON.stringify(doc, null, 1));

  // Crops of the five worst, from their saved map captures.
  const crops = [];
  for (const [i, w] of worst.entries()) {
    const img = await loadImage(await readFile(path.join(shots, w.view.shot)));
    const canvas = createCanvas(img.width, img.height), ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const dpr = VIEWPORT.dpr, half = 70 * dpr;
    const x = Math.round(w.at[0] * dpr - half), y = Math.round(w.at[1] * dpr - half), side = half * 2;
    const crop = createCanvas(side, side), cctx = crop.getContext('2d');
    cctx.drawImage(canvas, Math.max(0, x), Math.max(0, y), side, side, 0, 0, side, side);
    // Corner ticks around the feed's point, never over the marker: four 10 px marks 8 px out.
    cctx.strokeStyle = '#ff00aa'; cctx.lineWidth = 2 * dpr;
    const cx = side / 2, cy = side / 2, gap = 9 * dpr, len = 10 * dpr;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      cctx.beginPath(); cctx.moveTo(cx + dx * gap, cy + dy * gap); cctx.lineTo(cx + dx * (gap + len), cy + dy * (gap + len)); cctx.stroke();
    }
    const name = `worst-${i + 1}-${w.view.mode}-z${w.view.zoom}-${w.view.theme}-${String(w.id).replace(/[^\w.-]/g, '_')}-${w.inkOffset}px.png`;
    await writeFile(path.join(out, name), await crop.encode('png'));
    crops.push(name);
  }
  doc.crops = crops;
  await writeFile(path.join(out, 'measurements.json'), JSON.stringify(doc, null, 1));
  for (const s of summary) console.log(`${s.mode} z${s.zoom} ${s.theme}: n ${s.vehicles} src ${JSON.stringify(s.srcOffset)} ink ${JSON.stringify(s.inkOffset)} ptr-vs-drawn ${JSON.stringify(s.pointerVsDrawn)} ptr-vs-feed ${JSON.stringify(s.pointerVsFeed)} feed-vs-drawn ${JSON.stringify(s.feedVsDrawn)} shared ${s.shared} noBlob ${s.noBlob}`);
  console.log(`worst: ${worst.map((w) => `${w.id} ${w.inkOffset}px`).join(', ')}`);
  console.log(`wrote ${path.join(out, 'measurements.json')} and ${crops.length} crops`);
  return 0;
}

main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => { console.error(e); process.exitCode = 2; });
