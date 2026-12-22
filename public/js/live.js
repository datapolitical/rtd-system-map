// Live 1: positions over the continuous map. Frequency still describes the usual schedule.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { liveFeed } from './live-feed.js';
import { liveStatus, vehicleSnapshot, zoomGuidance, normalizeStopName, TRAINS_FROM, NUMBERS_FROM, OFF_TRACK_OPACITY, REST_MS, NOTE_MS } from './live-state.js';
import { placeNumbers } from './live-numbers.js';
import { settleMarks, nameLayerIds } from './live-places.js';
import { trackIndex } from './track.js';
import { PALETTES, railInk, DRAWINGS } from './sheets/style.js';
import { tierOrder, tipFor } from './go.js';
import { decorateVehicles, capsuleImage, dotImage, tipImage, readableFill, inkOn, shortRoute, FONT_CHECK, TIP_IMAGE, LIVE_TEXT, DOT, DOT_TIP, dotTipOffset } from './live-markers.js';
import { vehicle } from './realtime.js';
import { statusLine } from './live-status.js';
import { alertFeatures, belowLabels, belowSheetLabels, safeHttps, stoppedRoutes } from './live-alerts.js';
import { applyLiveNow, captureLiveNow, clearLiveNow, forgetLiveNow, patternTimes, routeTiers, nowPhrase, onStoppedAll, setStoppedAll, createTierHold } from './live-now.js';
import { setLivePhrases } from './live-phrases.js';
import { clockIn } from './panel/departures.js';
import { raiseDot } from './locate.js';
import { applyBadges, clearBadges, DEFAULT_TREATMENT } from './live-badges.js';

const empty = () => ({ type: 'FeatureCollection', features: [] });
const offOpacity = ['case', ['boolean', ['get', 'off'], false], OFF_TRACK_OPACITY, 1];
export const GO_SOURCE = 'live-go';
/** Each drawing's zoom band, from DRAWINGS itself: a style read back from the running map has lost
 * them (the handoff gates sheet layers by rewriting minzoom), and full-range alert copies stack (#447). */
export const drawingBands = new Map(DRAWINGS.map((d, i) => [d.id, [i ? d.zoom : 0, DRAWINGS[i + 1]?.zoom ?? 24]]));
/** From this zoom in, Go's markers draw every vehicle (a style zoom range, never code run on a pan); below it Live's own small marks
 * stay on, faded (Smooth in use, #469). One number, read by both sides of the hand-over. */
export const GO_FROM = 12.5;
/** Go (#400): the vehicles heading toward the rider are drawn as compact coloured markers: the route number inside and
 * a pointer on the side it is heading. Times and distances are in Go's list, never beside a marker (Chris, 2026-12-11).
 * How a marker looks is all here (goLayers, pillImage, tipImage), so another marker design swaps in at one place. */
