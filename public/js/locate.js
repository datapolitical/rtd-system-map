// Opt-in "show my location" (#386). The browser is asked only from the tap
// handler below; the position lives only in this page's memory and map
// layers — never stored, logged, or sent anywhere.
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

export function initLocate(map, { button, status = null, geolocation } = {}) {
  let data = null, active = false, suppressClick = false, timer = null;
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
  const off = (message = '') => {
    active = false; data = null;
    for (const layer of locateLayers(null)) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
    if (map.getSource('my-location')) map.removeSource('my-location');
    setButton(); say(message);
  };
  const on = (pos) => {
    const { longitude, latitude, accuracy, heading } = pos.coords;
    data = locateData({ longitude, latitude, accuracy, heading });
    active = true;
    if (map.getSource('my-location')) map.getSource('my-location').setData(data);
    else ensure();
    setButton();
    say('You are shown as the blue dot.');
    map.easeTo?.({ center: [longitude, latitude] }) ?? map.flyTo?.({ center: [longitude, latitude] });
  };
  const ask = () => {
    const geo = geolocation ?? globalThis.navigator?.geolocation;
    if (!geo?.getCurrentPosition) { say('Location is not available in this browser.'); return; }
    geo.getCurrentPosition(on, (err) => {
      const denied = err?.code === 1;
      say(denied ? 'Location permission denied. The map is unchanged.' : 'Location is unavailable right now. The map is unchanged.');
      if (!active) { setButton(); }
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };
  button.addEventListener('click', () => {
    if (suppressClick) { suppressClick = false; return; }
    ask(); // a tap while active re-centres; the first tap asks permission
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
    styleParts() {
      if (!active || !data) return null;
      return { sources: { 'my-location': { type: 'geojson', data } }, layers: locateLayers(data) };
    },
    styleChanged() { if (active) ensure(); },
    off: () => off(),
  };
}
