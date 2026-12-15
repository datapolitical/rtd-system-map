import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const VIEWS = [
  { id: '7e4b8b554292-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#12.00/39.75430/-105.00180', zoom: 12, lat: 39.7543, lon: -105.0018 },
  { id: '7e4b8b554292-light', url: 'https://rtd-system-map.pages.dev/?theme=light#12.00/39.75430/-105.00180', zoom: 12, lat: 39.7543, lon: -105.0018 },
  { id: '80479065be7a-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#11.10/39.75800/-104.99000', zoom: 11.1, lat: 39.758, lon: -104.99 },
  { id: '80479065be7a-light', url: 'https://rtd-system-map.pages.dev/?theme=light#11.10/39.75800/-104.99000', zoom: 11.1, lat: 39.758, lon: -104.99 },
  { id: 'd18fda69beca-dark', url: 'https://rtd-system-map.pages.dev/?theme=dark#11.10/39.69000/-104.96000', zoom: 11.1, lat: 39.69, lon: -104.96 },
  { id: 'd18fda69beca-light', url: 'https://rtd-system-map.pages.dev/?theme=light#11.10/39.69000/-104.96000', zoom: 11.1, lat: 39.69, lon: -104.96 },
];
await mkdir('qa/faults-next3u-capture', { recursive: true });
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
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
      try { for (const f of m.queryRenderedFeatures({ layers: [id] })) { const p = f.properties ?? {}; const t = p.name ?? p.text ?? p.label; if (t) names.push({ layer: id, text: String(t) }); } } catch {}
    }
    return { zoom: m.getZoom(), centre: m.getCenter(), transitLayers: transit.length, transitFeats, names: names.slice(0, 100) };
  });
  if (!(info.transitFeats > 0)) throw new Error(`${v.id}: transitFeats=${info.transitFeats} not >0`);
  if (Math.abs(info.zoom - v.zoom) > 0.05) throw new Error(`${v.id}: camera zoom ${info.zoom} != ${v.zoom}`);
  if (Math.abs(info.centre.lat - v.lat) > 0.001 || Math.abs(info.centre.lng - v.lon) > 0.001) throw new Error(`${v.id}: camera centre ${info.centre.lat},${info.centre.lng} != ${v.lat},${v.lon}`);
  await page.screenshot({ path: `qa/faults-next3u-capture/${v.id}.png` });
  out.push({ ...v, ...info });
  console.log(v.id, 'transitFeats', info.transitFeats, 'zoom', info.zoom, 'centre', info.centre.lat, info.centre.lng);
  await ctx.close();
}
await writeFile('qa/faults-next3u-capture/info.json', JSON.stringify(out, null, 2));
await browser.close();
console.log('done', out.length);
