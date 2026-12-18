// Issue #867: station names dropped whole at the screen edge (keepout edgeLabels).
// Opens each reported camera at 390x844 Chromium, measures the name boxes of the
// target stations in the active drawing, and captures the current state plus the
// same view with the page's edge clause removed (name kept, possibly cut).
// Real RTD data from public/data; no production code is changed by this script.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { openView } from './lib.mjs';

const OUT = 'qa/867-name-edge';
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

  const read = await page.evaluate(({ match }) => {
    const m = window.sheetsMap;
    const z = m.getZoom();
    const sz = window.sheetsZooms;
    let di = 0;
    for (let i = 0; i < sz.zooms.length; i++) if (z >= sz.zooms[i] - 1e-9) di = i;
    const n = sz.ids[di];
    const layer = `name-${n}`;
    const source = `sheet-${n}`;
    const feats = m.querySourceFeatures(source, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
    const seen = new Map();
    for (const f of feats) {
      const p = f.properties ?? {};
      if (p.nid == null || seen.has(p.nid)) continue;
      const bx = String(p.bx ?? '').split(',').map(Number);
      if (bx.length !== 4) continue;
      const pt = m.project(f.geometry.coordinates);
      seen.set(p.nid, { nid: p.nid, name: p.name, text: p.text, anchor: p.anchor, justify: p.justify, offset: p.offset,
        point: [pt.x, pt.y], bx, box: [pt.x + bx[0], pt.y + bx[1], pt.x + bx[2], pt.y + bx[3]] });
    }
    const filter = m.getFilter(layer);
    const dropped = [];
    const walk = (e) => { if (!Array.isArray(e)) return; if (e[0] === 'literal' && Array.isArray(e[1])) { for (const x of e[1]) if (typeof x === 'string') dropped.push(x); return; } for (const x of e) walk(x); };
    walk(filter);
    const rendered = new Set(m.queryRenderedFeatures({ layers: [layer] }).map((f) => f.properties?.nid));
    const targets = [...seen.values()].filter((s) => match.some((t) => String(s.name ?? '').toLowerCase().includes(t.toLowerCase())));
    return { zoom: z, drawing: n, layer, dropped,
      namesOnScreen: rendered.size,
      targets: targets.map((s) => ({ ...s, dropped: dropped.includes(s.nid), rendered: rendered.has(s.nid) })),
      allNames: [...seen.values()].map((s) => ({ nid: s.nid, name: s.name })) };
  }, { match: v.match });
  Object.assign(read, { theme, view: id, errors });
  await page.screenshot({ path: `${OUT}/${id}-current.png` });

  // Strip the page's own edge/keepout clause from every layer namesOffChrome filters.
  await page.evaluate(() => {
    const m = window.sheetsMap;
    const z = m.getZoom();
    const sz = window.sheetsZooms;
    let di = 0;
    for (let i = 0; i < sz.zooms.length; i++) if (z >= sz.zooms[i] - 1e-9) di = i;
    const n = sz.ids[di];
    for (const id of [`name-${n}`, `letter-${n}`, `letter-chip-${n}`, `letter-square-${n}`, `pointer-${n}`]) {
      if (!m.getLayer(id)) continue;
      const f = m.getFilter(id);
      if (!Array.isArray(f)) continue;
      const strip = (e) => Array.isArray(e) && e[0] === '!' && JSON.stringify(e).includes('"nid"');
      m.setFilter(id, f[0] === 'all' ? ['all', ...f.slice(1).filter((x) => !strip(x))] : f);
    }
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${id}-kept-cut.png` });
  read.keptRendered = await page.evaluate(() => {
    const m = window.sheetsMap;
    const z = m.getZoom();
    const sz = window.sheetsZooms;
    let di = 0;
    for (let i = 0; i < sz.zooms.length; i++) if (z >= sz.zooms[i] - 1e-9) di = i;
    const n = sz.ids[di];
    return [...new Set(m.queryRenderedFeatures({ layers: [`name-${n}`] }).map((f) => f.properties?.nid))];
  });
  all.push(read);
  console.log(id, JSON.stringify(read.targets.map((t) => ({ name: t.name, nid: t.nid, box: t.box.map((x) => Math.round(x)), point: t.point.map((x) => Math.round(x)), dropped: t.dropped, rendered: t.rendered, anchor: t.anchor, justify: t.justify, offset: t.offset }))), 'dropped', read.dropped.length, 'kept rendered', read.keptRendered.length);
  await ctx.close();
}
await writeFile(`${OUT}/measurements.json`, JSON.stringify(all, null, 2));
await browser.close();
console.log('done', all.length);