/** A Go marker whose position is no longer current is drawn at Live's stale-dot opacity (#1019), not as live. */
export const GO_STALE_OPACITY = 0.45;
export function goLayers(go = false) {
  // The marker and its pointer always draw (allow-overlap), at the vehicle's true place, and sit ABOVE the map's names and badges.
  // Go-only experiment (#496, Chris 2026-12-13): vehicles do not reserve name space. A vehicle can cover its own stop's name;
  // its reported position and heading remain exact (Principle 1). Live keeps its existing name placement. Secondary
  // markers (not heading the rider's way) are smaller, not fainter, so every marker reads at full colour. The number's size (`size`)
  // and the pointer's (`tip`) come with each point (go.js bubbleData); the capsules shrink a little when the map is zoomed out.
  const draw = { 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['case', ['boolean', ['get', 'rest'], false], 0, 1] }; // main markers draw over secondary ones; a marker never reserves space or waits on placement (Chris 2026-12-11)
  // A last position that is no longer current fades like Live's stale dot (#1019): still drawn, never read as live.
  const opacity = ['case', ['boolean', ['get', 'stale'], false], GO_STALE_OPACITY, 1];
  return [
    { id: 'live-go-tip', type: 'symbol', source: GO_SOURCE, minzoom: GO_FROM, filter: ['has', 'bearing'],
      layout: { ...draw, 'icon-ignore-placement': true, 'icon-image': TIP_IMAGE, 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-offset': ['array', 'number', 2, ['semiliteral', [['get', 'tipOffX'], ['get', 'tipOffY']]]], 'icon-size': scaledBy(BUS_CAP_RAMP, ['get', 'tip']) },
      paint: { 'icon-opacity': opacity } },
    { id: 'live-go-pill', type: 'symbol', source: GO_SOURCE, minzoom: GO_FROM, filter: ['has', 'pill'],
      layout: { ...draw, 'icon-image': ['get', 'pill'], 'icon-size': scaled(BUS_CAP_RAMP, 1) }, // the route's text is in the capsule's image (live-markers.js capsuleImage)
      paint: { 'icon-opacity': opacity } },
  ];
}
// The marker's fills: slots in a short palette, taken by rail's own GTFS colour or, for a bus, its service tier's order in the data.
const PILL_SLOTS = ['#1f6fd1', '#0b7a73', '#6a4fc2', '#a0527a', '#566474'];
/** Reinstalled above the drawing after a theme change; zoom gates apply continuously.
 * Every vehicle is one language (live-markers.js): a capsule that never rotates, the route's text level inside it, and a
 * separate pointer that sits past the capsule's edge on the vehicle's bearing. Below `NUMBERS_FROM` a bus is a small round
 * body in its service colour (no text) with an attached heading nose from z10; trains take their capsule from `TRAINS_FROM`. Every vehicle at every zoom, at its true place.
 * Bodies are copied per drawing above its lines and under all its labels (#622): a name or badge paints over a vehicle.
 * A vehicle marker never takes part in placement (icon-ignore-placement), only always draws (allow-overlap): Chris's rule
 * of 2026-12-11 is that a marker is never moved or hidden to tidy the map, so a position update must not make other
 * labels wait on a placement pass either. Station names and route numbers still avoid each other; only vehicles ignore. */
export function vehicleLayers() {
  const draws = { 'icon-allow-overlap': true, 'icon-ignore-placement': true };
  const base = (id, extra) => ({ id, type: 'symbol', source: 'live-vehicles', ...extra });
  const hasMode = (mode, key) => ['all', ['==', ['get', 'mode'], mode], ['has', key]];
  // A round body: its own image per service colour (`dot` on the point).
  const dot = (id, mode, ramp, extra) => base(id, { ...extra, filter: hasMode(mode, 'dot'),
    layout: { ...draws, 'icon-image': ['get', 'dot'], 'icon-size': scaled(ramp, 1) }, paint: { 'icon-opacity': offOpacity } });
  // A bus dot at z10–12: one joined silhouette with a small heading nose; an unknown heading keeps the plain circle.
  const busHeading = base('live-bus-dot-headings', { minzoom: DOT_TIPS_FROM, maxzoom: NUMBERS_FROM, filter: hasMode('bus', 'dot'),
    layout: { ...draws, 'icon-image': ['case', ['has', 'dotHeading'], ['get', 'dotHeading'], ['get', 'dot']],
      'icon-rotate': ['case', ['has', 'dotHeading'], ['get', 'bearing'], 0], 'icon-rotation-alignment': 'map', 'icon-size': scaled(BUS_DOT_RAMP, 1) },
    paint: { 'icon-opacity': offOpacity } });
  // A train's round body keeps its separate pointer below its capsule threshold.
  const dotTip = (id, mode, r, ramp, extra) => base(id, { ...extra, filter: ['all', hasMode(mode, 'dot'), ['==', ['get', 'headingKnown'], true]],
    layout: { ...draws, 'icon-ignore-placement': true, 'icon-image': TIP_IMAGE, 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-offset': dotTipOffset(r), 'icon-size': scaled(ramp, DOT_TIP) },
    paint: { 'icon-opacity': offOpacity } });
  // The pointer of a capsule: per-point scale and offset (tipFor, from the capsule's own measured size); `ramp` shrinks both together.
  const capTip = (id, mode, ramp, extra) => base(id, { ...extra, filter: ['all', hasMode(mode, 'pill'), ['==', ['get', 'headingKnown'], true]],
    layout: { ...draws, 'icon-ignore-placement': true, 'icon-image': TIP_IMAGE, 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-offset': ['array', 'number', 2, ['semiliteral', [['get', 'tipOffX'], ['get', 'tipOffY']]]], 'icon-size': scaledBy(ramp, ['get', 'tip']) },
    paint: { 'icon-opacity': offOpacity } });
  const capsule = (id, mode, ramp, extra) => base(id, { ...extra, filter: hasMode(mode, 'pill'),
    layout: { ...draws, 'icon-image': ['get', 'pill'], 'icon-size': scaled(ramp, 1), 'symbol-sort-key': ['get', 'z'] }, // the route's text is in the image
    paint: { 'icon-opacity': offOpacity } });
  return [
    // Buses. Below NUMBERS_FROM a small round body, from there the capsule with its number in it.
    dot('live-bus-dots', 'bus', BUS_DOT_RAMP, { maxzoom: DOT_TIPS_FROM }),
    busHeading,
    capTip('live-bus-tips', 'bus', BUS_CAP_RAMP, { minzoom: NUMBERS_FROM }),
    capsule('live-buses', 'bus', BUS_CAP_RAMP, { minzoom: NUMBERS_FROM }),
    // Trains: the same capsule, the line's colour and letter; drawn after (over) the buses.
    dotTip('live-train-dot-tips', 'rail', DOT.rail, TRAIN_DOT_RAMP, { minzoom: DOT_TIPS_FROM - 1, maxzoom: TRAINS_FROM }),
    dot('live-train-dots', 'rail', TRAIN_DOT_RAMP, { maxzoom: TRAINS_FROM }),
    capTip('live-train-tips', 'rail', TRAIN_CAP_RAMP, { minzoom: TRAINS_FROM }),
    capsule('live-trains', 'rail', TRAIN_CAP_RAMP, { minzoom: TRAINS_FROM }),
  ];
}
// Zoom ramps: [zoom, factor] stops. A round body grows into the size where the capsule takes over; a capsule is smaller when the map
// is zoomed out so a crowd downtown at z12-14 stays calm; its pointer is scaled by the same factor (the capsule and its pointer stay together).
// Bus dots carry an attached heading nose only from DOT_TIPS_FROM: further out a heading cue is noise.
const DOT_TIPS_FROM = 10;
const BUS_DOT_RAMP = [[0, 0.6], [8, 0.7], [10, 0.82], [NUMBERS_FROM, 0.95]];
const TRAIN_DOT_RAMP = [[0, 0.7], [8, 0.85], [TRAINS_FROM, 1.05]];
const BUS_CAP_RAMP = [[NUMBERS_FROM, 0.76], [14, 0.92], [15, 1]];
const TRAIN_CAP_RAMP = [[TRAINS_FROM, 0.78], [NUMBERS_FROM, 0.8], [14, 0.92], [15, 1]];
/** `value` (a number or expression) times the ramp's factor at each zoom. */
function scaledBy(ramp, value) {
  if (ramp.length === 1) return value;
  return ['interpolate', ['linear'], ['zoom'], ...ramp.flatMap(([z, k]) => [z, ['*', value, k]])];
}
const scaled = (ramp, base) => (ramp.length === 1 ? base : ['interpolate', ['linear'], ['zoom'], ...ramp.flatMap(([z, k]) => [z, base * k])]);
/** Live draws alert marks at this share of their original size, faded alike (#447); Go raises them only
 * to GO_ALERT_CAP — somewhat more noticeable than in Live, never overpowering in any mode (Chris, 2026-12-13). */
export const LIVE_ALERT_CAP = 0.62;
export const GO_ALERT_CAP = 0.8;
export const GO_ALERT_OPACITY = 0.85;
/** Alert marks (Live 2b): a warning badge on a line, an X over a closed stop/station, an elevator badge. */
export const underLabels = (layer) => layer.id === 'live-alert-routes';
export const LIGHT_FADE = 0.4, DARK_FADE = 0.78;
const VEHICLE_LAYERS = ['live-bus-dot-headings', 'live-bus-dots', 'live-bus-tips', 'live-buses', 'live-train-dot-tips', 'live-train-dots', 'live-train-tips', 'live-trains'];
export function alertLayers() {
  // Placement (Mac jobs 116/118/124/128): a line's mark (the first layer, `underLabels`) sits
  // above street names and below place/station labels, so names paint over it and are never
  // covered. Its icon always draws (all-yield hid every one at z10); only its tag text is
  // collision-aware (text-optional) and yields to names. It is smaller while the whole metro
  // is on screen. Closed-stop and elevator marks sit above everything but vehicles: they sit
  // beside their station (closed up-right, elevator down-right, so both on one stop stay
  // readable); on it, under the pill and rail line, they were invisible though the renderer
  // counted them (Mac job 128).
  // Each mark takes the spot live-places.js found clear of names (`off`, in px; `toff`, the tag's, in ems;
  // `hide` when there is none): names win, so a mark never sits on one (#366).
  const placed = (home) => ['case', ['has', 'off'], ['array', 'number', 2, ['get', 'off']], ['literal', home]];
  const shown = (kind) => ['all', ['==', ['get', 'kind'], kind], ['!=', ['get', 'hide'], true]];
  const common = { 'icon-allow-overlap': false, 'icon-ignore-placement': false, 'icon-size': 1 };
  // In Live an alert mark is secondary to the vehicles and the lines at every zoom (#447, Principle 5;
  // Chris 2026-12-13): capped at LIVE_ALERT_CAP of its Go size and faded, on top of the same low-zoom
  // ramp the vehicle capsules use (about half that again at z10, reaching the cap at z14). Every alert
  // still draws (`icon-allow-overlap` stays on) and tapping it still shows it — only size and opacity
  // step back. In Go a rider heading for a bus needs a closed stop to shout, so Go's quiet map raises
  // these marks a step up (GO_ALERT_CAP, still restrained) instead of fading them (quietMap, below).
  const atZoom = (stops) => ['interpolate', ['linear'], ['zoom'], ...stops.flat()];
  const alertOpacity = atZoom([[10, 0.5], [11, 0.55], [13, 0.6], [14, LIVE_ALERT_CAP]]);
  const alertSize = (full) => atZoom([[10, full * LIVE_ALERT_CAP * 0.5], [11, full * LIVE_ALERT_CAP * 0.62], [13, full * LIVE_ALERT_CAP * 0.85], [14, full * LIVE_ALERT_CAP]]);
  return [
    { id: 'live-alert-routes', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: shown('route'), layout: { ...common, 'icon-image': 'live-alert', 'icon-allow-overlap': true, 'icon-offset': placed([0, 0]), 'icon-size': alertSize(1), 'text-optional': true, 'text-field': ['get', 'route'],
        'text-font': ['Overpass ExtraBold'], 'text-size': atZoom([[10, 8], [11, 9], [13, 10.5], [14, 11]]), 'text-anchor': 'left', 'text-offset': ['case', ['has', 'toff'], ['array', 'number', 2, ['get', 'toff']], ['literal', [1.1, -0.4]]], 'text-allow-overlap': false, 'text-ignore-placement': false },
      paint: { 'icon-opacity': alertOpacity, 'text-opacity': alertOpacity, 'text-color': '#d97706', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } },
    { id: 'live-alert-closed', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: shown('closed'), layout: { ...common, 'icon-image': 'live-alert-closed', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': alertSize(0.72), 'icon-offset': placed([10, -10]) },
      paint: { 'icon-opacity': alertOpacity } },
    { id: 'live-alert-elevator', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: shown('elevator'), layout: { ...common, 'icon-image': 'live-alert-elevator', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': alertSize(0.85), 'icon-offset': placed([10, 10]) },
      paint: { 'icon-opacity': alertOpacity } },
  ];
}

/** The alert popup's contents (#546): long RTD text scrolls in the box (index.html), so the box is a
 * labelled region a keyboard or screen-reader user can tab to and scroll; with no text there is no tab stop. */
export function alertPopupContent(p) {
  const el = document.createElement('div'); el.className = 'live-alert-popup';
  const title = document.createElement('b'); title.textContent = p.header || p.name || 'Service alert';
  const body = document.createElement('p'); body.textContent = p.description || p.header || '';
  if (body.textContent) {
    body.tabIndex = 0;
    body.setAttribute('role', 'region');
    body.setAttribute('aria-label', 'Alert details');
  }
  el.append(title, body);
  // RTD's text arrives through the relay: only an https link is offered.
  const link = safeHttps(p.url);
  if (link) { const a = document.createElement('a'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'RTD alert'; el.append(a); }
  return el;
}

function badge(kind, ground) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 56;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.scale(2, 2);
  ctx.beginPath(); ctx.arc(14, 14, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#d97706'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = ground; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (kind === 'route') { ctx.beginPath(); ctx.moveTo(14, 7); ctx.lineTo(14, 15); ctx.stroke(); ctx.beginPath(); ctx.arc(14, 18.5, 1.6, 0, Math.PI * 2); ctx.fill(); }
  else if (kind === 'closed') { ctx.fillStyle = '#b91c1c'; ctx.fill(); ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(20, 20); ctx.moveTo(20, 8); ctx.lineTo(8, 20); ctx.stroke(); }
  else { ctx.font = '800 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('E', 14, 14.5); ctx.beginPath(); ctx.moveTo(6, 20); ctx.lineTo(22, 8); ctx.stroke(); }
  return ctx.getImageData(0, 0, 56, 56);
}

// Text never piles (#920): every vehicle keeps its true position and its own body, but where two
// capsules' text would overlap, the one drawn on top keeps its route text and the others show the
// same body with no text. Nothing moves; only the text is dropped. A marker's own position,
// heading and colour are untouched (Principle 1).
const rampAt = (ramp, z) => {
  if (ramp.length === 1) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) {
    if (z > ramp[i][0]) continue;
    const [z0, v0] = ramp[i - 1], [z1, v1] = ramp[i];
    return z1 === z0 ? v1 : v0 + (v1 - v0) * (z - z0) / (z1 - z0);
  }
  return ramp.at(-1)[1];
};
// Any overlap at all, in screen px.
const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
// One cell of the overlap grid below, in px: larger than any capsule's box, so a box
// touches at most a 3x3 neighbourhood of cells.
const STACK_CELL = 64;
/**
 * De-stacks capsule text for the marks in `data` (see above): a mark whose box meets an
 * already-kept one shows the same body with no text. `project` turns [lon, lat] into
 * screen px; `bounds` ({ west, south, east, north }) is the view, or null for all.
 */
export function deStackFeatures(data, zoom, { project, bounds = null, pillOf, tipFor, numbersFrom = NUMBERS_FROM } = {}) {
  if (zoom < numbersFrom) return;
  // Only marks that can be on screen take part: an off-screen capsule's text
  // overlaps nothing a rider can see, and projecting every vehicle in the
  // network on every update was the largest first-party cost of a refresh
  // (#1085). A viewport of margin on every side keeps the result exact for
  // everything a pan can bring in before the next update; a mark outside
  // keeps the text it had. A whole-world view (or a wrapped one) takes all.
  const viewW = bounds ? bounds.east - bounds.west : 0;
  const viewH = bounds ? bounds.north - bounds.south : 0;
  const whole = !(viewW > 0 && viewW < 360);
  const inReach = (f) => {
    if (whole) return true;
    const [lon, lat] = f.geometry.coordinates;
    const rel = ((lon - bounds.west) % 360 + 360) % 360; // eastward from the west edge, wrapped
    return (rel <= viewW * 2 || rel >= 360 - viewW) && lat >= bounds.south - viewH && lat <= bounds.north + viewH;
  };
  // Every kept box is filed in each cell it spans; a new box only meets the boxes in
  // its own neighbourhood, instead of every box kept so far (#1086: was O(n²)).
  const cells = new Map();
  const features = data.features.filter((f) => f.properties.pill && inReach(f))
    .sort((a, b) => (a.properties.rest ? 1 : 0) - (b.properties.rest ? 1 : 0) || b.properties.z - a.properties.z);
  for (const f of features) {
    const p = f.properties, at = project(f.geometry.coordinates);
    const size = LIVE_TEXT[p.mode] ?? LIVE_TEXT.bus;
    const k = rampAt(p.mode === 'rail' ? TRAIN_CAP_RAMP : BUS_CAP_RAMP, zoom);
    const box = [at.x - p.pillW * k, at.y - p.pillH * k, at.x + p.pillW * k, at.y + p.pillH * k];
    const x0 = Math.floor(box[0] / STACK_CELL), x1 = Math.floor(box[2] / STACK_CELL);
    const y0 = Math.floor(box[1] / STACK_CELL), y1 = Math.floor(box[3] / STACK_CELL);
    let stacked = false;
    for (let cx = x0 - 1; cx <= x1 + 1 && !stacked; cx++) {
      for (let cy = y0 - 1; cy <= y1 + 1 && !stacked; cy++) {
        if (cells.get(cx * 100003 + cy)?.some((q) => meets(box, q))) stacked = true;
      }
    }
    if (stacked) {
      const bare = pillOf(p.route, '', size);
      if (!bare) continue;
      Object.assign(p, { pill: bare.name, text: '' }, tipFor('', p.bearing, size, [bare.hw, bare.hh]));
    } else {
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const key = cx * 100003 + cy;
        const list = cells.get(key);
        if (list) list.push(box); else cells.set(key, [box]);
      }
    }
  }
}

export function initLive(map, { meta, directory, theme, changed = () => {}, controlled = false, onToggle = () => {} }) {
  const button = document.querySelector('#live-button');
  const label = button.querySelector('.live-text');
  const status = document.querySelector('#live-status');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const message = statusLine(status, { changed, reduced: () => reduced.matches });
  const guidance = zoomGuidance();
  const url = new URL('/live/stream', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  if ('DecompressionStream' in globalThis) url.searchParams.set('gz', '1'); // relay may gzip large frames (#544)
  // Badge/train treatment (#385); 'none' until Chris picks, so nothing changes by default.
  let treatment = DEFAULT_TREATMENT;
  function styleBadges() {
    applyBadges(map, treatment);
  }
  let on = false, timer = null, rest = null, noteTimer = null, unavailable = false;
  let routes = null, tracks = null, routeGroups = null, alertNames, dataRequest = null, drawnLatest = null, positions = empty(), goVehicles = [];
  let priorPos = new Map(), pillFor = new Map(), goFaded = false, goData = empty(), alertData = empty(), drawnAlertsAt = null, routeFeatureList = [], stopPoints = new Map(), stopNames = new Map(), stopNameById = new Map(), stopIdByNormName = new Map(), stationPoints = new Map(), platformMarks = new Map(), alertPopup = null;
  // Live 2a (#369): next-90-minute tiers from the feed's departures tables and calendar.
  let nowData = null, nowRequest = null, nowTiers = null, nowMinute = -1, nowDrawn = null; // nowDrawn: what the map's restyle was last made from
  const holdTiers = createTierHold(); // #12: a line changes tier only once the new tier has held ~10 minutes
  // A restored Live (the address's mode, turned on before the map has drawn) must not parse
  // its data ahead of the first frame: on a return visit the service worker answers
  // routes.geojson and every departures file at once, and parsing them on the main thread
  // held the first render back by well over a second under throttling. Live still turns on
  // — and its feed still starts — at once; only this data work waits, for the first render
  // (sheetsready) and then idle time with a short bound, so the same vehicles and tiers
  // arrive, moments later. The departures follow the routes (toggle): started together,
  // their 257 parses queue ahead of the one routes parse the vehicles wait on. A tap
  // after the map has drawn starts at once, as before.
  function afterFirstRender(start) {
    if (typeof window === 'undefined' || window.sheetsReady || typeof window.addEventListener !== 'function') return start();
    let fired = false, fallback = null;
    const fire = () => {
      if (fired) return;
      fired = true;
      clearTimeout(fallback);
      window.removeEventListener?.('sheetsready', fire);
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => { if (on) start(); }, { timeout: 300 });
      else if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(() => { if (on) start(); }));
      else if (on) start();
    };
    fallback = setTimeout(fire, 4000); // the map never drew (no style, no tiles): Live's data still loads
    window.addEventListener('sheetsready', fire, { once: true });
  }
  async function loadNow() {
    nowRequest ??= (async () => {
      const base = new URL('../data/departures/', import.meta.url);
      const index = await fetch(new URL('index.json', base)).then((r) => { if (!r.ok) throw new Error('No departures index'); return r.json(); });
      const files = await Promise.all(Array.from({ length: index.files ?? 0 }, (_, k) =>
        fetch(new URL(`${k}.json`, base)).then((r) => { if (!r.ok) throw new Error('No departures'); return r.json(); })));
      nowData = { index, byPattern: patternTimes(files) };
      return nowData;
    })().catch((error) => { nowRequest = null; throw error; });
    return nowRequest;
  }
  function recomputeNow() {
    if (!on || !nowData || !map.getSource('live-vehicles')) return;
    const now = clockIn(new Date(), nowData.index.tz);
    nowMinute = now.minutes;
    // A monotonic minute for the tier hold: epoch minutes. Joining the timetable's date to
    // its minutes-of-day would run backwards across the fall-back repeated hour (and jump
    // at spring-forward), freezing or defeating the hold at exactly the day edges it guards.
    const atMin = Math.floor(Date.now() / 60000);
    nowTiers = holdTiers.apply(routeTiers(nowData.index, nowData.byPattern, now), atMin);
    const modes = routes ? new Map([...routes].map(([id, r]) => [id, r.mode])) : new Map();
    // Restyling every drawing's layers costs seconds on a phone (measured 8.5 s at 4x CPU, a stall once a minute): it is done only when what it
    // is made from changed (a route started or stopped running, or changed class), or the layers are new (install() forgets it).
    const made = JSON.stringify([...nowTiers].map(([r, t]) => [r, t.running ? 1 : 0, t.cls ?? null]).sort(([a], [b]) => a.localeCompare(b)));
    if (made !== nowDrawn) { applyLiveNow(map, nowTiers, modes, routeGroups); nowDrawn = made; if (goQuiet) quietMap(); }
    setLivePhrases(Object.fromEntries([...nowTiers].map(([r, t]) => [r, nowPhrase(t)])));
  }
  const stopListening = onStoppedAll(() => { nowData && recomputeNow(); });
  // The minute's tier restyle leaves the feed's path (#1086): it changes how often service comes once
  // a minute, not where a vehicle is, so it runs in idle time instead of holding up the refresh. One
  // queued restyle at a time; a refresh that arrives first still draws the vehicles.
  let tiersQueued = false;
  function queueTiers() {
    if (tiersQueued) return;
    tiersQueued = true;
    const run = () => { tiersQueued = false; if (on) recomputeNow(); };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1000 });
    else setTimeout(run, 0);
  }

  let said = status.textContent;
  const feed = liveFeed(url.href, { changed: () => { if (on) refresh(); } });
  // One refresh, one redraw (#1086): while a refresh is being assembled its source
  // updates are collected and written together at the end, so MapLibre paints once
  // instead of once per setData. Outside a refresh (install, toggle, a tap) a write
  // goes straight to the source, as before.
  let batch = null;
  const putData = (id, data) => { if (batch) batch.set(id, data); else map.getSource(id)?.setData(data); };
  // In Go, from GO_FROM in, Live's own marks are hidden (goShape, fadeMarks): Go's markers carry
  // every vehicle. Preparing and writing a source nobody draws would still cost a placement pass,
  // so the write waits until the marks are shown again (leaving Go, or zooming back out).
  const liveMarksShown = () => !goFaded || map.getZoom() < GO_FROM;
  let positionsWritten = false; // this positions object is decorated and in the source
  function writePositions() {
    if (!positionsWritten) { if (routes && map.getSource('live-vehicles')) decorate(positions); positionsWritten = true; }
    putData('live-vehicles', positions);
  }
  function flushPositions() { if (!positionsWritten && liveMarksShown()) writePositions(); }
  const draw = (data) => {
    positions = data;
    positionsWritten = false;
    // getStyle serializes every layer, including Live's route expressions (#485).
    // Source readiness is all this path needs; install decorates pending data itself.
    // An empty collection always goes out (turning Live off clears the marks).
    if (liveMarksShown() || !data.features.length) writePositions();
  };

  let reinstalled = false;
  function install() {
    if (!routes) return;
    if (on) captureLiveNow(map); // originals must precede Go's quiet paint, even before tiers arrive
    // #424 gate rerun: copies made before every sheet was in keep narrow bands and lose text
    // placement (train letters, alert tags at z10), and main.js's post-sheets re-install can
    // miss us if this module finished loading after addOtherSheets ran. One re-install at the
    // next idle — sheets are in by then — derives the wide copies the button path gets.
    if (!reinstalled) { reinstalled = true; map.once('idle', () => { if (on) install(); }); }
    const p = PALETTES[theme()];
    // updateImage needs the same size; a treatment changes the size (ring room), so replace then.
    const image = (name, pixels) => {
      if (map.hasImage(name) && typeof map.getImage === 'function') {
        const have = map.getImage(name)?.data;
        if (have && have.width === pixels.width && have.height === pixels.height) return map.updateImage(name, pixels);
        if (typeof map.removeImage === 'function') map.removeImage(name);
      }
      return map.hasImage(name) ? map.updateImage(name, pixels) : map.addImage(name, pixels, { pixelRatio: 2 });
    };
    if (!map.hasImage(TIP_IMAGE)) map.addImage(TIP_IMAGE, tipImage(), { pixelRatio: 2 }); // capsules and round bodies are made per service colour when first needed (pillOf)
    if (!map.getSource('live-vehicles')) map.addSource('live-vehicles', { type: 'geojson', data: positions });
    // A per-drawing copy made before the sheets installed carries that drawing's narrow zoom
    // band; the same copy made after (button path) carries the layer's own wide band (the live
    // style's bands are widened to 0-24). Replace a copy whose band no longer matches, so a
    // cold load ends with the button stack (#424 gate Q4: alert tags lost placement at z10).
    const keepCopies = new Set();
    // #424 gate Q4 (jobs 294/302/308/311): copies derived before every sheet was in (mixed
    // insertion paths) lose their text at z10 — train letters and alert tags never place, and
    // no repaint/setData/re-add restores them. Derived in one pass against the full style (the
    // button path) they place. So: until the sheets are in (main.js sets window.sheetsAll at
    // first idle, after addOtherSheets), install only sources and over-layers; the idle
    // re-install above then derives the copies button-style.
    const sheetsIn = typeof window !== 'undefined' && window.sheetsAll === true;
    const putCopy = (copy, before) => {
      if (!sheetsIn) return;
      keepCopies.add(copy.id);
      const have = map.getLayer(copy.id);
      if (have && (have.minzoom !== copy.minzoom || have.maxzoom !== copy.maxzoom)) map.removeLayer(copy.id);
      if (!map.getLayer(copy.id)) map.addLayer(copy, before && map.getLayer(before) ? before : undefined);
    };
    // Same placement rule as the style the page builds (belowLabels, shared with main.js's mapStyle).
    const base = typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []) : [];
    // Each drawing gets vehicle bodies above its lines and under all its labels (#622): a
    // capsule never covers a station name, line letter or place name. The copies are gated to
    // the drawing's zooms, like a route alert's, so the drawing handoff needs no rewriting.
    for (const layer of vehicleLayers()) for (const { before, layer: copy } of belowSheetLabels(base, layer, drawingBands)) putCopy(copy, before);
    if (on) styleBadges();
    if (goFaded) fadeMarks();
    if (goQuiet) quietMap();
    image('live-alert', badge('route', p.ground)); image('live-alert-closed', badge('closed', p.ground)); image('live-alert-elevator', badge('elevator', p.ground));
    if (!map.getSource('live-alerts')) map.addSource('live-alerts', { type: 'geojson', data: alertData });
    alertNames = nameLayerIds({ layers: base });
    for (const layer of alertLayers()) {
      if (!underLabels(layer)) { if (!map.getLayer(layer.id)) map.addLayer(layer); continue; }
      for (const { before, layer: copy } of belowLabels(base, layer, drawingBands)) putCopy(copy, before);
    }
    nowDrawn = null; // its layers are new: the restyle is made again
    // The marker-image cache is kept across installs: an image that a replaced
    // style lost fails map.hasImage in pillOf and is made again there, while a
    // re-install of the same style (the idle one after Live starts) must not
    // throw away every capsule and rebuild it all in the next feed update
    // (#1085: 161 images, tens of ms, landed in the mid-pan message).
    goVersion++; // Go's markers name those images: Go draws them again at the refresh below
    decorate(positions); map.getSource('live-vehicles')?.setData(positions); positionsWritten = true;
    if (!map.getSource(GO_SOURCE)) map.addSource(GO_SOURCE, { type: 'geojson', data: goData });
    for (const layer of goLayers(goFaded)) if (!map.getLayer(layer.id)) map.addLayer(layer);
    // Drop stale per-drawing copies this install did not derive (e.g. a narrow `…-0` copy from
    // before the sheets were in): they stay in the stack and steal text placement from the wide
    // copies (#424 gate Q4 rerun, Mac job 302: failures always retained `-0` copies, passes none).
    // Only live.js adds `live-*` layers, so nothing else can be removed here.
    const keepLayers = new Set([...alertLayers(), ...goLayers()].map((l) => l.id));
    for (const l of (typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []) : [])) {
      if (l.id.startsWith('live-') && !keepLayers.has(l.id) && !keepCopies.has(l.id)) map.removeLayer(l.id);
    }
    // A new style has other names: marks are placed afresh once it has settled.
    for (const f of alertData.features) { delete f.properties.off; delete f.properties.toff; delete f.properties.hide; }
    scheduleNumbers();
    // Rail lettering uses the theme's contrast-adjusted ink on its own route color.
    drawnLatest = null;
    raiseDot(map); // layers added above (alert marks, Go's markers) never cover the rider's dot (#467)
    if (on) { recomputeNow(); refresh(); }
  }

  function redrawAlerts(latest) {
    // Keyed on the alerts' content, not the feed's timestamp (#485): a new `at` with the same
    // list redraws nothing. The platform marks are part of the key: they arrive on their own
    // fetch, after the first alerts may already have drawn.
    const key = JSON.stringify([latest?.alerts?.list ?? null, platformMarks.size]);
    if (!routes || key === drawnAlertsAt) return;
    drawnAlertsAt = key;
    const stationsDrawn = new Map([...stationPoints].map(([id, st]) => [id, platformMarks.has(id) ? { ...st, at: platformMarks.get(id) } : st]));
    alertData = alertFeatures(latest?.alerts, { routes, routeFeatures: routeFeatureList, stops: stopPoints, stations: stationsDrawn, aliases: meta.live?.routes ?? {} });
    putData('live-alerts', alertData);
    setStoppedAll(stoppedRoutes(alertData));
  }

  function redraw(latest) {
    redrawAlerts(latest);
    if (!routes || !tracks || drawnLatest === latest) return;
    drawnLatest = latest;
    const { features: next, vehicles } = vehicleSnapshot(latest, routes, meta.live?.routes ?? {}, tracks, console.warn, { byId: stopPoints, byName: stopNames }, priorPos);
    priorPos = new Map(vehicles.map((v) => [v.id, { at: v.at, t: v.t }])); // this poll's reported positions are the next poll's movement baseline (#524)
    goVehicles = vehicles;
    // Vehicles jump to each new position (2026-12-09 decision); no gliding.
    // The capsule image carries its own text and ink. The retired side-number labels'
    // ink/side fields have no reader, so do not compute or send them with every report.
    draw({ type: 'FeatureCollection', features: next });
    goVersion++;
  }

  // Alert marks take the spot live-places.js finds clear of names: in a refresh that is
  // done in the same pass as the vehicles' update (#1086; the names do not move when only
  // vehicles do), so one frame carries all of it. After a camera move it waits for idle:
  // the names must have been placed first.
  function settleNow() {
    settleMarks(map, {
      positions, alertData, nameLayers: alertNames, trainsFrom: TRAINS_FROM, numbersFrom: NUMBERS_FROM, numbers: placeNumbers,
      setVehicles: flushPositions,
      setAlerts: () => putData('live-alerts', alertData),
    });
  }
  let numbersQueued = false;
  function scheduleNumbers() {
    if (numbersQueued || !on || (map.getZoom() < NUMBERS_FROM && map.getZoom() < TRAINS_FROM)) return;
    numbersQueued = true;
    map.once('idle', () => {
      numbersQueued = false;
      if (!on) return;
      settleNow();
    });
  }

  // QA hooks (qa/fade-review/capture.mjs reads them from what initLive returns): pick a treatment,
  // and draw a recorded snapshot through the same path as a feed update.
  const qa = {
    setTreatment: (name) => { treatment = name; if (routes && map.getSource('live-vehicles')) install(); return on; },
    drawSnapshot: (data) => {
      if (!on) return false;
      draw(data);
      // The QA view can select different ids/routes. Preserve its existing Go contract;
      // this decoding is confined to explicit snapshot injection, never a feed refresh.
      const shown = new Map(data.features.map((f) => [f.properties.id, f.properties]));
      goVehicles = (feed.state().latest?.vehicles?.list ?? []).map(vehicle).filter((v) => shown.has(v.id)).map((v) => ({
        id: v.id, route: shown.get(v.id).route, mode: shown.get(v.id).mode, at: [v.lon, v.lat], bearing: Number.isFinite(v.bearing) ? v.bearing : null, trip: v.trip || null,
      }));
      numbersQueued = false; scheduleNumbers(); return true;
    },
  };

  function refresh() {
    if (!on) return;
    const state = feed.state();
    const info = liveStatus({ ...state, unavailable, preparing: !routes || !tracks || !map.getSource('live-vehicles') });
    label.textContent = info.text;
    button.classList.toggle('pulsing', info.pulse);
    button.classList.toggle('stale', !info.pulse);
    const note = guidance.read(map.getZoom(), Date.now(), { blocked: Boolean(info.line), moving: map.isZooming() });
    const line = info.line ?? note ?? '';
    if (said !== line) {
      said = line;
      message.set(line);
      clearTimeout(noteTimer);
      if (note && !info.line) noteTimer = setTimeout(refresh, NOTE_MS);
    }
    // Everything this refresh changes is written in one frame: each source once.
    batch = new Map();
    try {
      redraw(state.latest);
      if (on && nowData && nowMinute !== clockIn(new Date(), nowData.index.tz).minutes) queueTiers();
      for (const fn of goHooks) fn();
      // Mid-pan the names are moving under the marks: keep that placement off the
      // gesture and let the idle step do it (#1085), so a feed update costs no more
      // than its own sources while the rider is panning. With no alert marks there is
      // nothing to place, so no idle step is booked at all.
      if (alertData.features.length) { if (map.isMoving?.()) scheduleNumbers(); else settleNow(); }
    } finally {
      const pending = batch;
      batch = null;
      for (const [id, data] of pending) map.getSource(id)?.setData(data);
    }
  }

  async function load() {
    unavailable = false;
    dataRequest ??= Promise.all([
      directory().then((d) => { if (!d.routes?.length) throw new Error('No route directory'); stationPoints = new Map((d.stations ?? []).map((st) => [String(st.id), { at: st.at, name: st.name }])); return new Map(d.routes.map((r) => [r.route, r])); }),
      fetch(new URL('../data/routes.geojson', import.meta.url)).then((r) => { if (!r.ok) throw new Error('No tracks'); return r.json(); }).then((g) => { routeFeatureList = g.features ?? []; return trackIndex(g); }),
      fetch(new URL('../data/stops.geojson', import.meta.url)).then((r) => r.ok ? r.json() : null).then((g) => { stopPoints = new Map((g?.features ?? []).map((f) => [String(f.properties.id), f.geometry.coordinates]));
        stopNames = new Map(); stopNameById = new Map(); stopIdByNormName = new Map();
        for (const f of g?.features ?? []) {
          const n = f.properties?.name;
          if (f.properties?.id != null && n && !stopNameById.has(String(f.properties.id))) stopNameById.set(String(f.properties.id), n);
          const norm = n ? normalizeStopName(n) : '';
          if (norm && f.properties?.id != null && !stopIdByNormName.has(norm)) stopIdByNormName.set(norm, String(f.properties.id));
          if (n) stopNames.set(n, [...(stopNames.get(n) ?? []), f.geometry.coordinates]);
        } }).catch(() => {}),
      // (Live 2b) Rail alert marks belong on the drawn station mark (platforms file), not the directory point.
      fetch(new URL('../data/platforms.geojson', import.meta.url)).then((r) => r.ok ? r.json() : null).then((g) => {
        for (const f of g?.features ?? []) if (f.properties?.kind === 'mark' && f.properties.id != null && !platformMarks.has(String(f.properties.id))) platformMarks.set(String(f.properties.id), f.geometry.coordinates);
      }).catch(() => {}),
      // Built from the same drawings as the tiles; ids cover the whole network, not
      // just loaded tiles. Live off never requests this index or installs state.
      // Publishing requires it, but a failed request must still allow reported positions:
      // null retains applyLiveNow's existing route-expression path for this session.
      fetch(new URL('../data/live-groups.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('No Live route index'); return r.json(); }).then((g) => { routeGroups = g; }).catch(() => { routeGroups = null; }),
    ]).catch((error) => { dataRequest = null; throw error; });
    try {
      [routes, tracks] = await dataRequest;
      if (map.isStyleLoaded()) install();
      else map.once('idle', install);
      refresh();
    } catch { unavailable = true; refresh(); }
  }

  function toggle() {
    on = !on;
    if (!controlled) button.setAttribute('aria-pressed', String(on)); // a controlled button belongs to the mode control (#400): Go is on with Live underneath, and Go reads as the selected mode
    guidance.reset();
    if (on) {
      feed.pause(document.hidden);
      feed.start();
      afterFirstRender(() => { load().then(() => loadNow()).then(() => recomputeNow()).catch(() => {}); });
      refresh();
      timer = setInterval(() => { feed.check(); refresh(); }, 5000);
    } else {
      feed.stop();
      clearInterval(timer);
      clearTimeout(rest);
      clearTimeout(noteTimer);
      drawnLatest = null; drawnAlertsAt = null; alertData = empty(); map.getSource('live-alerts')?.setData(empty()); alertPopup?.remove(); alertPopup = null;
      setStoppedAll([]);
      clearLiveNow(map);
      clearBadges(map);
      nowTiers = null; nowMinute = -1; nowDrawn = null; holdTiers.reset();
      setLivePhrases(null);
      draw(empty());
      goVehicles = [];
      goData = empty(); map.getSource(GO_SOURCE)?.setData(goData); goFaded = false; fadeMarks();
      button.classList.remove('pulsing', 'stale');
      label.textContent = 'Live';
      said = '';
      message.set('', { immediate: true });
    }
    onToggle(on);
  }
  if (!controlled) button.addEventListener('click', toggle);
  map.on('zoom', () => { if (on) { guidance.moved(Date.now()); clearTimeout(rest); } });
  map.on('moveend', scheduleNumbers);
  map.on('zoomend', () => { if (on) { guidance.moved(Date.now()); flushPositions(); rest = setTimeout(refresh, REST_MS); } });
  map.on('style.load', install);
  map.on('load', install);
  document.addEventListener('visibilitychange', () => { feed.pause(document.hidden); if (!document.hidden) { feed.check(); refresh(); } });
  map.on('remove', () => { stopListening(); feed.stop(); message.dispose(); clearInterval(timer); clearTimeout(rest); clearTimeout(noteTimer); });
  button.disabled = false;
  function alertTap(e) {
    const marks = [...(typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => id.startsWith('live-alert-routes')) : []), 'live-alert-routes', 'live-alert-closed', 'live-alert-elevator'].filter((id, i, all) => all.indexOf(id) === i && map.getLayer(id));
    if (!on || !marks.length) return false;
    const box = [[e.point.x - 18, e.point.y - 18], [e.point.x + 18, e.point.y + 18]];
    const hit = map.queryRenderedFeatures(box, { layers: marks })[0];
    if (!hit) return false;
    const p = hit.properties;
    const el = alertPopupContent(p);
    alertPopup?.remove();
    const wide = Math.max(200, Math.min(300, innerWidth - 48));
    alertPopup = new maplibregl.Popup({ className: 'live-alert-box', anchor: e.point.y < innerHeight / 2 ? 'top' : 'bottom', closeOnClick: true, maxWidth: `${wide}px`, offset: 18 }).setLngLat(hit.geometry.coordinates).setDOMContent(el).addTo(map);
    // MapLibre does not pan a popup into view: keep it on screen with a margin (top clears search/Live controls).
    // Fit on 'open' (layout settled) with rAF/timeout retries: a plain rAF raced the popup's
    // positioning on repeat taps and left later popups clipped (Mac job 114).
    const fit = () => {
      const popupEl = alertPopup?.getElement();
      const r = popupEl?.getBoundingClientRect();
      if (!r || popupEl.dataset.fitted) return;
      popupEl.dataset.fitted = '1';
      const dx = r.right > innerWidth - 12 ? -(r.right - (innerWidth - 12)) : r.left < 12 ? 12 - r.left : 0;
      const dy = r.bottom > innerHeight - 12 ? -(r.bottom - (innerHeight - 12)) : r.top < 84 ? 84 - r.top : 0;
      if (dx || dy) map.panBy([dx, dy], { duration: reduced.matches ? 0 : 250 });
    };
    alertPopup.on('open', fit);
    requestAnimationFrame(fit);
    setTimeout(fit, 80);
    return true;
  }
  // Tap a vehicle (#13): the vehicle panel's detail, or null. The feed's stop is an id
  // (public feed, or GraphQL enriched from it) or a name (GraphQL's currentStop): resolved
  // to a display name and, where the id is known, the id a prediction can be matched at.
  // An unresolved stop is left unnamed rather than shown as a bare id (Principle 1).
  function resolveStop(stop) {
    if (!stop) return { stopName: '', stopId: null };
    const byId = stopNameById.get(String(stop));
    if (byId) return { stopName: byId, stopId: String(stop) };
    if (stopNames.has(String(stop))) return { stopName: String(stop), stopId: stopIdByNormName.get(normalizeStopName(stop)) ?? null };
    const byNorm = stopIdByNormName.get(normalizeStopName(stop));
    return byNorm && stopNameById.has(byNorm) ? { stopName: stopNameById.get(byNorm), stopId: byNorm } : { stopName: '', stopId: null };
  }
  function vehicleDetail(id) {
    const v = goVehicles.find((x) => String(x.id) === String(id));
    if (!v) return null;
    // Occupancy is decoded here, on a tap, not carried on every poll's snapshot (#485).
    const row = (feed.state().latest?.vehicles?.list ?? []).find((r) => String(r[0]) === String(id));
    const raw = row ? vehicle(row) : null;
    return { ...v, occupancy: raw?.occupancy ?? null, ...resolveStop(v.stop) };
  }
  function vehicleTap(e) {
    if (!on) return null;
    const marks = [...new Set([
      ...(typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []).map((l) => l.id) : []),
      ...VEHICLE_LAYERS, 'live-go-pill', 'live-go-tip',
    ])].filter((id) => (VEHICLE_LAYERS.some((p) => id === p || id.startsWith(`${p}-`)) || id.startsWith('live-go-')) && map.getLayer(id));
    if (!marks.length) return null;
    const box = [[e.point.x - 18, e.point.y - 18], [e.point.x + 18, e.point.y + 18]];
    const hit = map.queryRenderedFeatures(box, { layers: marks })[0];
    if (!hit) return null;
    const p = hit.properties;
    return vehicleDetail(p.id) ?? { id: p.id, route: p.route, mode: p.mode, at: hit.geometry.coordinates, bearing: p.headingKnown === true || p.headingKnown === 'true' ? Number(p.bearing) : null, trip: null, stop: null, stopName: '', stopId: null, occupancy: null };
  }
  // Go (#400) reads what Live already holds: the vehicles it drew (with their trips and real bearings),
  // the alerts it drew and the snapshot's feed time. Nothing here is asked of the relay again.
  // Go dims the vehicles not heading your way, never hides them: on the dark ground a 0.4 fade fell into the background, so dark keeps a floor (a capsule's light outline stays well over 3:1).
  const fadedOpacity = () => ['*', theme() === 'dark' ? DARK_FADE : LIGHT_FADE, offOpacity];
  // A route's marker: its fill (rail's own colour, a bus's tier in the data's order) and the image of that fill, made
  // when first needed and again after a new style, so a marker never waits on the moment Live's layers were installed.
  // The fill of a route's marker: rail's own line colour (kept true: which line is a fact), a bus's tier colour darkened just enough for
  // white text at 4.5:1 (live-markers.js readableFill). The text colour on it is white, or dark ink on a light line colour (inkOn).
  function fillOf(route) {
    const r = routes?.get(route);
    if (r?.mode === 'rail' && r.color) return railInk(theme(), r.color).line;
    const tiers = routes ? tierOrder([...routes.values()]) : [], slot = r ? tiers.indexOf(r.tier) : -1;
    return readableFill(PILL_SLOTS[slot < 0 ? PILL_SLOTS.length - 1 : Math.min(slot, PILL_SLOTS.length - 2)]);
  }
  // A route's capsule at a text size: the image is made when first needed (and again after a new style), its text drawn into it.
  let fontLoad = null;
  function pillOf(route, text = shortRoute(route), size = LIVE_TEXT.bus, gold = false) {
    const key = `${route}|${text}|${size}|${gold ? 'gold' : ''}`, known = pillFor.get(key); // text is part of the key: a de-stacked vehicle asks for the same route with no text
    if (known && map.hasImage(known.name)) return known;
    if (typeof document !== 'undefined' && document.fonts && !document.fonts.check(FONT_CHECK)) {
      // The page's face is not in yet: draw nothing this round rather than a capsule in another face.
      fontLoad ??= document.fonts.load(FONT_CHECK).catch(() => {}).then(() => { fontLoad = null; pillFor = new Map(); goVersion++; if (on) refresh(); });
      return null;
    }
    const fill = fillOf(route), ink = inkOn(fill), name = `cap-${theme()}-${size}-${fill.slice(1)}-${text}${gold ? '-gold' : ''}`;
    try {
      const ratio = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 2)));
      const isRail = routes?.get(route)?.mode === 'rail';
      // The pixels are handed to the map and not kept: the cached entry is what
      // the layers need (name and measured size), and the map owns the image.
      const c = capsuleImage(text, { fill, ink, theme: theme(), size, ...(gold ? { ring: '#caa116' } : {}) }, ratio);
      const made = { name, fill, ink, hw: c.hw, hh: c.hh,
        dot: `dot-${isRail ? 'r' : 'b'}-${theme()}-${fill.slice(1)}`, ...(isRail ? {} : { dotHeading: `dot-heading-${theme()}-${fill.slice(1)}` }) };
      if (!map.hasImage(name)) map.addImage(name, c.data, { pixelRatio: c.pixelRatio });
      const r = isRail ? DOT.rail : DOT.bus, dotTheme = isRail ? 'light' : theme();
      if (!map.hasImage(made.dot)) map.addImage(made.dot, dotImage(fill, r, { theme: dotTheme }), { pixelRatio: 2 });
      if (made.dotHeading && !map.hasImage(made.dotHeading)) map.addImage(made.dotHeading, dotImage(fill, r, { theme: dotTheme, heading: true }), { pixelRatio: 2 });
      if (!map.hasImage(TIP_IMAGE)) map.addImage(TIP_IMAGE, tipImage(), { pixelRatio: 2 });
      pillFor.set(key, made);
      return made;
    } catch { return null; } // a style still loading: the next refresh draws it
  }
  const decorate = (data) => {
    decorateVehicles(data, (route, text, size) => pillOf(route, text, size), tipFor);
    const b = map.getBounds?.();
    const bounds = b ? { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() } : null;
    deStackFeatures(data, map.getZoom(), { project: (c) => map.project(c), bounds, pillOf, tipFor });
  };
  // Go's quiet map: while the rider is catching a bus the network's lines, stop rings and lettered stops step back so
  // the vehicles heading their way are what the eye lands on. Paint only. It is applied when Go starts and again by install()
  // (a drawing or a style was added: its layers are new), never on a refresh; leaving Go puts each value back.
  const QUIET = 0.45;
  let goQuiet = false;
  const quietWas = new Map(); // "layer|property" -> { was: the value before Go, set: the quieted value written }
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  // An opacity that is a ramp over zoom must stay a ramp at the top (MapLibre's rule), so its outputs are scaled; anything else is multiplied whole.
  function quieter(v) {
    const ramp = Array.isArray(v) && ((v[0] === 'step' && same(v[1], ['zoom'])) || (/^interpolate/.test(v[0]) && same(v[2], ['zoom'])));
    if (!ramp) return ['*', QUIET, v ?? 1];
    const first = v[0] === 'step' ? 2 : 4; // a step's outputs are at 2, 4, 6…; an interpolate's at 4, 6, 8…
    return v.map((x, i) => (i >= first && (i - first) % 2 === 0 ? ['*', QUIET, x] : x));
  }
  // In Go an alert mark steps up a little, not back (#447, Chris 2026-12-13): a rider heading for a bus
  // should notice a closed stop sooner, but the mark stays restrained — GO_ALERT_CAP of its original
  // size at GO_ALERT_OPACITY, still secondary to the vehicles, lines and names. Live's values return after.
  const alertProminentSize = (id) => id.includes('-closed') ? 0.72 * GO_ALERT_CAP : id.includes('-elevator') ? 0.85 * GO_ALERT_CAP
    : ['interpolate', ['linear'], ['zoom'], 10, 0.7 * GO_ALERT_CAP, 13, GO_ALERT_CAP];
  function quietMap() {
    for (const id of map.getLayersOrder?.() ?? []) {
      const l = map.getLayer(id);
      if (!l) continue;
      if (id.startsWith('live-alert')) {
        const sizeKey = `${id}|icon-size@layout`, keptSize = quietWas.get(sizeKey), nowSize = l.layout?.['icon-size'];
        const oursSize = keptSize && same(nowSize, keptSize.set);
        if (goQuiet && !oursSize && typeof map.setLayoutProperty === 'function') {
          const set = alertProminentSize(id); quietWas.set(sizeKey, { was: nowSize, set }); map.setLayoutProperty(id, 'icon-size', set);
        } else if (!goQuiet && oursSize && typeof map.setLayoutProperty === 'function') map.setLayoutProperty(id, 'icon-size', keptSize.was ?? null);
        for (const prop of ['icon-opacity', 'text-opacity']) {
          if (l.paint?.[prop] === undefined && map.getPaintProperty?.(id, prop) === undefined) continue;
          const key = `${id}|${prop}`, now = map.getPaintProperty(id, prop), kept = quietWas.get(key);
          const ours = kept && same(now, kept.set);
          if (goQuiet && !ours) { quietWas.set(key, { was: now, set: GO_ALERT_OPACITY }); map.setPaintProperty(id, prop, GO_ALERT_OPACITY); }
          else if (!goQuiet && ours) map.setPaintProperty(id, prop, kept.was ?? null);
        }
        continue;
      }
      const drawn = typeof l.source === 'string' && /^(sheet-|routes-)/.test(l.source);
      // RTD's lettered stops (X, Y, Z squares: `group-stop` and `stop-letter` of each drawing) step back with the lines (#470);
      // place and street names stay as they are.
      const props = drawn && l.type === 'line' ? ['line-opacity'] : drawn && l.type === 'circle' ? ['circle-opacity', 'circle-stroke-opacity']
        : drawn && l.type === 'symbol' && /^(group-stop|stop-letter)-\d+$/.test(id) ? ['icon-opacity', 'text-opacity']
        : id.startsWith('live-alert') ? ['icon-opacity'] : [];
      for (const prop of props) {
        const key = `${id}|${prop}`, now = map.getPaintProperty(id, prop), kept = quietWas.get(key);
        const ours = kept && same(now, kept.set);
        if (goQuiet && !ours) { const set = quieter(now); quietWas.set(key, { was: now, set }); map.setPaintProperty(id, prop, set); }
        else if (!goQuiet && ours) map.setPaintProperty(id, prop, kept.was ?? null);
      }
    }
    if (!goQuiet) quietWas.clear();
  }
  // Go hands the vehicles over to its own markers (#469): from GO_FROM in, Live's small marks are off (a layer zoom range or visibility,
  // set once here and by install() for a new style, never a filter on a list of ids), and the vehicles' own marks below it are
  // faded. Leaving Go puts each layer's range, visibility and opacity back.
  // A vehicle layer's own band is narrowed by its per-drawing copy's band (e.g. live-buses-2.5).
  const bandOf = (l, id = l.id) => {
    const own = [l.minzoom ?? 0, l.maxzoom ?? 24];
    if (id === l.id) return own;
    const n = Number(id.slice(l.id.length + 1));
    const band = drawingBands.get(n);
    return band ? [Math.max(own[0], band[0]), Math.min(own[1], band[1])] : own;
  };
  const goShape = (l, id = l.id) => {
    const [lo, hi] = bandOf(l, id);
    return goFaded ? { lo, hi: Math.min(hi, GO_FROM), hidden: lo >= GO_FROM } : { lo, hi, hidden: false };
  };
  function fadeMarks() {
    if (typeof map.getLayer !== 'function') return;
    const defs = new Map(vehicleLayers().map((l) => [l.id, l]));
    const ids = typeof map.getLayersOrder === 'function' ? map.getLayersOrder() : [...defs.keys()];
    for (const id of ids) {
      const l = defs.get(id) ?? defs.get(id.replace(/-\d+(\.\d+)?$/, ''));
      if (!l || !map.getLayer(id)) continue;
      const { lo, hi, hidden } = goShape(l, id);
      map.setLayoutProperty(id, 'visibility', hidden ? 'none' : 'visible');
      // Includes the small Live marks used below GO_FROM. Restore each definition's
      // exact original when Go ends; this never runs on a position update or pan.
      map.setLayoutProperty(id, 'icon-ignore-placement', goFaded ? true : l.layout['icon-ignore-placement']);
      if (!hidden) map.setLayerZoomRange(id, lo, hi);
      for (const prop of ['icon-opacity', 'text-opacity']) if (l.paint?.[prop] !== undefined) map.setPaintProperty(id, prop, goFaded ? fadedOpacity() : offOpacity);
    }
    for (const l of goLayers()) if (map.getLayer(l.id)) {
      map.setLayoutProperty(l.id, 'icon-ignore-placement', goFaded || l.layout['icon-ignore-placement']);
    }
  }
  // The same, as layer definitions, for a style built while Go is on (a theme change).
  const goStyled = (l) => {
    if (!goFaded) return l;
    const { lo, hi, hidden } = goShape(l);
    return { ...l, minzoom: lo, maxzoom: hi, layout: { ...l.layout, 'icon-ignore-placement': true, ...(hidden ? { visibility: 'none' } : {}) },
      ...(l.paint?.['icon-opacity'] !== undefined ? { paint: { ...l.paint, 'icon-opacity': fadedOpacity() } } : {}) };
  };
  let goVersion = 0; // counts the feed updates drawn: Go draws once for each
  const goHooks = new Set(); // Go's update runs from Live's refresh: one timer (Smooth in use)
  const go = {
    vehicles: () => goVehicles,
    alerts: () => alertData.features,
    feedAt: () => feed.state().latest?.vehicles?.at ?? null,
    // #1142: whether the feed itself says the positions are not loading: its connection
    // dropped, its message cannot be read, or RTD's vehicle feed is failing. Go then
    // stops counting the last snapshot, even while it is younger than STALE_S.
    trouble: () => { const s = feed.state(); return !!s.failed || !!s.incompatible || !!s.latest?.problem?.feeds?.includes('vehicles'); },
    // `data` is go.js's bubbleData; each point takes its pill from its route (rail's own colour, a bus's tier).
    // One setData for all of the feed's vehicles, off screen too. Which ones get the main marker is Go's business (rider and feed);
    // what changes with zoom is the layers' own zoom ranges.
    draw(data) {
      const features = [];
      // bubbleData hands over fresh records. Decorate those in place, as Live does,
      // instead of copying every feature and property object a second time.
      for (const f of data.features) {
        const text = shortRoute(f.properties.route), size = f.properties.size, made = pillOf(f.properties.route, text, size, !!f.properties.gold);
        if (!made) continue;
        const bearing = f.properties.bearing;
        Object.assign(f.properties, { pill: made.name, text }, bearing == null ? {} : tipFor(text, bearing, size, [made.hw, made.hh]));
        features.push(f);
      }
      goData = { type: 'FeatureCollection', features };
      putData(GO_SOURCE, goData);
    },
    clear() { goData = empty(); map.getSource(GO_SOURCE)?.setData(goData); this.quiet(false); this.fade(false); },
    version: () => goVersion,
    // Go asks to be called at the end of each Live refresh; the returned function stops it.
    onRefresh(fn) { goHooks.add(fn); return () => goHooks.delete(fn); },
    // The fill of a route's marker, for the same badge in Go's list.
    fill: (route) => (routes?.get(route) ? fillOf(route) : null),
    // Step the network back (see quietMap): once when Go starts; install() does it again for new layers.
    quiet(on) { if (on) captureLiveNow(map); goQuiet = !!on; quietMap(); },
    // The vehicles not heading toward the rider stay as Live's small marks, faded.
    fade(on) { goFaded = on; fadeMarks(); if (!on) flushPositions(); },
  };
  // QA hooks ship only when the page is asked for them (?qa=1, the capture scripts);
  // a rider's page never exposes snapshot/treatment injection.
  const qaWanted = new URL(location.href).searchParams.has('qa');
  return {
    ...(qaWanted ? { qa } : {}),
    go,
    get on() { return on; },
    // The mode control (#400) turns Live on and off; a click on the segment is its own.
    setOn(want) { if (want !== on) toggle(); },
    alertTap,
    vehicleTap,
    vehicleDetail,
    // Adding later sheets retains existing originals. A theme replacement gets fresh ones.
    styleChanged: ({ replaced = true } = {}) => { if (replaced) forgetLiveNow(); install(); },
    // Keep the source and its layers in a theme diff so the renderer can retain its tiles.
    // A line's alert mark goes behind each sheet's labels (names win; Mac job 116) and in front of
    // that sheet's lines (belowLabels); closed/elevator marks and vehicles go on top.
    styleParts: (t, base = []) => {
      // #416: only offer parts once install() has put the sources on the map. A style built
      // while Live is still preparing (a ?mode=live link: the opening sheets install from
      // mapStyle() a frame after 'load', before the route data lands) would otherwise gain
      // Live layers with no source in the live style: MapLibre throws at that addLayer and
      // on every frame after, and no vehicle draws. install() adds source and layers itself
      // once the style is loaded, so nothing is lost by waiting.
      if (!routes || !map.getSource('live-vehicles') || !map.getSource('live-alerts') || !map.getSource(GO_SOURCE)) return null;
      return { sources: { 'live-vehicles': { type: 'geojson', data: positions }, 'live-alerts': { type: 'geojson', data: alertData }, [GO_SOURCE]: { type: 'geojson', data: goData } },
        under: [...alertLayers().filter(underLabels).flatMap((l) => belowLabels(base, l)),
          ...vehicleLayers().map(goStyled).flatMap((l) => belowSheetLabels(base, l, drawingBands))],
        over: [...alertLayers().filter((l) => !underLabels(l)), ...goLayers(goFaded)] };
    },
  };
}
