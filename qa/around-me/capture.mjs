// "Around me now" prototype pictures (issue #400): three candidate "Now" looks drawn on the
// REAL map with REAL recorded vehicle positions and REAL GTFS timetable data. DESIGN ONLY:
// this script never touches production code (public/, src/) — it opens the real site, turns
// Live on, draws the recorded vehicles through the page's own path
// (window.sheetsLive.qa.drawSnapshot, as in qa/fade-review/capture.mjs), and injects a
// prototype overlay (DOM/CSS + its own map layers) that lives only here.
//
// Run with both servers up on this job's ports:
//   PORT=8790 LIVE_PORT=8791 npm run dev        (terminal 1)
//   PORT=8790 LIVE_PORT=8791 npm run dev:live   (terminal 2)
//   PORT=8790 node qa/around-me/capture.mjs
// Playwright Chromium, phone 390x844 CSS px, screenshots scale:'css' (PNGs exactly 390x844;
// compositesd 1170x844). Places are found by NAME at run time from public/data/route-stops.geojson;
// routes, colours, directions and headsigns come from the served data. Nothing about RTD's
// network is hardcoded. Output: qa/around-me/pictures/*.png + selection.json beside this file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';
import { vehiclesFrom, vehicle, routeOf } from '../../public/js/realtime.js';
import { vehicleFeatures } from '../../public/js/live-state.js';
import { trackIndex } from '../../public/js/track.js';
import { clockIn, servicesOn, upcoming, chunkOf } from '../../public/js/panel/departures.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8790}`).replace(/\/$/, '');
const OUT = path.join(HERE, 'pictures');
fs.mkdirSync(OUT, { recursive: true });
const RECORDING = path.join(ROOT, 'qa/fade-review/recorded/VehiclePosition-2026-10-13T1650-MDT.pb');
const CAPTION = 'Simulated location · recorded vehicles 4:50 pm weekday · prototype';

// ---------------------------------------------------------------- data (Node side, real files)
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const directory = readJson('public/data/directory.json');
const meta = readJson('public/data/meta.json');
const routesGeo = readJson('public/data/routes.geojson');
const stopsGeo = readJson('public/data/route-stops.geojson');
const depIndex = readJson('public/data/departures/index.json');
const routeInfo = new Map(directory.routes.map((r) => [r.route, r]));
const aliases = meta.live?.routes ?? {};

const M_LAT = 110574, M_LON = 111320;
const distM = (a, b) => { const kx = M_LON * Math.cos((b[1] * Math.PI) / 180); return Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * M_LAT); };
const bearingOf = ([x0, y0], [x1, y1]) => ((Math.atan2((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0) * 180 / Math.PI) + 360) % 360;
const angDiff = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
const offsetPt = (lon, lat, metres, bearingRad) => {
  const d = metres / 6371008.8, p = (lat * Math.PI) / 180;
  const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(bearingRad));
  const l2 = (lon * Math.PI) / 180 + Math.atan2(Math.sin(bearingRad) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2));
  return [(l2 * 180) / Math.PI, (p2 * 180) / Math.PI];
};

// Places by name. Colfax: first stop (file order) whose name contains "Colfax & Broadway".
const stopFeatures = stopsGeo.features;
const colfaxStop = stopFeatures.find((f) => f.properties.name.includes('Colfax & Broadway'));
// Boulder: anchor is the first "Boulder Junction" stop; candidates start with Broadway/Boulder
// within 3 km of it; the one serving the most lines wins (ties: nearest the anchor, then file order).
const boulderAnchor = stopFeatures.find((f) => f.properties.name.includes('Boulder Junction'));
const boulderStop = stopFeatures
  .map((f, i) => ({ f, i }))
  .filter(({ f }) => /^(Broadway|Boulder)/.test(f.properties.name) && distM(f.geometry.coordinates, boulderAnchor.geometry.coordinates) <= 3000)
  .sort((a, b) => {
    const la = (a.f.properties.lines || '').split(' ').filter(Boolean).length;
    const lb = (b.f.properties.lines || '').split(' ').filter(Boolean).length;
    return lb - la || distM(a.f.geometry.coordinates, boulderAnchor.geometry.coordinates) - distM(b.f.geometry.coordinates, boulderAnchor.geometry.coordinates) || a.i - b.i;
  })[0].f;

// Recorded vehicles, through the same filter the page applies (fade-review's fromRecording).
function fromRecording(file) {
  const latest = { vehicles: vehiclesFrom(decodeFeed(new Uint8Array(fs.readFileSync(file)))) };
  const features = vehicleFeatures(latest, routeInfo, aliases, trackIndex(routesGeo));
  for (const f of features) f.properties.id = `frozen-${f.properties.id}`;
  return { features: { type: 'FeatureCollection', features }, feedAt: latest.vehicles.at, rows: latest.vehicles.list.length, raw: latest.vehicles.list.map((r) => vehicle(r)) };
}
const recording = fromRecording(RECORDING);
const recordedFC = recording.features;
console.log(`recording ${path.basename(RECORDING)}: ${recording.rows} rows, ${recordedFC.features.length} drawn, feed ${new Date(recording.feedAt * 1000).toISOString()}`);

// Timetable: the page's clock is the recording's feed time (2026-10-13 16:50 MDT). If the feed's
// calendar did not cover that date we would fall back to the nearest covered weekday at 16:50 and
// say so in captions; here the Sep26 feed (20260927–20270327) covers it, verified below.
const nowClock = clockIn(new Date(recording.feedAt * 1000), depIndex.tz);
const servicesToday = servicesOn(depIndex, nowClock.date);
console.log(`timetable ${depIndex.tz} ${nowClock.date} ${nowClock.minutes}min services=${servicesToday?.size ?? 'none (outside feed)'}`);
const chunkCache = new Map(), tripCache = new Map();
const depFile = (stopId) => {
  const ch = chunkOf(stopId, depIndex.files);
  if (!chunkCache.has(ch)) { try { chunkCache.set(ch, readJson(`public/data/departures/${ch}.json`)); } catch { chunkCache.set(ch, {}); } }
  return chunkCache.get(ch)[stopId] ?? null;
};
const tripFile = (stopId) => {
  const ch = chunkOf(stopId, depIndex.files);
  if (!tripCache.has(ch)) { try { tripCache.set(ch, readJson(`public/data/departures/trips-${ch}.json`)); } catch { tripCache.set(ch, {}); } }
  return tripCache.get(ch)[stopId] ?? null;
};
function headsignOf(stopId, trip) {
  if (!stopId || !trip) return null;
  const rec = depFile(stopId), tr = tripFile(stopId);
  if (!rec || !tr) return null;
  const id = Number(trip) - depIndex.tripBase;
  for (let j = 0; j < tr.length; j++) {
    if (tr[j]?.[1]?.includes(id)) { const pat = depIndex.patterns[rec.d[j][0]]; return pat ? pat[2] : null; }
  }
  return null;
}
const stopUpcoming = (stopId) => {
  const rec = depFile(stopId);
  if (!rec) return { rows: [], known: false };
  return upcoming([rec], depIndex, nowClock, { each: 2, within: 180 });
};

