// Live and Go on the screen: the screen suite opens the map with Live off, so nothing in it ever sees a
// vehicle or an alert. This opens the same page with Network, Live or Go, against REAL data (the local
// relay or a recorded relay snapshot), and judges by PIXELS:
//
//   live-vehicle-off     a vehicle's body ink is not where the feed says the vehicle is (or there is none)
//   live-vehicle-extra   live ink on the screen that no reported vehicle or alert explains
//   live-heading-off     a vehicle's pointer ink points away from the next stop (or the bearing it drew)
//   live-alert-off       an alert mark's ink is not where its alert places it (line/stop + the page's offset)
//   live-dominates       a name's glyphs mostly under alert ink, or too much of the screen inked
//
// Nothing is faked: the vehicles and alerts are the relay's or a recording of them. A run can plant faults in
// the PAGE (a vehicle hidden or moved, an alert moved, the old feed-bearing rule for #524) to prove each
// detector catches one; the clean view must raise none.
//
//   npm run dev & npm run dev:live   (needs PORT and LIVE_PORT)
//   node qa/screen/live.mjs --url http://127.0.0.1:$PORT             real feed: Network, Live and Go, 3 zooms x 2 themes
//   node qa/screen/live.mjs --url http://127.0.0.1:$PORT --feed      the committed recorded feed, same set (repeatable)
//   node qa/screen/live.mjs --url http://127.0.0.1:$PORT --feed --plants  the clean view, then each planted fault
//   node qa/screen/live.mjs --url http://127.0.0.1:$PORT --feed --pin 524 one named pin's camera and theme
//
// Record a new fixture from the live relay with `node qa/screen/record-feed.mjs --url http://127.0.0.1:$PORT`.
//
// Output under --out (default qa/.scratch/screen/live): per view rider.png, map.png (A, the screen),
// B.png (labels transparent), L.png (Live's marks on black), P.png (pointers), Z.png (alert marks),
// C.png (labels only), record.json; findings in summary.json. A vs B shows which glyphs actually landed.
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, difference, litMask, colourMask, components, count } from './pixels.mjs';
import { CLASS_COLOURS } from './capture.mjs';
import { labelLayers, setPass, repaint, findControls } from './inpage.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const VIEWPORT = { w: 390, h: 844, dpr: 3 };
const RECORDED_FEED = new URL('./fixtures/live-feed.json', import.meta.url);
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const GPU_ARGS = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];

/** A recorded relay snapshot (qa/screen/record-feed.mjs), labelled as recorded and kept as sent. */
export async function loadRecordedFeed(file = RECORDED_FEED) {
  const doc = JSON.parse(await readFile(file, 'utf8'));
  const snap = doc?.snapshot;
  if (doc?.recorded !== true || snap?.v !== 2 || snap.kind !== 'snapshot' || !Array.isArray(snap.vehicles?.list) || !Array.isArray(snap.alerts?.list)) {
    throw new Error(`${file} is not a recorded Live relay snapshot`);
  }
  return { ...doc, file: String(file) };
}

// Thresholds, each with why it is what it is.
export const LIVE_T = {
  position: 6,      // css px: a capsule's ink centroid is its anchor (the icon is centred) to within antialiasing; 6 leaves room for a clipped edge
  match: 8,         // css px: ink this near a reported position is that vehicle's (a capsule is about 11 x 30 px at z12)
  alert: 5,         // css px: an alert badge's ink centroid against its anchor plus the page's own offset (judged at z14, where its size is the cap)
  headingDeg: 25,   // degrees: a pointer is a 10 px triangle 3 px past the capsule; 25 deg is far more than its own angular width
  dominated: 0.20,  // share of a name's glyph pixels under live ink: the screen suite's `lost` threshold (config.mjs covered.lost)
  inked: 0.10,      // share of the screen covered by Live's marks: above this the view is overpowered, not informed (a note)
  minGlyph: 12,     // device px: too small to judge
};
// Alert marks are drawn at the cap from this zoom (live.js alertSize), so their offset can be judged exactly there.
const ALERT_CAP_ZOOM = 14, ALERT_CAP = 0.62;

/** The home offset (px) of each alert kind, as live.js draws it when nothing is in the way (live-places.js HOME). */
const ALERT_HOME = { route: [0, 0], closed: [10, -10], elevator: [10, 10] };

// Zoom ramps for a pointer's offset, mirroring live.js (this detector already mirrors its alert cap):
// a capsule pointer's offset (tipFor, in the tip image's units) times its layer's ramp, plus the tip
// triangle's own centroid shift inside its image (~1.2 px). A train dot pointer's offset is (6+3.2) px.
const TIP_RAMPS = { bus: [[12, 0.76], [14, 0.92], [15, 1]], rail: [[9.75, 0.78], [12, 0.8], [14, 0.92], [15, 1]], dot: [[0, 0.7], [8, 0.85], [9.75, 1.05]] };
const rampAt = (ramp, z) => {
  if (z <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) if (z <= ramp[i][0]) { const [z0, v0] = ramp[i - 1], [z1, v1] = ramp[i]; return v0 + (v1 - v0) * (z - z0) / (z1 - z0); }
  return ramp.at(-1)[1];
};

/** Where the page puts an alert mark: its point, plus the offset it chose times the icon size, or null below the cap. */
export function alertExpected(feature, zoom) {
  if (zoom < ALERT_CAP_ZOOM || !feature.at) return null;
  const home = ALERT_HOME[feature.props.kind] ?? [0, 0];
  // A GeoJSON array property can come back from MapLibre stringified ("[10,-10]").
  let off = feature.props.off;
  if (typeof off === 'string') { try { off = JSON.parse(off); } catch { off = null; } }
  if (!Array.isArray(off)) off = home;
  // icon-offset is in px multiplied by icon-size: alertSize(kind's own size) at the cap (live.js).
  const size = ALERT_CAP * (feature.props.kind === 'route' ? 1 : feature.props.kind === 'closed' ? 0.72 : 0.85);
  return [feature.at[0] + off[0] * size, feature.at[1] + off[1] * size];
}

// ---------------------------------------------------------------------------------------------
// The page's side, run in the browser.

