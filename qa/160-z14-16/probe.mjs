// Probe: what renders at Aurora z16/z15 and Boulder selected AB (issue #160 follow-up).
import { chromium, devices } from '@playwright/test';
const base = `http://127.0.0.1:${process.env.PORT ?? 8790}`;
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: 'light' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('ERR', e.message));
const settled = () => page.waitForFunction(() => { const m = window.sheetsMap; return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 90_000 });
await page.goto(`${base}/?theme=light#16/39.70886/-104.8188`, { waitUntil: 'domcontentloaded' });
await settled();
for (const zoom of [15, 15.5, 16]) {
  await page.evaluate((z) => { const m = window.sheetsMap; m.jumpTo({ center: [-104.8188, 39.70886], zoom: z }); }, zoom);
  await settled(); await page.waitForTimeout(800);
  const out = await page.evaluate(() => {
    const m = window.sheetsMap;
    const ids = m.getStyle().layers.filter((l) => /bus-(number|street|stack)|street-name|hall-label|stop-|landmark/.test(l.id)).map((l) => l.id);
    const vis = ids.filter((id) => !m.getLayer(id).isHidden(m.getZoom()));
    const counts = {};
    for (const id of vis) counts[id] = m.queryRenderedFeatures({ layers: [id] }).length;
    const nums = vis.filter((i) => i.includes('bus-number')).flatMap((i) => m.queryRenderedFeatures({ layers: [i] }).map((f) => f.properties.label));
    return { zoom: m.getZoom(), counts, nums: nums.slice(0, 20) };
  });
  console.log(JSON.stringify(out));
}
// Boulder with AB selected: station name layer features?
await page.goto(`${base}/?theme=light#15/40.01703/-105.27653/bus/AB`, { waitUntil: 'domcontentloaded' });
await settled(); await page.waitForTimeout(800);
const b = await page.evaluate(() => {
  const m = window.sheetsMap;
  const res = {};
  for (const id of m.getStyle().layers.filter((l) => /hall|name-|bus-number|picked/.test(l.id) && !m.getLayer(l.id).isHidden(m.getZoom())).map((l) => l.id)) {
    const fs = m.queryRenderedFeatures({ layers: [id] });
    if (fs.length) res[id] = fs.slice(0, 4).map((f) => f.properties.name ?? f.properties.label ?? f.properties.routes ?? '');
  }
  return { zoom: m.getZoom(), pick: window.sheetsPick, res };
});
console.log('BOULDER AB', JSON.stringify(b, null, 1));
await page.goto(`${base}/?theme=light#15/40.01703/-105.27653`, { waitUntil: 'domcontentloaded' });
await settled(); await page.waitForTimeout(800);
const b2 = await page.evaluate(() => {
  const m = window.sheetsMap; const res = {};
  for (const id of m.getStyle().layers.filter((l) => /hall-label|bus-number|picked/.test(l.id) && !m.getLayer(l.id).isHidden(m.getZoom())).map((l) => l.id)) {
    const fs = m.queryRenderedFeatures({ layers: [id] });
    if (fs.length) res[id] = fs.slice(0, 3).map((f) => f.properties.name ?? f.properties.label ?? '');
  }
  return res;
});
console.log('BOULDER plain', JSON.stringify(b2));
await browser.close();
