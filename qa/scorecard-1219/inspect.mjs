// Read-only inspection of which labels the live map actually renders at chosen cameras.
// Helps tie visual findings in views/ to drawn features. Not a check and not a score.
// Run: node qa/scorecard-1219/inspect.mjs
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';

const url = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const cams = [
  { id: 'hub-8.75', zoom: 8.75, lat: 39.754289, lon: -105.001789 },
  { id: 'hub-10', zoom: 10, lat: 39.754289, lon: -105.001789 },
  { id: 'hub-12', zoom: 12, lat: 39.754289, lon: -105.001789 },
  { id: 'hub-14', zoom: 14, lat: 39.754289, lon: -105.001789 },
  { id: 'hub-16', zoom: 16, lat: 39.754289, lon: -105.001789 },
  { id: 'auraria-14', zoom: 14, lat: 39.741672, lon: -105.010795 },
  { id: 'brighton-14', zoom: 14, lat: 39.784871, lon: -104.96828 },
  { id: 'brighton-12', zoom: 12, lat: 39.784871, lon: -104.96828 },
];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: 'light' });
  const page = await context.newPage();
  await stubAnalytics(page);
  await page.goto(`${url}/?theme=light`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  for (const c of cams) {
    const actual = await page.evaluate(goTo, { ...c, expectId: null });
    const info = await page.evaluate(() => {
      const map = window.sheetsMap;
      const drawing = [...window.sheetsZooms.ids].find((id) => map.getLayer(`name-${id}`)?.minzoom < 24);
      const rendered = (layer) => (map.getLayer(layer) ? map.queryRenderedFeatures({ layers: [layer] }) : []);
      const layerIds = map.getStyle().layers.map((l) => l.id).filter((id) => new RegExp(`^(name|place|bus-number|bus-stack|hall-label|hall-label-var)-${drawing}$`).test(id));
      const out = { drawing, actual: { zoom: map.getZoom(), lat: map.getCenter().lat, lon: map.getCenter().lng }, layers: {} };
      for (const id of layerIds) {
        const feats = rendered(id);
        const names = [...new Map(feats.map((f) => {
          const p = f.properties;
          const label = p.text ?? p.label ?? p.name ?? '';
          return [label + '|' + (p.anchor ?? p.side ?? '') + '|' + JSON.stringify(f.geometry?.coordinates ?? ''), label + ' [' + (p.anchor ?? p.side ?? '') + '] @ ' + (f.geometry?.coordinates ?? []).map((n) => typeof n === 'number' ? n.toFixed(5) : n).join(',')];
        })).values()];
        out.layers[id] = names;
      }
      return out;
    });
    console.log('\n=== ' + c.id + ' zoom ' + actual.zoom + ' drawing ' + info.drawing + ' ===');
    for (const [layer, names] of Object.entries(info.layers)) {
      console.log('-- ' + layer + ' (' + names.length + ')');
      for (const n of names) console.log('   ' + n);
    }
  }
  await context.close();
} finally { await browser.close(); }