// ------------------------------------------------- along-route paths (route geometry graph)
const graphCache = new Map();
function baseGraph(route) {
  if (graphCache.has(route)) return graphCache.get(route);
  const nodes = new Map(), adj = new Map();
  const kOf = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  const addNode = (p) => { const k = kOf(p); if (!nodes.has(k)) nodes.set(k, p); if (!adj.has(k)) adj.set(k, new Map()); return k; };
  const link = (a, b) => {
    const ka = addNode(a), kb = addNode(b), w = distM(a, b);
    if (w < 0.01) return;
    if (!adj.get(ka).has(kb) || adj.get(ka).get(kb) > w) { adj.get(ka).set(kb, w); adj.get(kb).set(ka, w); }
  };
  for (const f of routesGeo.features) {
    if (f.properties.route !== route) continue;
    const g = f.geometry;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const line of lines) for (let i = 0; i + 1 < line.length; i++) link(line[i], line[i + 1]);
  }
  const g = { nodes, adj };
  graphCache.set(route, g);
  return g;
}
function projectOnto(graph, p) {
  let best = null;
  for (const [ka, nbrs] of graph.adj) for (const kb of nbrs.keys()) {
    if (ka > kb) continue;
    const a = graph.nodes.get(ka), b = graph.nodes.get(kb);
    const kx = M_LON * Math.cos((p[1] * Math.PI) / 180), ky = M_LAT;
    const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (!best || d < best.d) best = { d, ka, kb, t, pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
  }
  return best;
}
// Shortest path along the route's own shape between two points (vehicle -> stop, etc.).
function routePath(route, fromPt, toPt) {
  const base = baseGraph(route);
  if (!base.adj.size) return null;
  const pv = projectOnto(base, fromPt), ps = projectOnto(base, toPt);
  if (!pv || !ps) return null;
  const adj = new Map([...base.adj.entries()].map(([k, v]) => [k, new Map(v)]));
  const keyPt = new Map();
  const split = (pr, vk) => {
    const a = base.nodes.get(pr.ka), b = base.nodes.get(pr.kb);
    adj.get(pr.ka)?.delete(pr.kb); adj.get(pr.kb)?.delete(pr.ka);
    adj.get(pr.ka)?.set(vk, distM(a, pr.pt)); adj.get(pr.kb)?.set(vk, distM(b, pr.pt));
    if (!adj.has(vk)) adj.set(vk, new Map());
    adj.get(vk).set(pr.ka, distM(a, pr.pt)); adj.get(vk).set(pr.kb, distM(b, pr.pt));
    keyPt.set(vk, pr.pt);
  };
  split(pv, 'V'); split(ps, 'S');
  if (pv.ka === ps.ka && pv.kb === ps.kb) {
    const d = distM(pv.pt, ps.pt);
    adj.get('V').set('S', d); adj.get('S').set('V', d);
  }
  const dist = new Map([['V', 0]]), prev = new Map(), pq = [[0, 'V']];
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, u] = pq.shift();
    if (d > (dist.get(u) ?? Infinity)) continue;
    if (u === 'S') break;
    for (const [v, w] of adj.get(u) ?? []) {
      const nd = d + w;
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); pq.push([nd, v]); }
    }
  }
  if (!dist.has('S')) return null;
  const keys = []; let cur = 'S';
  while (cur) { keys.unshift(cur); if (cur === 'V') break; cur = prev.get(cur); }
  if (keys[0] !== 'V') return null;
  const coords = keys.map((k) => keyPt.get(k) ?? base.nodes.get(k)).filter(Boolean);
  return { dist: dist.get('S'), coords, pv, ps, adj, keyPt, firstKey: keys[1] };
}
const ptOfKey = (rp, base, k) => rp.keyPt.get(k) ?? base.nodes.get(k);
function endFor(info, hs) {
  if (!hs || !info?.goes?.length) return null;
  const toks = (s) => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((x) => x.length > 2 && !['station', 'via', 'avenue', 'ave'].includes(x)));
  const ht = toks(hs); let best = null, score = 0;
  for (const g of info.goes) { const gt = toks(g.name); let s = 0; for (const t of ht) if (gt.has(t)) s++; if (s > score) { score = s; best = g; } }
  return best && score > 0 ? best : null;
}
const HEADING_BEARING = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const BUS_MPS = 12 * 1609.344 / 3600, RAIL_MPS = 25 * 1609.344 / 3600;
const etaText = (along, mode) => {
  const mins = Math.max(1, Math.round(along / (mode === 'rail' ? RAIL_MPS : BUS_MPS) / 60));
  return { mins, mi: (along / 1609.344).toFixed(1) };
};
const dedupeCoords = (coords) => coords.filter((p, i) => i === 0 || distM(p, coords[i - 1]) > 1);
function subPath(coords, f0, f1) {
  const pts = dedupeCoords(coords);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distM(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1] || 1;
  const at = (f) => {
    const d = f * total;
    let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const seg = cum[i] - cum[i - 1] || 1, t = Math.min(1, Math.max(0, (d - cum[i - 1]) / seg));
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
  };
  const mid = (f0 + f1) / 2;
  return { coords: [at(f0), at(mid), at(f1)], mid: at(mid) };
}