/** Keep the relay's latest real message for the run (vehicles and alerts, as the page is sent them). */
function openFeedProbe(url) {
  const s = new WebSocket(url);
  window.__feedProbe = { latest: null, socket: s, seen: 0 };
  // The relay sends deltas after its first snapshot (#544): fold them the way the page does
  // (public/js/realtime.js, applyMessage) so `latest` is always the whole state the page was last sent.
  let state = null;
  const decode = (enc, old, feedAt) => [
    enc[0], enc[1] ?? old?.[1] ?? null, enc[2] ?? old?.[2] ?? null, enc[3],
    Math.round(((old?.[4] ?? 0) * 1e5 + enc[4])) / 1e5, Math.round(((old?.[5] ?? 0) * 1e5 + enc[5])) / 1e5,
    enc[6], feedAt + enc[7], enc[8], enc[9] ?? old?.[9] ?? '', enc[10], enc[11],
  ];
  s.onmessage = (e) => {
    try {
      const m = JSON.parse(e.data);
      if (m.kind === 'snapshot' && m.vehicles && m.alerts) {
        state = { seq: m.seq, at: m.at, vehicles: m.vehicles, alerts: m.alerts };
        window.__feedProbe.latest = { ...m, kind: 'snapshot' };
        window.__feedProbe.seen++;
        return;
      }
      if (m.kind !== 'update' || !state || m.seq !== state.seq + 1) return;
      const byId = new Map((state.vehicles?.list ?? []).map((r) => [r[0], r]));
      for (const id of m.gone ?? []) byId.delete(id);
      for (const enc of m.changed ?? []) byId.set(enc[0], decode(enc, byId.get(enc[0]), m.vehiclesAt));
      for (const [id, at] of m.seen ?? []) { const r = byId.get(id); if (r) byId.set(id, r.map((v, i) => (i === 7 ? at : v))); }
      state = {
        seq: m.seq, at: m.at,
        vehicles: { at: m.vehiclesAt, list: [...byId.values()] },
        alerts: 'alerts' in m ? m.alerts : state.alerts,
      };
      window.__feedProbe.latest = { ...m, kind: 'update', vehicles: state.vehicles, alerts: state.alerts };
      window.__feedProbe.seen++;
    } catch { /* not ours */ }
  };
}

/** The drawn Live data, projected to screen px: source features and every live layer's rendered features. */
function liveDrawn() {
  const m = window.sheetsMap;
  const src = (id) => m.getSource(id)?.serialize?.().data;
  const feats = (id) => { const d = src(id); return d && typeof d === 'object' ? d.features.map((f) => ({ ...f, layer: id })) : []; };
  const project = (c) => { const p = m.project(c); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; };
  const source = { vehicles: feats('live-vehicles'), alerts: feats('live-alerts'), go: feats('live-go') };
  for (const k of Object.keys(source)) source[k] = source[k].map((f) => ({ props: { ...f.properties }, at: f.geometry.type === 'Point' ? project(f.geometry.coordinates) : null }));
  const layers = {};
  for (const l of m.getStyle().layers) {
    if (!l.id.startsWith('live-') || l.type !== 'symbol') continue;
    try {
      const fs = m.queryRenderedFeatures({ layers: [l.id] });
      if (fs.length) layers[l.id] = fs.map((f) => ({ props: { ...f.properties }, at: f.geometry.type === 'Point' ? project(f.geometry.coordinates) : null }));
    } catch { /* layer not ready */ }
  }
  return { source, layers, zoom: m.getZoom(), centre: m.getCenter().toArray(), size: [innerWidth, innerHeight] };
}

/** Plant a fault in what the page draws (never in the repo's data): one vehicle moved or hidden, one alert moved. */
function plantInPage({ kind, id, px }) {
  const m = window.sheetsMap;
  const sourceId = id.source;
  const d = m.getSource(sourceId).serialize().data;
  let hit = false;
  const match = sourceId === 'live-alerts'
    ? (f) => f.properties.kind === id.kind && String(f.properties.route ?? '') === String(id.route ?? '') && String(f.properties.stop ?? '') === String(id.stop ?? '')
    : (f) => String(f.properties.id) === String(id.vehicle);
  const features = d.features.map((f) => {
    if (!match(f)) return f;
    hit = true;
    if (kind === 'missing') return null;
    const p = m.project(f.geometry.coordinates), moved = m.unproject([p.x + px, p.y]);
    return { ...f, geometry: { ...f.geometry, coordinates: [moved.lng, moved.lat] } };
  }).filter(Boolean);
  if (!hit) return null;
  m.getSource(sourceId).setData({ ...d, features });
  return { planted: kind, id, px };
}

/** For a plants run: if no vehicle is on screen, centre the map on the nearest one (a camera chosen to include a vehicle). */
async function centreOnVehicle() {
  const m = window.sheetsMap;
  const d = m.getSource('live-vehicles')?.serialize?.().data;
  if (!d?.features?.length) return null;
  const inside = d.features.some((f) => { const p = m.project(f.geometry.coordinates); return p.x > 40 && p.x < innerWidth - 40 && p.y > 40 && p.y < innerHeight - 40; });
  if (inside) return null;
  const c = m.getCenter();
  const near = d.features.map((f) => ({ f, d: (f.geometry.coordinates[0] - c.lng) ** 2 + (f.geometry.coordinates[1] - c.lat) ** 2 })).sort((a, b) => a.d - b.d)[0].f;
  m.jumpTo({ center: near.geometry.coordinates });
  await new Promise((ok) => { const t = setTimeout(ok, 6000); m.once('idle', () => { clearTimeout(t); ok(); }); });
  return near.properties.id;
}

/** Plant the #524 page rule this build replaced: every arrow follows the feed bearing instead of the next stop. */
function plantLegacyBearing(rows) {
  const m = window.sheetsMap;
  const source = m.getSource('live-vehicles');
  const d = source?.serialize?.().data;
  if (!d || typeof d !== 'object') return null;
  const feed = new Map(rows.map(([id, bearing]) => [String(id), bearing]));
  let hit = 0, changed = 0;
  const features = d.features.map((f) => {
    const bearing = feed.get(String(f.properties.id));
    if (bearing === undefined) return f;
    hit++;
    const next = Number.isFinite(bearing) ? bearing : null;
    if (next === f.properties.bearing) return f;
    changed++;
    return { ...f, properties: { ...f.properties, bearing: next ?? 0, headingKnown: next != null } };
  });
  if (!changed) return { planted: 'legacy-bearing', vehicles: hit, changed };
  source.setData({ ...d, features });
  return { planted: 'legacy-bearing', vehicles: hit, changed };
}

