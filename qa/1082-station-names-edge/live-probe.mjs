// Issue #1082 on the LIVE site: the z11.9 Empower Field (#86) / Ball Arena (#87)
// station names at the left screen edge, both themes. The local probe reads this
// checkout's build; this one reads what is deployed, so it can confirm that the
// #947 fix reaches riders. Station `id` is the stable key: nids are per-build.
//   node qa/1082-station-names-edge/live-probe.mjs
import { chromium } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';
import { mkdir, writeFile } from 'node:fs/promises';

const OUT = 'qa/1082-station-names-edge/live';
const SITE = process.env.RTD_SITE_URL ?? 'https://map.chrisfnicholson.com';
const STATIONS = [86, 87];
const CAMERA = { id: 'empower-ball-11.9', zoom: 11.9, lat: 39.7543, lon: -105.0018 };
const VIEW = { width: 390, height: 844 };

const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
const all = [];
for (const theme of ['dark', 'light']) {
  const ctx = await browser.newContext({ viewport: { ...VIEW }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await quietFaults(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${SITE}/#${CAMERA.zoom}/${CAMERA.lat}/${CAMERA.lon}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  const read = await page.evaluate((STATIONS) => {
    const m = window.sheetsMap;
    const size = [m.getContainer().clientWidth, m.getContainer().clientHeight];
    // Transit is actually drawn: route lines (rail, bus, express, routes-N) have rendered features.
    const transit = m.queryRenderedFeatures().filter((f) => /^(rail|bus|express|routes)-/.test(f.layer.id)).length;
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
        const bx = box(p.bx);
        const tx = box(p.tx);
        const inside = (b) => !!b && b[0] >= 0 && b[2] <= size[0] && b[1] >= 0 && b[3] <= size[1];
        seen.set(p.nid, { nid: p.nid, station: Number(p.id), name: p.name, text: p.text, alt: p.alt ?? null, under: p.under ?? null,
          point: [pt.x, pt.y].map((x) => Math.round(x * 10) / 10), bx, tx, rendered: !!r, renderedText: r?.text ?? null, whole: inside(bx) && inside(tx) });
      }
      out.push({ drawing: n, layer: l.id, size, transit, targets: [...seen.values()] });
    }
    return { zoom: m.getZoom(), size, drawings: out };
  }, STATIONS);
  Object.assign(read, { theme, view: `${CAMERA.id}-${theme}`, site: SITE, errors });
  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/${CAMERA.id}-${theme}.png` });
  all.push(read);
  console.log(theme, JSON.stringify(read.drawings.map((d) => ({ drawing: d.drawing, transit: d.transit, size: d.size, targets: d.targets.map((t) => ({ station: t.station, text: t.text, alt: t.alt, under: t.under, bx: t.bx, tx: t.tx, rendered: t.rendered, whole: t.whole })) }))));
  await ctx.close();
}
await writeFile(`${OUT}/measurements.json`, JSON.stringify(all, null, 2));
await browser.close();
console.log('done', all.length);
