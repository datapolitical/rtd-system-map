// Issue #867: the same camera across the 11-12 band. For each zoom, reads the
// target stations' name boxes in every name layer active there, and whether
// the page actually set them. Real RTD data; no production code changed.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { openView } from './lib.mjs';

const OUT = 'qa/867-name-edge';
const CAMERA = { lat: 39.7543, lon: -105.0018 };
const ZOOMS = [11, 11.1, 11.25, 11.5, 11.75, 11.9, 11.95, 12, 12.5];
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
const rows = [];
for (const zoom of ZOOMS) {
  const { ctx, page } = await openView(browser, { theme: 'dark', zoom, ...CAMERA });
  const row = await page.evaluate(() => {
    const m = window.sheetsMap;
    const out = [];
    for (const l of m.getStyle().layers.filter((x) => /^name-/.test(x.id))) {
      const n = l.id.slice(5);
      if (m.getLayer(l.id).minzoom > m.getZoom() || m.getLayer(l.id).maxzoom < m.getZoom()) continue;
      const rendered = new Map(m.queryRenderedFeatures({ layers: [l.id] }).map((f) => [f.properties?.nid, f.properties]));
      const src = m.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
      const seen = new Map();
      for (const f of src) { const p = f.properties ?? {}; if (seen.has(p.nid) || !['14.0', '15.0'].includes(p.nid)) continue; const bx = String(p.bx ?? '').split(',').map(Number); if (bx.length !== 4) continue; const pt = m.project(f.geometry.coordinates); seen.set(p.nid, { nid: p.nid, name: p.name, anchor: p.anchor, justify: p.justify, offset: p.offset, box: [pt.x + bx[0], pt.y + bx[1], pt.x + bx[2], pt.y + bx[3]].map((v) => Math.round(v * 10) / 10), rendered: rendered.has(p.nid) }); }
      for (const v of seen.values()) out.push({ drawing: n, ...v });
    }
    return { zoom: m.getZoom(), names: out };
  });
  rows.push(row);
  console.log(zoom, JSON.stringify(row.names));
  await ctx.close();
}
await writeFile(`${OUT}/zoom-table.json`, JSON.stringify(rows, null, 2));
await browser.close();
