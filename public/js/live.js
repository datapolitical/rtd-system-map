// Live 1: positions over the continuous map. Frequency still describes the usual schedule.
import { liveFeed } from './live-feed.js';
import { liveStatus, vehicleFeatures, zoomGuidance, TRAINS_FROM, NUMBERS_FROM, OFF_TRACK_OPACITY, REST_MS, NOTE_MS } from './live-state.js';
import { placeNumbers } from './live-numbers.js';
import { trackIndex } from './track.js';
import { PALETTES, railInk } from './sheets/style.js';
import { statusLine } from './live-status.js';
import { applyLiveNow, clearLiveNow, patternTimes, routeTiers, nowPhrase, onStoppedAll } from './live-now.js';
import { clockIn } from './panel/departures.js';
import { applyBadges, clearBadges, treatmentFor, DEFAULT_TREATMENT } from './live-badges.js';

const empty = () => ({ type: 'FeatureCollection', features: [] });
const offOpacity = ['case', ['boolean', ['get', 'off'], false], OFF_TRACK_OPACITY, 1];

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
    // labels (`side`); pins may overlap each other, numbers never sit on a name.
    { id: 'live-bus-numbers', type: 'symbol', source: 'live-vehicles', minzoom: NUMBERS_FROM,
      filter: ['all', ['==', ['get', 'mode'], 'bus'], ['!=', ['get', 'side'], 'x']], layout: {
        'text-font': ['Overpass ExtraBold'], 'text-field': ['get', 'route'],
        'text-size': NUMBER_PX,
        'text-anchor': ['match', ['get', 'side'], 'r', 'left', 'l', 'right', 't', 'bottom', 'top'],
        'text-offset': ['match', ['get', 'side'], 'r', ['literal', [0.75, 0]], 'l', ['literal', [-0.75, 0]], 't', ['literal', [0, -0.7]], ['literal', [0, 0.7]]],
        'text-allow-overlap': true, 'text-ignore-placement': true,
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
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9.75, 0.85, 16, 1.3],
        'text-field': ['get', 'route'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9.75, 9, 16, 13],
        'text-allow-overlap': true, 'text-ignore-placement': true,
      }, paint: { 'text-color': ['get', 'ink'], 'icon-opacity': offOpacity, 'text-opacity': offOpacity } },
  ];
}

// Sizes in CSS px of the mark's body diameter come from the images: the bus dot image has an
// 8 px body, the pin image an 11 px body. The dot reaches the pin's size at NUMBERS_FROM.
const DOT_SIZE = ['interpolate', ['linear'], ['zoom'], 0, 0.6, 8, 0.7, 10, 0.82, NUMBERS_FROM, 0.95];
const PIN_SIZE = ['interpolate', ['linear'], ['zoom'], NUMBERS_FROM, 0.72, 16, 1.0];
const TRAIN_DOT_SIZE = ['interpolate', ['linear'], ['zoom'], 0, 0.7, 8, 0.85, TRAINS_FROM, 1.05];
const NUMBER_PX = 11.5;

