// Functions that run inside the page (passed to page.evaluate). They carry no outside
// references: Playwright serialises them. Nothing here names a layer, station or route; layers
// are found by type and by what the style says about them.

/** Layers of the label classes: symbols with text or an icon, minus the invisible keep-off ones. */
export function labelLayers() {
  const map = window.sheetsMap;
  return map.getStyle().layers.filter((l) => l.type === 'symbol' && !/^keep-off/.test(l.id)
    && (l.layout?.['text-field'] || l.layout?.['icon-image']) && map.getLayer(l.id).minzoom < 24)
    .map((l) => ({ id: l.id, text: !!l.layout['text-field'], icon: !!l.layout['icon-image'], source: l.source }));
}

/** Move the camera with the page's own address fragment and wait until it is drawn. */
export async function goTo({ zoom, lat, lon, expectId, route }) {
  const map = window.sheetsMap;
  location.hash = `#${zoom}/${lat}/${lon}${route ? `/${route.mode}/${encodeURIComponent(route.route)}` : ''}`;
  const t0 = performance.now();
  const frames = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  for (;;) {
    await frames();
    const c = map.getCenter();
    const there = Math.abs(map.getZoom() - zoom) < 0.01 && Math.abs(c.lat - lat) < 1e-4 && Math.abs(c.lng - lon) < 1e-4;
    const layer = expectId != null && map.getLayer(`name-${expectId}`);
    const drawn = expectId == null || (layer && layer.minzoom < 24);
    const selected = !route || map.getGlobalState()[route.mode] === route.route;
    if (there && drawn && selected && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded() && map.loaded()) break;
    if (performance.now() - t0 > 60000) break;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  await new Promise((ok) => { const t = setTimeout(ok, 6000); map.once('idle', () => { clearTimeout(t); ok(); }); map.triggerRepaint(); });
  await frames();
  const c = map.getCenter();
  return { zoom: map.getZoom(), lat: c.lat, lon: c.lng, timedOut: performance.now() - t0 > 60000 };
}

/** Wait for a repaint after a paint-property change. */
export async function repaint() {
  const map = window.sheetsMap;
  await new Promise((ok) => { const t = setTimeout(ok, 6000); map.once('idle', () => { clearTimeout(t); ok(); }); map.triggerRepaint(); });
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
}

/**
 * Paint-property-only passes. mode: 'B' (labels transparent), 'C' (labels alone on black in class
 * colours), 'T' (label text transparent, icons kept), 'K' (labels alone on black in their own colours), 'I' (icons alone on black),
 * 'L' (Live's own marks alone on black; `keep` picks bodies, pointers or alert marks), 'restore'. Never touches visibility, layout or the style, so placement is not rerun.
 */
export function setPass({ mode, colours, classOf, routeColours, keep }) {
  const map = window.sheetsMap;
  const store = (window.__scrOrig ??= {});
  const set = (id, prop, value) => {
    (store[id] ??= {});
    if (!(prop in store[id])) store[id][prop] = map.getPaintProperty(id, prop);
    map.setPaintProperty(id, prop, value);
  };
  if (mode === 'restore') {
    for (const [id, props] of Object.entries(store)) for (const [p, v] of Object.entries(props)) map.setPaintProperty(id, p, v);
    window.__scrOrig = {};
    return;
  }
  const labelIds = new Set(window.__scrLabels.map((l) => l.id));
  for (const l of map.getStyle().layers) {
    if (mode === 'R') {
      // Rail lines alone on black, one flat colour per route; every other layer off. Widths, offsets and dashes are the style's.
      const railCore = l.type === 'line' && /^rail-(?!rim)/.test(l.id) && map.getLayer(l.id).minzoom < 24;
      if (railCore) {
        set(l.id, 'line-color', ['match', ['get', 'route'], ...Object.entries(routeColours).flat(), '#000000']);
        set(l.id, 'line-opacity', 1);
      } else if (l.type === 'background') { set(l.id, 'background-color', '#000000'); set(l.id, 'background-opacity', 1); }
      else if (l.type === 'fill') set(l.id, 'fill-opacity', 0);
      else if (l.type === 'line') set(l.id, 'line-opacity', 0);
      else if (l.type === 'circle') { set(l.id, 'circle-opacity', 0); set(l.id, 'circle-stroke-opacity', 0); }
      else if (l.type === 'symbol') { set(l.id, 'text-opacity', 0); set(l.id, 'icon-opacity', 0); }
      else if (l.type === 'raster') set(l.id, 'raster-opacity', 0);
      continue;
    }
    if (mode === 'L') {
      // Live's own marks alone on black, keeping their own images and colours. keep: 'body' (default: vehicle
      // bodies, no pointers), 'tip' (pointers only) or 'alert' (alert marks only). Every other layer is off.
      const live = l.id.startsWith('live-');
      const tip = /-tips?(?:-\d+(?:\.\d+)?)?$/.test(l.id) || l.id === 'live-go-tip';
      const alert = l.id.startsWith('live-alert');
      const want = live && (keep === 'tip' ? tip : keep === 'alert' ? alert : !tip && !alert);
      if (l.type === 'background') { set(l.id, 'background-color', '#000000'); set(l.id, 'background-opacity', 1); }
      else if (want) continue;
      else if (l.type === 'fill') set(l.id, 'fill-opacity', 0);
      else if (l.type === 'line') set(l.id, 'line-opacity', 0);
      else if (l.type === 'circle') { set(l.id, 'circle-opacity', 0); set(l.id, 'circle-stroke-opacity', 0); }
      else if (l.type === 'symbol') { set(l.id, 'text-opacity', 0); set(l.id, 'icon-opacity', 0); }
      else if (l.type === 'raster') set(l.id, 'raster-opacity', 0);
      continue;
    }
    if (labelIds.has(l.id)) {
      if (mode === 'I') {
        const cur = map.getPaintProperty(l.id, 'icon-opacity');
        set(l.id, 'icon-opacity', typeof cur === 'number' ? (cur > 0.01 ? 1 : 0) : ['case', ['>', cur ?? 1, 0.01], 1, 0]);
        set(l.id, 'text-opacity', 0);
        continue;
      }
      // Two no-text passes. T keeps everything but station/place names: the rail-core
      // comparison wants a line letter whole, because a rail letter sits on its line by
      // design ("Only what names a line sits on it") and must cancel rather than count
      // as a covered core. T2 hides every label text and is what the glyph-coverage
      // measure uses as the ground under a letter.
      if (mode === 'T' || mode === 'T2') {
        if (mode === 'T2' || classOf[l.id] === 'name') set(l.id, 'text-opacity', 0);
        continue;
      }
      if (mode === 'B') { set(l.id, 'text-opacity', 0); set(l.id, 'icon-opacity', 0); continue; }
      const cur = map.getPaintProperty(l.id, 'text-opacity');
      set(l.id, 'text-opacity', typeof cur === 'number' ? (cur > 0.01 ? 1 : 0) : ['case', ['>', cur ?? 1, 0.01], 1, 0]);
      if (mode === 'C') set(l.id, 'text-color', colours[classOf[l.id]] ?? '#000000');
      set(l.id, 'text-halo-width', 0);
      set(l.id, 'icon-opacity', 0);
      continue;
    }
    if (mode === 'B' || mode === 'T' || mode === 'T2') continue;
    if (l.type === 'background') { set(l.id, 'background-color', '#000000'); set(l.id, 'background-opacity', 1); }
    else if (l.type === 'fill') set(l.id, 'fill-opacity', 0);
    else if (l.type === 'line') set(l.id, 'line-opacity', 0);
    else if (l.type === 'circle') { set(l.id, 'circle-opacity', 0); set(l.id, 'circle-stroke-opacity', 0); }
    else if (l.type === 'symbol') { set(l.id, 'text-opacity', 0); set(l.id, 'icon-opacity', 0); }
    else if (l.type === 'raster') set(l.id, 'raster-opacity', 0);
  }
}

/** Does a control paint anything on the map? A wrapper such as #live-controls or #finder is
 * see-through: it holds the buttons that paint, and counting its whole box as a control
 * reported labels under its empty area as covered (#1152). Its painting children are
 * counted on their own, so the wrapper is left out. */
export function paintsControl(s) {
  const alpha = (c) => (c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0])[3] ?? 1;
  if (alpha(s.backgroundColor) > 0.05) return true;
  if (s.backgroundImage && s.backgroundImage !== 'none') return true;
  if (s.boxShadow && s.boxShadow !== 'none') return true;
  if (['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none' && alpha(s[`border${side}Color`]) > 0.05)) return true;
  return false;
}

