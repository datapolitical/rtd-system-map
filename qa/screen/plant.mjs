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
      map.panBy([f.p.x - 4, 0], { duration: 0 });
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
];

export const plantById = (id) => PLANTS.find((p) => p.id === id);

/** Apply a plant in a page; returns what was planted. */
export async function applyPlant(page, id, ids) {
  const p = plantById(id);
  const src = `(async () => { const arg = ${JSON.stringify({ ids })}; const { ids } = arg; ${commonSrc()} ${p.run} })()`;
  return page.evaluate(src);
}
function commonSrc() { return common; }

/** The views of the plant set: one camera (a dense station view) for every plant, `clean` with none. Cameras come from a pin (the Yale view) or `camera`. */
export function plantViews({ camera, theme = 'dark', viewport = 'phone-bars' }) {
  return [{ id: 'clean', plant: null }, ...PLANTS.map((p) => ({ id: p.id, plant: p.id }))].map((v) => ({
    ...v, set: 'plants', why: v.plant ? `plant: ${plantById(v.plant).note}` : 'plant control: no plant', theme, viewport, camera,
  }));
}
