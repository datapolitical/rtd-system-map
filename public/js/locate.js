// Opt-in "show my location" (#386). The position lives only in this page's
// memory and map layers and the rider's on/off choice — never coordinates, never logged,
// never sent anywhere. One watchPosition per activation, started only on a
// tap or (on load) when the choice is on and permission reads 'granted'.
const BLUE = '#1a73e8';
const offset = (lon, lat, metres, bearingRad) => {
  const d = metres / 6371008.8, p = lat * Math.PI / 180;
  const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(bearingRad));
  const l2 = lon * Math.PI / 180 + Math.atan2(Math.sin(bearingRad) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2));
  return [l2 * 180 / Math.PI, p2 * 180 / Math.PI];
};
export function accuracyRing(lon, lat, radius) {
  const r = Number.isFinite(radius) && radius > 0 ? radius : 10;
  const ring = [];
  for (let i = 0; i < 48; i++) ring.push(offset(lon, lat, r, i * Math.PI / 24));
  ring.push(ring[0]);
  return ring;
}
export function headingCone(lon, lat, heading, radius) {
  if (!Number.isFinite(heading)) return null;
  const h = heading * Math.PI / 180, spread = 0.42, r = Math.max(radius || 0, 30);
  const ring = [[lon, lat]];
  for (let i = 0; i <= 10; i++) ring.push(offset(lon, lat, r, h - spread + (2 * spread * i) / 10));
  ring.push([lon, lat]);
  return ring;
}
export function locateData({ longitude, latitude, accuracy, heading }) {
  const features = [{
    type: 'Feature', geometry: { type: 'Polygon', coordinates: [accuracyRing(longitude, latitude, accuracy)] },
    properties: { kind: 'accuracy' },
  }];
  const cone = headingCone(longitude, latitude, heading, accuracy);
  if (cone) features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [cone] }, properties: { kind: 'heading' } });
  features.push({
    type: 'Feature', geometry: { type: 'Point', coordinates: [longitude, latitude] }, properties: { kind: 'dot' },
  });
  return { type: 'FeatureCollection', features };
}
export function locateLayers(data) {
  return [
    { id: 'my-location-accuracy', type: 'fill', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'accuracy'],
      paint: { 'fill-color': BLUE, 'fill-opacity': 0.14 } },
    { id: 'my-location-accuracy-line', type: 'line', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'accuracy'],
      paint: { 'line-color': BLUE, 'line-width': 1.2, 'line-opacity': 0.55 } },
    { id: 'my-location-heading', type: 'fill', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'heading'],
      paint: { 'fill-color': BLUE, 'fill-opacity': 0.28 } },
    { id: 'my-location-halo', type: 'circle', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'dot'],
      paint: { 'circle-radius': 11, 'circle-color': '#ffffff', 'circle-stroke-color': BLUE, 'circle-stroke-width': 1.5 } },
    { id: 'my-location-dot', type: 'circle', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'dot'],
      paint: { 'circle-radius': 7, 'circle-color': BLUE, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } },
  ];
}