// A rounded directional mark, derived from the existing vehicle symbol. Its rim separates
// it from the line below; the route letter remains upright while the arrow turns.
// `r` is the body radius and `reach` how far the heading tip sits from the centre, both in
// CSS px; the dot images are drawn at their own size instead of shrinking the pin.
function arrow(color, rim, { r, reach, rimWidth, box = 28 }, ring = null) {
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
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = rimWidth + 2 * ring.width;
    ctx.stroke();
  }
  ctx.strokeStyle = rim;
  ctx.lineWidth = rimWidth;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  return ctx.getImageData(0, 0, box * 2, box * 2);
}
// Variant train marks for #385. All are drawn pointing up and turned by the layer's bearing;
// the route letter stays upright in the symbol layer. `big` is the pin size, otherwise the dot size.
function variantMark(variant, line, ground, nameColor, big) {
  const r = big ? 8 : 6.5, box = big ? (variant === 'trail' ? 64 : 52) : (variant === 'trail' ? 48 : 40);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = box * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const c = box / 2;
  ctx.lineJoin = 'round';
  const rgba = (a) => { ctx.globalAlpha = a; };
  const capsule = (w, l, nose) => {
    ctx.beginPath();
    ctx.moveTo(c - w, c - l + 1);
    ctx.lineTo(c, c - l - nose);
    ctx.lineTo(c + w, c - l + 1);
    ctx.lineTo(c + w, c + l - w);
    ctx.arc(c, c + l - w, w, 0, Math.PI);
    ctx.closePath();
  };
  const pin = (rad) => {
    const reach = 1.5, tip = c - rad * reach, spread = Math.acos(1 / reach);
    ctx.beginPath();
    ctx.moveTo(c, tip);
    ctx.arc(c, c, rad, -Math.PI / 2 - spread, -Math.PI / 2 + spread, true);
    ctx.closePath();
  };
  if (variant === 'capsule' || variant === 'capsuleinvert') {
    const w = r * 0.95, l = r * 1.45, nose = r * 0.8;
    capsule(w + 2.5, l + 2.5, nose + 1); // outer contrast ring
    ctx.fillStyle = nameColor; ctx.fill();
    capsule(w + 0.5, l + 0.5, nose + 0.2);
    ctx.fillStyle = ground; ctx.fill();
    capsule(w - 1.2, l - 1.2, nose - 0.5);
    if (variant === 'capsule') { ctx.fillStyle = line; ctx.fill(); }
    else { ctx.fillStyle = ground; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = line; ctx.stroke(); }
    return ctx.getImageData(0, 0, box * 2, box * 2);
  }
  if (variant === 'halo') {
    rgba(0.28); ctx.fillStyle = line; ctx.beginPath(); ctx.arc(c, c, r + 8, 0, Math.PI * 2); ctx.fill();
    rgba(0.5); ctx.beginPath(); ctx.arc(c, c, r + 4.5, 0, Math.PI * 2); ctx.fill(); rgba(1);
  }
  if (variant === 'trail') {
    [[r + 7, 3.4, 0.75], [r + 13, 2.7, 0.5], [r + 18.5, 2, 0.28]].forEach(([d, rad, a]) => {
      rgba(1); ctx.fillStyle = ground; ctx.beginPath(); ctx.arc(c, c + d, rad + 1.2, 0, Math.PI * 2); ctx.fill();
      rgba(a); ctx.fillStyle = line; ctx.beginPath(); ctx.arc(c, c + d, rad, 0, Math.PI * 2); ctx.fill();
    }); rgba(1);
  }
  pin(r);
  if (variant === 'invert') {
    ctx.strokeStyle = nameColor; ctx.lineWidth = 3 + 2 * 1.5; ctx.stroke();
    ctx.fillStyle = ground; ctx.fill();
    ctx.strokeStyle = line; ctx.lineWidth = 3.2; ctx.stroke();
    return ctx.getImageData(0, 0, box * 2, box * 2);
  }
  if (variant !== 'halo') { ctx.strokeStyle = nameColor; ctx.lineWidth = 3 + 2 * (variant === 'trail' ? 2 : 1.5); ctx.stroke(); }
  ctx.strokeStyle = ground; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = line; ctx.fill();
  return ctx.getImageData(0, 0, box * 2, box * 2);
}
export const MARKS = {
  pin: { r: 5.5, reach: 1.5, rimWidth: 3 },
  trainPin: { r: 8, reach: 1.5, rimWidth: 3 },
  trainPinArrow: { r: 7, reach: 2.3, rimWidth: 3 },
  dot: { r: 4, reach: 2.1, rimWidth: 2, box: 20 },
  trainDot: { r: 6.5, reach: 2.1, rimWidth: 2, box: 30 },
};

