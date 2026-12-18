// Probe the line-end signs at RidgeGate Parkway and Lincoln on the local build
// (#924): where each letter is drawn, and pixel captures of the two ends.
// Run: node qa/924-end-signs/probe.mjs [--base http://localhost:8788]
import { mkdir } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const BASE = opt('--base') ?? 'http://localhost:8788/';
const OUT = new URL('./', import.meta.url);
const PLACES = [
  { id: 'ridgegate', at: [-104.865803, 39.520012] },
  { id: 'lincoln', at: [-104.869547, 39.545363] },
];
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

await mkdir(new URL('./shots/', OUT), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ ...phone, colorScheme: theme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}#9/39.74/-104.99`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 90_000 });
  await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 90_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const found = await page.evaluate((places) => {
    const map = window.sheetsMap;
    const style = map.getStyle();
    const letterLayers = style.layers.filter((l) => /^letter/.test(l.id)).map((l) => l.id);
    const all = map.queryRenderedFeatures({ layers: letterLayers.filter((id) => map.getLayer(id)) });
    const out = {};
    for (const p of places) {
      const s = map.project(p.at);
      const near = all.filter((f) => {
        const q = map.project(f.geometry.coordinates);
        return Math.hypot(q.x - s.x, q.y - s.y) < 120;
      });
      out[p.id] = {
        station: [Math.round(s.x * 10) / 10, Math.round(s.y * 10) / 10],
        letters: near.map((f) => ({ layer: f.layer.id, route: f.properties.route, nid: f.properties.nid, px: f.properties.px, em: f.properties.em, held: f.properties.held, at: [Math.round(f.geometry.coordinates[0] * 1e5) / 1e5, Math.round(f.geometry.coordinates[1] * 1e5) / 1e5], screen: (() => { const q = map.project(f.geometry.coordinates); return [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10]; })() })),
      };
    }
    return { zoom: map.getZoom(), out };
  }, PLACES);
  await page.screenshot({ path: new URL(`shots/regional-${theme}.png`, OUT).pathname });
  console.log(theme, JSON.stringify(found.out, null, 1));
  console.log('errors', errors);
  await context.close();
}
await browser.close();
