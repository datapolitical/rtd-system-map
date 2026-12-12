// Go refine (PR #405, issue #400): captures of the Go looks under review. PROTOTYPE branch only.
//  - vehicles: RTD's recorded VehiclePosition feed (qa/fade-review/recorded, 2026-10-13 16:50 MDT) replayed through /live/stream;
//  - timetable: the build's own public/data, at the recording's clock;
//  - rider: Playwright geolocation ~40 m from the stop = SIMULATED, and tagged so in every picture.
// Usage: node qa/refine/capture.mjs --site http://127.0.0.1:PORT [--only A,B] [--out qa/.scratch/refine]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';
import { vehiclesFrom, message } from '../../public/js/realtime.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const SITE = args.site || `http://127.0.0.1:${process.env.PORT || 8788}`;
const OUT = path.resolve(args.out || 'qa/.scratch/refine');
fs.mkdirSync(OUT, { recursive: true });

const VARIANTS = {
  now: '',                                                         // today's Go (PR #405 head)
  A: 'golook=list&gomap=quiet&gomark=small&gosearch=0',            // one list
  B: 'golook=bare&gomap=quiet&gomark=small&gosearch=0',            // bare map, one line
  C: 'golook=stop&gomap=quiet&gomark=small&gosearch=0',            // the nearest stop's card
  'A-fullmap': 'golook=list&gomark=small&gosearch=0',              // A with the network at full strength
  'A-big': 'golook=list&gomap=quiet&gomark=big&gosearch=0',        // A with today's pills (at most 4, one per route)
  'A-search': 'golook=list&gomap=quiet&gomark=small',              // A with the search bar kept
};
const ONLY = args.only ? args.only.split(',') : Object.keys(VARIANTS).filter((k) => k !== 'now');

const REC_S = 1791931814, REC_MS = REC_S * 1000; // the feed header's own time: 2026-10-13T22:50:14Z
const vf = vehiclesFrom(decodeFeed(new Uint8Array(fs.readFileSync('qa/fade-review/recorded/VehiclePosition-2026-10-13T1650-MDT.pb'))));
const snap = JSON.stringify(message({ seq: 1, at: REC_MS, vehicles: vf, alerts: { at: REC_S, list: [] }, problem: null }, 'snapshot'));

// The place, found by name in the build's stops (no ids in code).
const stops = JSON.parse(fs.readFileSync('public/data/stops.geojson', 'utf8')).features;
const stop = stops.find((f) => f.properties.name === 'Colfax & Broadway Civic Center Station' && f.properties.heading === 'Eastbound');
const RAD = Math.PI / 180;
const offset = (lon, lat, m, brg) => { const d = m / 6371008.8, p = lat * RAD, b = brg * RAD; const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b)); return [(lon * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2))) / RAD, p2 / RAD]; };
const [lon, lat] = stop.geometry.coordinates;
const rider = offset(lon, lat, 40, 45);
console.log(`PLACE stop ${stop.properties.id} "${stop.properties.name}" ${stop.properties.heading}; vehicles in recording: ${vf.list.length}`);

const VIEWPORTS = [{ width: 390, height: 844 }, { width: 375, height: 667 }];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const waitForMap = (page) => page.waitForFunction(() => { const m = window.sheetsMap; return m && m.loaded() && !m.isMoving(); }, null, { timeout: 30000 });
const log = [];
try {
  for (const name of ONLY) for (const vp of VIEWPORTS) for (const theme of ['light', 'dark']) {
    const tag = `${name}-${vp.width}x${vp.height}-${theme}`;
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true, geolocation: { longitude: rider[0], latitude: rider[1] }, permissions: ['geolocation'] });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.routeWebSocket(/\/live\/stream/, (ws) => { ws.send(snap); ws.onMessage(() => {}); });
    await page.clock.setFixedTime(REC_MS);
    const q = VARIANTS[name];
    await page.goto(`${SITE}/${q ? `?${q}` : ''}#14.5/${lat.toFixed(5)}/${lon.toFixed(5)}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
    await waitForMap(page);
    await page.waitForTimeout(1500);
    await page.click('#go-button');
    await page.waitForFunction(() => document.querySelector('#go-line')?.textContent.includes('Around you'), null, { timeout: 20000 }).catch(() => console.log(tag, 'rider line not seen'));
    await page.waitForFunction(() => { const s = document.querySelector('#go-strip'); return s && !s.hidden && s.children.length && !(document.querySelector('#locate-status')?.textContent || '').trim(); }, null, { timeout: 20000 }).catch(() => console.log(tag, 'Go panel or locate status did not settle'));
    await waitForMap(page);
    await page.waitForTimeout(3000); // the fit-zoom ease and the redraw after it
    await waitForMap(page);
    const d = await page.evaluate(() => ({
      classes: document.documentElement.className,
      pills: window.sheetsMap?.getSource('live-go')?.serialize().data?.features?.map((f) => `${f.properties.text}${f.properties.first ? '*' : ''}`) ?? [],
      line: document.querySelector('#go-line')?.textContent,
      panel: document.querySelector('#go-strip')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 400),
      strip: (() => { const b = document.querySelector('#go-strip').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; })(),
      zoom: +window.sheetsMap.getZoom().toFixed(2),
      quiet: (() => { const m = window.sheetsMap, out = { lines: 0, dimmed: 0, sample: [] }; for (const id of m.getLayersOrder()) { const l = m.getLayer(id); if (l.type !== 'line' || !/^(sheet-|routes-)/.test(String(l.source))) continue; out.lines++; const v = m.getPaintProperty(id, 'line-opacity'); if (v !== undefined) { out.dimmed++; if (out.sample.length < 2) out.sample.push(`${id}=${JSON.stringify(v)}`); } } return out; })(),
    }));
    log.push({ tag, ...d, errors: errors.slice(0, 3) });
    console.log(tag, JSON.stringify(d), errors.length ? `PAGEERRORS ${errors.slice(0, 3).join(' | ')}` : '');
    await page.addStyleTag({ content: '.simloc-tag{position:fixed;right:12px;top:122px;z-index:9999;background:#161c28;color:#fff;font:600 11px system-ui,sans-serif;padding:4px 8px;border-radius:10px;letter-spacing:.02em}' });
    await page.evaluate(() => { const t = document.createElement('div'); t.className = 'simloc-tag'; t.textContent = 'simulated location'; document.body.appendChild(t); });
    await page.screenshot({ path: path.join(OUT, `${tag}.png`) });
    console.log('SHOT', `${tag}.png`);
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'capture-info.json'), JSON.stringify(log, null, 1));
} finally { await browser.close(); }
