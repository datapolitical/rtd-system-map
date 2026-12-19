import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
const url = process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light' });
const page = await context.newPage();
await stubAnalytics(page);
await page.goto(`${url}/?theme=light`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 });
const cams = [
  { id: 'hub-8.75', zoom: 8.75, lat: 39.754289, lon: -105.001789 },
  { id: 'hub-10', zoom: 10, lat: 39.754289, lon: -105.001789 },
  { id: 'hub-12', zoom: 12, lat: 39.754289, lon: -105.001789 },
];
for (const c of cams) {
  await page.evaluate(goTo, { ...c, expectId: null });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const map = window.sheetsMap;
    const n = [...window.sheetsZooms.ids].find((id) => map.getLayer(`name-${id}`)?.minzoom < 24);
    const out = { n, places: {}, placeSrc: [], names: {}, ball: null, nameFilter: map.getLayer(`name-${n}`)?.filter, placeLayers: map.getStyle().layers.filter(l => /^place-/.test(l.id)).map(l => ({ id: l.id, filter: l.filter, minzoom: l.minzoom, maxzoom: l.maxzoom, props: { tf: l.layout?.['text-field'], size: l.layout?.['text-size'], allow: l.layout?.['text-allow-overlap'] } })) };
    for (const id of [`place-${n}`, `place-${n}-planned`]) {
      if (map.getLayer(id)) out.places[id] = map.queryRenderedFeatures({ layers: [id] }).map(f => ({ text: f.properties.name || f.properties.text, cls: f.properties.class, rank: f.properties.rank }));
    }
    const src = map.querySourceFeatures('ground', { sourceLayer: 'place' });
    const seen = new Set();
    for (const f of src) {
      const p = f.properties;
      const key = (p.name || p.text || '') + '|' + (p.class || '');
      if (seen.has(key)) continue; seen.add(key);
      const [lon, lat] = f.geometry.coordinates;
      const q = map.project([lon, lat]);
      if (q.x > -200 && q.x < 590 && q.y > -100 && q.y < 944) out.placeSrc.push({ name: p.name || p.text, cls: p.class, rank: p.rank, x: Math.round(q.x), y: Math.round(q.y), props: p });
    }
    for (const id of [`name-${n}`]) {
      if (map.getLayer(id)) out.names[id] = map.queryRenderedFeatures({ layers: [id] }).map(f => ({ text: f.properties.text, nid: f.properties.nid }));
    }
    for (const f of map.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer' })) {
      if (f.properties.kind === 'station' && f.properties.shape === 'name' && /Ball Arena/.test(f.properties.text)) {
        const q = map.project(f.geometry.coordinates);
        out.ball = { ...f.properties, x: Math.round(q.x), y: Math.round(q.y) };
      }
    }
    return out;
  });
  console.log('\n===', c.id, 'drawing', info.n);
  console.log('rendered places:', JSON.stringify(info.places));
  console.log('source places in/near view:', JSON.stringify(info.placeSrc.map(p => ({ name: p.name, cls: p.cls, rank: p.rank, x: p.x, y: p.y }))));
  console.log('rendered names:', JSON.stringify(info.names));
  if (info.ball) console.log('Ball Arena feature:', JSON.stringify(info.ball));
  console.log('name filter:', JSON.stringify(info.nameFilter));
  console.log('place layers:', JSON.stringify(info.placeLayers));
}
await context.close(); await browser.close();
