// Known faults planted in the page before capture, to see whether each detector finds what it should. A plant
// changes the loaded style or the page only (a layer added, a filter, a paint property, a CSS rule): never the
// repo's data. Each plant is a function that runs in the page (no outside references; Playwright serialises it) and
// returns what it planted, so score.mjs can look for exactly that. Stations are picked at run time from what the
// page draws; nothing here names one.
//
//   node qa/screen/plant.mjs --url URL [--out DIR]     capture every plant (and, once, the same views clean)

/* In-page helpers are repeated inside each function because only the function itself is serialised. */

const common = `
  const map = window.sheetsMap;
  const nameLayer = ids.map((i) => 'name-' + i).find((id) => map.getLayer(id) && map.getLayer(id).minzoom < 24);
  const W = innerWidth, H = innerHeight;
  const feats = () => map.queryRenderedFeatures({ layers: [nameLayer] }).filter((f) => f.properties.shape === 'name' && f.properties.id != null && f.geometry.type === 'Point')
    .map((f) => ({ id: f.properties.id, text: String(f.properties.text), props: f.properties, p: map.project(f.geometry.coordinates), c: f.geometry.coordinates }))
    .filter((f, i, a) => a.findIndex((g) => g.id === f.id) === i).sort((a, b) => a.id - b.id);
  const clear = (f) => f.p.x > 60 && f.p.x < W - 60 && f.p.y > 160 && f.p.y < H - 140;
  const clone = (id, to, filterId, paint, layout) => {
    const spec = JSON.parse(JSON.stringify(map.getStyle().layers.find((l) => l.id === id)));
    const was = spec.filter;
    spec.id = to;
    spec.filter = ['all', ...(was ? [was] : []), ['==', ['get', 'id'], filterId]];
    spec.paint = { ...(spec.paint ?? {}), ...paint };
    spec.layout = { ...(spec.layout ?? {}), 'text-allow-overlap': true, 'text-ignore-placement': true, ...(layout ?? {}) };
    map.addLayer(spec);
    map.setFilter(id, ['all', ...(was ? [was] : []), ['!=', ['get', 'id'], filterId]]);
  };
  const railLayer = map.getStyle().layers.find((l) => l.type === 'line' && /^rail-(?!rim)/.test(l.id) && map.getLayer(l.id).minzoom < 24);
  const rimLayer = railLayer && map.getStyle().layers.find((l) => l.id === railLayer.id.replace(/^rail-/, 'rail-rim-'));
  const raw = async () => { const store = (window.__scrRaw ??= {}); if (!store[railLayer.source]) { const u = new URL('data/' + railLayer.source + '.geojson', document.baseURI), res = await fetch(u); if (!res.ok || !/json/.test(res.headers.get('content-type') ?? '')) throw new Error('cannot read ' + u.pathname + ' ' + res.status); store[railLayer.source] = await res.json(); } return store[railLayer.source]; };
  const px = (c) => { const p = map.project(c); return [p.x, p.y]; };
  const plen = (pts) => pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  const inside = (pts, m) => pts.every((p) => p[0] > m && p[0] < W - m && p[1] > m + 120 && p[1] < H - m - 100);
  // Replace one route's lines by a modified copy: the route is filtered out of the tile layers and drawn from a geojson source with the same styles.
  const swapRoute = (route, features) => {
    for (const l of [railLayer, rimLayer]) map.setFilter(l.id, ['all', ...(map.getFilter(l.id) ? [map.getFilter(l.id)] : []), ['!=', ['get', 'route'], route]]);
    map.addSource('plant-rail', { type: 'geojson', data: { type: 'FeatureCollection', features } });
    for (const l of [rimLayer, railLayer]) {
      const spec = JSON.parse(JSON.stringify(l)); spec.id = l.id + '-plant'; spec.source = 'plant-rail'; delete spec['source-layer']; spec.filter = ['==', ['get', 'kind'], 'rail'];
      map.addLayer(spec, railLayer.id);
    }
  };
  const unp = (p) => map.unproject(p).toArray();
  // Pieces of the route that lie wholly on the screen, with the route's stations on it.
  const candidates = async (minLen) => {
    const r = await raw(), W2 = [];
    const stations = r.features.filter((f) => f.properties.kind === 'station' && f.geometry.type === 'Point').map((f) => ({ id: f.properties.id, lines: String(f.properties.lines ?? '').split(/\\s+/), hub: !!f.properties.hub, end: !!f.properties.end, p: px(f.geometry.coordinates), c: f.geometry.coordinates, props: f.properties }));
    const ok = (p) => p[0] > 20 && p[0] < W - 20 && p[1] > 140 && p[1] < H - 120;
    for (const f of r.features) {
      if (f.properties.kind !== 'rail' || f.geometry.type !== 'LineString') continue;
      const all = f.geometry.coordinates.map(px);
      // The longest stretch of the piece that lies on the screen: indices a..b of the piece.
      let best = null, a = null;
      for (let i = 0; i <= all.length; i++) {
        if (i < all.length && ok(all[i])) { if (a === null) a = i; }
        else if (a !== null) { const run = all.slice(a, i), len = plen(run); if (run.length > 1 && (!best || len > best.len)) best = { a, b: i - 1, len, pts: run }; a = null; }
      }
      if (!best || best.len < minLen) continue;
      W2.push({ f, pts: best.pts, a: best.a, b: best.b, n: all.length, route: String(f.properties.route), len: best.len, stations: stations.filter((s) => s.lines.includes(String(f.properties.route)) && s.p[0] > 0 && s.p[0] < W && s.p[1] > 0 && s.p[1] < H) });
    }
    return { pieces: W2, stations, raw: r };
  };
  const splice = (pc, mod) => [...pc.f.geometry.coordinates.slice(0, pc.a), ...mod, ...pc.f.geometry.coordinates.slice(pc.b + 1)];
  const along = (pts, d) => { let s = 0; for (let i = 0; i + 1 < pts.length; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); if (s + l >= d) { const t = (d - s) / l; return { i, t, p: [pts[i][0] + t * (pts[i + 1][0] - pts[i][0]), pts[i][1] + t * (pts[i + 1][1] - pts[i][1])] }; } s += l; } return { i: pts.length - 2, t: 1, p: pts.at(-1) }; };
  const betweenStations = (c, m) => { const v = c.stations.map((s) => [s.p[0] - m[0], s.p[1] - m[1]]); return v.some((a, i) => v.some((b, j) => j > i && a[0] * b[0] + a[1] * b[1] < 0)); };
  const routeFeatures = (r, route) => r.features.filter((f) => f.properties.kind === 'rail' && String(f.properties.route) === route);
  const idle = () => new Promise((ok) => { const t = setTimeout(ok, 6000); map.once('idle', () => { clearTimeout(t); ok(); }); map.triggerRepaint(); });
`;
export const PLANTS = [
  {
    id: 'line-across-name', kind: 'label-covered', note: 'a bright line drawn across a clean name',
    run: `const f = feats().filter(clear)[0];
      map.addSource('sheet-plant-line', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [map.unproject([f.p.x - 70, f.p.y]).toArray(), map.unproject([f.p.x + 70, f.p.y + 1]).toArray()] } } });
      map.addLayer({ id: 'plant-line', type: 'line', source: 'sheet-plant-line', paint: { 'line-color': '#ff00ff', 'line-width': 5 } });
      await idle(); return { id: f.id, text: f.text };`,
  },
  {
    id: 'name-far', kind: 'label-far', note: 'a name moved 60 px off its mark ',
    run: `const f = feats().filter(clear)[2];
      clone(nameLayer, nameLayer + '1', f.id, { 'text-translate': [0, -60] });
      await idle(); return { id: f.id, text: f.text, reach: 90 };`,
  },
  {
    id: 'control-over-name', kind: 'label-under-control', note: 'a control enlarged over a name',
    run: `const f = feats().filter(clear)[0];
      const el = document.querySelector('#steps') ?? document.querySelector('#credit');
      Object.assign(el.style, { position: 'fixed', left: (f.p.x - 90) + 'px', top: (f.p.y - 30) + 'px', bottom: 'auto', right: 'auto', width: '180px', height: '60px', background: '#222', opacity: '1' });
      await idle(); return { id: f.id, text: f.text };`,
  },
  {
    id: 'name-cut', kind: 'label-cut', note: 'a name pushed across the screen edge', pushes: true,
    run: `const f = feats().filter(clear)[0];
      const bx0 = f.props.bx ? Number(String(f.props.bx).split(',')[0]) : -4;
      map.panBy([f.p.x + bx0 + 8, 0], { duration: 0 }); // the name's own box (offset from its mark) ends up 8 px past the left edge
      await idle(); await idle(); return { id: f.id, text: f.text };`,
  },
  {
    id: 'name-faint', kind: 'label-faint', note: 'a name coloured close to the ground',
    run: `const f = feats().filter(clear)[0];
      const bg = map.getStyle().layers.find((l) => l.type === 'background');
      const ground = bg ? map.getPaintProperty(bg.id, 'background-color') : '#000000';
      clone(nameLayer, nameLayer + '1', f.id, { 'text-color': ground, 'text-halo-color': ground });
      await idle(); return { id: f.id, text: f.text };`,
  },
  {
    id: 'names-overlap', kind: 'label-overlap', note: 'two names made to overlap', reach: 90,
    run: `const ctr = (f) => { const [x0, y0, x1, y1] = String(f.props.bx).split(',').map(Number); return [f.p.x + (x0 + x1) / 2, f.p.y + (y0 + y1) / 2]; };
      const fs = feats().filter((f) => clear(f) && f.props.bx), a = fs[0], b = fs.find((f) => f.id !== a.id && Math.hypot(f.p.x - a.p.x, f.p.y - a.p.y) > 40);
      // b's name drawn as another class ("place" layer id) so the two pieces stay apart, moved onto a's text.
      const [ax, ay] = ctr(a), [bx, by] = ctr(b);
      clone(nameLayer, nameLayer.replace(/^name/, 'place') + '1', b.id, { 'text-translate': [ax - bx + 4, ay - by + 3] });
      await idle(); return { id: a.id, text: a.text, other: b.id, otherText: b.text, reach: 90 };`,
  },
  {
    id: 'name-removed', kind: 'name-missing', note: 'a station name removed',
    run: `const f = feats().filter(clear)[0];
      map.setFilter(nameLayer, ['all', ...(map.getFilter(nameLayer) ? [map.getFilter(nameLayer)] : []), ['!=', ['get', 'id'], f.id]]);
      await idle(); return { id: f.id, text: f.text };`,
  },
  {
    id: 'higher-rank-removed', kind: 'names-uneven', note: 'the name of the best-ranked station removed while a lower-ranked neighbour keeps its name',
    run: `const rank = (f) => [f.props.end ? 1 : 0, f.props.hub ? 1 : 0, String(f.props.lines ?? '').split(/\\s+/).filter(Boolean).length];
      const cmp = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
      const fs = feats();
      const line = (f) => String(f.props.lines ?? '').split(/\\s+/).filter(Boolean);
      const pick = fs.filter((f) => fs.some((g) => g.id !== f.id && line(g).some((l) => line(f).includes(l)) && cmp(rank(g), rank(f)) < 0 && Math.hypot(g.p.x - f.p.x, g.p.y - f.p.y) < 190)).sort((a, b) => cmp(rank(b), rank(a)))[0];
      map.setFilter(nameLayer, ['all', ...(map.getFilter(nameLayer) ? [map.getFilter(nameLayer)] : []), ['!=', ['get', 'id'], pick.id]]);
      await idle(); return { id: pick.id, text: pick.text, lines: line(pick) };`,
  },
  {
    id: 'control-dimmed', kind: 'chrome-faint', note: "a control's text dimmed",
    run: `const el = document.querySelector('#credit') ?? document.querySelector('#finder');
      el.style.opacity = '0.3'; await idle(); return { control: '#' + el.id };`,
  },
  {
    id: 'control-huge', kind: 'chrome-covers', note: 'a control enlarged over the middle of the screen',
    run: `const el = document.querySelector('#steps') ?? document.querySelector('#credit');
      Object.assign(el.style, { position: 'fixed', left: '12px', top: (H * 0.3) + 'px', bottom: 'auto', right: 'auto', width: (W - 24) + 'px', height: (H * 0.4) + 'px', background: '#222', opacity: '1' });
      await idle(); return { control: '#' + el.id };`,
  },
  {
    id: 'line-shortened', kind: 'end-detached', cam: 'line', note: 'a rail line cut 30 px short of its end badge',
    run: `const { pieces, stations, raw: r } = await candidates(0);
      // Ends of the build's pieces (no other piece of the route shares them) whose station has a badge (a letter) of the route; take the end nearest its badge.
      const key = (c) => c[0].toFixed(6) + ',' + c[1].toFixed(6), cnt = new Map();
      for (const f of r.features) if (f.properties.kind === 'rail') for (const c of [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)]) cnt.set(f.properties.route + '|' + key(c), (cnt.get(f.properties.route + '|' + key(c)) ?? 0) + 1);
      const letters = r.features.filter((f) => f.properties.kind === 'letter' && f.geometry.type === 'Point');
      let best = null;
      for (const pc of pieces) for (const at of [0, 1]) {
        // The end must lie on the screen stretch: the stretch reaches the piece's own first (at 0) or last (at 1) point.
        if (at === 0 ? pc.a !== 0 : pc.b !== pc.n - 1) continue;
        const cs = pc.f.geometry.coordinates, c = at ? cs.at(-1) : cs[0];
        if (cnt.get(pc.route + '|' + key(c)) !== 1) continue;
        const st = stations.find((s) => Math.hypot(s.p[0] - px(c)[0], s.p[1] - px(c)[1]) < 20 && s.lines.includes(pc.route));
        if (!st || pc.len < 60) continue;
        // The route's badge nearest this end: the letter's own point plus its offset.
        const e = px(c);
        for (const l of letters.filter((q) => String(q.properties.route) === pc.route)) {
          const q = px(l.geometry.coordinates), bpos = [q[0] + (l.properties.px?.[0] ?? 0), q[1] + (l.properties.px?.[1] ?? 0)], d = Math.hypot(bpos[0] - e[0], bpos[1] - e[1]);
          if (d < 60 && (!best || d < best.d)) best = { pc, at, d, st };
        }
      }
      if (!best) throw new Error('no end with a badge on screen: pieces ' + pieces.length + ' ends ' + pieces.filter((pc) => pc.a === 0 || pc.b === pc.n - 1).length + ' letters ' + letters.length + ' ' + JSON.stringify(pieces.map((pc) => [pc.route, pc.a, pc.b, pc.n, Math.round(pc.len), [0, 1].map((at) => { const cs = pc.f.geometry.coordinates, c = at ? cs.at(-1) : cs[0]; return [cnt.get(pc.route + \'|\' + key(c)), Math.round(Math.min(...stations.map((s) => Math.hypot(s.p[0] - px(c)[0], s.p[1] - px(c)[1]))))]; })])));
      const rf = routeFeatures(r, best.pc.route).map((f) => JSON.parse(JSON.stringify(f)));
      const target = rf.find((f) => JSON.stringify(f.geometry) === JSON.stringify(best.pc.f.geometry));
      const seq = best.at ? best.pc.pts.slice().reverse() : best.pc.pts;
      const cut = along(seq, 30), kept = seq.slice(cut.i + 1);
      const mod = [cut.p, ...kept].map(unp);
      target.geometry.coordinates = best.at ? splice(best.pc, mod.slice().reverse()) : splice(best.pc, mod.slice().reverse().reverse());
      swapRoute(best.pc.route, rf);
      await idle(); return { route: best.pc.route, id: best.st.id, text: best.pc.route };`,
  },
  {
    id: 'line-kinked', kind: 'line-wobble', cam: 'line', note: 'a stretch of a rail line zig-zagged by 3 px',
    run: `const { pieces, raw: r } = await candidates(100);
      const pc = pieces.filter((q) => !hint || hint.quietRoutes.includes(q.route)).sort((a, b) => b.len - a.len)[0];
      if (!pc) throw new Error('no long line on screen');
      const rf = routeFeatures(r, pc.route).map((f) => JSON.parse(JSON.stringify(f)));
      const target = rf.find((f) => JSON.stringify(f.geometry) === JSON.stringify(pc.f.geometry));
      const pts = pc.pts, out = [], start = pc.len * 0.3, stop = Math.min(pc.len - 5, start + 60);
      let k = 0;
      for (let d = 0; d <= pc.len - 3; d += 3) {
        const a = along(pts, d), b = along(pts, Math.min(pc.len, d + 1)), dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], l = Math.hypot(dx, dy) || 1;
        const off = d >= start && d <= stop ? (k++ % 2 ? 3 : -3) : 0;
        out.push(unp([a.p[0] - (dy / l) * off, a.p[1] + (dx / l) * off]));
      }
      out.push(unp(pts.at(-1)));
      target.geometry.coordinates = splice(pc, out);
      swapRoute(pc.route, rf);
      await idle(); return { route: pc.route, text: pc.route };`,
  },
  {
    id: 'line-piece-removed', kind: 'line-gap', cam: 'line', note: 'a 40 px piece of a rail line removed between two stations',
    run: `const { pieces, raw: r } = await candidates(200);
      const pc = pieces.find((c) => { const m = along(c.pts, c.len / 2).p; return betweenStations(c, m); });
      if (!pc) throw new Error('no line with stations either side on screen');
      const rf = routeFeatures(r, pc.route).map((f) => JSON.parse(JSON.stringify(f)));
      const target = rf.find((f) => JSON.stringify(f.geometry) === JSON.stringify(pc.f.geometry));
      const a = along(pc.pts, pc.len / 2 - 20), b = along(pc.pts, pc.len / 2 + 20), co = pc.f.geometry.coordinates;
      const first = [...co.slice(0, pc.a), ...pc.pts.slice(0, a.i + 1).map(unp), unp(a.p)], second = [unp(b.p), ...pc.pts.slice(b.i + 1).map(unp), ...co.slice(pc.b + 1)];
      target.geometry.coordinates = first;
      rf.push({ ...JSON.parse(JSON.stringify(target)), geometry: { type: 'LineString', coordinates: second } });
      swapRoute(pc.route, rf);
      await idle(); return { route: pc.route, text: pc.route };`,
  },
  {
    id: 'mark-covered', kind: 'mark-covered', note: 'a disc drawn over a station mark',
    run: `const { stations } = await candidates(1e9);
      const st = stations.filter((s) => !s.hub && s.p[0] > 40 && s.p[0] < W - 40 && s.p[1] > 160 && s.p[1] < H - 140 && s.props.shape === 'bar' && (!hint || hint.clearMarks.includes(s.id)))[0];
      if (!st) throw new Error('no plain station on screen');
      const bg = map.getStyle().layers.find((l) => l.type === 'background');
      map.addSource('plant-cover', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Point', coordinates: st.c } } });
      map.addLayer({ id: 'plant-cover', type: 'circle', source: 'plant-cover', paint: { 'circle-radius': 14, 'circle-color': '#ff00ff', 'circle-opacity': 1 } });
      await idle(); return { id: st.id, text: 'station#' + st.id };`,
  },
  {
    id: 'mark-off-line', kind: 'mark-off-line', note: 'a station mark moved 18 px off its line',
    run: `const { stations, raw: r } = await candidates(1e9);
      const st = stations.filter((s) => !s.hub && s.p[0] > 40 && s.p[0] < W - 40 && s.p[1] > 160 && s.p[1] < H - 140 && s.props.shape === 'bar' && (!hint || hint.clearMarks.includes(s.id)))[0];
      if (!st) throw new Error('no plain station on screen');
      // The line's direction at the station: nearest segment of the route's pieces.
      let best = null;
      for (const f of st.lines.flatMap((ln) => routeFeatures(r, ln))) { const p = f.geometry.coordinates.map(px); for (let i = 0; i + 1 < p.length; i++) { const dx = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((st.p[0] - p[i][0]) * dx + (st.p[1] - p[i][1]) * dy) / l2)), d = Math.hypot(st.p[0] - p[i][0] - t * dx, st.p[1] - p[i][1] - t * dy); if (!best || d < best.d) best = { d, dx, dy }; } }
      if (!best) throw new Error('no line near the station');
      const l = Math.hypot(best.dx, best.dy) || 1, shift = [(-best.dy / l) * 18, (best.dx / l) * 18];
      const layerId = map.getStyle().layers.find((q) => q.type === 'symbol' && q.layout['icon-image'] && JSON.stringify(q.filter).includes('"bar"') && !/divider/.test(q.id) && map.getLayer(q.id).minzoom < 24)?.id;
      const spec = JSON.parse(JSON.stringify(map.getStyle().layers.find((q) => q.id === layerId)));
      const was = spec.filter;
      spec.id = layerId.replace(/-[0-9.]+$/, '') + '-99'; spec.filter = ['all', was, ['==', ['get', 'id'], st.id]]; spec.paint = { ...(spec.paint ?? {}), 'icon-translate': shift };
      map.addLayer(spec);
      map.setFilter(layerId, ['all', was, ['!=', ['get', 'id'], st.id]]);
      await idle(); return { id: st.id, text: 'station#' + st.id, shift, reach: 28 };`,
  },
];