// One rider place: stop, rider point 40 m off it, rider's bus, others coming, B traces, strip.
function evaluatePlace(stopFeat, placeKey) {
  const sp = stopFeat.properties, sc = stopFeat.geometry.coordinates;
  const riderPt = offsetPt(sc[0], sc[1], 40, Math.PI / 4);
  const serving = sp.lines.split(' ').filter(Boolean);
  const headingBrg = HEADING_BEARING[sp.dir] ?? 0;
  const cands = [];
  for (const v of recording.raw) {
    const vehPt = [v.lon, v.lat];
    if (distM(vehPt, sc) > 6000) continue;
    const route = routeOf(v.route, aliases, (r) => routeInfo.has(r));
    if (!route) continue;
    const info = routeInfo.get(route);
    const rp = routePath(route, vehPt, sc);
    if (!rp || rp.pv.d > 150 || rp.ps.d > 150) continue;
    const along = rp.dist;
    if (along < 80) continue; // at the stop already: not upstream of it
    const etaRaw = along / (info.mode === 'rail' ? RAIL_MPS : BUS_MPS) / 60;
    if (etaRaw > 25) continue;
    const hs = headsignOf(v.stop, v.trip);
    const end = endFor(info, hs);
    let toward = null;
    if (v.bearing != null && v.bearing !== 0 && rp.firstKey) {
      const base = baseGraph(route);
      const nextPt = rp.keyPt.get(rp.firstKey) ?? base.nodes.get(rp.firstKey);
      if (nextPt && Math.abs(angDiff(v.bearing, bearingOf(rp.pv.pt, nextPt))) < 70) toward = true;
      else if (nextPt) {
        for (const k of rp.adj.get('V')?.keys() ?? []) {
          if (k === rp.firstKey) continue;
          const p2 = rp.keyPt.get(k) ?? base.nodes.get(k);
          if (p2 && Math.abs(angDiff(v.bearing, bearingOf(rp.pv.pt, p2))) < 70) { toward = false; break; }
        }
      }
    }
    if (toward === null && end) {
      const dVE = routePath(route, vehPt, end.at)?.dist;
      const dSE = routePath(route, sc, end.at)?.dist;
      if (dVE != null && dSE != null) toward = Math.abs(dVE - (along + dSE)) < 120;
    }
    const guard = end ? Math.abs(angDiff(bearingOf(sc, end.at), headingBrg)) < 90 : null;
    cands.push({
      id: v.id, frozenId: `frozen-${v.id}`, rawRoute: v.route, route, trip: v.trip, mode: info.mode,
      serving: serving.includes(route), along, etaRaw, toward, guard, hs, endName: end?.name ?? null,
      lonlat: vehPt, nextStop: v.stop, bearing: v.bearing, coords: dedupeCoords(rp.coords),
    });
  }
  const riderPool = cands.filter((c) => c.serving && c.toward && c.guard === true).sort((a, b) => a.along - b.along);
  const riderBus = riderPool[0] ?? cands.filter((c) => c.serving && c.toward).sort((a, b) => a.along - b.along)[0];
  if (!riderBus) throw new Error(`no rider bus found for ${sp.id} ${sp.name}`);
  const byRoute = new Map();
  for (const c of cands.filter((c) => c.toward && c.etaRaw <= 10.2 && c.id !== riderBus.id)) {
    if (!byRoute.has(c.route) || byRoute.get(c.route).along > c.along) byRoute.set(c.route, c);
  }
  const others = [...byRoute.values()].sort((a, b) => a.etaRaw - b.etaRaw).slice(0, 3);
  const traces = serving.map((route) => {
    const best = cands.filter((c) => c.route === route && c.toward && c.etaRaw <= 20).sort((a, b) => a.along - b.along)[0];
    return best ? { route, cand: best } : null;
  }).filter(Boolean);
  // Closest 3 stops to the rider (the strip), with the timetable's next two times at each.
  const closest = stopFeatures
    .map((f) => ({ f, d: distM(f.geometry.coordinates, riderPt) }))
    .sort((a, b) => a.d - b.d).slice(0, 3)
    .map(({ f }) => {
      const up = stopUpcoming(f.properties.id);
      const flat = up.rows.flatMap((r) => r.times.map((t) => ({ route: r.name, clock: t.clock, minutes: t.minutes }))).sort((a, b) => a.minutes - b.minutes).slice(0, 2);
      return { id: f.properties.id, name: f.properties.name, lines: f.properties.lines, next: flat };
    });
  // Example detour: a dashed stretch of the rider bus's own approach path (mid-path in A/C;
  // near the stop in B, where the sheet covers the southern approach).
  const detour = subPath(riderBus.coords, 0.35, 0.7);
  const detourB = subPath(riderBus.coords, 0.8, 0.97);
  const closed = stopFeatures.filter((f) => f.properties.id !== sp.id)
    .map((f) => ({ f, d: distM(f.geometry.coordinates, riderPt) })).sort((a, b) => a.d - b.d)[0].f;
  // Look B rows from the rider stop's timetable; the rider's bus row goes first, highlighted.
  const up = stopUpcoming(sp.id);
  const riderRowIdx = up.rows.findIndex((r) => r.route === riderBus.route);
  const rowsB = up.rows.map((r, i) => ({
    route: r.route, name: r.name, headsign: r.headsign, isRider: i === riderRowIdx,
    times: r.times.map((t) => t.clock),
  }));
  const { mins, mi } = etaText(riderBus.along, riderBus.mode);
  riderBus.etaMins = mins; riderBus.distMi = mi;
  for (const o of others) { const e = etaText(o.along, o.mode); o.etaMins = e.mins; o.distMi = e.mi; }
  for (const t of traces) { const e = etaText(t.cand.along, t.cand.mode); t.cand.etaMins = e.mins; t.cand.distMi = e.mi; }
  const place = {
    key: placeKey, stopId: sp.id, stopName: sp.name, stopPt: sc, riderPt, heading: sp.heading, dir: sp.dir,
    serving, riderBus, others, traces, closest, closedStop: { id: closed.properties.id, name: closed.properties.name, pt: closed.geometry.coordinates },
    detour, detourB, rowsB,
    drawnTotal: recordedFC.features.length,
  };
  console.log(`[place ${placeKey}] stop ${sp.id} "${sp.name}" (${sp.heading}) at ${sc} rider ${riderPt.map((n) => n.toFixed(5))}`);
  console.log(`  rider bus: route ${riderBus.route} (raw ${riderBus.rawRoute}) id ${riderBus.id} along ${Math.round(riderBus.along)}m eta ${mins}min ${mi}mi hs=${riderBus.hs} toward=${riderBus.toward} guard=${riderBus.guard}`);
  console.log(`  others<=10min: ${others.map((o) => `${o.route}/${o.id}@${o.etaMins}min`).join(', ') || '(none)'}`);
  console.log(`  B traces: ${traces.map((t) => `${t.route}/${t.cand.id}@${t.cand.etaMins}min`).join(', ') || '(none)'}`);
  console.log(`  closest3: ${closest.map((c) => `${c.id} ${c.name} [${c.next.map((n) => `${n.route} ${n.clock}`).join(' ')}]`).join(' | ')}`);
  console.log(`  timetable: ${nowClock.date} ${nowClock.minutes}min (${depIndex.tz}) services=${servicesToday?.size} rider-stop rows=${rowsB.length}`);
  return place;
}
const places = [evaluatePlace(colfaxStop, 'colfax'), evaluatePlace(boulderStop, 'boulder')];
// Approximate recorded vehicles inside a z15 phone view, for the report.
function inViewCount(place, zoom) {
  const [clon, clat] = place.riderPt;
  const mpp = (156543.034 * Math.cos((clat * Math.PI) / 180)) / 2 ** zoom;
  const hw = (390 / 2) * mpp, hh = (844 / 2) * mpp;
  let n = 0;
  for (const f of recordedFC.features) {
    const [lon, lat] = f.geometry.coordinates;
    if (Math.abs((lon - clon) * M_LON * Math.cos((clat * Math.PI) / 180)) <= hw && Math.abs((lat - clat) * M_LAT) <= hh) n++;
  }
  return n;
}
for (const p of places) p.inViewZ15 = inViewCount(p, 15);