const CHOICE_KEY = 'rtd-locate-choice';
export const appleMobile = () => {
  try {
    const ua = globalThis.navigator?.userAgent ?? '';
    const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && (globalThis.navigator?.maxTouchPoints ?? 0) > 1);
    const standalone = globalThis.matchMedia?.('(display-mode: standalone)')?.matches || globalThis.navigator?.standalone === true;
    return Boolean(ios && (/Safari/i.test(ua) || standalone));
  } catch { return false; }
};
export function initLocate(map, { button, status = null, tip = null, tipClose = null, isAppleMobile, geolocation, permissions, storage } = {}) {
  const store = storage ?? (() => { try { return globalThis.localStorage; } catch { return null; } })();
  const remember = (on) => { try { store?.setItem(CHOICE_KEY, on ? 'on' : 'off'); } catch {} };
  const rememberedOn = () => { try { return store?.getItem(CHOICE_KEY) === 'on'; } catch { return false; } };
  const TIP_KEY = 'rtd-locate-tip';
  const tipSeen = () => { try { return store?.getItem(TIP_KEY) === 'seen'; } catch { return false; } };
  const hideTip = () => { if (tip) tip.hidden = true; };
  const maybeShowTip = () => {
    if (!tip || tipSeen()) return;
    if (!(isAppleMobile ? isAppleMobile() : appleMobile())) return;
    tip.hidden = false;
  };
  tipClose?.addEventListener?.('click', () => { try { store?.setItem(TIP_KEY, 'seen'); } catch {} hideTip(); });
  const geo = () => geolocation ?? globalThis.navigator?.geolocation;
  const perms = () => permissions ?? globalThis.navigator?.permissions;
  let data = null, active = false, suppressClick = false, timer = null, watchId = null, lastCentre = null;
  const say = (text) => { if (status) status.textContent = text; };
  const setButton = () => {
    button.setAttribute('aria-pressed', String(active));
    button.title = active ? 'Show my location (long press to turn off)' : 'Show my location';
    button.setAttribute('aria-label', active ? 'My location shown. Press to centre again, long press to turn off' : 'Show my location');
  };
  const ensure = () => {
    if (!map.getSource('my-location')) map.addSource('my-location', { type: 'geojson', data: data ?? locateData({ longitude: 0, latitude: 0 }) });
    for (const layer of locateLayers(data)) if (!map.getLayer(layer.id)) map.addLayer(layer);
  };
  const stopWatch = () => { if (watchId !== null) { try { geo()?.clearWatch(watchId); } catch {} watchId = null; } };
  const clearLayers = () => {
    for (const layer of locateLayers(null)) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
    if (map.getSource('my-location')) map.removeSource('my-location');
  };
  const off = (message = '') => {
    active = false; data = null; lastCentre = null; stopWatch(); remember(false); clearLayers();
    setButton(); say(message);
  };
  const deactivate = (message) => { // permission error: watch stops, map returns to off state
    active = false; stopWatch(); clearLayers(); setButton(); say(message);
  };
  const onPos = (pos, centre) => {
    const { longitude, latitude, accuracy, heading } = pos.coords;
    data = locateData({ longitude, latitude, accuracy, heading });
    active = true;
    if (map.getSource('my-location')) map.getSource('my-location').setData(data); else ensure();
    setButton(); say('You are shown as the blue dot.'); maybeShowTip();
    lastCentre = [longitude, latitude];
    if (centre && map.easeTo) map.easeTo({ center: lastCentre });
  };
  const onErr = (err) => {
    const denied = err?.code === 1;
    deactivate(denied ? 'Location permission denied. The map is unchanged.' : 'Location is unavailable right now. The map is unchanged.');
  };
  // The one watch for this activation. Re-tapping never starts another.
  const startWatch = (centre = true) => {
    const g = geo();
    if (!g?.watchPosition) { say('Location is not available in this browser.'); return; }
    if (watchId !== null) { if (centre && lastCentre && map.easeTo) map.easeTo({ center: lastCentre }); return; }
    watchId = g.watchPosition(
      (pos) => { remember(true); onPos(pos, centre); },
      onErr,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };
  // On load: only auto-start when the rider left it on AND permission already
  // reads granted. 'prompt' (incl. iOS Safari, which reports prompt on a fresh
  // load even for a live 24h grant) waits for a tap — never a surprise prompt.
  const ready = (async () => {
    if (!rememberedOn()) return;
    let state = null;
    try { state = (await perms()?.query?.({ name: 'geolocation' }))?.state ?? null; } catch { state = null; }
    if (state === 'granted') startWatch(false);
  })();
  button.addEventListener('click', () => {
    if (suppressClick) { suppressClick = false; return; }
    if (active && lastCentre) { map.easeTo?.({ center: lastCentre }); return; }
    startWatch(true);
  });
  button.addEventListener('pointerdown', () => {
    timer = setTimeout(() => { if (active) { suppressClick = true; off('My location is off.'); } }, 600);
  });
  const cancelTimer = () => { if (timer) clearTimeout(timer); timer = null; };
  button.addEventListener('pointerup', cancelTimer);
  button.addEventListener('pointerleave', cancelTimer);
  button.addEventListener('pointercancel', cancelTimer);
  button.addEventListener('contextmenu', (e) => { if (active) { e.preventDefault(); suppressClick = true; off('My location is off.'); } });
  setButton();
  return {
    get active() { return active; },
    ready,
    styleParts() {
      if (!active || !data) return null;
      return { sources: { 'my-location': { type: 'geojson', data } }, layers: locateLayers(data) };
    },
    styleChanged() { if (active) ensure(); },
    off: () => off(),
  };
}
