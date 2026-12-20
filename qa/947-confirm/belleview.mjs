import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
const [base = 'http://localhost:8788', zoom = '14', lat = '39.62771', lon = '-104.904511', theme = 'light'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
const page = await context.newPage();
await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded() && m.loaded(); }, null, { timeout: 120000 });
await page.evaluate(goTo, { zoom: Number(zoom), lat: Number(lat), lon: Number(lon), expectId: null });
await page.waitForTimeout(2000);
const out = await page.evaluate(() => {
  const map = window.sheetsMap;
  const res = { names: [], letters: [], layers: {} };
  for (const s of Object.keys(map.getStyle().sources)) {
    if (!/^sheet-/.test(s) || !map.getSource(s)) continue;
    for (const f of map.querySourceFeatures(s)) {
      const p = f.properties ?? {};
      if (f.geometry?.type !== 'Point') continue;
      const at = map.project(f.geometry.coordinates);
      if (p.shape === 'name' && p.name === 'Belleview') {
        const bx = String(p.bx).split(',').map(Number);
        res.names.push({ s, nid: p.nid, anchor: p.anchor, at: [Math.round(at.x), Math.round(at.y)], box: [at.x + bx[0], at.y + bx[1], at.x + bx[2], at.y + bx[3]].map(Math.round) });
      }
      if (p.kind === 'letter' && p.route === 'T' && !p.small) {
        res.letters.push({ s, nid: p.nid, at: [Math.round(at.x), Math.round(at.y)], px: p.px });
      }
    }
  }
  for (const id of map.getStyle().layers.filter((l) => /^(name|letter)-\d/.test(l.id)).map((l) => l.id)) {
    const f = map.queryRenderedFeatures({ layers: [id] }).filter((x) => x.properties?.name === 'Belleview' || (x.properties?.kind === 'letter' && x.properties?.route === 'T' && !x.properties?.small));
    if (f.length) res.layers[id] = f.map((x) => [x.properties.name ?? x.properties.route, x.properties.nid ?? '']);
  }
  return res;
});
// Only the nearest few letters.
out.letters = out.letters.sort((a, b) => Math.hypot(a.at[0] - 195, a.at[1] - 422) - Math.hypot(b.at[0] - 195, b.at[1] - 422)).slice(0, 8);
console.log(JSON.stringify(out, null, 1));
await browser.close();