function keepSources() {
  const m = window.sheetsMap;
  window.__liveOrig = {};
  for (const id of ['live-vehicles', 'live-alerts']) { const s = m.getSource(id); if (s) window.__liveOrig[id] = s.serialize().data; }
}

function restoreSources() {
  const m = window.sheetsMap;
  for (const id of ['live-vehicles', 'live-alerts']) {
    const s = m.getSource(id);
    if (s && window.__liveOrig?.[id]) s.setData(window.__liveOrig[id]);
  }
}

// ---------------------------------------------------------------------------------------------
// Measuring.

const inkOf = (img) => litMask(img, 24);
const r1 = (v) => Math.round(v * 10) / 10;

/** Components of a mask in css px: box, ink centroid, pixel count. */
function blobs(mask, w, h, dpr, minPx = 6) {
  const { items, labels } = components(mask, w, h);
  const out = [];
  for (const it of items) {
    if (it.count < minPx * dpr * dpr) continue;
    let sx = 0, sy = 0;
    const [x0, y0, x1, y1] = it.box;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (labels[y * w + x] === it.id) { sx += x; sy += y; }
    out.push({ box: [x0 / dpr, y0 / dpr, (x1 - x0 + 1) / dpr, (y1 - y0 + 1) / dpr].map(r1), cx: r1(sx / it.count / dpr), cy: r1(sy / it.count / dpr), px: it.count });
  }
  return out;
}

/** Is any ink pixel within `r` css px of (x, y)? */
function near(mask, w, h, dpr, x, y, r) {
  const R = Math.round(r * dpr);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    if (dx * dx + dy * dy > R * R) continue;
    const px = Math.round(x * dpr) + dx, py = Math.round(y * dpr) + dy;
    if (px >= 0 && py >= 0 && px < w && py < h && mask[py * w + px]) return true;
  }
  return false;
}

/**
 * The vehicles and alerts the feed reports against the ink of the L (bodies and alerts), P (pointers) and Z
 * (alert marks) passes, and the names' C pass. Pure: images and plain data in, findings out.
 * `atOf` maps a vehicle id to its screen point (projected by the page's own camera).
 */