// ------------------------------------------------------------- browser-side prototype code
// Everything under window.__pm* is injected per shot and removed by resetProto; no file changes.
async function applyProto(cfg) {
  const map = window.sheetsMap;
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // teardown of any previous prototype on this page
  document.querySelector('#proto-root')?.remove();
  document.querySelector('#proto-style')?.remove();
  for (const id of [...(map.getStyle()?.layers ?? [])].map((l) => l.id)) if (id.startsWith('proto-')) map.removeLayer(id);
  if (map.getSource('proto')) map.removeSource('proto');
  if (map.getSource('my-location')) { for (const l of ['my-location-accuracy', 'my-location-accuracy-line', 'my-location-heading', 'my-location-halo', 'my-location-dot']) if (map.getLayer(l)) map.removeLayer(l); map.removeSource('my-location'); }
  // the page's own floating controls the sheet would bury: hidden for the shot, restored by reset
  const hideIds = cfg.control === 'nowbutton' ? [] : ['#live-button'];
  for (const s of [...hideIds, '#live-status', '#key', '#credit', '#inview', '#steps', '#theme-toggle']) {
    const el = $(s); if (el) { el.dataset.pmHidden = '1'; el.style.display = 'none'; }
  }
  const liveBtn = $('#live-button');
  if (cfg.control === 'nowbutton' && liveBtn) { const t = liveBtn.querySelector('.live-text'); if (t) t.textContent = 'Now'; }
  const locateWrap = $('#locate-wrap');
  if (locateWrap) locateWrap.style.bottom = cfg.sheetH ? `${cfg.sheetH + 12}px` : '';
  // The page's own (live relay) alert marks belong to today's real feed, not to the recorded
  // snapshot this prototype draws; hide them so the only alerts in frame are the labelled examples.
  for (const l of map.getStyle()?.layers ?? []) {
    if (l.id.startsWith('live-alert-')) { try { map.setLayoutProperty(l.id, 'visibility', 'none'); } catch {} }
  }
  // styles (site palette variables, so light/dark follow the page)
  const style = document.createElement('style'); style.id = 'proto-style';
  style.textContent = `
    #proto-root { position:absolute; inset:0; z-index:30; pointer-events:none; font-family: system-ui, sans-serif; color: var(--ink); }
    #proto-root * { box-sizing: border-box; }
    .pm-seg { position:absolute; top:66px; left:50%; transform:translateX(-50%); display:flex; background:var(--card); border-radius:999px; box-shadow:0 1px 8px rgb(0 0 0/.28), inset 0 0 0 1.5px var(--rim); overflow:hidden; font-size:14px; font-weight:600; }
    .pm-seg span { padding:9px 18px; color:var(--note); }
    .pm-seg span.on { background:var(--ink); color:var(--card); border-radius:999px; }
    .pm-pillbtn { position:absolute; top:66px; left:50%; transform:translateX(-50%); background:var(--card); color:var(--ink); border-radius:999px; box-shadow:0 1px 8px rgb(0 0 0/.28), inset 0 0 0 1.5px var(--rim); padding:10px 16px; font-size:14px; font-weight:600; white-space:nowrap; }
    .pm-pillbtn b { color:var(--live, #d97706); }
    .pm-inset { position:absolute; top:118px; right:10px; width:132px; background:color-mix(in srgb, var(--card) 92%, transparent); border-radius:14px; box-shadow:0 1px 8px rgb(0 0 0/.25); padding:8px; text-align:center; }
    .pm-inset .pm-pillbtn { white-space:normal; line-height:1.3; }
    .pm-inset .pm-lab { font-size:10px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:var(--note); margin-top:6px; }
    .pm-inset .pm-seg, .pm-inset .pm-pillbtn { position:static; transform:none; display:inline-flex; font-size:11px; box-shadow:inset 0 0 0 1.5px var(--rim); }
    .pm-inset .pm-seg span { padding:6px 10px; }
    .pm-inset .pm-pillbtn { padding:7px 9px; }
    .pm-inset .pm-nowbtn { display:inline-block; background:var(--card); color:var(--ink); border-radius:999px; box-shadow:inset 0 0 0 1.5px var(--rim); padding:7px 14px; font-size:12px; font-weight:600; }
    .pm-chipbtn-plain { }
    .pm-sheet { position:absolute; left:0; right:0; bottom:0; background:var(--card); border-radius:20px 20px 0 0; box-shadow:0 -2px 18px rgb(0 0 0/.25); padding:8px 14px 6px; pointer-events:auto; }
    .pm-sheet.fixedA { overflow:hidden; }
    .pm-handle { width:40px; height:4px; border-radius:2px; background:var(--rim); margin:0 auto 8px; }
    .pm-foot { font-size:8.5px; line-height:1.35; color:var(--note); text-align:center; margin-top:6px; }
    .pm-alertchip { display:inline-flex; align-items:center; gap:5px; background:#d97706; color:#fff; border-radius:999px; padding:4px 10px; font-size:11.5px; font-weight:700; white-space:nowrap; }
    .pm-cards { display:flex; gap:8px; }
    .pm-card { flex:1 1 0; min-width:0; border:1.5px solid var(--rim); border-radius:12px; padding:7px 8px; }
    .pm-card .nm { font-size:10.5px; font-weight:700; line-height:1.22; min-height:26px; }
    .pm-card .chips { display:flex; flex-wrap:wrap; gap:3px; margin:4px 0; }
    .pm-card .nx { font-size:11px; color:var(--ink); line-height:1.35; }
    .pm-chip { display:inline-block; min-width:26px; height:20px; padding:0 6px; border-radius:10px; text-align:center; font-size:11px; font-weight:700; line-height:20px; box-shadow:inset 0 0 0 1.5px var(--rim); color:var(--ink); }
    .pm-chip.rail { border-radius:999px; box-shadow:none; }
    .pm-row { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:9px; padding:7px 2px; border-top:1px solid color-mix(in srgb, var(--ink) 10%, transparent); }
    .pm-row .to { font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .pm-row .at { font-size:12.5px; font-weight:600; text-align:right; font-variant-numeric:tabular-nums; }
    .pm-row.rider { background:color-mix(in srgb, #1a73e8 14%, transparent); border-radius:10px; padding-left:8px; padding-right:8px; }
    .pm-tab { flex:1 1 0; min-width:0; font-size:10.5px; font-weight:600; text-align:center; padding:6px 4px; border-radius:999px; box-shadow:inset 0 0 0 1.5px var(--rim); color:var(--note); line-height:1.2; }
    .pm-tab.on { background:var(--ink); color:var(--card); box-shadow:none; }
    .pm-big { font-size:21px; font-weight:800; line-height:1.2; }
    .pm-big .mins { color:#1a73e8; }
    .pm-mapchip { position:absolute; background:var(--card); color:var(--ink); border-radius:999px; box-shadow:0 1px 6px rgb(0 0 0/.3), inset 0 0 0 1px var(--rim); padding:5px 10px; font-size:11.5px; font-weight:700; white-space:nowrap; transform:translate(-50%,-50%); }
    .pm-mapchip.amber { background:#d97706; color:#fff; box-shadow:0 1px 6px rgb(0 0 0/.3); }
    .pm-mapchip.red { background:#b91c1c; color:#fff; box-shadow:0 1px 6px rgb(0 0 0/.3); }
    .pm-beforeafter { position:absolute; top:118px; left:10px; background:var(--card); color:var(--ink); border-radius:8px; box-shadow:0 1px 6px rgb(0 0 0/.3); padding:4px 9px; font-size:11px; font-weight:700; }
    .pm-cornercap { position:absolute; right:8px; bottom:8px; width:158px; background:rgb(10 14 20/.78); color:#f3f5f9; border-radius:10px; padding:6px 8px; font-size:8px; line-height:1.4; }
  `;
  document.head.append(style);
  const root = document.createElement('div'); root.id = 'proto-root';
  document.body.append(root);
  const chipHtml = (r) => {
    const rail = r.mode === 'rail';
    const sty = rail && r.color ? ` style="background:${esc(r.color)};color:${esc(r.ink || '#fff')}"` : '';
    return `<span class="pm-chip${rail ? ' rail' : ''}"${sty}>${esc(r.name)}</span>`;
  };
  // ---- top control
  if (cfg.control === 'segmented') root.insertAdjacentHTML('beforeend', `<div class="pm-seg"><span>Network</span><span class="on">Now</span></div>`);
  if (cfg.control === 'pill') root.insertAdjacentHTML('beforeend', `<div class="pm-pillbtn"><b>●</b> Now · tap for Network</div>`);
  if (cfg.inset) {
    let mini = '';
    if (cfg.inset === 'S1') mini = `<div class="pm-seg"><span class="on">Network</span><span>Now</span></div>`;
    else if (cfg.inset === 'S2') mini = `<span class="pm-nowbtn">Now</span>`;
    else mini = `<div class="pm-pillbtn">Network · tap for Now</div>`;
    root.insertAdjacentHTML('beforeend', `<div class="pm-inset">${mini}<div class="pm-lab">Network</div></div>`);
  }
  if (cfg.beforeAfter) root.insertAdjacentHTML('beforeend', `<div class="pm-beforeafter">${esc(cfg.beforeAfter)}</div>`);
  root.insertAdjacentHTML('beforeend', `<div class="pm-cornercap">${esc(cfg.caption)}</div>`);
  // ---- bottom sheets
  const foot = `<div class="pm-foot">${esc(cfg.caption)}</div>`;
  if (cfg.look === 'A') {
    const cards = cfg.strip.map((s) => {
      const all = s.lines.split(' ').filter(Boolean);
      const shown = all.slice(0, 4).map((ln) => chipHtml({ name: ln })).join('') + (all.length > 4 ? `<span class="pm-chip">+${all.length - 4}</span>` : '');
      return `<div class="pm-card"><div class="nm">${esc(s.name)}</div><div class="chips">${shown}</div><div class="nx">${s.next.length ? s.next.map((n) => `${esc(n.route)} ${esc(n.clock)}`).join('<br>') : 'no departures shown'}</div></div>`;
    }).join('');
    root.insertAdjacentHTML('beforeend', `<section class="pm-sheet fixedA">
      <div class="pm-handle"></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px">
        <b style="font-size:14px">Around you</b><span class="pm-alertchip">⚠ 2 alerts nearby</span>
      </div>
      <div class="pm-cards">${cards}</div>${foot}</section>`);
  }
  if (cfg.look === 'B') {
    const tabs = cfg.strip.map((s, i) => `<span class="pm-tab${i === 0 ? ' on' : ''}">${esc(s.shortName)}</span>`).join('');
    const rows = cfg.rowsB.map((r) => {
      const chip = chipHtml(r);
      const at = r.isRider ? `<span style="color:#1a73e8;font-weight:800">${esc(r.etaText)}</span> est.` : r.times.join(', ');
      return `<div class="pm-row${r.isRider ? ' rider' : ''}">${chip}<span class="to">to ${esc(r.headsign)}</span><span class="at">${at}</span></div>`;
    }).join('');
    root.insertAdjacentHTML('beforeend', `<section class="pm-sheet">
      <div class="pm-handle"></div>
      <div style="font-size:16px;font-weight:800;line-height:1.25">${esc(cfg.stopName)}</div>
      <div style="display:flex;gap:6px;margin:7px 0 4px">${tabs}</div>
      <div style="font-size:11.5px;line-height:1.4;padding:5px 2px;border-top:1px solid color-mix(in srgb, var(--ink) 10%, transparent)"><span class="pm-alertchip" style="font-size:10.5px;padding:2px 8px">⚠ Route ${esc(cfg.riderRoute)} detour · Example (not real)</span> <span style="font-weight:600">Stop closed: ${esc(cfg.closedName)} · Example (not real)</span></div>
      ${rows}${foot}</section>`);
  }
  if (cfg.look === 'C') {
    const also = cfg.others.length ? cfg.others.map((o) => `${chipHtml(o)} ${esc(o.etaText)}`).join('<span style="color:var(--note)"> · </span>') : '<span style="color:var(--note)">none in the next 10 min</span>';
    const miniCards = cfg.strip.map((s) => `<div class="pm-card" style="padding:5px 7px"><div class="nm" style="min-height:0;font-size:10.5px">${esc(s.name)}</div><div class="nx" style="font-size:10.5px">${s.next.length ? s.next.map((n) => `${esc(n.route)} ${esc(n.clock)}`).join(' · ') : '—'}</div></div>`).join('');
    root.insertAdjacentHTML('beforeend', `<section class="pm-sheet">
      <div class="pm-handle"></div>
      <div class="pm-big">${chipHtml(cfg.riderChip)} to ${esc(cfg.riderHeadsign)}<br><span class="mins">${esc(cfg.riderEtaText)}</span> <span style="font-size:15px">· ${esc(cfg.riderDistText)} away</span></div>
      <div style="font-size:12.5px;margin-top:7px"><b>Also coming:</b> ${also}</div>
      <div style="font-size:11.5px;margin-top:6px;line-height:1.4"><span class="pm-alertchip" style="font-size:10.5px;padding:2px 8px">⚠ Detour on ${esc(cfg.riderRoute)} · Example (not real)</span> <span style="font-weight:600">Stop closed: ${esc(cfg.closedName)} · Example (not real)</span></div>
      <div class="pm-cards" style="margin-top:7px">${miniCards}</div>${foot}</section>`);
  }
  // ---- map pills (positioned by projection, re-run after the camera settles)
  const pills = [];
  const addPill = (html, cls, lonlat, dx = 0, dy = -30, keep = false) => {
    const el = document.createElement('div');
    el.className = `pm-mapchip ${cls || ''}`; el.innerHTML = html;
    el.dataset.lon = lonlat[0]; el.dataset.lat = lonlat[1]; el.dataset.dx = dx; el.dataset.dy = dy; el.dataset.keep = keep ? '1' : '';
    root.append(el); pills.push(el);
  };
  if (cfg.riderPill) addPill(cfg.riderPill, '', cfg.riderPillAt, cfg.riderPillDx || 0, cfg.riderPillDy ?? -34, true);
  for (const o of cfg.otherPills || []) addPill(o.html, '', o.at, o.dx || 0, o.dy ?? -26);
  if (cfg.detourChip) addPill(cfg.detourChip, 'amber', cfg.detourAt, cfg.detourDx || 0, cfg.detourDy ?? -24);
  if (cfg.closedChip) addPill(cfg.closedChip, 'red', cfg.closedAt, cfg.closedDx || 0, cfg.closedDy ?? -22);
  if (cfg.cornerNote) addPill(cfg.cornerNote, cfg.cornerNoteCls || '', cfg.cornerNoteAt, cfg.cornerNoteDx || 0, cfg.cornerNoteDy ?? -30);
  window.__pmSheetH = cfg.sheetH || 0;
  window.__pmPosition = () => {
    const H = window.innerHeight, W = window.innerWidth;
    const sheetEl = document.querySelector('.pm-sheet');
    const topLimit = H - (sheetEl ? sheetEl.offsetHeight : (window.__pmSheetH || 0));
    for (const el of pills) {
      const pt = map.project([Number(el.dataset.lon), Number(el.dataset.lat)]);
      let x = pt.x + Number(el.dataset.dx), y = pt.y + Number(el.dataset.dy);
      const off = x < -24 || x > W + 24 || y < 64 || y > topLimit + 16;
      if (off && !el.dataset.keep) { el.style.display = 'none'; continue; }
      el.style.display = '';
      const hw = (el.offsetWidth || 90) / 2;
      x = Math.min(Math.max(x, hw + 6), Math.max(hw + 6, W - hw - 6));
      y = Math.min(Math.max(y, 112), Math.max(112, topLimit - 26));
      el.style.left = '0px'; el.style.top = '0px';
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%)`;
    }
  };
  // Placement: above every sheet's lines, below the topmost name layers, so markers and traces
  // show but place/street/station names still paint over them (the page's own rule for vehicles).
  const labelBefore = () => {
    try {
      const ids = (map.getStyle()?.layers ?? []).filter((l) => /^(name|place|station|hall-name)-/.test(l.id)).map((l) => l.id);
      return ids[ids.length - 1];
    } catch { return undefined; }
  };
  // ---- locate layers (the page's own, public/js/locate.js)
  try {
    const loc = await import('/js/locate.js');
    const data = loc.locateData({ longitude: cfg.riderPt[0], latitude: cfg.riderPt[1], accuracy: 12, heading: null });
    map.addSource('my-location', { type: 'geojson', data });
    const beforeId = labelBefore();
    for (const layer of loc.locateLayers(data)) {
      const below = layer.id === 'my-location-accuracy' || layer.id === 'my-location-heading';
      map.addLayer(layer, below ? beforeId : undefined);
    }
  } catch (e) { console.warn('locate layers failed', e); }
  // ---- prototype map layers, below the place/street labels so names stay readable
  const feats = [];
  const line = (coords, props) => feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: props });
  const pt = (lonlat, props) => feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: lonlat }, properties: props });
  for (const t of cfg.traces || []) line(t.coords, { kind: 'trace', color: t.color });
  if (cfg.riderPath) line(cfg.riderPath, { kind: 'path', color: cfg.riderColor });
  if (cfg.detourCoords) line(cfg.detourCoords, { kind: 'detour' });
  for (const o of cfg.otherPills || []) pt(o.at, { kind: 'other', color: o.color });
  if (cfg.riderPtMark) pt(cfg.riderPtMark, { kind: 'rider', color: cfg.riderColor, route: cfg.riderRoute });
  if (cfg.closedAt) pt(cfg.closedAt, { kind: 'closed' });
  if (cfg.detourAt) pt(cfg.detourAt, { kind: 'detourpt' });
  map.addSource('proto', { type: 'geojson', data: { type: 'FeatureCollection', features: feats } });
  // One copy below each sheet block's name layers (the page's own belowLabels pattern), so at any
  // zoom the visible block's names still paint over our markers while its lines stay under them.
  const blockIds = [...new Set((map.getStyle()?.layers ?? []).filter((l) => /^(name|place)-/.test(l.id)).map((l) => l.id.split('-').slice(1).join('-')))];
  for (const blk of blockIds.length ? blockIds : ['']) {
    const before = blk && map.getLayer(`name-${blk}`) ? `name-${blk}` : blk && map.getLayer(`place-${blk}`) ? `place-${blk}` : undefined;
    const add = (layer) => { try { map.addLayer({ ...layer, id: `${layer.id}-${blk}` }, before && map.getLayer(before) ? before : undefined); } catch (e) { console.warn('proto layer', layer.id, e.message); } };
    add({ id: 'proto-traces', type: 'line', source: 'proto', filter: ['==', ['get', 'kind'], 'trace'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5, 'line-opacity': 0.9 } });
    add({ id: 'proto-path-casing', type: 'line', source: 'proto', filter: ['==', ['get', 'kind'], 'path'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.95 } });
    add({ id: 'proto-path', type: 'line', source: 'proto', filter: ['==', ['get', 'kind'], 'path'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4.5, 'line-dasharray': [7, 5], 'line-opacity': 1 } });
    add({ id: 'proto-detour', type: 'line', source: 'proto', filter: ['==', ['get', 'kind'], 'detour'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#d97706', 'line-width': 6, 'line-dasharray': [2, 3], 'line-opacity': 0.95 } });
    add({ id: 'proto-others', type: 'circle', source: 'proto', filter: ['==', ['get', 'kind'], 'other'], paint: { 'circle-radius': 7.5, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
    add({ id: 'proto-rider-ring', type: 'circle', source: 'proto', filter: ['==', ['get', 'kind'], 'rider'], paint: { 'circle-radius': 19, 'circle-color': 'transparent', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2.5 } });
    add({ id: 'proto-rider', type: 'circle', source: 'proto', filter: ['==', ['get', 'kind'], 'rider'], paint: { 'circle-radius': 12.5, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } });
    add({ id: 'proto-rider-label', type: 'symbol', source: 'proto', filter: ['==', ['get', 'kind'], 'rider'], layout: { 'text-field': ['get', 'route'], 'text-font': ['Overpass ExtraBold'], 'text-size': 12, 'text-offset': [0, -2.2], 'text-ignore-placement': true, 'text-allow-overlap': true, 'icon-ignore-placement': true }, paint: { 'text-color': cfg.ink, 'text-halo-color': cfg.ground, 'text-halo-width': 2 } });
    add({ id: 'proto-closed', type: 'circle', source: 'proto', filter: ['==', ['get', 'kind'], 'closed'], paint: { 'circle-radius': 8, 'circle-color': '#b91c1c', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
    add({ id: 'proto-closed-x', type: 'symbol', source: 'proto', filter: ['==', ['get', 'kind'], 'closed'], layout: { 'text-field': '✕', 'text-font': ['Overpass ExtraBold'], 'text-size': 11, 'text-ignore-placement': true, 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff' } });
    add({ id: 'proto-detourpt', type: 'circle', source: 'proto', filter: ['==', ['get', 'kind'], 'detourpt'], paint: { 'circle-radius': 7, 'circle-color': '#d97706', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
    add({ id: 'proto-detourpt-x', type: 'symbol', source: 'proto', filter: ['==', ['get', 'kind'], 'detourpt'], layout: { 'text-field': '!', 'text-font': ['Overpass ExtraBold'], 'text-size': 11, 'text-ignore-placement': true, 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff' } });
  }
  window.__pmPosition();
  return true;
}
function resetProto() {
  const map = window.sheetsMap;
  document.querySelector('#proto-root')?.remove();
  document.querySelector('#proto-style')?.remove();
  try {
    for (const id of [...(map.getStyle()?.layers ?? [])].map((l) => l.id)) if (id.startsWith('proto-')) map.removeLayer(id);
    if (map.getSource('proto')) map.removeSource('proto');
    for (const l of ['my-location-accuracy', 'my-location-accuracy-line', 'my-location-heading', 'my-location-halo', 'my-location-dot']) if (map.getLayer(l)) map.removeLayer(l);
    if (map.getSource('my-location')) map.removeSource('my-location');
  } catch {}
  for (const el of document.querySelectorAll('[data-pm-hidden]')) { el.style.display = ''; delete el.dataset.pmHidden; }
  const lw = document.querySelector('#locate-wrap'); if (lw) lw.style.bottom = '';
  const lb = document.querySelector('#live-button .live-text'); if (lb && lb.textContent === 'Now') lb.textContent = 'Live';
  // restore vehicle opacities + line opacities saved by the fades
  const offExpr = ['case', ['boolean', ['get', 'off'], false], 0.45, 1];
  for (const l of map.getStyle()?.layers ?? []) {
    if (/^live-(bus|train)/.test(l.id)) {
      try { if (l.type === 'symbol') { map.setPaintProperty(l.id, 'icon-opacity', offExpr); map.setPaintProperty(l.id, 'text-opacity', offExpr); } } catch {}
    }
  }
  for (const [id, v] of Object.entries(window.__pmSavedLines ?? {})) { try { map.setPaintProperty(id, 'line-opacity', v); } catch {} }
  for (const l of map.getStyle()?.layers ?? []) if (l.id.startsWith('live-alert-')) { try { map.setLayoutProperty(l.id, 'visibility', 'visible'); } catch {} }
  return true;
}
async function fadeOthers({ keepIds, fadeLines }) {
  const map = window.sheetsMap;
  if (keepIds?.length) {
    const expr = ['case', ['in', ['get', 'id'], ['literal', keepIds]], 1, 0.35];
    for (const l of map.getStyle()?.layers ?? []) {
      if (!/^live-(bus|train)/.test(l.id) || l.type !== 'symbol') continue;
      try { map.setPaintProperty(l.id, 'icon-opacity', expr); } catch {}
      try { map.setPaintProperty(l.id, 'text-opacity', expr); } catch {}
    }
  }
  if (fadeLines) {
    window.__pmSavedLines ??= {};
    for (const l of map.getStyle()?.layers ?? []) {
      if (l.type !== 'line' || !/bus|rail|route/i.test(l.id)) continue;
      if (!(l.id in window.__pmSavedLines)) {
        try { window.__pmSavedLines[l.id] = map.getPaintProperty(l.id, 'line-opacity'); } catch { window.__pmSavedLines[l.id] = undefined; }
      }
      try { map.setPaintProperty(l.id, 'line-opacity', 0.15); } catch {}
    }
  }
  return true;
}

// ------------------------------------------------------------------ page driving (Node)
const { defaultBrowserType, ...phone } = devices['iPhone 14'];
async function settle(page) {
  await page.waitForFunction(() => { const m = window.sheetsMap; return m && !m.isMoving() && m.loaded(); }, null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(600);
}
async function openTheme(browser, theme) {
  const context = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('live', 'on'); } catch {} });
  const c = places[0];
  await page.goto(`${BASE}/?theme=${theme}#15/${c.stopPt[1]}/${c.stopPt[0]}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.setItem('live', 'on'); } catch {} });
  await page.waitForFunction(() => window.sheetsMap, null, { timeout: 90_000 });
  const pressed = await page.evaluate(() => document.querySelector('#live-button')?.getAttribute('aria-pressed'));
  if (pressed !== 'true') await page.click('#live-button');
  await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 30_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return m?.getSource('live-vehicles'); }, null, { timeout: 90_000 });
  await page.waitForFunction(() => window.sheetsLive?.qa, null, { timeout: 90_000 }).catch(() => {});
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap.loaded(), null, { timeout: 90_000 }).catch(() => {});
  page.__errors = errors;
  return { context, page };
}
async function drawRecording(page, theme) {
  return page.evaluate(async ({ d, theme }) => {
    const { railInk } = await import('/js/sheets/style.js');
    const dir = await (await fetch('/data/directory.json')).json();
    const col = new Map(dir.routes.map((r) => [r.route, r.color]));
    for (const f of d.features) if (f.properties.mode === 'rail') f.properties.ink = col.get(f.properties.route) ? railInk(theme, col.get(f.properties.route)).ink : '#f7f3ea';
    return window.sheetsLive.qa.drawSnapshot(d);
  }, { d: recordedFC, theme });
}
async function sourceFrozen(page) {
  return page.evaluate(() => {
    const feats = window.sheetsMap.querySourceFeatures('live-vehicles');
    return feats.length > 0 && feats.some((f) => String(f.properties.id || '').startsWith('frozen-'));
  }).catch(() => false);
}
const chipOf = (c) => {
  const info = routeInfo.get(c.route);
  const rail = info?.mode === 'rail';
  return { name: c.route, mode: info?.mode, color: rail ? info?.color : null, ink: rail ? inkOn(info?.color) : null };
};
function inkOn(hex) {
  const n = parseInt(String(hex || '').slice(1), 16);
  if (Number.isNaN(n)) return '#ffffff';
  const [r, g, b] = [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#10151d' : '#ffffff';
}
const routeColor = (route, theme) => {
  const info = routeInfo.get(route);
  if (info?.mode === 'rail' && info.color) return info.color;
  return theme === 'dark' ? '#7aa7d9' : '#2456a6';
};
const shortName = (name) => name.replace(/ Civic Center Station$/, '').replace(/ Station$/, '');
function lookCfg(place, look, theme) {
  const rb = place.riderBus;
  const mid = subPath(rb.coords, 0.45, 0.55).mid;
  const base = {
    look, control: 'segmented', sheetH: look === 'A' ? 158 : look === 'B' ? 330 : 300,
    stopName: place.stopName, riderPt: place.riderPt,
    caption: `${CAPTION}`, ink: theme === 'dark' ? '#f3f5f9' : '#161c28', ground: theme === 'dark' ? '#0e141d' : '#f5f3ef',
    riderRoute: rb.route, riderColor: routeColor(rb.route, theme),
    strip: place.closest.map((s) => ({ ...s, shortName: shortName(s.name) })),
  };
  if (look === 'A') {
    return {
      ...base,
      riderPath: rb.coords, riderPtMark: rb.lonlat,
      riderPill: `${rb.route} · ${rb.etaMins} min · ${rb.distMi} mi est.`, riderPillAt: mid, riderPillDx: 66, riderPillDy: -14,
      otherPills: place.others.map((o, i) => ({ html: `${o.route} · ${o.etaMins} min`, at: o.lonlat, color: routeColor(o.route, theme), dx: [-56, 64, -66][i % 3], dy: [-30, -30, 20][i % 3] })),
      detourCoords: place.detour.coords, detourAt: place.detour.mid,
      detourChip: `Example detour (not real)`, detourDx: place.key === 'colfax' ? -74 : -60, detourDy: place.key === 'colfax' ? 26 : 64,
      closedAt: place.closedStop.pt, closedChip: `✕ Example closed stop`, closedDx: place.key === 'colfax' ? -88 : 90, closedDy: place.key === 'colfax' ? 34 : -64,
    };
  }
  if (look === 'B') {
    const rowsB = place.rowsB
      .map((r) => ({ ...r, etaText: r.isRider ? `${rb.etaMins} min` : '', chipOf: chipOf({ route: r.route }) }))
      .sort((a, b) => Number(b.isRider) - Number(a.isRider));
    // keep the rider row first, then soonest timetable rows, at most 5 shown
    const shown = [rowsB.find((r) => r.isRider), ...rowsB.filter((r) => !r.isRider)].filter(Boolean).slice(0, 5);
    return {
      ...base, rowsB: shown.map((r) => ({ ...r, headsign: r.headsign, times: r.times })),
      riderChip: chipOf(rb),
      traces: place.traces.map((t) => ({ route: t.route, color: routeColor(t.route, theme), coords: t.cand.coords })),
      riderPtMark: null, riderPath: null,
      detourCoords: place.detourB.coords, detourAt: place.detourB.mid, detourChip: `Example detour (not real)`, detourDx: place.key === 'colfax' ? 44 : -70, detourDy: place.key === 'colfax' ? 46 : -34,
      closedAt: place.closedStop.pt,
      ...(place.key === 'boulder' ? { cornerNote: '⚠ 2 alerts nearby', cornerNoteCls: 'amber', cornerNoteAt: place.riderPt, cornerNoteDx: 66, cornerNoteDy: -40 } : {}),
      otherPills: place.traces.map((t, i) => ({ html: `${t.route} · ${t.cand.etaMins} min`, at: t.cand.lonlat, color: routeColor(t.route, theme), dx: [0, 62, -62, 0][i % 4], dy: [-26, 18, 18, -52][i % 4] })),
    };
  }
  // C
  return {
    ...base,
    riderChip: chipOf(rb), riderRoute: rb.route, riderHeadsign: rb.hs || rb.endName || 'its final stop',
    riderEtaText: `${rb.etaMins} min est.`, riderDistText: `${rb.distMi} mi`,
    riderPath: rb.coords, riderPtMark: rb.lonlat,
    others: place.others.map((o) => ({ ...chipOf(o), etaText: `${o.etaMins} min` })),
    detourCoords: place.detour.coords, detourAt: place.detour.mid,
    closedAt: place.closedStop.pt,
    ...(place.key === 'boulder' ? { cornerNote: '⚠ 2 alerts nearby', cornerNoteCls: 'amber', cornerNoteAt: place.riderPt, cornerNoteDx: 64, cornerNoteDy: -38 } : {}),
  };
}
async function shoot(page, file) {
  const buf = await page.screenshot({ scale: 'css' });
  fs.writeFileSync(file, buf);
  console.log('shot', path.basename(file));
  return buf;
}
async function shotLook(page, theme, place, look) {
  const file = path.join(OUT, `look-${look.toLowerCase()}-${place.key}-${theme}.png`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(resetProto);
  await page.keyboard.press('Escape');
  if (look === 'A') {
    // Rider-centred at about zoom 15, framed so the rider's bus (and any other vehicle within
    // 1.5 km straight-line) is in view too; padding clears search/segmented and the peek sheet.
    const pts = [place.riderPt, place.riderBus.lonlat, ...place.others.filter((o) => distM(o.lonlat, place.riderPt) <= 1500).map((o) => o.lonlat)];
    const bounds = [[Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))], [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]];
    await page.evaluate(({ b }) => window.sheetsMap.fitBounds(b, { padding: { top: 165, bottom: 235, left: 46, right: 46 }, maxZoom: 15, duration: 0 }), { b: bounds });
  }
  else if (look === 'B') await page.evaluate(({ r }) => window.sheetsMap.jumpTo({ center: r, zoom: 15.5 }), { r: place.stopPt });
  else {
    const pts = [place.riderPt, place.stopPt, place.riderBus.lonlat];
    const bounds = [[Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))], [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]];
    await page.evaluate(({ b }) => window.sheetsMap.fitBounds(b, { padding: { top: 245, bottom: 360, left: 58, right: 58 }, maxZoom: 16, duration: 0 }), { b: bounds });
  }
  await settle(page);
  let taken = false;
  for (let attempt = 0; attempt < 4 && !taken; attempt++) {
    await drawRecording(page, theme);
    const keepIds = look === 'B'
      ? place.traces.map((t) => t.cand.frozenId)
      : [place.riderBus.frozenId, ...place.others.map((o) => o.frozenId)];
    await page.evaluate(fadeOthers, { keepIds, fadeLines: look === 'B' });
    if (attempt === 0) await page.evaluate(applyProto, lookCfg(place, look, theme));
    await page.waitForTimeout(650);
    await page.evaluate(() => window.__pmPosition?.());
    if (!await sourceFrozen(page)) { await drawRecording(page, theme); await page.evaluate(fadeOthers, { keepIds, fadeLines: look === 'B' }); await page.waitForTimeout(400); await page.evaluate(() => window.__pmPosition?.()); }
    if (!await sourceFrozen(page)) continue;
    await shoot(page, file);
    taken = true;
  }
  if (!taken) throw new Error(`failed to capture look ${look} ${place.key} ${theme}`);
}
async function shotPanel(page, theme, cfg, camera, viewportH) {
  await page.setViewportSize({ width: 390, height: viewportH });
  await page.evaluate(resetProto);
  await page.keyboard.press('Escape');
  await page.evaluate(({ c, z, b }) => {
    const m = window.sheetsMap;
    if (b) m.fitBounds(b, { padding: { top: 90, bottom: 60, left: 30, right: 30 }, maxZoom: 16, duration: 0 });
    else m.jumpTo({ center: c, zoom: z });
  }, camera);
  await settle(page);
  for (let attempt = 0; attempt < 4; attempt++) {
    await drawRecording(page, theme);
    if (attempt === 0) await page.evaluate(applyProto, cfg);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__pmPosition?.());
    if (!await sourceFrozen(page)) { await drawRecording(page, theme); await page.waitForTimeout(400); await page.evaluate(() => window.__pmPosition?.()); }
    if (await sourceFrozen(page)) return page.screenshot({ scale: 'css' });
  }
  throw new Error('panel capture failed (source overwritten)');
}
async function composite(page, theme, kind, cols, note) {
  // cols: [{img(Buffer), title, sub}] stacked per kind; note: full-width strip (switch) or null
  await page.setViewportSize({ width: 1170, height: 844 });
  const html = `<!doctype html><style>*{box-sizing:border-box}html,body{margin:0;padding:0;background:#111;overflow:hidden;font-family:system-ui,sans-serif}
    .row{display:flex;width:1170px;height:844px}
    .col{flex:0 0 390px;display:flex;flex-direction:column;background:#fff;color:#161c28}
    .col img{display:block;width:390px}
    .cap{padding:2px 12px}
    .cap b{font-size:14px}
    .cap p{margin:3px 0 0;font-size:11.5px;line-height:1.4;color:#3c434e}
    .note{background:#161c28;color:#f3f5f9;font-size:11px;line-height:1.45;padding:5px 12px;text-align:center}
    .dark .col{background:#0e141d;color:#f3f5f9}.dark .cap p{color:#aeb8c6}
  </style><body class="${theme === 'dark' ? 'dark' : ''}"><div class="row">${cols.map((c) => `<div class="col">${c.imgs.map((b) => `<img src="data:image/png;base64,${b.toString('base64')}">`).join('')}<div class="cap"><b>${c.title}</b><p>${c.sub}</p></div></div>`).join('')}</div>${note ? `<div class="note" style="position:absolute;left:0;right:0;bottom:0">${note}</div>` : ''}</body>`;
  // switch: note overlays the bottom of the caption area by design (captured panels sized to leave room)
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const file = path.join(OUT, `${kind}-${theme}.png`);
  const buf = await page.screenshot({ scale: 'css' });
  fs.writeFileSync(file, buf);
  console.log('shot', path.basename(file));
  return buf;
}
const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

