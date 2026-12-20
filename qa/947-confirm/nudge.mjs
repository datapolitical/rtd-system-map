import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
const [base = 'http://localhost:8788', zoom = '14', lat = '39.743614', lon = '-105.013218', theme = 'light', nid = '14.0', sheet = '3'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
const page = await context.newPage();
await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded() && m.loaded(); }, null, { timeout: 120000 });
const read = () => page.evaluate(({ nid, sheet }) => {
  const map = window.sheetsMap;
  const layer = `name-${sheet}`;
  const f = JSON.stringify(map.getFilter(layer) ?? []);
  const lit = /\["literal",\[([^\]]*)\]\]/.exec(f);
  const dropped = lit ? lit[1].replace(/"/g, '').split(',') : [];
  const feat = map.querySourceFeatures(`sheet-${sheet}`, { filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name'], ['==', ['get', 'nid'], nid]] })[0];
  let box = null;
  if (feat) {
    const p = map.project(feat.geometry.coordinates);
    const bx = String(feat.properties.bx).split(',').map(Number);
    box = [Math.round(p.x + bx[0]), Math.round(p.y + bx[1]), Math.round(p.x + bx[2]), Math.round(p.y + bx[3])];
  }
  return { dropped: dropped.includes(nid), box, layer };
}, { nid, sheet });
const first = await read();
await page.evaluate(goTo, { zoom: Number(zoom), lat: Number(lat), lon: Number(lon), expectId: null });
const afterGo = await read();
await page.evaluate(() => window.sheetsMap.panBy([40, 0], { duration: 0 }));
await page.waitForTimeout(1500);
await page.evaluate(() => window.sheetsMap.panBy([-40, 0], { duration: 0 }));
await page.waitForTimeout(2500);
const afterNudge = await read();
console.log(JSON.stringify({ first, afterGo, afterNudge }, null, 1));
await browser.close();
