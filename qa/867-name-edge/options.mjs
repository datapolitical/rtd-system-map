// Issue #867: pictures and numbers for the three ways the z11.9 names could go.
// For each camera/theme: current (name dropped), kept (cut at the edge), flipped
// (name on the other side of its mark) and moved (same side, slid inside the screen).
// Flip and move are drawn by the real MapLibre text renderer from copies of the
// tile's own name features with the anchor/offset changed; nothing is hand drawn.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { openView } from './lib.mjs';

const OUT = 'qa/867-name-edge';
const MARGIN = 4;
const VIEWS = [
  { id: 'empower-ball-11.9', zoom: 11.9, lat: 39.7543, lon: -105.0018, match: ['Empower Field', 'Ball Arena'] },
  { id: '48th-11.1', zoom: 11.1, lat: 39.745, lon: -104.99, match: ['48th'] },
];
const THEMES = ['dark', 'light'];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
const all = [];
for (const v of VIEWS) for (const theme of THEMES) {
  const id = `${v.id}-${theme}`;
  const { ctx, page, errors } = await openView(browser, { theme, ...v });
  const setup = await page.evaluate(({ match, MARGIN }) => {
    const m = window.sheetsMap;
    const z = m.getZoom();
    const sz = window.sheetsZooms;
    let di = 0;
    for (let i = 0; i < sz.zooms.length; i++) if (z >= sz.zooms[i] - 1e-9) di = i;
    const n = sz.ids[di];
    const nameLayer = `name-${n}`;
    // Keep the page's names: strip its edge/control nid clause whenever it sets one.
    const nidClause = (e) => Array.isArray(e) && e[0] === '!' && JSON.stringify(e).includes('"nid"');
    const strip = (f) => (Array.isArray(f) && f[0] === 'all' ? ['all', ...f.slice(1).filter((x) => !nidClause(x))] : f);
    const orig = m.setFilter.bind(m);
    m.setFilter = (lid, f) => orig(lid, /^(name|letter|pointer)-/.test(lid) && Array.isArray(f) ? strip(f) : f);
    for (const lid of [`name-${n}`, `letter-${n}`, `letter-chip-${n}`, `letter-square-${n}`, `pointer-${n}`]) if (m.getLayer(lid)) orig(lid, strip(m.getFilter(lid)));
    // The tile's own name features for the targets, one per nid.
    const feats = m.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
    const seen = new Map();
    for (const f of feats) {
      const p = f.properties ?? {};
      if (p.nid == null || seen.has(p.nid)) continue;
      if (!match.some((t) => String(p.name ?? '').toLowerCase().includes(t.toLowerCase()))) continue;
      seen.set(p.nid, f);
    }
    const targets = [...seen.values()].map((f) => {
      const p = f.properties;
      const pt = m.project(f.geometry.coordinates);
      const bx = String(p.bx).split(',').map(Number);
      const box = [pt.x + bx[0], pt.y + bx[1], pt.x + bx[2], pt.y + bx[3]];
      const off = String(p.offset).split(',').map(Number);
      const a = String(p.anchor);
      const flippedAnchor = a.replace('right', 'TMP').replace('left', 'right').replace('TMP', 'left');
      const flippedJustify = String(p.justify) === 'right' ? 'left' : String(p.justify) === 'left' ? 'right' : String(p.justify);
      // Flip to the other side of the mark, keeping the same gap from it.
      const w = box[2] - box[0];
      const size = Math.abs(off[0]) > 0 ? Math.abs((a.includes('right') ? pt.x - box[2] : box[0] - pt.x) / off[0]) : 11.5;
      const flippedBox = a.includes('right') ? [pt.x + (pt.x - box[2]), box[1], pt.x + (pt.x - box[2]) + w, box[3]]
        : a.includes('left') ? [pt.x - (box[0] - pt.x) - w, box[1], pt.x - (box[0] - pt.x), box[3]]
          : [pt.x - w / 2, box[1], pt.x + w / 2, box[3]];
      const shift = Math.max(0, MARGIN - box[0]);
      return { nid: p.nid, name: p.name, text: p.text, anchor: a, justify: p.justify, offset: off, size, point: [pt.x, pt.y], bx, box,
        flippedAnchor, flippedJustify, flippedOffset: [-off[0], off[1]], flippedBox, shift, movedBox: [box[0] + shift, box[1], box[2] + shift, box[3]],
        geometry: f.geometry, properties: { ...p } };
    });
    // Every other name's box, for a name-on-name overlap count.
    const others = [];
    for (const f of feats) {
      const p = f.properties ?? {};
      if (p.nid == null || seen.has(p.nid)) continue;
      const bx = String(p.bx ?? '').split(',').map(Number);
      if (bx.length !== 4) continue;
      const pt = m.project(f.geometry.coordinates);
      others.push({ nid: p.nid, name: p.name, box: [pt.x + bx[0], pt.y + bx[1], pt.x + bx[2], pt.y + bx[3]] });
    }
    const overlap = (b) => others.filter((o) => o.box[0] < b[2] && o.box[2] > b[0] && o.box[1] < b[3] && o.box[3] > b[1]).map((o) => o.name);
    // A collision-aware re-placement: the first side (in reading order) that is whole
    // on screen and hits no other name.
    const order = ['left', 'bottom-left', 'top-left', 'bottom', 'top', 'center', 'right', 'bottom-right', 'top-right'];
    for (const t of targets) {
      t.flipOverlaps = overlap(t.flippedBox); t.moveOverlaps = overlap(t.movedBox);
      const w = t.box[2] - t.box[0], h = t.box[3] - t.box[1];
      const gx = Math.abs(t.offset[0]) * t.size, gy = Math.abs(t.offset[1]) * t.size;
      t.sides = order.map((a) => {
        const x0 = a.includes('left') ? t.point[0] + gx : a.includes('right') ? t.point[0] - gx - w : t.point[0] - w / 2;
        const y0 = a.includes('bottom') ? t.point[1] - gy - h : a.includes('top') ? t.point[1] + gy : t.point[1] - h / 2;
        const box = [x0, y0, x0 + w, y0 + h];
        return { anchor: a, box, onScreen: box[0] >= 0 && box[2] <= 390 && box[1] >= 0 && box[3] <= 844, hits: overlap(box) };
      });
      const best = t.sides.find((x) => x.onScreen && x.hits.length === 0) ?? t.sides.find((x) => x.onScreen);
      t.best = best;
      t.bestOffset = [(best.anchor.includes('left') ? 1 : best.anchor.includes('right') ? -1 : 0) * gx / t.size, (best.anchor.includes('bottom') ? -1 : best.anchor.includes('top') ? 1 : 0) * gy / t.size];
      t.bestJustify = best.anchor.includes('left') ? 'left' : best.anchor.includes('right') ? 'right' : 'center';
    }
    window.__probe867 = { n, nameLayer, targets, rawLayer: m.getStyle().layers.find((l) => l.id === nameLayer) };
    return { drawing: n, nameLayer, targets: targets.map((t) => ({ nid: t.nid, name: t.name, text: t.text, anchor: t.anchor, justify: t.justify, offset: t.offset, point: t.point, box: t.box, flippedAnchor: t.flippedAnchor, flippedJustify: t.flippedJustify, flippedOffset: t.flippedOffset, flippedBox: t.flippedBox, shift: t.shift, movedBox: t.movedBox, flipOverlaps: t.flipOverlaps, moveOverlaps: t.moveOverlaps, best: t.best, bestOffset: t.bestOffset })) };
  }, { match: v.match, MARGIN });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${id}-kept.png` });

  const addProbe = (mode) => page.evaluate((mode) => {
    const m = window.sheetsMap;
    const { nameLayer, targets, rawLayer } = window.__probe867;
    if (m.getLayer('probe-867')) m.removeLayer('probe-867');
    if (m.getSource('probe-867')) m.removeSource('probe-867');
    const feats = targets.map((t) => ({
      type: 'Feature', geometry: t.geometry,
      properties: mode === 'flip'
        ? { ...t.properties, anchor: t.flippedAnchor, justify: t.flippedJustify, offset: t.flippedOffset }
        : mode === 'move' ? { ...t.properties, offset: [t.offset[0] + t.shift / t.size, t.offset[1]] }
          : { ...t.properties, anchor: t.best.anchor, justify: t.bestJustify, offset: t.bestOffset },
    }));
    m.addSource('probe-867', { type: 'geojson', data: { type: 'FeatureCollection', features: feats } });
    const { layout, paint } = rawLayer;
    m.addLayer({ id: 'probe-867', type: 'symbol', source: 'probe-867',
      layout: { ...layout, 'text-anchor': ['get', 'anchor'], 'text-justify': ['get', 'justify'], 'text-offset': ['get', 'offset'], 'text-allow-overlap': true },
      paint });
    const ids = window.__probe867.targets.map((t) => t.nid);
    const base = m.getFilter(nameLayer);
    m.setFilter(nameLayer, ['all', base, ['!', ['in', ['coalesce', ['get', 'nid'], ''], ['literal', ids]]]]);
  }, mode);
  await addProbe('flip');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/${id}-flipped.png` });
  await addProbe('move');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/${id}-moved.png` });
  await addProbe('best');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/${id}-clear-side.png` });
  all.push({ ...setup, theme, view: id, errors });
  console.log(id, JSON.stringify(setup.targets));
  await ctx.close();
}
await writeFile(`${OUT}/options.json`, JSON.stringify(all, null, 2));
await browser.close();
console.log('done', all.length);