export function judgeLive({ feed, drawn, atOf, nextOf = null, L, P, Z, C, A = null, B = null, classes, zoom, theme, mode, view, knownIds = null }) {
  const findings = [];
  const { w, h } = L, dpr = VIEWPORT.dpr, W = w / dpr, H = h / dpr;
  const inkL = inkOf(L), inkP = inkOf(P), inkZ = inkOf(Z);
  // What the labels actually did on the rendered screen: pixels that change when labels are made
  // transparent (A vs B) are label ink that landed; pixels unchanged are covered or dropped.
  // The L pass alone cannot tell a capsule painted over a name from a name painted over it (#622).
  const landed = A && B ? difference(A, B) : null;
  const make = (kind, f) => findings.push({ kind, severity: f.severity ?? 'fault', view, theme, mode, target: f.target ?? null, text: f.text, measure: f.measure ?? {}, box: f.box ?? null });
  // Only the rows the page knows how to draw (a route the map doesn't know is not a fault of the drawing),
  // and only where the screen can show them: ink is judged in the viewport.
  const drawnIds = knownIds ?? new Set(drawn.source.vehicles.map((f) => String(f.props.id)));
  // Judged only where the screen can show the whole mark: a mark at the edge is clipped and its ink says nothing.
  const onScreen = (p) => p[0] > 20 && p[0] < W - 20 && p[1] > 20 && p[1] < H - 20;
  const expected = feed.vehicles.list.map((r) => ({ id: String(r[0]), route: r[1], bearing: r[6], stop: r[9], at: atOf.get(String(r[0])) })).filter((v) => v.at && onScreen(v.at) && drawnIds.has(v.id));

  // Vehicle bodies: every reported vehicle has ink at its point, and every ink blob is a vehicle or an alert.
  for (const v of expected) {
    if (!near(inkL, w, h, dpr, v.at[0], v.at[1], LIVE_T.position)) make('live-vehicle-off', { target: `vehicle ${v.id} (${v.route})`, text: `vehicle ${v.id} on route ${v.route} is reported here but nothing of it is drawn`, measure: { at: v.at } });
  }
  // An alert the page set aside (hide) is not drawn at all by design: live-places.js withholds it
  // when no offset clears every name, and live.js shown() filters it. Judging its empty spot
  // would fault the page for keeping names clear (real feed: route 8, z14 downtown).
  const alertAt = drawn.source.alerts.map((a) => ({ ...a, expected: alertExpected(a, zoom) })).filter((a) => a.expected && onScreen(a.expected) && a.props.hide !== true && a.props.hide !== 'true');
  for (const b of blobs(inkL, w, h, dpr)) {
    // Near the screen edge: part of its mark can be off screen, so its centroid says nothing (the same
    // edge margin the expected positions get: a capsule is about 30 px wide, a pointer reaches 10 px more).
    if (b.box[0] < 18 || b.box[1] < 18 || b.box[0] + b.box[2] > W - 18 || b.box[1] + b.box[3] > H - 18) continue;
    // Touching marks merge into one blob (downtown at z12 on the real feed): its centroid sits
    // between the centres and says nothing about any one of them. The per-vehicle ink check above
    // still judges absence; only the centroid readings stand down for a merged blob.
    const inside = (x, y) => x >= b.box[0] - 2 && x <= b.box[0] + b.box[2] + 2 && y >= b.box[1] - 2 && y <= b.box[1] + b.box[3] + 2;
    if (expected.filter((v) => inside(v.at[0], v.at[1])).length + alertAt.filter((a) => inside(a.expected[0], a.expected[1])).length >= 2) continue;
    const dv = Math.min(...expected.map((v) => Math.hypot(v.at[0] - b.cx, v.at[1] - b.cy)), Infinity);
    const da = Math.min(...alertAt.map((a) => Math.hypot(a.expected[0] - b.cx, a.expected[1] - b.cy)), Infinity);
    if (Math.min(dv, da) > LIVE_T.match) make('live-vehicle-extra', { target: `ink at ${b.cx},${b.cy}`, text: `live ink at ${b.cx}, ${b.cy} is ${r1(Math.min(dv, da))} px from any reported vehicle or alert`, measure: { nearest: r1(Math.min(dv, da)) }, box: b.box });
    else {
      const v = expected.find((v) => Math.hypot(v.at[0] - b.cx, v.at[1] - b.cy) <= LIVE_T.match);
      const off = v ? Math.hypot(v.at[0] - b.cx, v.at[1] - b.cy) : 0;
      if (v && off > LIVE_T.position) make('live-vehicle-off', { target: `vehicle ${v.id} (${v.route})`, text: `vehicle ${v.id} is drawn ${r1(off)} px from its reported position`, measure: { off: r1(off) }, box: b.box });
    }
  }

  // Heading: a drawn vehicle with a known bearing has its pointer past its capsule on that side.
  // Where the feed names a next stop (the recorded fixture's RTD stop point), that direction is
  // what #524 asks the arrow to show; the page's drawn bearing is judged only when no stop point
  // is available. Attribution is by EXPECTED TIP PLACE, not by nearest blob to the centre: in a
  // pile (Union Station, the z10 dot field) vehicles sit 8-20 px apart while a tip sits ~13 px
  // from its owner, so a neighbour heading at this vehicle puts its tip on this centre — nearer
  // than this vehicle's own tip on its bearing. The old nearest-to-centre rule blamed that blob
  // on this vehicle (real feed, #591 residual: every reading probed had its own tip on bearing,
  // or merged into a blob covering its expected place). So: a blob at a vehicle's expected tip
  // place (uniquely its own) is its tip; ink covering that place is merged or shared and stands
  // down; only a blob owned by nobody, near the centre, can condemn a heading — a flipped tip
  // on an empty expected place is still caught, as the planted-fault runs prove.
  const pointer = blobs(inkP, w, h, dpr);
  const tipKey = (f) => `${f.props.id ?? f.props.route}@${f.at}`;
  const tipFeatures = [...new Map(Object.entries(drawn.layers)
    .filter(([layer]) => /-tips?(?:-\d+(?:\.\d+)?)?$/.test(layer) || layer === 'live-go-tip')
    .flatMap(([layer, list]) => list.map((f) => ({ ...f, layer })))
    .filter((f) => f.at && f.props.headingKnown !== false)
    .map((f) => [tipKey(f), f])).values()];
  // Each drawn tip with the place its pointer ink should sit: the vehicle plus its bearing times
  // the pointer offset (tipFor's tipOffX/Y in image units, times the layer ramp and the tip's own
  // scale, plus the triangle centroid's shift in its image). No tipOff (a synthetic drawn set, or
  // a dot pointer): the smallest capsule's offset / the dot offset stands in.
  const entries = tipFeatures.map((f) => {
    const stopAt = nextOf?.get(String(f.props.id));
    const bearing = stopAt
      ? (Math.atan2(stopAt[0] - f.at[0], -(stopAt[1] - f.at[1])) * 180 / Math.PI + 360) % 360
      : Number(f.props.bearing);
    if (!Number.isFinite(bearing)) return null;
    const rad = bearing * Math.PI / 180, u = [Math.sin(rad), -Math.cos(rad)];
    let dist;
    if (/dot-tips/.test(f.layer)) dist = (9.2 + 1.17 * 0.5) * rampAt(TIP_RAMPS.dot, zoom);
    else {
      const offX = Number(f.props.tipOffX), offY = Number(f.props.tipOffY);
      const off = Number.isFinite(offX) && Number.isFinite(offY) ? Math.hypot(offX, offY) : 12.5;
      const tip = Number(f.props.tip);
      dist = (off + 1.17) * (Number.isFinite(tip) && tip > 0 ? tip : 1) * rampAt(/train/.test(f.layer) ? TIP_RAMPS.rail : TIP_RAMPS.bus, zoom);
    }
    return { f, id: String(f.props.id ?? f.props.route), stopAt, bearing, E: [f.at[0] + u[0] * dist, f.at[1] + u[1] * dist] };
  }).filter(Boolean);
  const distE = (e, b) => Math.hypot(b.cx - e.E[0], b.cy - e.E[1]);
  // The entry a blob belongs to: whose expected tip place is nearest it, when one is plausibly there.
  const ownerOf = (b) => {
    let best = null, bd = Infinity;
    for (const e of entries) { const d = distE(e, b); if (d < bd) { bd = d; best = e; } }
    return bd <= 8 ? best : null;
  };
  const inBox = (b, E, pad = 4) => E[0] >= b.box[0] - pad && E[0] <= b.box[0] + b.box[2] + pad && E[1] >= b.box[1] - pad && E[1] <= b.box[1] + b.box[3] + pad;
  for (const e of entries) {
    const { f, id, stopAt, bearing } = e;
    // A pointer reaches about 15 px past its capsule: nearer the edge than that it can be clipped.
    if (f.at[0] < 30 || f.at[0] > W - 30 || f.at[1] < 30 || f.at[1] > H - 30) continue;
    // No pointer is drawn for an unknown heading (headingKnown false, bearing then 0): that is the design.
    if (f.props.headingKnown === false) continue;
    const basis = stopAt ? 'next stop' : 'drawn bearing';
    // Its own tip at its expected place, by a clear margin over any other expected place: drawn right.
    const nearE = pointer.map((b) => ({ b, d: distE(e, b) })).sort((a, b) => a.d - b.d)[0];
    if (nearE && nearE.d <= 8 && ownerOf(nearE.b) === e) {
      const second = Math.min(...entries.filter((g) => g !== e).map((g) => distE(g, nearE.b)), Infinity);
      if (second > nearE.d + 3) continue;
    }
    // Ink covering the expected place: the tip is there but merged or shared (its centroid may sit
    // degrees away), which pixels alone cannot attribute to one vehicle.
    if (pointer.some((b) => inBox(b, e.E))) continue;
    const nearC = pointer.map((b) => ({ b, d: Math.hypot(b.cx - f.at[0], b.cy - f.at[1]) })).filter((x) => x.d < 30).sort((a, b) => a.d - b.d);
    const cand = nearC.find((x) => ownerOf(x.b) === null);
    if (!cand) {
      // Every nearby blob is a neighbour's expected tip: this tip may be merged into one of them.
      // Only a complete absence of pointer ink near a known heading is a fault on its own.
      if (!nearC.length) make('live-heading-off', { target: `pointer ${id}`, text: `vehicle ${id} has a bearing but no pointer ink beside it`, measure: { bearing: Math.round(bearing), basis } });
      continue;
    }
    const rivals = entries.filter((g) => g !== e)
      .map((g) => Math.hypot(g.f.at[0] - cand.b.cx, g.f.at[1] - cand.b.cy)).sort((a, b) => a - b);
    if (rivals.length && rivals[0] <= cand.d + 3) continue; // the blob is a neighbour's, or shared: not attributable
    const angle = (Math.atan2(cand.b.cx - f.at[0], -(cand.b.cy - f.at[1])) * 180 / Math.PI + 360) % 360; // clockwise from north
    const diff = Math.abs(((angle - bearing + 540) % 360) - 180);
    if (diff > LIVE_T.headingDeg) make('live-heading-off', { target: `pointer ${id}`, text: `vehicle ${id}'s pointer is at ${Math.round(angle)}° but its ${basis} is ${Math.round(bearing)}°`, measure: { angle: Math.round(angle), bearing: Math.round(bearing), diff: Math.round(diff), basis } });
  }

  // Alert marks: on their anchor plus the page's own offset (z14, where the size is the cap).
  for (const a of alertAt) {
    if (!near(inkZ, w, h, dpr, a.expected[0], a.expected[1], LIVE_T.alert)) make('live-alert-off', { target: `alert ${a.props.kind} ${a.props.route || a.props.stop}`, text: `the ${a.props.kind} alert mark for ${a.props.route || a.props.stop} is not drawn at its place`, measure: { expected: a.expected } });
  }

  // Nothing overpowers the view: station and place names under live ink, and how much of the screen is inked.
  // (Street names are left out: a line's alert mark is drawn above them and below station/place names by design.)
  const names = [];
  for (const [cls, info] of Object.entries(classes)) {
    if (!/^(name|place|landmark)/.test(cls)) continue;
    const mask = colourMask(C, info.colour);
    for (const it of components(mask, w, h).items) {
      if (it.count < LIVE_T.minGlyph) continue;
      const [x0, y0, x1, y1] = it.box;
      let covered = 0, byAlert = 0;
      const under = (m, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = (y + dy) * w + (x + dx); if (q >= 0 && q < m.length && m[q]) return true; } return false; };
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (!mask[y * w + x]) continue;
        // A label missing from A vs B was covered or dropped. It is only Live's fault when Live ink is
        // actually under it; a label dropped by another name or a badge is not Live covering it (#622).
        if ((!landed || !landed[y * w + x]) && under(inkL, x, y)) covered++;
        // Same for alerts: a station or place name is drawn above them, so ink underneath a letter
        // that landed in A vs B is not covering it.
        if ((!landed || !landed[y * w + x]) && under(inkZ, x, y)) byAlert++;
      }
      const share = covered / it.count, alertShare = byAlert / it.count;
      const box = [x0 / dpr, y0 / dpr, (x1 - x0 + 1) / dpr, (y1 - y0 + 1) / dpr].map(r1);
      names.push({ cls, box, px: it.count, covered: r1(share * 1000) / 1000, alert: r1(alertShare * 1000) / 1000 });
      if (alertShare >= LIVE_T.dominated) make('live-dominates', { target: `name ${cls} at ${box[0]},${box[1]}`, text: `an alert mark covers ${Math.round(alertShare * 100)}% of a ${cls} name's letters`, measure: { share: r1(alertShare * 1000) / 1000 }, box });
      else if (share >= LIVE_T.dominated) make('live-dominates', { target: `name ${cls} at ${box[0]},${box[1]}`, text: `live marks cover ${Math.round(share * 100)}% of a ${cls} name's letters`, measure: { share: r1(share * 1000) / 1000 }, box, severity: mode === 'go' ? 'note' : 'fault' });
    }
  }
  const inked = count(inkL) / (w * h);
  if (inked > LIVE_T.inked) make('live-dominates', { target: 'the screen', text: `Live's marks cover ${Math.round(inked * 100)}% of the screen`, measure: { share: r1(inked * 1000) / 1000 }, severity: 'note' });
  return { findings, names, inked: r1(inked * 1000) / 1000, vehicles: expected.length, alerts: alertAt.length, blobs: blobs(inkL, w, h, dpr).length, pointers: pointer.length };
}

