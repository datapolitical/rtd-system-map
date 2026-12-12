// Go refine (PR #405, issue #400): captures for the visual pass and the gate. NOT FOR MERGE (capture branch only).
//  - vehicles: RTD's recorded VehiclePosition feed (qa/fade-review/recorded, 2026-10-13 16:50 MDT) replayed through /live/stream;
//  - timetable and map: the build's own public/data, at the recording's clock;
//  - rider: Playwright geolocation ~40 m from the stop = SIMULATED, and tagged so in every picture that uses it.
// Usage: node qa/refine/capture.mjs --site http://127.0.0.1:PORT [--out qa/.scratch/refine/final]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';
import { vehiclesFrom, message } from '../../public/js/realtime.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const SITE = args.site || `http://127.0.0.1:${process.env.PORT || 8788}`;
const OUT = path.resolve(args.out || 'qa/.scratch/refine/final');
fs.mkdirSync(OUT, { recursive: true });

const REC_S = 1791931814, REC_MS = REC_S * 1000; // the feed header's own time: 2026-10-13T22:50:14Z
const vf = vehiclesFrom(decodeFeed(new Uint8Array(fs.readFileSync('qa/fade-review/recorded/VehiclePosition-2026-10-13T1650-MDT.pb'))));
const snap = JSON.stringify(message({ seq: 1, at: REC_MS, vehicles: vf, alerts: { at: REC_S, list: [] }, problem: null }, 'snapshot'));

// The places, found by name in the build's stops (no ids in code).
const stops = JSON.parse(fs.readFileSync('public/data/stops.geojson', 'utf8')).features;
const RAD = Math.PI / 180;
const offset = (lon, lat, m, brg) => { const d = m / 6371008.8, p = lat * RAD, b = brg * RAD; const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b)); return [(lon * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2))) / RAD, p2 / RAD]; };
const PLACES = [['colfax', 'Colfax & Broadway Civic Center Station', 'Eastbound'], ['boulder', 'Broadway & Spruce St', null]].map(([key, name, heading]) => {
  const stop = stops.find((f) => f.properties.name === name && (!heading || f.properties.heading === heading));
  if (!stop) throw new Error(`no stop named ${name}`);
  const [lon, lat] = stop.geometry.coordinates;
  console.log(`PLACE ${key}: stop ${stop.properties.id} "${stop.properties.name}" ${stop.properties.heading}`);
  return { key, lon, lat, rider: offset(lon, lat, 40, 45) };
});
console.log(`vehicles in recording: ${vf.list.length}`);

const VIEWPORTS = [{ width: 390, height: 844 }, { width: 375, height: 667 }];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const waitForMap = (page) => page.waitForFunction(() => { const m = window.sheetsMap; return m && m.loaded() && !m.isMoving(); }, null, { timeout: 30000 });
const settle = async (page, ms = 1500) => { await waitForMap(page); await page.waitForTimeout(ms); await waitForMap(page); };
const log = [];
const BEFORE_ONLY = 'before-only' in args || process.argv.includes('--before-only'); // only Network and Live before Go: for the same pictures from main

