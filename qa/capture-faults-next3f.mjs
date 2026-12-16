import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const VIEWS = [
  { id: 'af751246baed-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#15.90/39.70207/-104.98920' },
  { id: 'af751246baed-light', url: 'https://rtd-system-map.pages.dev/?theme=light#15.90/39.70207/-104.98920' },
  { id: '66d7ce699e62-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.90/40.01558/-105.31971' },
  { id: '66d7ce699e62-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.90/40.01558/-105.31971' },
  { id: '29b51c307edd-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.90/39.56085/-104.80198' },
  { id: '29b51c307edd-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.90/39.56085/-104.80198' },
];
await mkdir('qa/faults-next3f-capture', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const out = [];
for (const v of VIEWS) {
  const theme = v.url.includes('theme=light') ? 'light' : 'dark';
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(v.url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  const info = await page.evaluate(() => {
    const m = window.sheetsMap;
    const layers = m.getStyle().layers.map((l) => l.id);
    const transit = layers.filter((id) => /bus-|rail|line/.test(id));
    let transitFeats = 0; const names = [];
    for (const id of transit) { try { const fs = m.queryRenderedFeatures({ layers: [id] }); transitFeats += fs.length; } catch {} }
    for (const id of layers.filter((x) => /name|label|place|station|stop/.test(x))) {
      try { for (const f of m.queryRenderedFeatures({ layers: [id] })) { const p = f.properties ?? {}; const t = p.name ?? p.text ?? p.label; if (t) names.push({ layer: id, text: String(t), props: p }); } } catch {}
    }
    return { zoom: m.getZoom(), centre: m.getCenter(), transitLayers: transit.length, transitFeats, names: names.slice(0, 80) };
  });
  if (!(info.transitFeats > 0)) throw new Error(`${v.id}: transitFeats=${info.transitFeats} not >0`);
  await page.screenshot({ path: `qa/faults-next3f-capture/${v.id}.png` });
  out.push({ ...v, ...info });
  console.log(v.id, 'transitFeats', info.transitFeats, 'zoom', info.zoom);
  await ctx.close();
}
await writeFile('qa/faults-next3f-capture/info.json', JSON.stringify(out, null, 2));
await browser.close();
console.log('done', out.length);
