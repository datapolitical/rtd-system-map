// Live 1: positions over the continuous map. Frequency still describes the usual schedule.
import { liveFeed } from './live-feed.js';
import { liveStatus, vehicleFeatures, zoomGuidance, TRAINS_FROM, NUMBERS_FROM, OFF_TRACK_OPACITY, REST_MS, NOTE_MS } from './live-state.js';
import { trackIndex } from './track.js';
import { PALETTES, railInk } from './sheets/style.js';
import { statusLine } from './live-status.js';
import { applyLiveNow, clearLiveNow, patternTimes, routeTiers, nowPhrase, onStoppedAll } from './live-now.js';
import { clockIn } from './panel/departures.js';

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
    // Every vehicle at every zoom (2026-12-09): the same heading mark grows from a small
    // dot into today's bus pin with no jump at NUMBERS_FROM, where its number appears.
    { id: 'live-buses', type: 'symbol', source: 'live-vehicles',
      filter: ['==', ['get', 'mode'], 'bus'], layout: { ...common,
        'icon-image': 'live-bus', 'icon-size': ['interpolate', ['linear'], ['zoom'], 0, 0.14, 6, 0.2, 9, 0.3, 11, 0.5, 12, 0.8, 16, 1.05],
      }, paint: { 'icon-opacity': offOpacity } },
    // A layer gate uses the actual camera, so numbers really begin at NUMBERS_FROM,
    // rather than waiting for integer symbol layout zoom. Numbers may overlap (crowding
    // downtown is accepted); a hidden number on a visible bus would be worse.
    { id: 'live-bus-numbers', type: 'symbol', source: 'live-vehicles', minzoom: NUMBERS_FROM,
      filter: ['==', ['get', 'mode'], 'bus'], layout: {
        'text-font': ['Overpass ExtraBold'], 'text-field': ['get', 'route'],
        'text-size': 11.5, 'text-anchor': 'top', 'text-offset': [0, 1],
        'text-allow-overlap': true, 'text-ignore-placement': true,
      }, paint: { 'text-color': p.name, 'text-halo-color': p.ground, 'text-halo-width': 1.5 } },
    { id: 'live-train-dots', type: 'symbol', source: 'live-vehicles', maxzoom: TRAINS_FROM,
      filter: ['==', ['get', 'mode'], 'rail'], layout: { ...common,
        'icon-image': ['concat', 'live-rail-', ['get', 'route']],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 0, 0.2, 6, 0.32, TRAINS_FROM, 0.85],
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

// A rounded directional mark, derived from the existing vehicle symbol. Its rim separates
// it from the line below; the route letter remains upright while the arrow turns.
function arrow(color, rim, train) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 56;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const r = train ? 8 : 5.5, c = 14, tip = c - r * 1.5;
  const spread = Math.acos(r / (c - tip));
  ctx.beginPath();
  ctx.moveTo(c, tip);
  ctx.arc(c, c, r, -Math.PI / 2 - spread, -Math.PI / 2 + spread, true);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = rim;
  ctx.lineWidth = train ? 3 : 4;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  return ctx.getImageData(0, 0, 56, 56);
}

export function initLive(map, { meta, directory, theme, changed = () => {} }) {
  const button = document.querySelector('#live-button');
  const label = button.querySelector('.live-text');
  const status = document.querySelector('#live-status');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const message = statusLine(status, { changed, reduced: () => reduced.matches });
  const guidance = zoomGuidance();
  const url = new URL('/live/stream', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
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
    const image = (name, pixels) => map.hasImage(name) ? map.updateImage(name, pixels) : map.addImage(name, pixels, { pixelRatio: 2 });
    image('live-bus', arrow(p.name, p.ground, false));
    for (const [id, r] of routes) if (r.mode === 'rail') {
      const name = `live-rail-${id}`;
      const ink = r.color ? railInk(theme(), r.color) : { line: p.name, ink: p.ground };
      image(name, arrow(ink.line, p.ground, true));
    }
    if (!map.getSource('live-vehicles')) map.addSource('live-vehicles', { type: 'geojson', data: positions });
    for (const layer of vehicleLayers(theme())) if (!map.getLayer(layer.id)) map.addLayer(layer);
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
    }
    // Vehicles jump to each new position (2026-12-09 decision); no gliding.
    void reduced;
    return draw({ type: 'FeatureCollection', features: next });
  }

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