// ---------------------------------------------------------------------------------------------

async function open(browser, { url, theme, mode, camera, replay = null }) {
  const context = await browser.newContext({ viewport: { width: VIEWPORT.w, height: VIEWPORT.h }, deviceScaleFactor: VIEWPORT.dpr, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.__scr-hide{visibility:hidden!important}'; document.head.append(st); }); });
  if (replay && mode !== 'network') {
    await page.routeWebSocket('**/live/stream*', (ws) => { ws.send(JSON.stringify(replay.snapshot)); });
    await page.addInitScript((snapshot) => { window.__feedProbe = { latest: snapshot, seen: 1, recorded: true }; }, replay.snapshot);
  }
  const hash = `#${camera.zoom}/${camera.lat}/${camera.lon}${mode === 'network' ? '' : `?mode=${mode}`}`;
  await page.goto(`${url.replace(/\/$/, '')}/?theme=${theme}&qa=1${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  if (mode !== 'network') {
    await page.waitForFunction(() => window.sheetsLive && window.sheetsLive.on, null, { timeout: 60_000 });
    if (!replay) await page.evaluate(openFeedProbe, new URL('/live/stream', url).href.replace(/^http/, 'ws'));
  }
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  return { context, page, errors };
}

/** Wait until the page has drawn exactly what the relay last sent (so the feed is an independent record of it). */
async function agree(page, { mode }) {
  const t0 = Date.now();
  for (;;) {
    const r = await page.evaluate((mode) => {
      const probe = window.__feedProbe?.latest;
      if (!probe) return { ok: false, why: 'no feed yet' };
      const m = window.sheetsMap;
      const d = m.getSource('live-vehicles')?.serialize?.().data;
      if (!d || typeof d !== 'object' || !d.features.length) return { ok: false, why: 'no drawn vehicles' };
      const rows = new Map(probe.vehicles.list.map((v) => [String(v[0]), v]));
      let same = 0, missing = 0;
      for (const f of d.features) {
        const row = rows.get(String(f.properties.id));
        if (!row || Math.abs(row[4] - f.geometry.coordinates[0]) > 1e-4 || Math.abs(row[5] - f.geometry.coordinates[1]) > 1e-4) missing++;
        else same++;
      }
      if (mode === 'go') {
        const g = m.getSource('live-go')?.serialize?.().data;
        if (!g || typeof g !== 'object' || g.features.length !== d.features.length) return { ok: false, why: 'go not drawn yet' };
      }
      return { ok: missing === 0 && same > 0, same, missing, drawn: d.features.length };
    }, mode);
    if (r.ok) return r;
    if (Date.now() - t0 > 60_000) throw new Error(`the page never drew the relay's snapshot: ${r.why ?? `${r.missing} of ${r.drawn} vehicles differ`}`);
    await page.waitForTimeout(2000);
  }
}

async function capturePasses(page, dir, { colours, classOf }) {
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/rider.png` });
  // The page's controls are not the map: every pass below is taken with them hidden (as the screen suite's A is).
  await page.evaluate(findControls, { hide: true });
  await page.evaluate(repaint);
  await page.screenshot({ path: `${dir}/map.png` });
  await page.evaluate(setPass, { mode: 'B' });
  await page.evaluate(repaint);
  await page.screenshot({ path: `${dir}/B.png` });
  await page.evaluate(setPass, { mode: 'restore' });
  await page.evaluate(setPass, { mode: 'C', colours, classOf });
  await page.evaluate(repaint);
  await page.screenshot({ path: `${dir}/C.png` });
  await page.evaluate(setPass, { mode: 'restore' });
  for (const [pass, keep] of [['L', 'body'], ['P', 'tip'], ['Z', 'alert']]) {
    await page.evaluate(setPass, { mode: 'L', keep });
    await page.evaluate(repaint);
    await page.screenshot({ path: `${dir}/${pass}.png` });
    await page.evaluate(setPass, { mode: 'restore' });
  }
  await page.evaluate(repaint);
  await page.evaluate(() => { for (const el of document.querySelectorAll('.__scr-hide')) el.classList.remove('__scr-hide'); });
  await page.evaluate(repaint);
}

const readFeed = (page) => page.evaluate(() => window.__feedProbe?.latest ?? null);
const projectRows = (page, rows) => page.evaluate((rows) => {
  const m = window.sheetsMap;
  return rows.map(([id, lon, lat]) => { const p = m.project([lon, lat]); return [id, Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; });
}, rows);

async function runView(browser, { url, theme, mode, camera, out, plants = false, replay = null }) {
  const { context, page, errors } = await open(browser, { url, theme, mode, camera, replay });
  const dir = `${out}/${theme}/${mode}-${String(camera.zoom).replace('.', '_')}-${camera.lat.toFixed(3)}-${camera.lon.toFixed(3)}`;
  const result = { view: dir.slice(out.length + 1), theme, mode, camera, errors, runs: [] };
  // (the plants run may move the camera to include a vehicle: its `camera` records where the checks ran)
  try {
    if (mode !== 'network') { await agree(page, { mode }); await context.setOffline(true); } // freeze the feed: nothing can change under a plant
    if (plants) result.centredOn = await page.evaluate(centreOnVehicle);
    const layers = await page.evaluate(labelLayers);
    await page.evaluate((l) => { window.__scrLabels = l; }, layers);
    const classNames = [...new Set(layers.filter((l) => l.text).map((l) => l.id.replace(/-\d+(\.\d+)?$/, '')))];
    if (classNames.length > CLASS_COLOURS.length) throw new Error('more label classes than flat colours');
    const classColours = Object.fromEntries(classNames.map((k, i) => [k, CLASS_COLOURS[i]]));
    const colours = Object.fromEntries(Object.entries(classColours).map(([k, v]) => [k, hex(v)]));
    const classOf = Object.fromEntries(layers.map((l) => [l.id, l.id.replace(/-\d+(\.\d+)?$/, '')]));
    await capturePasses(page, dir, { colours, classOf });
    if (mode === 'network') {
      const actual = await page.evaluate(() => { const m = window.sheetsMap, c = m.getCenter(); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng }; });
      result.camera = { requested: camera, actual };
      result.runs.push({ name: 'network', findings: 0, note: 'Network capture with Live off: the screen suite judges this map; no live feed is involved.' });
      await writeFile(`${dir}/record.json`, JSON.stringify({ version: 1, view: result.view, theme, mode, camera: result.camera,
        feed: null, drawn: null, clean: null, note: 'Network (Live off): captured alongside the Live and Go set.' }, null, 1));
      return result;
    }
    const feed = await readFeed(page);
    const drawn = await page.evaluate(liveDrawn);
    const atOf = new Map((await projectRows(page, feed.vehicles.list.map((r) => [String(r[0]), r[4], r[5]]))).map(([id, x, y]) => [String(id), [x, y]]));
    const nextOf = new Map();
    const stopRows = feed.vehicles.list
      .map((r) => [String(r[0]), replay?.nextStops?.[String(r[0])]?.at])
      .filter(([, at]) => Array.isArray(at))
      .map(([id, at]) => [id, at[0], at[1]]);
    if (stopRows.length) for (const [id, x, y] of await projectRows(page, stopRows)) nextOf.set(id, [x, y]);
    const imgs = {};
    for (const n of ['A', 'B', 'L', 'P', 'Z', 'C']) imgs[n] = await readFile(`${dir}/${n === 'A' ? 'map' : n}.png`).then(decodePng);
    const classes = Object.fromEntries(Object.entries(classColours).map(([k, v]) => [k, { colour: v }]));
    const judge = (d, passes, known) => judgeLive({ feed, drawn: d, atOf, nextOf, knownIds: known ?? null, L: passes.L, P: passes.P, Z: passes.Z, C: passes.C, A: passes.A, B: passes.B, classes, zoom: camera.zoom, theme, mode, view: result.view });
    const clean = judge(drawn, imgs);
    const knownIds = new Set(drawn.source.vehicles.map((f) => String(f.props.id)));
    result.camera = { requested: camera, actual: { zoom: drawn.zoom, lat: drawn.centre[1], lon: drawn.centre[0] } };
    result.runs.push({ name: 'clean', ...summarise(clean) });
    await writeFile(`${dir}/record.json`, JSON.stringify({ version: 1, view: result.view, theme, mode, camera: result.camera,
      feed: { at: feed.at, vehicles: feed.vehicles.list.length, alerts: feed.alerts.list.length,
        note: replay ? `RECORDED real data: ${replay.label}` : 'REAL data: the local relay, whose feed is RTD’s own',
        ...(replay ? { recorded: true, capturedAt: replay.capturedAt, nextStops: nextOf.size } : {}) },
      drawn: { vehicles: drawn.source.vehicles.length, alerts: drawn.source.alerts.length, layers: Object.fromEntries(Object.entries(drawn.layers).map(([k, v]) => [k, v.length])) }, clean }, null, 1));
    if (plants) {
      await page.evaluate(keepSources);
      const others = drawn.source.vehicles.filter((f) => f.at && f.at[0] > 24 && f.at[0] < VIEWPORT.w - 24 && f.at[1] > 24 && f.at[1] < VIEWPORT.h - 24);
      // The most isolated vehicle: a moved mark must not merge into a neighbour's ink.
      const isolated = others.map((f) => ({ f, d: Math.min(...others.filter((g) => g !== f).map((g) => Math.hypot(g.at[0] - f.at[0], g.at[1] - f.at[1])), Infinity) })).sort((a, b) => b.d - a.d)[0];
      const alertIn = (f) => { const e = alertExpected(f, camera.zoom); return e && e[0] > 24 && e[0] < VIEWPORT.w - 24 && e[1] > 24 && e[1] < VIEWPORT.h - 24; };
      // A withheld alert (hide) has no mark to move: plant only on a mark the page actually draws.
      const visibleAlert = (f) => f.props.hide !== true && f.props.hide !== 'true' && alertIn(f);
      const a = drawn.source.alerts.find((f) => f.props.kind === 'route' && visibleAlert(f)) ?? drawn.source.alerts.find(visibleAlert);
      const cases = [
        { name: 'vehicle-moved', plant: { kind: 'move', id: { source: 'live-vehicles', vehicle: isolated?.f.props.id }, px: 30 }, expect: 'live-vehicle-off' },
        { name: 'vehicle-missing', plant: { kind: 'missing', id: { source: 'live-vehicles', vehicle: isolated?.f.props.id }, px: 0 }, expect: 'live-vehicle-off' },
        { name: 'alert-moved', plant: { kind: 'move', id: { source: 'live-alerts', kind: a?.props.kind, route: a?.props.route, stop: a?.props.stop, key: `${a?.props.kind}:${a?.props.route || a?.props.stop}` }, px: 30 }, expect: 'live-alert-off' },
      ];
      for (const c of cases) {
        if (!c.plant.id.vehicle && !c.plant.id.key) continue;
        const planted = await page.evaluate(plantInPage, c.plant);
        await page.evaluate(repaint);
        if (!planted) { result.runs.push({ name: c.name, planted: null, note: 'nothing to plant' }); continue; }
        await page.screenshot({ path: `${dir}/${c.name}-rider.png` });
        const after = {};
        for (const keep of ['body', 'alert']) {
          const file = `${dir}/${c.name}-${keep}.png`;
          await page.evaluate(setPass, { mode: 'L', keep });
          await page.evaluate(repaint);
          await page.screenshot({ path: file });
          await page.evaluate(setPass, { mode: 'restore' });
          after[keep] = await readFile(file).then(decodePng);
        }
        // The planted feature's own mark: where it should be (the feed's place), the nearest clean blob to it,
        // and the nearest blob after the plant. A move leaves that spot; a hide leaves nothing at it.
        const expected = c.expect === 'live-alert-off'
          ? alertExpected(drawn.source.alerts.find((f) => f.props.kind === c.plant.id.kind && String(f.props.route ?? '') === String(c.plant.id.route ?? '') && String(f.props.stop ?? '') === String(c.plant.id.stop ?? '')), camera.zoom)
          : drawn.source.vehicles.find((f) => String(f.props.id) === String(c.plant.id.vehicle))?.at;
        const passKey = c.expect === 'live-alert-off' ? 'alert' : 'body';
        const cleanBlobs = blobs(inkOf(c.expect === 'live-alert-off' ? imgs.Z : imgs.L), imgs.L.w, imgs.L.h, VIEWPORT.dpr);
        const plantedBlobs = blobs(inkOf(after[passKey]), imgs.L.w, imgs.L.h, VIEWPORT.dpr);
        const nearestOf = (list) => Math.min(...list.map((b) => Math.hypot(b.cx - expected[0], b.cy - expected[1])), Infinity);
        const before = nearestOf(cleanBlobs), afterD = nearestOf(plantedBlobs);
        // The detector itself must report at the planted fault: judge the planted passes against
        // the clean drawn reference (true anchors and known ids), never the planted source, whose
        // moved geometry would excuse its own ink. A silent detector here is a broken detector.
        const pdir = `${dir}/${c.name}-passes`;
        await capturePasses(page, pdir, { colours, classOf });
        const pimgs = {};
        for (const n of ['A', 'B', 'L', 'P', 'Z', 'C']) pimgs[n] = await readFile(`${pdir}/${n === 'A' ? 'map' : n}.png`).then(decodePng);
        const plantedJudge = judge(drawn, pimgs, knownIds);
        const needle = c.expect === 'live-alert-off' ? String(c.plant.id.route || c.plant.id.stop || '') : String(c.plant.id.vehicle);
        const reported = plantedJudge.findings.filter((f) => f.kind === c.expect && String(f.target ?? '').includes(needle));
        const caught = expected && before <= LIVE_T.position && afterD > LIVE_T.match && reported.length > 0;
        result.runs.push({ name: c.name, planted, expect: c.expect, caught: caught ? 1 : 0, measure: { expected, beforeClean: r1(before), afterPlant: r1(afterD), reported: reported.map((f) => ({ target: f.target, text: f.text, measure: f.measure })) } });
        await writeFile(`${dir}/${c.name}.json`, JSON.stringify({ planted, expect: c.expect, caught: caught ? 1 : 0, measure: { expected, beforeClean: r1(before), afterPlant: r1(afterD) }, reported, findings: plantedJudge.findings }, null, 1));
        await page.evaluate(restoreSources);
        await page.evaluate(repaint);
      }
      // The #524 control: draw every arrow on the feed bearing, the rule the old build used, and prove
      // the next-stop check finds it. Nothing is moved; only which direction the page calls a heading.
      // Judge the planted pointer ink against the CLEAN drawn reference (the page's own next-stop
      // headings), never the planted source: on the real feed there is no nextOf ground truth, so
      // judging against the planted bearings would excuse the plant by construction (the detector
      // then only ever "caught" it by misattributing a neighbour's tip, #591 residual). On the
      // recorded feed nextOf says the same thing independently.
      const legacy = await page.evaluate(plantLegacyBearing, feed.vehicles.list.map((r) => [String(r[0]), r[6]]));
      if (legacy?.changed) {
        await page.evaluate(findControls, { hide: true });
        await page.evaluate(repaint);
        await page.screenshot({ path: `${dir}/legacy-bearing-rider.png` });
        const pointerFile = `${dir}/legacy-bearing-pointer.png`;
        await page.evaluate(setPass, { mode: 'L', keep: 'tip' });
        await page.evaluate(repaint);
        await page.screenshot({ path: pointerFile });
        await page.evaluate(setPass, { mode: 'restore' });
        const P = await readFile(pointerFile).then(decodePng);
        const legacyJudge = judgeLive({ feed, drawn, atOf, nextOf, L: imgs.L, P, Z: imgs.Z, C: imgs.C, A: imgs.A, B: imgs.B, classes, zoom: camera.zoom, theme, mode, view: result.view });
        const heading = legacyJudge.findings.filter((f) => f.kind === 'live-heading-off');
        result.runs.push({ name: 'legacy-bearing', planted: legacy, expect: 'live-heading-off', caught: heading.length ? 1 : 0,
          measure: { findings: heading.map((f) => ({ target: f.target, text: f.text, ...f.measure })) } });
        await writeFile(`${dir}/legacy-bearing.json`, JSON.stringify({ planted: legacy, findings: legacyJudge.findings, names: legacyJudge.names }, null, 1));
        await page.evaluate(restoreSources);
        await page.evaluate(repaint);
      }
    }
  } finally {
    await context.setOffline(false).catch(() => {});
    await context.close();
  }
  return result;
}

const summarise = (j) => ({
  findings: j.findings.length,
  byKind: j.findings.reduce((a, f) => ({ ...a, [f.kind]: (a[f.kind] ?? 0) + 1 }), {}),
  vehicles: j.vehicles, alerts: j.alerts, blobs: j.blobs, pointers: j.pointers, inked: j.inked,
  namesCovered: j.names.filter((n) => n.covered >= LIVE_T.dominated).length,
  detail: j.findings.map((f) => ({ kind: f.kind, severity: f.severity, text: f.text, measure: f.measure })),
});

/** The Live-on pins, from pins.json (`livePins`): faults found on the live map, each with a camera and theme. */
async function loadPins() {
  const doc = JSON.parse(await readFile(new URL('./pins.json', import.meta.url), 'utf8'));
  return doc.livePins ?? [];
}

const arg = (a, n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };
const option = (a, n) => { const i = a.indexOf(n); if (i < 0) return null; const v = a[i + 1]; return v && !v.startsWith('--') ? v : undefined; };

async function main(argv) {
  const url = arg(argv, '--url');
  if (!url) { console.error('--url is required (npm run dev on PORT)'); return 2; }
  const out = path.resolve(arg(argv, '--out') ?? path.join(ROOT, 'qa/.scratch/screen/live'));
  const themes = (arg(argv, '--theme') ?? 'both') === 'both' ? ['light', 'dark'] : [arg(argv, '--theme')];
  const feedArg = option(argv, '--feed');
  const replay = feedArg === null ? null : await loadRecordedFeed(feedArg ?? RECORDED_FEED);
  if (replay) console.log(`replaying recorded feed ${path.relative(ROOT, replay.file)}: ${replay.snapshot.vehicles.list.length} vehicles, ${replay.snapshot.alerts.list.length} alerts, captured ${replay.capturedAt}`);
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ args: GPU_ARGS });
  const results = [];
  try {
    if (argv.includes('--pin')) {
      const id = arg(argv, '--pin');
      const pin = (await loadPins()).find((p) => p.id === id || p.id.includes(id));
      if (!pin) throw new Error(`no live pin ${id}`);
      for (const theme of themes) results.push(await runView(browser, { url, theme, mode: pin.mode ?? 'live', camera: pin.view, out, plants: argv.includes('--plants'), replay }));
    } else if (argv.includes('--plants')) {
      for (const theme of themes) results.push(await runView(browser, { url, theme, mode: 'live', camera: { zoom: 14, lat: 39.7536, lon: -105.0007 }, out, plants: true, replay }));
    } else {
      // Network, Live at three zooms, then Go at three zooms, each theme.
      const zooms = (arg(argv, '--zooms') ?? '10,12,14').split(',').map(Number);
      const goZooms = (arg(argv, '--go-zooms') ?? '12.5,14,15.5').split(',').map(Number);
      const networkZooms = (arg(argv, '--network-zooms') ?? '10,12,14').split(',').map(Number);
      for (const theme of themes) {
        for (const zoom of networkZooms) results.push(await runView(browser, { url, theme, mode: 'network', camera: { zoom, lat: 39.7536, lon: -105.0007 }, out }));
        for (const zoom of zooms) results.push(await runView(browser, { url, theme, mode: 'live', camera: { zoom, lat: 39.7536, lon: -105.0007 }, out, replay }));
        for (const zoom of goZooms) results.push(await runView(browser, { url, theme, mode: 'go', camera: { zoom, lat: 39.7536, lon: -105.0007 }, out, replay }));
      }
    }
  } finally { await browser.close(); }
  await writeFile(`${out}/summary.json`, JSON.stringify({ version: 1, made: new Date().toISOString(), url, out, replay: replay ? { recorded: true, file: path.relative(ROOT, replay.file), capturedAt: replay.capturedAt, vehicles: replay.snapshot.vehicles.list.length, alerts: replay.snapshot.alerts.list.length } : null, views: results }, null, 1));
  for (const r of results) for (const run of r.runs) console.log(run.caught != null
    ? `${r.view} ${run.name}: planted ${run.expect}, ${run.caught ? 'caught' : 'NOT caught'} (nearest clean ${run.measure.beforeClean} px, after the plant ${run.measure.afterPlant} px)`
    : `${r.view} ${run.name}: ${run.findings} findings ${JSON.stringify(run.byKind ?? {})}`);
  console.log(`wrote ${out}`);
  // Exit 1 when a clean view raised a fault, or a plant was not caught.
  const bad = results.some((r) => r.runs.some((x) => (x.name === 'clean' && x.findings > 0) || (x.caught === 0)));
  return bad ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => { console.error(e); process.exitCode = 2; });
