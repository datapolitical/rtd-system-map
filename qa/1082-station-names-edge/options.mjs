// Issue #1082: pictures and numbers for the ways the z11.9 Empower Field (86) /
// Ball Arena (87) names could go, on the build this checkout serves.
// For each theme: current (name dropped after the page settles), cut (the page's
// own name with its edge clause removed), flipped (other side of the mark),
// moved (same side, slid inside the screen), clear-side (nearest side that is
// whole on screen and hits no other name or letter), and narrow (the two-row
// alternate form, where the drawing has one).
// Flip, move, clear-side and narrow are drawn by the real MapLibre text renderer
// from copies of the tile's own name features with only anchor/justify/offset/
// text changed; nothing is hand drawn. Real RTD data; no production code changed.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { openView } from './lib.mjs';

const OUT = 'qa/1082-station-names-edge';
const MARGIN = 4;
const ZOOM = Number(process.argv[2] ?? 11.9);
const VIEW = { id: process.argv[3] ?? 'empower-ball-11.9', zoom: ZOOM, lat: 39.7543, lon: -105.0018 };
const MATCH = ['Empower Field', 'Ball Arena'];
const THEMES = ['dark', 'light'];

const excludedOf = (f) => {
  const out = [];
  const walk = (e) => { if (!Array.isArray(e)) return; if (e[0] === 'literal' && Array.isArray(e[1])) { for (const x of e[1]) if (typeof x === 'string') out.push(x); return; } for (const x of e) walk(x); };
  walk(f);
  return [...new Set(out)].sort();
};

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
const all = [];
for (const theme of THEMES) {
  const { ctx, page, errors } = await openView(browser, { theme, ...VIEW });
  // The page's name pass runs after the tiles settle; wait until it has set the
  // edge clause for both targets (or give up after 20 s and record it).
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    const sz = window.sheetsZooms;
    let di = 0;
    for (let i = 0; i < sz.zooms.length; i++) if (m.getZoom() >= sz.zooms[i] - 1e-9) di = i;
    const n = sz.ids[di];
    const excluded = (() => { const out = []; const walk = (e) => { if (!Array.isArray(e)) return; if (e[0] === 'literal' && Array.isArray(e[1])) { for (const x of e[1]) if (typeof x === 'string') out.push(x); return; } for (const x of e) walk(x); }; walk(m.getFilter(`name-${n}`)); return new Set(out); })();
    const rendered = new Set(m.queryRenderedFeatures({ layers: [`name-${n}`] }).map((f) => f.properties?.nid));
    const feats = m.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
    let seen = 0;
    for (const f of feats) {
      const p = f.properties ?? {};
      if (![86, 87].includes(Number(p.id))) continue;
      seen++;
      if (!excluded.has(p.nid) && !rendered.has(p.nid)) return false;
    }
    return seen > 0;
  }, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);

  const setup = await page.evaluate(({ match, MARGIN }) => {
    const m = window.sheetsMap;
    const sz = window.sheetsZooms;
    let di = 0;
    for (let i = 0; i < sz.zooms.length; i++) if (m.getZoom() >= sz.zooms[i] - 1e-9) di = i;
    const n = sz.ids[di];
    const nameLayer = `name-${n}`;
    const excluded = (() => { const out = []; const walk = (e) => { if (!Array.isArray(e)) return; if (e[0] === 'literal' && Array.isArray(e[1])) { for (const x of e[1]) if (typeof x === 'string') out.push(x); return; } for (const x of e) walk(x); }; walk(m.getFilter(nameLayer)); return [...new Set(out)]; })();
    const feats = m.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
    const byNid = new Map();
    for (const f of feats) { const p = f.properties ?? {}; if (p.nid == null) continue; if (!byNid.has(p.nid)) byNid.set(p.nid, f); }
    const boxOf = (f, of = 'bx') => {
      const p = f.properties; const b = String(p[of] ?? '').split(',').map(Number);
      if (b.length !== 4 || !b.every(Number.isFinite)) return null;
      const pt = m.project(f.geometry.coordinates);
      return [pt.x + b[0], pt.y + b[1], pt.x + b[2], pt.y + b[3]];
    };
    // Other names and every letter/chip box, so a "clear side" is clear of both.
    const others = [];
    for (const [nid, f] of byNid) {
      if (match.some((t) => String(f.properties.name ?? '').toLowerCase().includes(t.toLowerCase()))) continue;
      const b = boxOf(f);
      if (b) others.push({ what: `name: ${f.properties.name}`, nid, box: b });
    }
    for (const l of m.getStyle().layers.filter((x) => /^(letter|letter-chip|letter-square)-/.test(x.id))) {
      const layer = m.getLayer(l.id);
      if (!layer || layer.minzoom > m.getZoom() + 1e-9 || layer.maxzoom < m.getZoom() - 1e-9) continue;
      const gf = m.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'letter']] });
      for (const f of gf) { const b = boxOf(f); if (b) others.push({ what: `letter: ${f.properties.text ?? f.properties.name ?? l.id}`, nid: f.properties.nid, box: b }); }
    }
    const overlap = (b) => [...new Set(others.filter((o) => o.box[0] < b[2] && o.box[2] > b[0] && o.box[1] < b[3] && o.box[3] > b[1]).map((o) => o.what))];
    const targets = [];
    for (const [nid, f] of byNid) {
      const p = f.properties;
      if (!match.some((t) => String(p.name ?? '').toLowerCase().includes(t.toLowerCase()))) continue;
      if (p.alt) continue;
      const pt = m.project(f.geometry.coordinates);
      const bx = boxOf(f);
      if (!bx) continue;
      const off = String(p.offset).split(',').map(Number);
      const a = String(p.anchor);
      const w = bx[2] - bx[0];
      const size = Math.abs(off[0]) > 0 ? Math.abs((a.includes('right') ? pt.x - bx[2] : bx[0] - pt.x) / off[0]) : 11.5;
      const flippedAnchor = a.replace('right', 'TMP').replace('left', 'right').replace('TMP', 'left');
      const flippedJustify = String(p.justify) === 'right' ? 'left' : String(p.justify) === 'left' ? 'right' : String(p.justify);
      const flippedBox = a.includes('right') ? [pt.x + (pt.x - bx[2]), bx[1], pt.x + (pt.x - bx[2]) + w, bx[3]]
        : a.includes('left') ? [pt.x - (bx[0] - pt.x) - w, bx[1], pt.x - (bx[0] - pt.x), bx[3]]
          : [pt.x - w / 2, bx[1], pt.x + w / 2, bx[3]];
      const shift = Math.max(0, MARGIN - bx[0]);
      const movedBox = [bx[0] + shift, bx[1], bx[2] + shift, bx[3]];
      const h = bx[3] - bx[1];
      const gx = Math.abs(off[0]) * size, gy = Math.abs(off[1]) * size;
      const order = ['left', 'bottom-left', 'top-left', 'bottom', 'top', 'center', 'right', 'bottom-right', 'top-right'];
      const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      const [cx, cy] = centre(bx);
      const sides = order.map((anchor) => {
        const x0 = anchor.includes('left') ? pt.x + gx : anchor.includes('right') ? pt.x - gx - w : pt.x - w / 2;
        const y0 = anchor.includes('bottom') ? pt.y - gy - h : anchor.includes('top') ? pt.y + gy : pt.y - h / 2;
        const box = [x0, y0, x0 + w, y0 + h];
        const [sx, sy] = centre(box);
        const coversMark = box[0] <= pt.x && pt.x <= box[2] && box[1] <= pt.y && pt.y <= box[3];
        return { anchor, justify: anchor.includes('left') ? 'left' : anchor.includes('right') ? 'right' : 'center', box,
          onScreen: box[0] >= 0 && box[2] <= 390 && box[1] >= 0 && box[3] <= 844, hits: overlap(box), coversMark, distance: Math.hypot(sx - cx, sy - cy) };
      }).sort((x, y) => x.distance - y.distance);
      const best = sides.find((x) => x.onScreen && x.hits.length === 0 && !x.coversMark) ?? sides.find((x) => x.onScreen && x.hits.length === 0) ?? sides.find((x) => x.onScreen);
      // The drawing's narrower alternate form of the same name, if it has one.
      const alt = [...byNid.values()].find((g) => g.properties.name === p.name && g.properties.alt && g.properties.nid !== nid);
      const narrow = alt ? { text: alt.properties.text, box: boxOf(alt), anchor: alt.properties.anchor, justify: alt.properties.justify, offset: String(alt.properties.offset).split(','), hits: overlap(boxOf(alt)), geometry: alt.geometry, properties: { ...alt.properties } } : null;
      targets.push({ nid, name: p.name, text: p.text, anchor: a, justify: p.justify, offset: off, size, point: [pt.x, pt.y], bx, flippedAnchor, flippedJustify, flippedOffset: [-off[0], off[1]], flippedBox, shift, movedBox,
        flipOverlaps: overlap(flippedBox), moveOverlaps: overlap(movedBox), best, sides: sides.map(({ anchor, box, onScreen, hits, coversMark }) => ({ anchor, box, onScreen, hits, coversMark })), bestOffset: [
          (best.anchor.includes('left') ? 1 : best.anchor.includes('right') ? -1 : 0) * gx / size,
          (best.anchor.includes('bottom') ? -1 : best.anchor.includes('top') ? 1 : 0) * gy / size], narrow,
        geometry: f.geometry, properties: { ...p } });
    }
    window.__probe1082 = { n, nameLayer, targets, rawLayer: m.getStyle().layers.find((l) => l.id === nameLayer) };
    return { drawing: n, nameLayer, excluded, targets: targets.map((t) => ({ nid: t.nid, name: t.name, text: t.text, anchor: t.anchor, justify: t.justify, offset: t.offset, point: t.point, bx: t.bx, flippedBox: t.flippedBox, shift: t.shift, movedBox: t.movedBox, flipOverlaps: t.flipOverlaps, moveOverlaps: t.moveOverlaps, best: t.best, narrow: t.narrow && { text: t.narrow.text, box: t.narrow.box, hits: t.narrow.hits } })) };
  }, { match: MATCH, MARGIN });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${VIEW.id}-${theme}-current.png` });

  // Cut: keep the page's own name, only the edge clause removed.
  await page.evaluate(() => {
    const m = window.sheetsMap;
    const n = window.__probe1082.n;
    for (const id of [`name-${n}`, `letter-${n}`, `letter-chip-${n}`, `letter-square-${n}`, `pointer-${n}`]) {
      if (!m.getLayer(id)) continue;
      const f = m.getFilter(id);
      if (!Array.isArray(f)) continue;
      const strip = (e) => Array.isArray(e) && e[0] === '!' && JSON.stringify(e).includes('"nid"');
      m.setFilter(id, f[0] === 'all' ? ['all', ...f.slice(1).filter((x) => !strip(x))] : f);
    }
  });
  // A filter change reloads the tile; wait until both names are drawn again.
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    const n = window.__probe1082.n;
    const ids = new Set(window.__probe1082.targets.map((t) => t.nid));
    const drawn = new Set(m.queryRenderedFeatures({ layers: [`name-${n}`] }).map((f) => f.properties?.nid));
    return [...ids].every((id) => drawn.has(id));
  }, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${VIEW.id}-${theme}-cut.png` });

  const addProbe = (mode) => page.evaluate((mode) => {
    const m = window.sheetsMap;
    const { nameLayer, targets, rawLayer } = window.__probe1082;
    if (m.getLayer('probe-1082')) m.removeLayer('probe-1082');
    if (m.getSource('probe-1082')) m.removeSource('probe-1082');
    const feats = targets.map((t) => {
      if (mode === 'narrow') return t.narrow ? { type: 'Feature', geometry: t.narrow.geometry, properties: { ...t.narrow.properties } } : null;
      const props = mode === 'flip' ? { ...t.properties, anchor: t.flippedAnchor, justify: t.flippedJustify, offset: t.flippedOffset }
        : mode === 'move' ? { ...t.properties, offset: [t.offset[0] + t.shift / t.size, t.offset[1]] }
          : mode === 'wrap' ? { ...t.properties }
            : { ...t.properties, anchor: t.best.anchor, justify: t.best.justify, offset: t.bestOffset };
      return { type: 'Feature', geometry: t.geometry, properties: props };
    }).filter(Boolean);
    m.addSource('probe-1082', { type: 'geojson', data: { type: 'FeatureCollection', features: feats } });
    const { layout, paint } = rawLayer;
    m.addLayer({ id: 'probe-1082', type: 'symbol', source: 'probe-1082',
      layout: { ...layout, 'text-field': ['get', 'text'], 'text-anchor': ['get', 'anchor'], 'text-justify': ['get', 'justify'], 'text-offset': ['get', 'offset'], 'text-allow-overlap': true, ...(mode === 'wrap' ? { 'text-max-width': 10 } : {}) },
      paint });
    const ids = mode === 'narrow' ? window.__probe1082.targets.filter((t) => t.narrow).map((t) => t.nid) : window.__probe1082.targets.map((t) => t.nid);
    const base = m.getFilter(nameLayer);
    m.setFilter(nameLayer, ['all', base, ['!', ['in', ['coalesce', ['get', 'nid'], ''], ['literal', ids]]]]);
  }, mode);
  for (const mode of ['flip', 'move', 'best']) {
    await addProbe(mode);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${VIEW.id}-${theme}-${{ flip: 'flipped', move: 'moved', best: 'clear-side' }[mode]}.png` });
  }
  all.push({ ...setup, theme, view: `${VIEW.id}-${theme}`, errors });
  console.log(theme, JSON.stringify(setup.targets));
  await ctx.close();
}
await writeFile(`${OUT}/options-${VIEW.id}.json`, JSON.stringify(all, null, 2));
await browser.close();
console.log('done', all.length);
