// Live 1: positions over the continuous map. Frequency still describes the usual schedule.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { liveFeed } from './live-feed.js';
import { liveStatus, vehicleFeatures, zoomGuidance, TRAINS_FROM, BUSES_FROM, NUMBERS_FROM, OFF_TRACK_OPACITY, REST_MS, NOTE_MS } from './live-state.js';
import { trackIndex } from './track.js';
import { PALETTES, railInk } from './sheets/style.js';
import { statusLine } from './live-status.js';
import { alertFeatures, belowLabels, safeHttps, stoppedRoutes } from './live-alerts.js';
import { applyLiveNow, clearLiveNow, forgetLiveNow, patternTimes, routeTiers, nowPhrase, onStoppedAll, setStoppedAll } from './live-now.js';
import { setLivePhrases } from './live-phrases.js';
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
    { id: 'live-buses', type: 'symbol', source: 'live-vehicles', minzoom: BUSES_FROM,
      filter: ['==', ['get', 'mode'], 'bus'], layout: { ...common,
        'icon-image': 'live-bus', 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.8, 16, 1.05],
      } },
    // Symbol layout expressions use integer zooms. A layer gate uses the actual camera,
    // so numbers really begin at 14.5, rather than waiting for layout zoom 15.
    { id: 'live-bus-numbers', type: 'symbol', source: 'live-vehicles', minzoom: NUMBERS_FROM,
      filter: ['==', ['get', 'mode'], 'bus'], layout: {
        'text-font': ['Overpass ExtraBold'], 'text-field': ['get', 'route'],
        'text-size': 11.5, 'text-anchor': 'top', 'text-offset': [0, 1],
      }, paint: { 'text-color': p.name, 'text-halo-color': p.ground, 'text-halo-width': 1.5 } },
    { id: 'live-trains', type: 'symbol', source: 'live-vehicles', minzoom: TRAINS_FROM,
      filter: ['==', ['get', 'mode'], 'rail'], layout: { ...common,
        'icon-image': ['concat', 'live-rail-', ['get', 'route']],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9.75, 0.85, 16, 1.3],
        'text-field': ['get', 'route'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9.75, 9, 16, 13],
        'text-allow-overlap': true, 'text-ignore-placement': true,
      }, paint: { 'text-color': ['get', 'ink'], 'icon-opacity': offOpacity, 'text-opacity': offOpacity } },
  ];
}

/** Alert marks (Live 2b): a warning badge on a line, an X over a closed stop/station, an elevator badge. */
export const underLabels = (layer) => layer.id === 'live-alert-routes';
export function alertLayers() {
  // Placement (Mac jobs 116/118/124/128): a line's mark (the first layer, `underLabels`) sits
  // above street names and below place/station labels, so names paint over it and are never
  // covered. Its icon always draws (all-yield hid every one at z10); only its tag text is
  // collision-aware (text-optional) and yields to names. It is smaller while the whole metro
  // is on screen. Closed-stop and elevator marks sit above everything but vehicles: they sit
  // beside their station (closed up-right, elevator down-right, so both on one stop stay
  // readable); on it, under the pill and rail line, they were invisible though the renderer
  // counted them (Mac job 128).
  const common = { 'icon-allow-overlap': false, 'icon-ignore-placement': false, 'icon-size': 1 };
  return [
    { id: 'live-alert-routes', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: ['==', ['get', 'kind'], 'route'], layout: { ...common, 'icon-image': 'live-alert', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 13, 1], 'text-optional': true, 'text-field': ['get', 'route'],
        'text-font': ['Overpass ExtraBold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 9.5, 13, 11], 'text-anchor': 'left', 'text-offset': [1.1, -0.4], 'text-allow-overlap': false, 'text-ignore-placement': false },
      paint: { 'text-color': '#d97706', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } },
    { id: 'live-alert-closed', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: ['==', ['get', 'kind'], 'closed'], layout: { ...common, 'icon-image': 'live-alert-closed', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 0.72, 'icon-offset': [10, -10] } },
    { id: 'live-alert-elevator', type: 'symbol', source: 'live-alerts', minzoom: TRAINS_FROM,
      filter: ['==', ['get', 'kind'], 'elevator'], layout: { ...common, 'icon-image': 'live-alert-elevator', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 0.85, 'icon-offset': [10, 10] } },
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
  let alertData = empty(), drawnAlertsAt = null, routeFeatureList = [], stopPoints = new Map(), stationPoints = new Map(), platformMarks = new Map(), alertPopup = null;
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
    image('live-alert', badge('route', p.ground)); image('live-alert-closed', badge('closed', p.ground)); image('live-alert-elevator', badge('elevator', p.ground));
    if (!map.getSource('live-alerts')) map.addSource('live-alerts', { type: 'geojson', data: alertData });
    // Same placement rule as the style the page builds (belowLabels, shared with main.js's mapStyle).
    const base = typeof map.getStyle === 'function' ? (map.getStyle()?.layers ?? []) : [];
    for (const layer of alertLayers()) {
      if (!underLabels(layer)) { if (!map.getLayer(layer.id)) map.addLayer(layer); continue; }
      for (const { before, layer: copy } of belowLabels(base, layer)) if (!map.getLayer(copy.id)) map.addLayer(copy, before && map.getLayer(before) ? before : undefined);
    }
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
    const from = new Map(positions.features.map((f) => [f.properties.id, f.geometry.coordinates]));
    cancelAnimationFrame(frame);
    if (reduced.matches || !from.size || !next.length) return draw({ type: 'FeatureCollection', features: next });
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 700), k = 1 - (1 - t) ** 2;
      draw({ type: 'FeatureCollection', features: next.map((f) => {
        const was = from.get(f.properties.id), to = f.geometry.coordinates;
        return !was ? f : { ...f, geometry: { type: 'Point', coordinates: to.map((v, i) => was[i] + (v - was[i]) * k) } };
      }) });
      if (t < 1 && on) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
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
      drawnLatest = null; drawnAlertsAt = null; alertData = empty(); map.getSource('live-alerts')?.setData(empty()); alertPopup?.remove(); alertPopup = null;
      setStoppedAll([]);
      clearLiveNow(map);
      nowTiers = null; nowMinute = -1;
      setLivePhrases(null);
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
  map.on('remove', () => { stopListening(); feed.stop(); message.dispose(); clearInterval(timer); clearTimeout(rest); clearTimeout(noteTimer); cancelAnimationFrame(frame); });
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
  return {
    alertTap,
    // The style was replaced: what live-now captured belonged to the old one (clear it first).
    styleChanged: () => { forgetLiveNow(); install(); },
    // Keep the source and its layers in a theme diff so the renderer can retain its tiles.
    // A line's alert mark goes behind each sheet's labels (names win; Mac job 116) and in front of
    // that sheet's lines (belowLabels); closed/elevator marks and vehicles go on top.
    styleParts: (t, base = []) => {
      if (!routes) return null;
      return { sources: { 'live-vehicles': { type: 'geojson', data: positions }, 'live-alerts': { type: 'geojson', data: alertData } },
        under: alertLayers().filter(underLabels).flatMap((l) => belowLabels(base, l)), over: [...alertLayers().filter((l) => !underLabels(l)), ...vehicleLayers(t)] };
    },
  };
}
