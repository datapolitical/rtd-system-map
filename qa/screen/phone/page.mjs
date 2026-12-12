// Functions that run inside the page for the phone checks (passed to page.evaluate: no outside references).

/** Move the camera with the address fragment and wait until still and drawn; the camera need not equal the request (the page may clamp it). */
export async function goSoft({ zoom, lat, lon, ids, lows }) {
  const map = window.sheetsMap;
  location.hash = `#${zoom}/${lat}/${lon}`;
  const frames = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  const t0 = performance.now();
  for (;;) {
    await frames();
    const z = map.getZoom();
    let id = null;
    lows.forEach((lo, i) => { if (z >= lo - 1e-9) id = ids[i]; });
    const layer = id != null && map.getLayer(`name-${id}`);
    const drawn = id == null || (layer && layer.minzoom < 24);
    if (Math.abs(z - zoom) < 0.02 && drawn && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded() && map.loaded()) break;
    if (performance.now() - t0 > 20000) break;
    await new Promise((ok) => setTimeout(ok, 40));
  }
  await new Promise((ok) => { const t = setTimeout(ok, 4000); map.once('idle', () => { clearTimeout(t); ok(); }); map.triggerRepaint(); });
  await frames();
  const c = map.getCenter();
  return { zoom: map.getZoom(), lat: c.lat, lon: c.lng, drawing: window.sheetsDrawing ?? null, timedOut: performance.now() - t0 > 20000 };
}

/** The station names, rail letters and route numbers the page has placed now: [{key, cls, text, lon, lat}]. */
export function readPlaced({ classes }) {
  const map = window.sheetsMap, seen = new Map();
  const cls = (id) => id.replace(/-\d+(\.\d+)?$/, '');
  const layers = map.getStyle().layers.filter((l) => l.type === 'symbol' && l.layout?.['text-field'] && classes.includes(cls(l.id)) && map.getLayer(l.id).minzoom < 24);
  for (const l of layers) {
    for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
      const p = f.properties, c = cls(l.id), g = f.geometry;
      const pt = g.type === 'Point' ? g.coordinates : g.type === 'LineString' ? g.coordinates[0] : g.type === 'MultiPoint' ? g.coordinates[0] : null;
      if (!pt) continue;
      const text = String(p.text ?? p.name ?? p.route ?? p.routes ?? p.label ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      // A station name is the station (its id); a letter or a route number is its text (it is repeated along its line).
      const key = c === 'name' ? `name|${p.nid ?? p.id ?? text}|${text}` : `${c === 'letter' ? 'letter' : 'number'}|${text}`;
      const ctr = map.getCenter(), d = Math.hypot(pt[0] - ctr.lng, pt[1] - ctr.lat);
      // A label that lists routes ("15L, 19", "38, 43") is several route numbers: each is its own thing on the screen.
      const parts = c === 'bus-stack' || c === 'bus-number' ? text.split(/[,\s]+/).filter(Boolean) : [text];
      for (const part of parts) {
        const k = c === 'bus-stack' || c === 'bus-number' ? `number|${part}` : key, have = seen.get(k);
        if (!have || d < have.d) seen.set(k, { key: k, cls: c === 'name' ? 'name' : c === 'letter' ? 'letter' : 'number', text: part, lon: pt[0], lat: pt[1], d });
      }
    }
  }
  return [...seen.values()].map(({ d, ...x }) => x);
}

/** The stop-group key (#key): shown or not, its title and rows, and the lettered stops and bus routes drawn now. */
export function readKey() {
  const map = window.sheetsMap, box = document.querySelector('#key');
  if (!box) return { exists: false };
  const shown = !box.classList.contains('off') && box.getAttribute('aria-hidden') !== 'true';
  const rows = [...box.querySelectorAll('.row')].map((r) => ({ letter: r.querySelector('i')?.textContent.trim() ?? '', routes: [...r.querySelectorAll('[data-route]')].map((x) => x.dataset.route) }));
  const letters = new Set(), routes = new Set();
  const lyr = map.getStyle().layers.filter((l) => map.getLayer(l.id).minzoom < 24);
  for (const l of lyr) {
    if (/^(group-stop|stop-letter|pick-letter)-/.test(l.id)) for (const f of map.queryRenderedFeatures({ layers: [l.id] })) if (f.properties.letter) letters.add(String(f.properties.letter));
    if (/^bus-\d/.test(l.id)) for (const f of map.queryRenderedFeatures({ layers: [l.id] })) for (const r of String(f.properties.routes ?? '').split(/,\s*/)) if (r.trim()) routes.add(r.trim());
  }
  const r = box.getBoundingClientRect();
  return { exists: true, shown, title: box.querySelector('b')?.textContent.trim() ?? '', rows, letters: [...letters], routes: [...routes], box: [r.left, r.top, r.width, r.height] };
}

/** Boxes of what the page paints over the map: visible elements outside the map with a background (alpha 0.3 or more), inside a fixed, absolute or sticky control. */
export function paintedBoxes() {
  const map = document.getElementById('map'), W = innerWidth, H = innerHeight, out = [];
  const name = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (e.id) return `#${e.id}`; return el.tagName.toLowerCase(); };
  for (const el of document.body.querySelectorAll('*')) {
    if (map && (map.contains(el) || el.contains(map))) continue;
    let o = 1, hidden = false, positioned = false;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden') { hidden = true; break; }
      o *= +s.opacity;
      if (['fixed', 'absolute', 'sticky'].includes(s.position)) positioned = true;
    }
    if (hidden || o < 0.3 || !positioned) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.width * r.height > 0.6 * W * H || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) continue;
    const bg = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
    if ((bg.length > 3 ? bg[3] : 1) < 0.3) continue;
    out.push({ sel: name(el), box: [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 100) / 100) });
  }
  return out;
}