// --------------------------------------------------------------------------- main run
const browser = await chromium.launch();
const manifest = { recording: path.basename(RECORDING), feedAtISO: new Date(recording.feedAt * 1000).toISOString(), drawn: recordedFC.features.length, timetable: { tz: depIndex.tz, date: nowClock.date, minutes: nowClock.minutes, services: servicesToday?.size ?? 0, feedFrom: depIndex.from, feedTo: depIndex.to }, places: [] };
try {
  for (const theme of ['light', 'dark']) {
    const { context, page } = await openTheme(browser, theme);
    const compPage = await context.newPage();
    for (const place of places) {
      for (const look of ['A', 'B', 'C']) await shotLook(page, theme, place, look);
    }
    const colfax = places[0];
    const plainBase = {
      control: 'segmented', riderPt: colfax.riderPt, caption: CAPTION,
      ink: theme === 'dark' ? '#f3f5f9' : '#161c28', ground: theme === 'dark' ? '#0e141d' : '#f5f3ef',
      riderPtMark: null, sheetH: 0,
    };
    // ---- switch panels (390x736 each; caption + note strip complete the 1170x844 composite)
    const swCols = [];
    const swDefs = [
      { v: 'S1', control: 'segmented', inset: 'S1', title: 'S1 · Network | Now', sub: 'Segmented control at top centre, Now selected. Network is the other half of the same control.' },
      { v: 'S2', control: 'nowbutton', inset: 'S2', title: 'S2 · Now (the Live button, renamed)', sub: 'Kept where Live was. Turning it off is the Network view.' },
      { v: 'S3', control: 'pill', inset: 'S3', title: 'S3 · Now · tap for Network', sub: 'One pill at the top that swaps on tap. The locate button is unchanged (bottom left).' },
    ];
    for (const d of swDefs) {
      const img = await shotPanel(page, theme, { ...plainBase, look: 'plain', control: d.control, inset: d.inset }, { c: colfax.riderPt, z: 15 }, 736);
      fs.writeFileSync(path.join(HERE, `panel-switch-${d.v.toLowerCase()}-${theme}.png`), img);
      swCols.push({ imgs: [img], title: d.title, sub: d.sub });
    }
    await composite(compPage, theme, 'switch', swCols,
      `Showing my location is opt-in and asked once. Before permission is given, Now works without a location: it shows the map as-is, with a note “Show my location to see buses coming to you”. · ${CAPTION}`);
    // ---- camera panels (390x392 each, Before above After)
    const beforeCentre = offsetPt(colfax.riderPt[0], colfax.riderPt[1], 5000, Math.PI / 4);
    const beforeImg = await shotPanel(page, theme, { ...plainBase, look: 'plain', control: 'segmented', beforeAfter: 'Before' }, { c: beforeCentre, z: 10 }, 392);
    fs.writeFileSync(path.join(HERE, `panel-camera-before-${theme}.png`), beforeImg);
    const dyKm = 5000;
    const distMi = (dyKm / 1609.344).toFixed(1);
    const after1 = await shotPanel(page, theme, { ...plainBase, look: 'plain', control: 'segmented', beforeAfter: 'After', cornerNote: `You: ${distMi} mi southwest`, cornerNoteAt: colfax.riderPt, cornerNoteDx: -70, cornerNoteDy: 34 }, { c: beforeCentre, z: 10 }, 392);
    const after2 = await shotPanel(page, theme, { ...plainBase, look: 'plain', control: 'segmented', beforeAfter: 'After' }, { c: colfax.riderPt, z: 15 }, 392);
    const after3 = await shotPanel(page, theme, { ...plainBase, look: 'plain', control: 'segmented', beforeAfter: 'After', cornerNote: 'Now centres on you each time', cornerNoteAt: colfax.riderPt, cornerNoteDx: 110, cornerNoteDy: -44 }, { c: colfax.riderPt, z: 15 }, 392);
    await composite(compPage, theme, 'camera', [
      { imgs: [beforeImg, after1], title: 'K1 · Stays put', sub: 'Turning Now on never moves the map. The rider is off-centre, so a small chip says where.' },
      { imgs: [beforeImg, after2], title: 'K2 · Moves once', sub: 'The first time only, the map eases to the rider at zoom 15. Later turn-ons never move it.' },
      { imgs: [beforeImg, after3], title: 'K3 · Moves every time', sub: 'Every turn-on recentres on the rider — and says so in the picture.' },
    ], null);
    if (theme === 'light') manifest.places.push(...places.map((p) => ({
      key: p.key, stop: { id: p.stopId, name: p.stopName, heading: p.heading },
      riderBus: { route: p.riderBus.route, rawRoute: p.riderBus.rawRoute, id: p.riderBus.id, alongM: Math.round(p.riderBus.along), etaMins: p.riderBus.etaMins, distMi: p.riderBus.distMi, headsign: p.riderBus.hs },
      others: p.others.map((o) => ({ route: o.route, id: o.id, etaMins: o.etaMins })),
      tracesB: p.traces.map((t) => ({ route: t.route, id: t.cand.id, etaMins: t.cand.etaMins })),
      inViewZ15Approx: p.inViewZ15, drawnTotal: p.drawnTotal,
      closest: p.closest.map((s) => s.id),
    })));
    if (page.__errors?.length) console.log(`page errors (${theme}):`, page.__errors.slice(0, 5));
    await context.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(HERE, 'selection.json'), JSON.stringify(manifest, null, 1) + '\n');
// verify sizes
const want = [];
for (const t of ['light', 'dark']) for (const p of ['colfax', 'boulder']) for (const l of ['a', 'b', 'c']) want.push(`look-${l}-${p}-${t}.png`);
want.push('switch-light.png', 'switch-dark.png', 'camera-light.png', 'camera-dark.png');
let bad = 0;
for (const f of want) {
  const buf = fs.readFileSync(path.join(OUT, f));
  const { w, h } = pngSize(buf);
  const exp = f.startsWith('look') ? [390, 844] : [1170, 844];
  const ok = w === exp[0] && h === exp[1];
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'BAD'} ${f} ${w}x${h}${ok ? '' : ` want ${exp}`}`);
}
console.log(`selection.json written; ${want.length - bad}/${want.length} pictures at expected size`);
if (bad) process.exitCode = 1;