/** Visible controls: anything positioned over the map that is not the map itself.
 * `hide` takes them off the picture; `ghost` makes them invisible but keeps their boxes in
 * the page, so the map's keep-out marks stay where the controls are (a hidden control
 * releases them, and a basemap name could then be drawn only in the control-free pass, #1152). */
export function findControls({ hide = false, ghost = false } = {}) {
  const view = window.innerWidth * window.innerHeight;
  const map = document.getElementById('map');
  const out = [];
  const sel = (el) => el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''}`;
  const name = (el) => (el.getAttribute('aria-label') || el.innerText || el.placeholder || el.title || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const alpha = (c) => (c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0])[3] ?? 1;
  // What a control paints: its ground, border or shadow. Mirrors paintsControl (above), which
  // page.evaluate cannot reach: only this function's own source runs in the page.
  const paints = (st) => alpha(st.backgroundColor) > 0.05 || (st.backgroundImage && st.backgroundImage !== 'none') || (st.boxShadow && st.boxShadow !== 'none')
    || ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(st[`border${side}Width`]) > 0 && st[`border${side}Style`] !== 'none' && alpha(st[`border${side}Color`]) > 0.05);
  const ownText = (n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) || n.tagName === 'INPUT' || n.tagName === 'TEXTAREA';
  const union = (a, b) => a ? { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) } : b;
  const taken = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (map && (el === map || map.contains(el) && el.closest('.maplibregl-canvas-container, canvas'))) continue;
    const s = getComputedStyle(el);
    if (!['fixed', 'absolute', 'sticky'].includes(s.position) || s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.width * r.height > 0.6 * view) continue;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) continue;
    if (taken.some((t) => t.contains(el))) continue;
    const bg = s.backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
    // The box a control actually covers: its own box when it paints (or shows text of its
    // own), and for a see-through wrapper (#live-controls, #finder) the union of its
    // painting children (#1152). The wrapper's empty area covers nothing, so a label under
    // it is not reported as covered; the painted part still is.
    let paint = null, solid = alpha(s.backgroundColor) >= 0.9;
    if (ownText(el) || paints(s)) paint = r;
    else for (const d of el.querySelectorAll('*')) {
      const ds = getComputedStyle(d);
      if (ds.visibility === 'hidden' || ds.display === 'none' || +ds.opacity === 0) continue;
      const dr = d.getBoundingClientRect();
      if (dr.width < 1 || dr.height < 1) continue;
      if (!ownText(d) && !paints(ds)) continue;
      paint = union(paint, dr);
      solid ||= alpha(ds.backgroundColor) >= 0.9;
    }
    if (!paint || paint.right - paint.left < 4 || paint.bottom - paint.top < 4) continue;
    taken.push(el);
    if (hide) el.classList.add(ghost ? '__scr-ghost' : '__scr-hide');
    // The text a control shows: its own text nodes and an input's placeholder or value, each with its box,
    // its computed colour and the opacity it is drawn at (own and ancestors').
    const texts = [];
    const opacityOf = (n) => { let o = 1; for (let e = n; e && e !== document.body; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
    const colourOf = (st) => st.color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
    for (const n of [el, ...el.querySelectorAll('*')]) {
      const ns = getComputedStyle(n);
      if (ns.visibility === 'hidden' || ns.display === 'none') continue;
      const round = (b) => [b.left, b.top, b.width, b.height].map((v) => Math.round(v * 100) / 100);
      if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') {
        const t = n.value || n.placeholder;
        if (t) { const b = n.getBoundingClientRect(); texts.push({ text: t.slice(0, 40), box: round(b), color: colourOf(n.value ? ns : getComputedStyle(n, '::placeholder')), opacity: opacityOf(n), size: parseFloat(ns.fontSize), placeholder: !n.value }); }
        continue;
      }
      for (const c of n.childNodes) {
        if (c.nodeType !== 3 || !c.textContent.trim()) continue;
        const rg = document.createRange(); rg.selectNodeContents(c);
        const rs = [...rg.getClientRects()].filter((q) => q.width > 1 && q.height > 1);
        if (!rs.length) continue;
        const x0 = Math.min(...rs.map((q) => q.left)), y0 = Math.min(...rs.map((q) => q.top)), x1 = Math.max(...rs.map((q) => q.right)), y1 = Math.max(...rs.map((q) => q.bottom));
        texts.push({ text: c.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), box: round({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }), color: colourOf(ns), opacity: opacityOf(n), size: parseFloat(ns.fontSize) });
      }
    }
    out.push({ sel: sel(el), name: name(el), box: [paint.left, paint.top, paint.right - paint.left, paint.bottom - paint.top].map((v) => Math.round(v * 100) / 100), opaque: solid, bg: bg.slice(0, 3), texts });
  }
  return out;
}

/** What the page says is on screen: rendered features of label layers, marks and network lines. */
export function readFeatures({ classOf }) {
  const map = window.sheetsMap;
  const project = (c) => map.project(c);
  const pts = (g, project) => {
  const lines = g.type === 'Point' ? [[g.coordinates]] : g.type === 'MultiPoint' ? [g.coordinates] : g.type === 'LineString' ? [g.coordinates]
    : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? [g.coordinates[0][0]] : [];
  return lines.map((line) => line.map((c) => { const p = project(c); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; }));
};
  const labels = [], marks = [], lines = [], seen = new Set();
  const textOf = (p) => p.text ?? p.name ?? p.route ?? p.ref ?? p.number ?? p.label ?? null;
  for (const l of window.__scrLabels) {
    for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
      const p = f.properties, g = pts(f.geometry, project);
      if (!g.length || !g[0].length) continue;
      const anchor = g[0][0];
      const key = `${l.id}|${textOf(p)}|${anchor[0].toFixed(0)},${anchor[1].toFixed(0)}|${p.nid ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rec = { key, layer: l.id, cls: classOf[l.id], text: textOf(p) == null ? null : String(textOf(p)), anchor, props: p };
      if (g[0].length > 1) rec.pts = g[0].slice(0, 40);
      (l.text ? labels : marks).push(rec);
    }
  }
  for (const l of map.getStyle().layers) {
    if (l.type !== 'line' || !String(l.source).startsWith('sheet-') || map.getLayer(l.id).minzoom >= 24) continue;
    for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
      const p = f.properties;
      for (const px of pts(f.geometry, project)) lines.push({ layer: l.id, route: p.route ?? p.routes ?? null, cls: p.cls ?? p.kind ?? null, color: p.color ?? null, slot: p.slot ?? null, px });
    }
  }
  return { labels, marks, lines };
}

