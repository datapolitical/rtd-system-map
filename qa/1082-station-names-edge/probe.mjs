// Issue #1082: the z11.9 Empower Field (#86) / Ball Arena (#87) station names
// at the left screen edge. Opens the reported camera at 390x844 Chromium in
// both themes and, for each active drawing, lists every name form of those two
// stations (nid, text, anchor, boxes `bx`/`tx`), the page's own nid exclusions,
// and whether each form is rendered. Station `id` is the stable key: nids are
// per-build. Real RTD data from public/data; no production code is changed.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { openView } from './lib.mjs';

const OUT = 'qa/1082-station-names-edge';
const STATIONS = [86, 87];
const CAMERA = { id: 'empower-ball-11.9', zoom: 11.9, lat: 39.7543, lon: -105.0018 };

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
const all = [];
for (const theme of ['dark', 'light']) {
  const { ctx, page, errors } = await openView(browser, { theme, ...CAMERA });
  // The name pass runs after the tiles settle: wait until each target station's
  // forms are all either rendered or excluded, then a beat.
  await page.waitForFunction((STATIONS) => {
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
      if (!STATIONS.includes(Number(p.id))) continue;
      seen++;
      if (!excluded.has(p.nid) && !rendered.has(p.nid)) return false;
    }
    return seen > 0;
  }, STATIONS, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const read = await page.evaluate((STATIONS) => {
    const m = window.sheetsMap;
    const out = [];
    for (const l of m.getStyle().layers.filter((x) => /^name-/.test(x.id))) {
      const layer = m.getLayer(l.id);
      if (!layer || layer.minzoom > m.getZoom() + 1e-9 || layer.maxzoom < m.getZoom() - 1e-9) continue;
      const n = l.id.slice(5);
      const rendered = new Map(m.queryRenderedFeatures({ layers: [l.id] }).map((f) => [f.properties?.nid, f.properties]));
      const feats = m.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
      const seen = new Map();
      for (const f of feats) {
        const p = f.properties ?? {};
        if (!STATIONS.includes(Number(p.id)) || seen.has(p.nid)) continue;
        const pt = m.project(f.geometry.coordinates);
        const box = (v) => { const b = String(v ?? '').split(',').map(Number); return b.length === 4 && b.every(Number.isFinite) ? b.map((x, i) => Math.round(([pt.x, pt.y][i % 2] + x) * 10) / 10) : null; };
        const r = rendered.get(p.nid);
        seen.set(p.nid, { nid: p.nid, station: Number(p.id), name: p.name, text: p.text, alt: p.alt ?? null, under: p.under ?? null, anchor: p.anchor, justify: p.justify, offset: p.offset,
          point: [pt.x, pt.y].map((x) => Math.round(x * 10) / 10), bx: box(p.bx), tx: box(p.tx), rendered: !!r, renderedText: r?.text ?? null });
      }
      const filter = m.getFilter(l.id);
      const excluded = [];
      const walk = (e) => { if (!Array.isArray(e)) return; if (e[0] === 'literal' && Array.isArray(e[1])) { for (const x of e[1]) if (typeof x === 'string') excluded.push(x); return; } for (const x of e) walk(x); };
      walk(filter);
      out.push({ drawing: n, layer: l.id, excluded: [...new Set(excluded)].sort(), targets: [...seen.values()] });
    }
    return { zoom: m.getZoom(), size: [m.getContainer().clientWidth, m.getContainer().clientHeight], drawings: out };
  }, STATIONS);
  Object.assign(read, { theme, view: `${CAMERA.id}-${theme}`, errors });
  await page.screenshot({ path: `${OUT}/${CAMERA.id}-${theme}-current.png` });
  all.push(read);
  console.log(theme, JSON.stringify(read.drawings.map((d) => ({ drawing: d.drawing, targets: d.targets.map((t) => ({ nid: t.nid, station: t.station, text: t.text, alt: t.alt, under: t.under, anchor: t.anchor, point: t.point, bx: t.bx, tx: t.tx, excluded: d.excluded.includes(t.nid), rendered: t.rendered })) }))));
  await ctx.close();
}
await writeFile(`${OUT}/measurements.json`, JSON.stringify(all, null, 2));
await browser.close();
console.log('done', all.length);
