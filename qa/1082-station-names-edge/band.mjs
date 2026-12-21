// Issue #1082: the same camera across the 11-13 band on the rebuilt build.
// For each zoom, reads every name form of stations #86/#87 in each active
// drawing: text, measured box, whether the page excluded it and whether it is
// rendered. Station `id` is the stable key (nids are per-build). Real RTD data;
// no production code changed.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { openView } from './lib.mjs';

const OUT = 'qa/1082-station-names-edge';
const STATIONS = [86, 87];
const CAMERA = { lat: 39.7543, lon: -105.0018 };
const ZOOMS = [11, 11.1, 11.25, 11.5, 11.75, 11.9, 11.95, 12, 12.25, 12.5, 12.75, 13];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
const rows = [];
for (const zoom of ZOOMS) {
  const { ctx, page } = await openView(browser, { theme: 'dark', zoom, ...CAMERA });
  await page.waitForTimeout(4000);
  const row = await page.evaluate((STATIONS) => {
    const m = window.sheetsMap;
    const out = [];
    for (const l of m.getStyle().layers.filter((x) => /^name-/.test(x.id))) {
      const layer = m.getLayer(l.id);
      if (!layer || layer.minzoom > m.getZoom() + 1e-9 || layer.maxzoom < m.getZoom() - 1e-9) continue;
      const n = l.id.slice(5);
      const excluded = (() => { const o = []; const walk = (e) => { if (!Array.isArray(e)) return; if (e[0] === 'literal' && Array.isArray(e[1])) { for (const x of e[1]) if (typeof x === 'string') o.push(x); return; } for (const x of e) walk(x); }; walk(m.getFilter(l.id)); return new Set(o); })();
      const rendered = new Set(m.queryRenderedFeatures({ layers: [l.id] }).map((f) => f.properties?.nid));
      const feats = m.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
      const seen = new Set();
      for (const f of feats) {
        const p = f.properties ?? {};
        if (!STATIONS.includes(Number(p.id)) || seen.has(p.nid)) continue;
        seen.add(p.nid);
        const pt = m.project(f.geometry.coordinates);
        const b = String(p.bx ?? '').split(',').map(Number);
        if (b.length !== 4 || !b.every(Number.isFinite)) continue;
        const box = [pt.x + b[0], pt.y + b[1], pt.x + b[2], pt.y + b[3]].map((x) => Math.round(x * 10) / 10);
        out.push({ drawing: n, station: Number(p.id), nid: p.nid, text: p.text, alt: p.alt ?? null, under: p.under ?? null, box,
          onScreen: box[0] >= 0 && box[2] <= 390 && box[1] >= 0 && box[3] <= 844, excluded: excluded.has(p.nid), rendered: rendered.has(p.nid) });
      }
    }
    return { zoom: m.getZoom(), names: out };
  }, STATIONS);
  rows.push(row);
  console.log(zoom, JSON.stringify(row.names.map((x) => ({ s: x.station, d: x.drawing, nid: x.nid, text: String(x.text).replace(/\n/g, ' / '), alt: x.alt, under: x.under, box: x.box, on: x.onScreen, ex: x.excluded, r: x.rendered }))));
  await ctx.close();
}
await writeFile(`${OUT}/band.json`, JSON.stringify(rows, null, 2));
await browser.close();
console.log('done', rows.length);