export function glRenderer() {
  const gl = document.createElement('canvas').getContext('webgl');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : 'no webgl';
}

/** After the page has moved the camera itself (a search): wait until it is still, drawn, and on the drawing its zoom calls for. */
export async function settleHere({ ids, lows }) {
  const map = window.sheetsMap;
  const frames = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  const t0 = performance.now();
  await new Promise((ok) => setTimeout(ok, 900)); // the page frames a route once its directory has loaded
  for (;;) {
    await frames();
    const z = map.getZoom();
    let id = null;
    lows.forEach((lo, i) => { if (z >= lo - 1e-9) id = ids[i]; });
    const layer = id != null && map.getLayer(`name-${id}`);
    if ((id == null || (layer && layer.minzoom < 24)) && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded() && map.loaded()) break;
    if (performance.now() - t0 > 60000) break;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  await new Promise((ok) => { const t = setTimeout(ok, 6000); map.once('idle', () => { clearTimeout(t); ok(); }); map.triggerRepaint(); });
  await frames();
  const c = map.getCenter();
  return { zoom: map.getZoom(), lat: c.lat, lon: c.lng };
}


/** The routes of the rail lines drawn now, sorted: what the R pass colours. */
export function railRoutes() {
  const map = window.sheetsMap;
  const ids = map.getStyle().layers.filter((l) => l.type === 'line' && /^rail-(?!rim)/.test(l.id) && map.getLayer(l.id).minzoom < 24).map((l) => l.id);
  const set = new Set();
  for (const f of map.queryRenderedFeatures({ layers: ids })) if (f.properties.route != null) set.add(String(f.properties.route));
  return [...set].sort();
}

/**
 * The rail lines as the build drew them (the sheet's own geojson, not the tiles), projected to css px with the
 * camera now: one polyline per feature with its route and slot, and each route's terminal ends (an end of a
 * feature that no other feature of the route shares). Polylines wholly off the screen by more than `margin` are left out.
 */
export async function readData({ margin = 80 }) {
  const map = window.sheetsMap;
  const layer = map.getStyle().layers.find((l) => l.type === 'line' && /^rail-(?!rim)/.test(l.id) && String(l.source).startsWith('sheet-') && map.getLayer(l.id).minzoom < 24);
  if (!layer) return { dataLines: [], ends: [], stations: [] };
  // The sources are vector tiles cut from the build's sheet-<id>.geojson; read the file the tiles were cut from.
  const cache = (window.__scrRaw ??= {});
  cache[layer.source] ??= await (await fetch(new URL(`data/${layer.source}.geojson`, document.baseURI))).json();
  const W = innerWidth, H = innerHeight;
  const r1 = (v) => Math.round(v * 10) / 10;
  const feats = cache[layer.source].features.filter((f) => f.properties.kind === 'rail' && f.geometry.type === 'LineString');
  const key = (c) => `${c[0].toFixed(6)},${c[1].toFixed(6)}`;
  const count = new Map();
  for (const f of feats) for (const c of [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)]) count.set(`${f.properties.route}|${key(c)}`, (count.get(`${f.properties.route}|${key(c)}`) ?? 0) + 1);
  const stations = [];
  for (const f of cache[layer.source].features) {
    if (f.properties.kind !== 'station' || f.geometry.type !== 'Point') continue;
    const p = map.project(f.geometry.coordinates);
    if (p.x < -margin || p.x > W + margin || p.y < -margin || p.y > H + margin) continue;
    stations.push({ id: f.properties.id, lines: f.properties.lines ?? '', end: !!f.properties.end, hub: !!f.properties.hub, px: [r1(p.x), r1(p.y)] });
  }
  const dataLines = [], ends = [];
  feats.forEach((f, i) => {
    const px = f.geometry.coordinates.map((c) => { const p = map.project(c); return [r1(p.x), r1(p.y)]; });
    const xs = px.map((p) => p[0]), ys = px.map((p) => p[1]);
    if (Math.max(...xs) < -margin || Math.min(...xs) > W + margin || Math.max(...ys) < -margin || Math.min(...ys) > H + margin) return;
    dataLines.push({ i, route: String(f.properties.route), slot: f.properties.slot ?? 0, px });
    const cs = f.geometry.coordinates;
    [[0, 1], [cs.length - 1, cs.length - 2]].forEach(([a, b]) => {
      if (count.get(`${f.properties.route}|${key(cs[a])}`) === 1 && cs.length > 1) ends.push({ route: String(f.properties.route), i, px: px[a], toward: px[b] });
    });
  });
  return { dataLines, ends, stations };
}
