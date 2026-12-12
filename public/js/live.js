// Live 1: positions over the continuous map. Frequency still describes the usual schedule.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { liveFeed } from './live-feed.js';
import { liveStatus, vehicleFeatures, zoomGuidance, TRAINS_FROM, NUMBERS_FROM, OFF_TRACK_OPACITY, REST_MS, NOTE_MS } from './live-state.js';
import { placeNumbers } from './live-numbers.js';
import { settleMarks } from './live-places.js';
import { trackIndex } from './track.js';
import { PALETTES, railInk } from './sheets/style.js';
import { tierOrder } from './go.js';
import { vehicle } from './realtime.js';
import { statusLine } from './live-status.js';
import { alertFeatures, belowLabels, safeHttps, stoppedRoutes } from './live-alerts.js';
import { applyLiveNow, clearLiveNow, forgetLiveNow, patternTimes, routeTiers, nowPhrase, onStoppedAll, setStoppedAll } from './live-now.js';
import { setLivePhrases } from './live-phrases.js';
import { clockIn } from './panel/departures.js';
import { applyBadges, clearBadges, treatmentFor, DEFAULT_TREATMENT } from './live-badges.js';

const empty = () => ({ type: 'FeatureCollection', features: [] });
const offOpacity = ['case', ['boolean', ['get', 'off'], false], OFF_TRACK_OPACITY, 1];
export const GO_SOURCE = 'live-go';
/** Go (#400): the vehicles heading toward the rider are drawn as compact coloured markers: the route number inside and
 * a pointer on the side it is heading. Times and distances are in Go's list, never beside a marker (Chris, 2026-12-11).
 * How a marker looks is all here (goLayers, pillImage, tipImage), so another marker design swaps in at one place. */