export function initLive(map, { meta, directory, theme, changed = () => {} }) {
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
  let on = false, timer = null, rest = null, noteTimer = null, frame = null, unavailable = false;
  let routes = null, tracks = null, dataRequest = null, drawnLatest = null, positions = empty();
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
    globalThis.__rtdLiveNow = { phrases: Object.fromEntries([...nowTiers].map(([r, t]) => [r, nowPhrase(t)])) };
  }
  onStoppedAll(() => { nowData && recomputeNow(); });
  let said = status.textContent;
  const feed = liveFeed(url.href, { changed: () => { if (on) refresh(); } });
  const draw = (data) => { positions = data; map.getSource('live-vehicles')?.setData(data); };

  function install() {
    if (!routes) return;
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
      const room = ring ? { box: 28 + 2 * Math.ceil(t.ring) + 8 } : {};
      if (t.variant) {
        image(name, variantMark(t.variant, ink.line, p.ground, p.name, true));
        image(`live-raildot-${id}`, variantMark(t.variant === 'capsuleinvert' ? 'capsule' : t.variant === 'invert' ? 'halo' : t.variant, ink.line, p.ground, p.name, false));
        continue;
      }
      image(name, arrow(ink.line, p.ground, { ...(t.shape === 'arrow' ? MARKS.trainPinArrow : MARKS.trainPin), ...room }, ring));
      image(`live-raildot-${id}`, arrow(ink.line, p.ground, { ...MARKS.trainDot, ...(ring ? { box: MARKS.trainDot.box + 2 * Math.ceil(t.ring) + 4 } : {}) }, ring));
    }
    if (!map.getSource('live-vehicles')) map.addSource('live-vehicles', { type: 'geojson', data: positions });
    for (const layer of vehicleLayers(theme())) if (!map.getLayer(layer.id)) map.addLayer(layer);
    if (map.getLayer('live-trains')) map.setPaintProperty('live-trains', 'text-color', treatmentFor(treatment).train.letter === 'line' ? ['get', 'line'] : ['get', 'ink']);
    if (on) styleBadges();
    // Rail lettering uses the theme's contrast-adjusted ink on its own route color.
    drawnLatest = null;
    if (on) { recomputeNow(); refresh(); }
  }

  function redraw(latest) {
    if (!routes || !tracks || drawnLatest === latest) return;
    drawnLatest = latest;
    const next = vehicleFeatures(latest, routes, meta.live?.routes ?? {}, tracks);
    for (const f of next) {
      const r = routes.get(f.properties.route);
      f.properties.ink = r.color ? railInk(theme(), r.color).ink : PALETTES[theme()].ground;
      f.properties.line = r.color ? railInk(theme(), r.color).line : PALETTES[theme()].name;
    }
    // Vehicles jump to each new position (2026-12-09 decision); no gliding.
    void reduced;
    const before = new Map(positions.features.map((f) => [f.properties.id, f.properties.side]));
    for (const f of next) if (before.get(f.properties.id)) f.properties.side = before.get(f.properties.id);
    draw({ type: 'FeatureCollection', features: next });
    scheduleNumbers();
  }

  // Numbers find their clear side once the map has placed its own labels (idle), then again
  // after each move; until then they keep the side they had.
  let numbersQueued = false;
  function scheduleNumbers() {
    if (numbersQueued || !on || map.getZoom() < NUMBERS_FROM) return;
    numbersQueued = true;
    map.once('idle', () => {
      numbersQueued = false;
      if (!on || map.getZoom() < NUMBERS_FROM || !positions.features.length) return;
      const radius = 5.5 + 2 * Math.min(1, (map.getZoom() - NUMBERS_FROM) / 4);
      if (placeNumbers(map, positions.features, radius)) map.getSource('live-vehicles')?.setData(positions);
    });
  }

  globalThis.__rtdSetTreatment = (name) => { treatment = name; if (routes && map.getSource('live-vehicles')) install(); return on; };
  // QA hook (like __rtdSetLineFade): draw a recorded snapshot through the same path as a feed update.
  globalThis.__rtdLiveSet = (data) => { if (!on) return false; draw(data); numbersQueued = false; scheduleNumbers(); return true; };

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
      directory().then((d) => { if (!d.routes?.length) throw new Error('No route directory'); return new Map(d.routes.map((r) => [r.route, r])); }),
      fetch(new URL('../data/routes.geojson', import.meta.url)).then((r) => { if (!r.ok) throw new Error('No tracks'); return r.json(); }).then(trackIndex),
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
    button.setAttribute('aria-pressed', String(on));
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
      cancelAnimationFrame(frame);
      drawnLatest = null;
      clearLiveNow(map);
      clearBadges(map);
      nowTiers = null; nowMinute = -1;
      delete globalThis.__rtdLiveNow;
      draw(empty());
      button.classList.remove('pulsing', 'stale');
      label.textContent = 'Live';
      said = '';
      message.set('', { immediate: true });
    }
  }
  button.addEventListener('click', toggle);
  map.on('zoom', () => { if (on) { guidance.moved(Date.now()); clearTimeout(rest); } });
  map.on('moveend', scheduleNumbers);
  map.on('zoomend', () => { if (on) { guidance.moved(Date.now()); rest = setTimeout(refresh, REST_MS); } });
  map.on('style.load', install);
  map.on('load', install);
  document.addEventListener('visibilitychange', () => { feed.pause(document.hidden); if (!document.hidden) { feed.check(); refresh(); } });
  map.on('remove', () => { feed.stop(); message.dispose(); clearInterval(timer); clearTimeout(rest); clearTimeout(noteTimer); cancelAnimationFrame(frame); });
  button.disabled = false;
  return {
    styleChanged: install,
    // Keep the source and its layers in a theme diff so the renderer can retain its tiles.
    styleParts: (t) => routes ? { sources: { 'live-vehicles': { type: 'geojson', data: positions } }, layers: vehicleLayers(t) } : null,
  };
}