export const plantById = (id) => PLANTS.find((p) => p.id === id);

/** Apply a plant in a page; returns what was planted. */
export async function applyPlant(page, id, ids, hint = null) {
  const p = plantById(id);
  const src = `(async () => { const arg = ${JSON.stringify({ ids, hint })}; const { ids, hint } = arg; ${commonSrc()} ${p.run} })()`;
  return page.evaluate(src);
}
function commonSrc() { return common; }

/** The views of the plant set: one camera (a dense station view) for every plant, `clean` with none. Cameras come from a pin (the Yale view) or `camera`. */
/** What the clean view of a record says the plants may choose from: station marks that show whole and sit on their line. */
export function hintFrom(rec) {
  return { quietRoutes: (rec.rail ?? []).filter((r) => r.trace.maxDev != null && r.trace.maxDev < 1 && (r.trace.wobble ?? 0) < 0.05).map((r) => r.route), clearMarks: (rec.marks ?? []).filter((m) => m.cls === 'station' && m.id != null && m.ink >= 0.95 && m.line && m.line.d <= 1).map((m) => m.id) };
}

export function plantViews({ camera, lineCamera = camera, theme = 'dark', viewport = 'phone-bars' }) {
  // `cam: 'line'` plants (a rail line altered) are drawn where the lines are clear of marks, at the regional zoom; their clean control is `clean-line`.
  return [{ id: 'clean', plant: null }, { id: 'clean-line', plant: null, cam: 'line' }, ...PLANTS.map((p) => ({ id: p.id, plant: p.id, cam: p.cam }))].map((v) => ({
    ...v, camera: v.cam === 'line' ? lineCamera : camera, set: 'plants', why: v.plant ? `plant: ${plantById(v.plant).note}` : 'plant control: no plant', theme, viewport,
  }));
}
