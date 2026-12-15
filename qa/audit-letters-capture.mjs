import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
// downtown centre 39.747,-105.0 approx Union 39.753,-105.0
const VIEWS=[];
const defs=[
 ['dt-z10',10,'39.75/-105.00'],['dt-z11',11,'39.75/-105.00'],['dt-z12',12,'39.75/-105.00'],['dt-z13',13,'39.75/-105.00'],['dt-z14',14,'39.75/-105.00'],['dt-z15',15,'39.75/-105.00'],['dt-z16',16,'39.75/-105.00'],
 ['union-z15',15,'39.7531/-104.999'],['union-z16',16,'39.7531/-104.999'],
 ['civic-z15',15,'39.736/-104.989'],['civic-z16',16,'39.736/-104.989'],
 ['dia-z13',13,'39.856/-104.674'],['dia-z14',14,'39.844/-104.681'],
 ['littleton-z14',14,'39.576/-105.016'],['lakewood-z14',14,'39.737/-105.082'],
 ['arvada-z14',14,'39.801/-105.088'],['aurora-z14',14,'39.709/-104.817'],
 ['eastcorr-z12',12,'39.78/-104.85'],['swcorr-z12',12,'39.65/-105.05'],
 ['colfax-z14',14,'39.740/-104.97'],['whole-z10',10,'39.75/-104.95'],
 ['dt-f11.5',11.5,'39.75/-105.00'],['dt-f12.5',12.5,'39.75/-105.00'],['dt-f13.5',13.5,'39.75/-105.00'],['dt-f14.5',14.5,'39.75/-105.00'],['dt-f15.5',15.5,'39.75/-105.00'],['union-f14.5',14.5,'39.7531/-104.999'],['union-f15.5',15.5,'39.7531/-104.999'],
];
for(const [id,z,ll] of defs){ for(const th of ['light','dark']){ VIEWS.push({id:`${id}-${th}`,url:`https://rtd-system-map.pages.dev/?theme=${th}#${z}/${ll}`});}}
await mkdir('qa/audit-letters', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const out = [];
for (const v of VIEWS) {
  const theme = v.url.includes('theme=light') ? 'light' : 'dark';
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(v.url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const m = window.sheetsMap;
    const layers = m.getStyle().layers.map((l) => l.id);
    const transit = layers.filter((id) => /bus-|rail|line/.test(id));
    let transitFeats = 0; const names = [];
    for (const id of transit) { try { const fs = m.queryRenderedFeatures({ layers: [id] }); transitFeats += fs.length; } catch {} }
    for (const id of layers.filter((x) => /name|label|place|station|stop|letter|shield/.test(x))) {
      try { for (const f of m.queryRenderedFeatures({ layers: [id] })) { const p = f.properties ?? {}; const t = p.name ?? p.text ?? p.label ?? p.route ?? p.ref; if (t) names.push({ layer: id, text: String(t), props: p }); } } catch {}
    }
    // also all layers list for fade inspection
    const fadeLayers = layers.filter(x=>/letter|line-letter|route.*name|name.*route/i.test(x));
    const opacities={};
    for(const id of fadeLayers){ try{ opacities[id]={ 'text-opacity': m.getPaintProperty(id,'text-opacity'), 'icon-opacity': m.getPaintProperty(id,'icon-opacity')}; }catch(e){opacities[id]=String(e)} }
    return { zoom: m.getZoom(), centre: m.getCenter(), transitLayers: transit.length, transitFeats, names: names.slice(0,120), fadeLayers, opacities };
  });
  if (!(info.transitFeats > 0)) throw new Error(`${v.id}: transitFeats=${info.transitFeats} not >0`);
  await page.screenshot({ path: `qa/audit-letters/${v.id}.png` });
  out.push({ ...v, ...info });
  console.log(v.id, 'transitFeats', info.transitFeats, 'zoom', info.zoom, 'names', info.names.map(n=>n.text).slice(0,12).join('|'));
  await ctx.close();
}
await writeFile('qa/audit-letters/info.json', JSON.stringify(out, null, 2));
await browser.close();
console.log('done', out.length);
