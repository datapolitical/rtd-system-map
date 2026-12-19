// Read-only diagnostic: feature props and filters at hub-14 and perry-14.
import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
const url = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: 'dark' });
  const page = await context.newPage();
  await stubAnalytics(page);
  await page.goto(`${url}/?theme=dark`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 });
  for (const c of [
    { id: 'hub-14', zoom: 14, lat: 39.754289, lon: -105.001789 },
    { id: 'perry-14', zoom: 14, lat: 39.73472, lon: -105.039901 },
  ]) {
    await page.evaluate(goTo, { ...c, expectId: null });
    await page.waitForTimeout(1200);
    const info = await page.evaluate(() => {
      const map = window.sheetsMap;
      const n = [...window.sheetsZooms.ids].find((id) => map.getLayer(`name-${id}`)?.minzoom < 24);
      const f = map.getLayer(`name-${n}`)?.filter;
      const src = map.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
      const seen = new Set();
      const feats = [];
      for (const x of src) {
        const p = x.properties;
        const key = p.nid + '|' + p.text + '|' + p.alt + '|' + p.edge;
        if (seen.has(key)) continue; seen.add(key);
        if (!/Union|Ball Arena|Auraria|Empower|Theatre|Colfax/.test(String(p.text)) && !/Union/.test(String(p.text))) continue;
        const props = {};
        for (const [k, v] of Object.entries(p)) if (typeof v !== 'object') props[k] = typeof v === 'string' && v.length > 90 ? v.slice(0, 90) + '…' : v;
        feats.push({ props });
      }
      const ids = map.getStyle().layers.filter((l) => /^(street-name|bus-street|bus-number|bus-stack|picked-street)-/.test(l.id)).map((l) => l.id);
      const rendered = {};
      for (const id of ids) rendered[id] = map.queryRenderedFeatures({ layers: [id] }).map((x) => ({ props: { name: x.properties.name, ref: x.properties.ref, label: x.properties.label, text: x.properties.text, street: x.properties.street } })).filter((x) => JSON.stringify(x).match(/10th/i));
      const srcStreets = [];
      if (map.getSource('ground')) {
        for (const x of map.querySourceFeatures('ground', { sourceLayer: 'transportation_name' })) {
          const p = x.properties;
          const name = p.name || p.ref || '';
          if (!/10th/i.test(name)) continue;
          const g = x.geometry;
          const coord = g.type === 'LineString' ? g.coordinates[Math.floor(g.coordinates.length / 2)] : (g.coordinates?.[0]?.[0] ?? []);
          if (!Array.isArray(coord) || coord.length !== 2) continue;
          const q = map.project(coord);
          if (q.x > -50 && q.x < 440 && q.y > -50 && q.y < 894) srcStreets.push({ name, ref: p.ref, cls: p.class, sub: p.subclass, x: Math.round(q.x), y: Math.round(q.y) });
        }
      }
      const groundRendered = [];
      const sl = map.getStyle().layers.filter((l) => /street/.test(l.id) && l.id.startsWith('street-name')).map((l) => l.id);
      for (const id of sl) {
        for (const x of map.queryRenderedFeatures({ layers: [id] })) {
          if (/10th/i.test(String(x.properties.name ?? x.properties.ref ?? ''))) groundRendered.push({ layer: id, name: x.properties.name, ref: x.properties.ref });
        }
      }
      return { n, filter: f, feats, ids, rendered, srcStreets, groundRendered, streetLayers: map.getStyle().layers.filter((l) => /street/.test(l.id)).map((l) => l.id) };
    });
    console.log('\n=== ' + c.id + ' drawing ' + info.n + ' ===');
    console.log('FILTER', JSON.stringify(info.filter).slice(0, 4000));
    for (const x of info.feats) console.log('FEAT', JSON.stringify(x.props));
    console.log('LAYERIDS', JSON.stringify(info.ids));
    console.log('RENDERED', JSON.stringify(info.rendered));
    console.log('SRC_STREETS', JSON.stringify([...new Map(info.srcStreets.map((s) => [s.name + s.y, s])).values()]));
    console.log('GROUND_RENDERED', JSON.stringify([...new Set(info.groundRendered.map((g) => g.layer + ':' + g.name + ':' + g.ref))]));
    console.log('STREET_LAYERS', JSON.stringify(info.streetLayers));
  }
  await context.close();
} finally { await browser.close(); }
