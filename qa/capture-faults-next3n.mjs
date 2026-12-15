import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const VIEWS = [
  { id: '45d2187d8f5c-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#9.36/39.79534/-105.01159' },
  { id: '45d2187d8f5c-light', url: 'https://rtd-system-map.pages.dev/?theme=light#9.36/39.79534/-105.01159' },
  { id: '4fd01c62e24b-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#11.90/39.75430/-105.00180' },
  { id: '4fd01c62e24b-light', url: 'https://rtd-system-map.pages.dev/?theme=light#11.90/39.75430/-105.00180' },
  { id: 'a4f3870766f7-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#10.84/39.74369/-104.98468' },
  { id: 'a4f3870766f7-light', url: 'https://rtd-system-map.pages.dev/?theme=light#10.84/39.74369/-104.98468' },
];
await mkdir('qa/faults-next3n-capture', { recursive: true });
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
  await page.screenshot({ path: `qa/faults-next3n-capture/${v.id}.png` });
  out.push({ ...v, ...info });
  console.log(v.id, 'transitFeats', info.transitFeats, 'zoom', info.zoom);
  await ctx.close();
}
await writeFile('qa/faults-next3n-capture/info.json', JSON.stringify(out, null, 2));
await browser.close();
console.log('done', out.length);