// Pixels, not the map's own word for it: is each marker's fill really on the screenshot where the marker is?
async function markersSeen(ctx, png, marks) {
  const p = await ctx.newPage();
  const out = await p.evaluate(async ({ b64, marks }) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
    return marks.map((m) => {
      const rgb = [1, 3, 5].map((i) => parseInt(m.fill.slice(i, i + 2), 16));
      const w = 28, h = 16, d = g.getImageData(Math.round(m.x * 2 - w), Math.round(m.y * 2 - h), w * 2, h * 2).data;
      let hit = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) + Math.abs(d[i + 1] - rgb[1]) + Math.abs(d[i + 2] - rgb[2]) < 60) hit++;
      return { text: m.text, share: +(hit / (d.length / 4)).toFixed(2) };
    });
  }, { b64: png.toString('base64'), marks });
  await p.close();
  return out;
}
const state = (page) => page.evaluate(() => {
  const m = window.sheetsMap, box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
  const marks = (m.getSource('live-go')?.serialize().data?.features ?? []).map((f) => { const q = m.project(f.geometry.coordinates); return { text: f.properties.text, size: f.properties.size, fill: `#${String(f.properties.pill).split('-').pop()}`, x: q.x, y: q.y }; });
  const lines = m.getLayersOrder().map((id) => m.getLayer(id)).filter((l) => l.type === 'line' && /^(sheet-|routes-)/.test(String(l.source)));
  return { classes: document.documentElement.className, zoom: +m.getZoom().toFixed(2), marks,
    rows: [...document.querySelectorAll('#go-strip .go-rows button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim() + (b.getAttribute('aria-pressed') === 'true' ? ' [picked]' : '')),
    title: document.querySelector('#go-strip h2')?.textContent ?? null, foot: document.querySelector('#go-strip .go-foot')?.textContent ?? null,
    line: document.querySelector('#go-line')?.textContent, boxes: { mode: box('#mode-control'), finder: box('#finder .bar'), list: box('#go-strip .go-panel'), locate: box('#locate-toggle') },
    quietLines: `${lines.filter((l) => JSON.stringify(m.getPaintProperty(l.id, 'line-opacity') ?? null).includes('0.45')).length}/${lines.length}`,
    liveMarksShown: m.queryRenderedFeatures({ layers: m.getLayersOrder().filter((id) => /^live-(bus|train)/.test(id)) }).length };
});
async function shot(page, ctx, tag, { sim = false, check = false } = {}) {
  await page.evaluate((sim) => { document.querySelector('.simloc-tag')?.remove(); if (!sim) return; const t = document.createElement('div'); t.className = 'simloc-tag'; t.textContent = 'simulated location';
    t.style.cssText = 'position:fixed;right:12px;top:45%;z-index:9999;background:#161c28;color:#fff;font:600 11px system-ui,sans-serif;padding:4px 8px;border-radius:10px'; document.body.appendChild(t); }, sim);
  const d = await state(page);
  const png = await page.screenshot({ path: path.join(OUT, `${tag}.png`) });
  const seen = check ? await markersSeen(ctx, png, d.marks) : null;
  const row = { tag, ...d, marks: d.marks.map((m) => `${m.text}@${m.size}`), ...(seen ? { markersSeen: seen, markersMissing: seen.filter((s) => s.share < 0.12).map((s) => s.text) } : {}) };
  log.push(row); console.log('SHOT', JSON.stringify(row));
  return png;
}
async function open(vp, theme, place, granted) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true, ...(granted ? { geolocation: { longitude: place.rider[0], latitude: place.rider[1] }, permissions: ['geolocation'] } : {}) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.routeWebSocket(/\/live\/stream/, (ws) => { ws.send(snap); ws.onMessage(() => {}); });
  await page.clock.setFixedTime(REC_MS);
  await page.goto(`${SITE}/#14.5/${place.lat.toFixed(5)}/${place.lon.toFixed(5)}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
  await settle(page);
  return { ctx, page };
}
const enterGo = async (page) => {
  await page.click('#go-button');
  await page.waitForFunction(() => { const s = document.querySelector('#go-strip'); return s && !s.hidden && s.querySelector('.go-panel') && !(document.querySelector('#locate-status')?.textContent || '').trim(); }, null, { timeout: 25000 }).catch(() => console.log('WARN list or locate pill not settled'));
  await settle(page, 3500); // the one-time fit and the redraw after it
};

try {
  for (const place of PLACES) for (const vp of VIEWPORTS) for (const theme of ['light', 'dark']) {
    const base = `${place.key}-${vp.width}x${vp.height}-${theme}`;
    // 1. Location granted (simulated): Go, a picked row, the search opened.
    if (!BEFORE_ONLY) {
      const { ctx, page } = await open(vp, theme, place, true);
      await enterGo(page);
      await shot(page, ctx, `${base}-go`, { sim: true, check: true });
      const rows = await page.$$('#go-strip .go-rows button');
      if (rows.length > 1) { await rows[1].tap(); await settle(page, 1200); await shot(page, ctx, `${base}-go-picked`, { sim: true, check: true }); }
      await page.tap('#finder input'); await page.waitForTimeout(600);
      await shot(page, ctx, `${base}-go-search-open`, { sim: true });
      await ctx.close();
    }
    // 2. Location off (the browser is never asked for a position it can give): Network and Live before Go, Go from the map
    //    centre, then Live and Network again at the same view. Before and after must be the same picture.
    if ((vp.width === 375) === (theme === 'light')) {
      const { ctx, page } = await open(vp, theme, place, false);
      const view = await page.evaluate(() => ({ center: window.sheetsMap.getCenter().toArray(), zoom: window.sheetsMap.getZoom() }));
      const back = async () => { await page.evaluate((v) => window.sheetsMap.jumpTo(v), view); await settle(page, 2500); };
      const netBefore = await shot(page, ctx, `${base}-network-before`);
      // CONTROL, no Go involved: the same kind of move away and back that Go makes. If this alone changes the picture,
      // a before/after difference is the map's own name placement after a move, not something Go left behind.
      await page.evaluate(() => window.sheetsMap.easeTo({ zoom: window.sheetsMap.getZoom() - 0.6, duration: 300 })); await settle(page, 1500); await back();
      const netControl = await shot(page, ctx, `${base}-network-control`);
      await page.click('#live-button');
      await page.waitForFunction(() => (window.sheetsMap.getSource('live-vehicles')?.serialize().data?.features?.length ?? 0) > 0, null, { timeout: 25000 }).catch(() => console.log('WARN no live vehicles'));
      await settle(page, 2500);
      const liveBefore = await shot(page, ctx, `${base}-live-before`);
      if (BEFORE_ONLY) { await ctx.close(); continue; }
      await enterGo(page);
      await shot(page, ctx, `${base}-go-denied`, { check: true });
      await page.click('#live-button'); await settle(page, 1500); await back();
      const liveAfter = await shot(page, ctx, `${base}-live-after`);
      await page.click('#network-button'); await settle(page, 1500); await back();
      const netAfter = await shot(page, ctx, `${base}-network-after`);
      const same = { tag: `${base}-unchanged`, controlSameBytes: netBefore.equals(netControl), afterSameAsControl: netControl.equals(netAfter), liveSameBytes: liveBefore.equals(liveAfter), networkSameBytes: netBefore.equals(netAfter) };
      log.push(same); console.log('COMPARE', JSON.stringify(same));
      await ctx.close();
    }
  }
  fs.writeFileSync(path.join(OUT, 'capture-info.json'), JSON.stringify(log, null, 1));
} finally { await browser.close(); }