export const underGo = (layer) => layer.id.startsWith('live-go-');
/** A secondary marker (a vehicle that is not heading the rider's way) is drawn fainter than the main ones. */
const GO_REST = ['case', ['boolean', ['get', 'rest'], false], 0.7, 1];
export function goLayers() {
  // The marker and its pointer always draw (allow-overlap), at the vehicle's true place, and sit BEHIND the map's names and badges
  // (belowLabels, like Live's own pins): a name or a line badge is never covered by a marker (#422; Principles 2 and 4), and no
  // name yields to one. Where they meet, the marker is under the lettering, not moved or left out (Principle 1). The number's size (`size`) and the pointer's (`tip`) come with each point
  // (go.js bubbleData): the bus being caught is larger than the rest.
  const common = { 'icon-allow-overlap': true, 'icon-ignore-placement': false, 'symbol-sort-key': ['case', ['boolean', ['get', 'rest'], false], 0, 1] }; // main markers draw over secondary ones
  return [
    { id: 'live-go-tip', type: 'symbol', source: GO_SOURCE, filter: ['has', 'bearing'],
      layout: { ...common, 'icon-image': 'live-go-tip-white', 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-offset': ['get', 'tipOff'], 'icon-size': ['get', 'tip'] } },
    { id: 'live-go-pill', type: 'symbol', source: GO_SOURCE,
      layout: { ...common, 'icon-image': ['get', 'pill'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [1, 2, 1, 2], 'text-field': ['get', 'text'], 'text-font': ['Overpass ExtraBold'],
        'text-size': ['get', 'size'], 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-rotation-alignment': 'viewport' },
      paint: { 'text-color': '#ffffff', 'icon-opacity': GO_REST, 'text-opacity': GO_REST } },
  ];
}
// The marker's fills: slots in a short palette, taken by rail's own GTFS colour or, for a bus, its service tier's order in the data.
const PILL_SLOTS = ['#1f6fd1', '#0b7a73', '#6a4fc2', '#a0527a', '#566474'];
// A stadium 36 x 20 px with one thin line round it (dark on the light map, light on the dark one), drawn at 2x. Kept
// tight: the number nearly fills it and a one-digit route is nearly a circle, as on the departures map Chris gave as the reference.
function pillImage(fill, theme) {
  const canvas = document.createElement('canvas'); canvas.width = 88; canvas.height = 56;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  // Two arcs (roundRect is missing from older Safari).
  ctx.beginPath(); ctx.arc(14, 14, 10, Math.PI / 2, -Math.PI / 2); ctx.arc(30, 14, 10, -Math.PI / 2, Math.PI / 2); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineJoin = 'round'; ctx.lineWidth = 1.5; ctx.strokeStyle = theme === 'dark' ? 'rgba(240,244,250,0.92)' : 'rgba(12,18,26,0.9)'; ctx.stroke();
  return ctx.getImageData(0, 0, 88, 56);
}
const PILL_STRETCH = { pixelRatio: 2, stretchX: [[28, 60]], stretchY: [[24, 32]], content: [16, 12, 72, 44] };
function tipImage() {
  // A white pointer with a dark outline, drawn about the image's centre; the layer's icon-offset slides it out to the
  // marker's edge on the side the vehicle is heading (rotated with the vehicle's bearing).
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  ctx.beginPath(); ctx.moveTo(10, 5.5); ctx.lineTo(4.5, 14); ctx.lineTo(15.5, 14); ctx.closePath();
  ctx.lineJoin = 'round'; ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(12,18,26,0.9)'; ctx.stroke(); ctx.fillStyle = '#ffffff'; ctx.fill();
  return ctx.getImageData(0, 0, 40, 40);
}

/** Reinstalled above the drawing after a theme change; zoom gates apply continuously. */
export function vehicleLayers(theme) {
  const p = PALETTES[theme];
  const common = {
    'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map',
    'icon-allow-overlap': true, 'icon-ignore-placement': true,
    'text-font': ['Overpass ExtraBold'], 'text-rotation-alignment': 'viewport',
    'text-optional': true,
  };
  return [
    // Every vehicle at every zoom (2026-12-09). Below NUMBERS_FROM a bus is a small dot made
    // for its own size (drawn near native pixels, so it stays crisp rather than a shrunk pin)
    // with a long, visible heading tip; the pin takes over at NUMBERS_FROM at the same size.
    { id: 'live-bus-dots', type: 'symbol', source: 'live-vehicles', maxzoom: NUMBERS_FROM,
      filter: ['==', ['get', 'mode'], 'bus'], layout: { ...common,
        'icon-image': 'live-bus-dot', 'icon-size': DOT_SIZE,
      }, paint: { 'icon-opacity': offOpacity } },
    { id: 'live-buses', type: 'symbol', source: 'live-vehicles', minzoom: NUMBERS_FROM,
      filter: ['==', ['get', 'mode'], 'bus'], layout: { ...common,
        'icon-image': 'live-bus', 'icon-size': PIN_SIZE,
      }, paint: { 'icon-opacity': offOpacity } },
    // The number sits on the side of its own pin that live-numbers.js found clear of map
    // labels (`side`); pins may overlap each other, numbers never sit on a name. The layer is behind the map's names
    // (underTrains) and takes part in the renderer's own collision (no allow-overlap), so a number the renderer finds
    // on a name, a badge or another number drops at once, before live-numbers.js has looked again (#418; Principles 4, 2).
    // The pin stays; only its number's text drops.
    { id: 'live-bus-numbers', type: 'symbol', source: 'live-vehicles', minzoom: NUMBERS_FROM,
      filter: ['all', ['==', ['get', 'mode'], 'bus'], ['!=', ['get', 'side'], 'x']], layout: {
        'text-font': ['Overpass ExtraBold'], 'text-field': ['get', 'route'],
        'text-size': NUMBER_PX,
        'text-anchor': ['match', ['get', 'side'], 'r', 'left', 'l', 'right', 't', 'bottom', 'top'],
        'text-offset': ['match', ['get', 'side'], 'r', ['literal', [0.75, 0]], 'l', ['literal', [-0.75, 0]], 't', ['literal', [0, -0.7]], ['literal', [0, 0.7]]],
        'text-allow-overlap': false, 'text-ignore-placement': false,
        'text-rotation-alignment': 'viewport',
      }, paint: { 'text-color': p.name, 'text-halo-color': p.ground, 'text-halo-width': 1.5, 'text-opacity': offOpacity } },
    { id: 'live-train-dots', type: 'symbol', source: 'live-vehicles', maxzoom: TRAINS_FROM,
      filter: ['==', ['get', 'mode'], 'rail'], layout: { ...common,
        'icon-image': ['concat', 'live-raildot-', ['get', 'route']],
        'icon-size': TRAIN_DOT_SIZE,
      }, paint: { 'icon-opacity': offOpacity } },
    { id: 'live-trains', type: 'symbol', source: 'live-vehicles', minzoom: TRAINS_FROM,
      filter: ['==', ['get', 'mode'], 'rail'], layout: { ...common,
        'icon-image': ['concat', 'live-rail-', ['get', 'route']],
        // A train is drawn at its reported place and heading, even on another train (Chris, 2026-12-11; #426): no offset.
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9.75, 0.85, 16, 1.15],
        'text-field': ['get', 'route'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9.75, 9, 16, 13],
        // Trains stacked on one spot all stay on it. Only the letter yields: the renderer drops a letter that meets a name or another
        // letter (text-optional keeps the pin), so letters never print over each other (#366) and no mark moves (#426; Principles 1, 4).
        'text-allow-overlap': false, 'text-ignore-placement': false,
      }, paint: { 'text-color': ['get', 'ink'], 'icon-opacity': offOpacity, 'text-opacity': offOpacity } },
  ];
}

// Sizes in CSS px of the mark's body diameter come from the images: the bus dot image has an
// 8 px body, the pin image an 11 px body. The dot reaches the pin's size at NUMBERS_FROM.
const DOT_SIZE = ['interpolate', ['linear'], ['zoom'], 0, 0.6, 8, 0.7, 10, 0.82, NUMBERS_FROM, 0.95];
const PIN_SIZE = ['interpolate', ['linear'], ['zoom'], NUMBERS_FROM, 0.72, 16, 1.0];
const TRAIN_DOT_SIZE = ['interpolate', ['linear'], ['zoom'], 0, 0.7, 8, 0.85, TRAINS_FROM, 1.05];
const NUMBER_PX = 11.5;
/** Alert marks (Live 2b): a warning badge on a line, an X over a closed stop/station, an elevator badge. */
export const underLabels = (layer) => layer.id === 'live-alert-routes';
/** Vehicle marks sit behind each sheet's labels (names win), like a line's alert mark: a train stops
 * at its station, and its larger ringed pin must never cover the station's or place's name. Buses go
 * with them, below the trains, so a crowd of buses never buries a train's letter. A bus's number goes with its pin, behind the names, where
 * the renderer's collision keeps it off every name, badge and other number. */
export const underTrains = (layer) => ['live-bus-dots', 'live-buses', 'live-bus-numbers', 'live-train-dots', 'live-trains'].includes(layer.id);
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
  return [
    { id: 'live-alert-routes', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: shown('route'), layout: { ...common, 'icon-image': 'live-alert', 'icon-allow-overlap': true, 'icon-offset': placed([0, 0]), 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 13, 1], 'text-optional': true, 'text-field': ['get', 'route'],
        'text-font': ['Overpass ExtraBold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 9.5, 13, 11], 'text-anchor': 'left', 'text-offset': ['case', ['has', 'toff'], ['array', 'number', 2, ['get', 'toff']], ['literal', [1.1, -0.4]]], 'text-allow-overlap': false, 'text-ignore-placement': false },
      paint: { 'text-color': '#d97706', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } },
    { id: 'live-alert-closed', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: shown('closed'), layout: { ...common, 'icon-image': 'live-alert-closed', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 0.72, 'icon-offset': placed([10, -10]) } },
    { id: 'live-alert-elevator', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: shown('elevator'), layout: { ...common, 'icon-image': 'live-alert-elevator', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 0.85, 'icon-offset': placed([10, 10]) } },
  ];
}

function badge(kind, ground) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 56;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  ctx.beginPath(); ctx.arc(14, 14, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#d97706'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = ground; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (kind === 'route') { ctx.beginPath(); ctx.moveTo(14, 7); ctx.lineTo(14, 15); ctx.stroke(); ctx.beginPath(); ctx.arc(14, 18.5, 1.6, 0, Math.PI * 2); ctx.fill(); }
  else if (kind === 'closed') { ctx.fillStyle = '#b91c1c'; ctx.fill(); ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(20, 20); ctx.moveTo(20, 8); ctx.lineTo(8, 20); ctx.stroke(); }
  else { ctx.font = '800 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('E', 14, 14.5); ctx.beginPath(); ctx.moveTo(6, 20); ctx.lineTo(22, 8); ctx.stroke(); }
  return ctx.getImageData(0, 0, 56, 56);
}

// A rounded directional mark, derived from the existing vehicle symbol. Its rim separates
// it from the line below; the route letter remains upright while the arrow turns.
// `r` is the body radius and `reach` how far the heading tip sits from the centre, both in
// CSS px; the dot images are drawn at their own size instead of shrinking the pin.
function arrow(color, rim, { r, reach, rimWidth, box = 28 }, ring = null, halo = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = box * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const c = box / 2, tip = c - r * reach;
  const spread = Math.acos(1 / reach);
  ctx.beginPath();
  ctx.moveTo(c, tip);
  ctx.arc(c, c, r, -Math.PI / 2 - spread, -Math.PI / 2 + spread, true);
  ctx.closePath();
  ctx.lineJoin = 'round';
  if (ring) { // contrast outline outside the ground rim, so a train never reads as a badge
    if (halo) { ctx.shadowColor = color; ctx.shadowBlur = halo * 2; } // soft glow in the line's colour (shadow blur is in canvas px)
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = rimWidth + 2 * ring.width;
    ctx.stroke();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = rim;
  ctx.lineWidth = rimWidth;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  return ctx.getImageData(0, 0, box * 2, box * 2);
}
export const MARKS = {
  pin: { r: 5.5, reach: 1.5, rimWidth: 3 },
  trainPin: { r: 8, reach: 1.5, rimWidth: 3 },
  trainPinPointy: { r: 8, reach: 1.8, rimWidth: 3 },
  trainDotPointy: { r: 6.5, reach: 2.6, rimWidth: 2, box: 30 },
  dot: { r: 4, reach: 2.1, rimWidth: 2, box: 20 },
  trainDot: { r: 6.5, reach: 2.1, rimWidth: 2, box: 30 },
};

export function initLive(map, { meta, directory, theme, changed = () => {}, controlled = false, onToggle = () => {} }) {
  const button = document.querySelector('#live-button');
  const label = button.querySelector('.live-text');
  const status = document.querySelector('#live-status');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const message = statusLine(status, { changed, reduced: () => reduced.matches });
  const guidance = zoomGuidance();
  const url = new URL('/live/stream', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  // Badge/train treatment (#385); 'none' until Chris picks, so nothing changes by default.
  let treatment = DEFAULT_TREATMENT;
  function styleBadges() {
    applyBadges(map, treatment);
  }
  let on = false, timer = null, rest = null, noteTimer = null, unavailable = false;
  let routes = null, tracks = null, dataRequest = null, drawnLatest = null, positions = empty();
  let pillFor = new Map(), goFaded = false, goData = empty(), alertData = empty(), drawnAlertsAt = null, routeFeatureList = [], stopPoints = new Map(), stationPoints = new Map(), platformMarks = new Map(), alertPopup = null;
  // Live 2a (#369): next-90-minute tiers from the feed's departures tables and calendar.
  let nowData = null, nowRequest = null, nowTiers = null, nowMinute = -1;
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
    if (!on || !nowData || typeof map.getStyle !== 'function' || !map.getStyle()) return;
    const now = clockIn(new Date(), nowData.index.tz);
    nowMinute = now.minutes;
    nowTiers = routeTiers(nowData.index, nowData.byPattern, now);
    const modes = routes ? new Map([...routes].map(([id, r]) => [id, r.mode])) : new Map();
    applyLiveNow(map, nowTiers, modes);
    setLivePhrases(Object.fromEntries([...nowTiers].map(([r, t]) => [r, nowPhrase(t)])));
  }
  const stopListening = onStoppedAll(() => { nowData && recomputeNow(); });
  let said = status.textContent;
  const feed = liveFeed(url.href, { changed: () => { if (on) refresh(); } });
  const draw = (data) => { positions = data; map.getSource('live-vehicles')?.setData(data); };

  let reinstalled = false;
  function install() {
    if (!routes) return;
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
    image('live-bus', arrow(p.name, p.ground, MARKS.pin));
    image('live-bus-dot', arrow(p.name, p.ground, MARKS.dot));
    for (const [id, r] of routes) if (r.mode === 'rail') {
      const name = `live-rail-${id}`;
      const ink = r.color ? railInk(theme(), r.color) : { line: p.name, ink: p.ground };
      const t = treatmentFor(treatment).train;
      const ring = t.ring ? { color: p.name, width: t.ring } : null;
      const room = t.ring ? 2 * Math.ceil(t.ring + (t.halo ?? 0)) + (t.pointy ? 22 : 8) : 0;
      const pin = { ...(t.pointy ? MARKS.trainPinPointy : MARKS.trainPin), ...(ring ? { box: 28 + room } : {}) };
      const dot = { ...(t.pointy ? MARKS.trainDotPointy : MARKS.trainDot), ...(ring ? { box: MARKS.trainDot.box + room } : {}) };
      image(name, arrow(ink.line, p.ground, pin, ring, t.halo));
      image(`live-raildot-${id}`, arrow(ink.line, p.ground, dot, ring, t.halo));
    }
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
    const labelBase = typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []) : [];
    for (const layer of vehicleLayers(theme())) {
      if (!underTrains(layer)) { if (!map.getLayer(layer.id)) map.addLayer(layer); continue; }
      for (const { before, layer: copy } of belowLabels(labelBase, layer)) putCopy(copy, before);
    }
    if (on) styleBadges();
    if (goFaded) fadeMarks();
    if (goQuiet) quietMap();
    image('live-alert', badge('route', p.ground)); image('live-alert-closed', badge('closed', p.ground)); image('live-alert-elevator', badge('elevator', p.ground));
    if (!map.getSource('live-alerts')) map.addSource('live-alerts', { type: 'geojson', data: alertData });
    // Same placement rule as the style the page builds (belowLabels, shared with main.js's mapStyle).
    const base = typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []) : [];
    for (const layer of alertLayers()) {
      if (!underLabels(layer)) { if (!map.getLayer(layer.id)) map.addLayer(layer); continue; }
      for (const { before, layer: copy } of belowLabels(base, layer)) putCopy(copy, before);
    }
    pillFor = new Map(); // a new style has none of the markers' images: each is made again when next drawn (pillOf)
    if (!map.getSource(GO_SOURCE)) map.addSource(GO_SOURCE, { type: 'geojson', data: goData });
    for (const layer of goLayers(theme())) for (const { before, layer: copy } of belowLabels(base, layer)) putCopy(copy, before);
    // Drop stale per-drawing copies this install did not derive (e.g. a narrow `…-0` copy from
    // before the sheets were in): they stay in the stack and steal text placement from the wide
    // copies (#424 gate Q4 rerun, Mac job 302: failures always retained `-0` copies, passes none).
    // Only live.js adds `live-*` layers, so nothing else can be removed here.
    const keepLayers = new Set([...vehicleLayers(theme()), ...alertLayers(), ...goLayers(theme())].map((l) => l.id));
    for (const l of (typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []) : [])) {
      if (l.id.startsWith('live-') && !keepLayers.has(l.id) && !keepCopies.has(l.id)) map.removeLayer(l.id);
    }
    // A new style has other names: marks are placed afresh once it has settled.
    for (const f of alertData.features) { delete f.properties.off; delete f.properties.toff; delete f.properties.hide; }
    scheduleNumbers();
    // Rail lettering uses the theme's contrast-adjusted ink on its own route color.
    drawnLatest = null;
    if (on) { recomputeNow(); refresh(); }
  }

  function redrawAlerts(latest) {
    const at = latest?.alerts?.at ?? null;
    if (!routes || at === drawnAlertsAt) return;
    drawnAlertsAt = at;
    const stationsDrawn = new Map([...stationPoints].map(([id, st]) => [id, platformMarks.has(id) ? { ...st, at: platformMarks.get(id) } : st]));
    alertData = alertFeatures(latest?.alerts, { routes, routeFeatures: routeFeatureList, stops: stopPoints, stations: stationsDrawn, aliases: meta.live?.routes ?? {} });
    map.getSource('live-alerts')?.setData(alertData);
    scheduleNumbers();
    setStoppedAll(stoppedRoutes(alertData));
  }

  function redraw(latest) {
    redrawAlerts(latest);
    if (!routes || !tracks || drawnLatest === latest) return;
    drawnLatest = latest;
    const next = vehicleFeatures(latest, routes, meta.live?.routes ?? {}, tracks);
    for (const f of next) {
      const r = routes.get(f.properties.route);
      f.properties.ink = r.color ? railInk(theme(), r.color).ink : PALETTES[theme()].ground;
    }
    // Vehicles jump to each new position (2026-12-09 decision); no gliding.
    const before = new Map(positions.features.map((f) => [f.properties.id, f.properties.side]));
    for (const f of next) if (before.get(f.properties.id)) f.properties.side = before.get(f.properties.id);
    draw({ type: 'FeatureCollection', features: next });
    scheduleNumbers();
  }

  // Numbers find their clear side once the map has placed its own labels (idle), then again
  // after each move; until then they keep the side they had.
  let numbersQueued = false;
  function scheduleNumbers() {
    if (numbersQueued || !on || (map.getZoom() < NUMBERS_FROM && map.getZoom() < TRAINS_FROM)) return;
    numbersQueued = true;
    map.once('idle', () => {
      numbersQueued = false;
      if (!on) return;
      settleMarks(map, {
        positions, alertData, trainsFrom: TRAINS_FROM, numbersFrom: NUMBERS_FROM, numbers: placeNumbers,
        setVehicles: () => map.getSource('live-vehicles')?.setData(positions),
        setAlerts: () => map.getSource('live-alerts')?.setData(alertData),
      });
    });
  }

  // QA hooks (qa/fade-review/capture.mjs reads them from what initLive returns): pick a treatment,
  // and draw a recorded snapshot through the same path as a feed update.
  const qa = {
    setTreatment: (name) => { treatment = name; if (routes && map.getSource('live-vehicles')) install(); return on; },
    drawSnapshot: (data) => { if (!on) return false; draw(data); numbersQueued = false; scheduleNumbers(); return true; },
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
    redraw(state.latest);
    if (on && nowData && nowMinute !== clockIn(new Date(), nowData.index.tz).minutes) recomputeNow();
  }

  async function load() {
    unavailable = false;
    dataRequest ??= Promise.all([
      directory().then((d) => { if (!d.routes?.length) throw new Error('No route directory'); stationPoints = new Map((d.stations ?? []).map((st) => [String(st.id), { at: st.at, name: st.name }])); return new Map(d.routes.map((r) => [r.route, r])); }),
      fetch(new URL('../data/routes.geojson', import.meta.url)).then((r) => { if (!r.ok) throw new Error('No tracks'); return r.json(); }).then((g) => { routeFeatureList = g.features ?? []; return trackIndex(g); }),
      fetch(new URL('../data/stops.geojson', import.meta.url)).then((r) => r.ok ? r.json() : null).then((g) => { stopPoints = new Map((g?.features ?? []).map((f) => [String(f.properties.id), f.geometry.coordinates])); }).catch(() => {}),
      // (Live 2b) Rail alert marks belong on the drawn station mark (platforms file), not the directory point.
      fetch(new URL('../data/platforms.geojson', import.meta.url)).then((r) => r.ok ? r.json() : null).then((g) => {
        for (const f of g?.features ?? []) if (f.properties?.kind === 'mark' && f.properties.id != null && !platformMarks.has(String(f.properties.id))) platformMarks.set(String(f.properties.id), f.geometry.coordinates);
      }).catch(() => {}),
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
      load();
      loadNow().then(() => recomputeNow()).catch(() => {});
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
      nowTiers = null; nowMinute = -1;
      setLivePhrases(null);
      draw(empty());
      goData = empty(); map.getSource(GO_SOURCE)?.setData(goData); goFaded = false; pilled = []; fadeMarks();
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
  map.on('zoomend', () => { if (on) { guidance.moved(Date.now()); rest = setTimeout(refresh, REST_MS); } });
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
    const el = document.createElement('div'); el.className = 'live-alert-popup';
    const title = document.createElement('b'); title.textContent = p.header || p.name || 'Service alert';
    const body = document.createElement('p'); body.textContent = p.description || p.header || '';
    el.append(title, body);
    // RTD's text arrives through the relay: only an https link is offered.
    const link = safeHttps(p.url);
    if (link) { const a = document.createElement('a'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'RTD alert'; el.append(a); }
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
  // Go (#400) reads what Live already holds: the vehicles it drew (with their trips and real bearings),
  // the alerts it drew and the snapshot's feed time. Nothing here is asked of the relay again.
  const FADED = ['*', 0.4, offOpacity];
  // A route's marker: its fill (rail's own colour, a bus's tier in the data's order) and the image of that fill, made
  // when first needed and again after a new style, so a marker never waits on the moment Live's layers were installed.
  function pillOf(route) {
    const known = pillFor.get(route);
    if (known && map.hasImage(known.name)) return known;
    const r = routes?.get(route);
    const tiers = routes ? tierOrder([...routes.values()]) : [], slot = r ? tiers.indexOf(r.tier) : -1;
    const fill = r?.mode === 'rail' && r.color ? railInk(theme(), r.color).line : PILL_SLOTS[slot < 0 ? PILL_SLOTS.length - 1 : Math.min(slot, PILL_SLOTS.length - 2)];
    const name = `live-go-pill-${fill.slice(1)}`;
    try {
      if (!map.hasImage(name)) map.addImage(name, pillImage(fill, theme()), PILL_STRETCH);
      if (!map.hasImage('live-go-tip-white')) map.addImage('live-go-tip-white', tipImage(), { pixelRatio: 2 });
    } catch { return null; } // a style still loading: the next refresh draws it
    const made = { name, fill };
    pillFor.set(route, made);
    return made;
  }
  // Go's quiet map: while the rider is catching a bus the network's lines, stop rings and alert badges step back so
  // the vehicles heading their way are what the eye lands on. Paint only. Go sets it again on every refresh, because
  // the map swaps drawings as it zooms and a new style has its own layers; leaving Go puts each value back.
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
  function quietMap() {
    for (const id of map.getLayersOrder?.() ?? []) {
      const l = map.getLayer(id);
      if (!l) continue;
      const drawn = typeof l.source === 'string' && /^(sheet-|routes-)/.test(l.source);
      const props = drawn && l.type === 'line' ? ['line-opacity'] : drawn && l.type === 'circle' ? ['circle-opacity', 'circle-stroke-opacity']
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
  function fadeMarks() {
    if (typeof map.getStyle !== 'function') return;
    for (const l of map.getStyle()?.layers ?? []) {
      const base = ['live-bus-dots', 'live-buses', 'live-train-dots', 'live-trains', 'live-bus-numbers'].find((id) => l.id.startsWith(id));
      if (!base) continue;
      for (const prop of ['icon-opacity', 'text-opacity']) if (l.paint?.[prop] !== undefined) map.setPaintProperty(l.id, prop, goFaded ? FADED : offOpacity);
      // A vehicle drawn as a Go pill has no second, small mark or number under it (they showed through the pill).
      if (!markFilters.has(l.id)) markFilters.set(l.id, l.filter ?? null);
      const own = markFilters.get(l.id);
      // Every vehicle in view stays drawn: the ones with a Go marker (main or secondary) lose Live's small mark under it,
      // and any vehicle there was no room to mark is still Live's own small mark.
      const rest = goFaded && pilled.length ? ['!', ['in', ['get', 'id'], ['literal', pilled]]] : null;
      map.setFilter(l.id, rest ? (own ? ['all', own, rest] : rest) : own);
    }
  }
  const markFilters = new Map();
  let pilled = [];
  const go = {
    vehicles() {
      const ids = new Set(positions.features.map((f) => f.properties.id));
      const modes = new Map(positions.features.map((f) => [f.properties.id, f.properties]));
      return (feed.state().latest?.vehicles?.list ?? []).map(vehicle).filter((v) => ids.has(v.id)).map((v) => ({
        id: v.id, route: modes.get(v.id).route, mode: modes.get(v.id).mode, at: [v.lon, v.lat], bearing: Number.isFinite(v.bearing) ? v.bearing : null, trip: v.trip || null,
      }));
    },
    alerts: () => alertData.features,
    feedAt: () => feed.state().latest?.vehicles?.at ?? null,
    // `data` is go.js's bubbleData; each point takes its pill from its route (rail's own colour, a bus's tier).
    draw(data) {
      goData = { type: 'FeatureCollection', features: data.features.map((f) => ({ ...f, properties: { ...f.properties, pill: pillOf(f.properties.route)?.name } })).filter((f) => f.properties.pill) };
      map.getSource(GO_SOURCE)?.setData(goData);
      const ids = goData.features.map((f) => f.properties.id).sort();
      if (ids.join() !== pilled.join()) { pilled = ids; fadeMarks(); }
    },
    clear() { goData = empty(); map.getSource(GO_SOURCE)?.setData(goData); pilled = []; this.quiet(false); this.fade(false); },
    // The fill of a route's marker, for the same badge in Go's list.
    fill: (route) => pillOf(route)?.fill ?? null,
    // Step the network back (see quietMap); safe to call on every refresh.
    quiet(on) { const was = goQuiet; goQuiet = !!on; quietMap(); if (was !== goQuiet) fadeMarks(); },
    // The vehicles not heading toward the rider stay as Live's small marks, faded.
    fade(on) { goFaded = on; fadeMarks(); },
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
    // The style was replaced: what live-now captured belonged to the old one (clear it first).
    styleChanged: () => { forgetLiveNow(); install(); },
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
        under: [...alertLayers().filter(underLabels), ...vehicleLayers(t).filter(underTrains), ...goLayers(t)].flatMap((l) => belowLabels(base, l)),
        over: [...alertLayers().filter((l) => !underLabels(l)), ...vehicleLayers(t).filter((l) => !underTrains(l))] };
    },
  };
}
