// Probe (#582/#583): sheet-4 bus lists in source vs rendered, at z16.0 vs z16.6.
// Also runs style experiments (env EXP) to find what blocks placement:
//   EXP=allow-overlap  -> text-allow-overlap:true on bus-number-4/bus-stack-4 (+picked)
//   EXP=hide-keepstop  -> keep-off-stop-4 hidden
//   EXP=hide-keepoff   -> keep-off-4 (rail unseen marks) hidden
//   EXP=hide-others    -> hall-name-4 + place-4 hidden
// Run: PORT=8788 node qa/582-583-bus-stacks/probe.mjs [viewNames...]
import { chromium } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const BASE = (process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
const OUT = new URL('.', import.meta.url).pathname;
const EXP = process.env.EXP || '';
const VIEWS = {
  'aurora-z14': { lat: 39.75, lon: -104.819, z: 14 },
  'aurora-z16': { lat: 39.707805, lon: -104.81841, z: 16 },
  'aurora-z16.6': { lat: 39.707805, lon: -104.81841, z: 16.6 },
  'civic-z14': { lat: 39.745, lon: -104.987, z: 14 },
  'civic-z16': { lat: 39.74106, lon: -104.9868, z: 16 },
  'civic-z16.6': { lat: 39.74106, lon: -104.9868, z: 16.6 },
  'union-z14': { lat: 39.7543, lon: -105.0018, z: 14 },
  'union-z16': { lat: 39.7536, lon: -105.00067, z: 16 },
  'union-z16.6': { lat: 39.7536, lon: -105.00067, z: 16.6 },
  'boulder-z16': { lat: 40.01703, lon: -105.27653, z: 16 },
  'boulder-z16.6': { lat: 40.01703, lon: -105.27653, z: 16.6 },
};
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(VIEWS);
await mkdir(path.join(OUT, 'png'), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const out = [];
try {
  for (const name of wanted) {
    const v = VIEWS[name];
    const ctx = await browser.newContext({ viewport: { width: 390, height: Number(process.env.VH || 844) }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(process.env.DSF || 2), colorScheme: 'light', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    await page.goto(`${BASE}/?theme=light#${v.z}/${v.lat}/${v.lon}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.sheetsMap, null, { timeout: 90000 });
    await page.waitForFunction(() => window.sheetsReady && !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(1200);
    if (EXP) {
      await page.evaluate((exp) => {
        const m = window.sheetsMap;
        const hide = (id) => { if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none'); };
        const allow = (id) => { if (m.getLayer(id)) m.setLayoutProperty(id, 'text-allow-overlap', true); };
        if (exp === 'allow-overlap') for (const id of ['bus-stack-4', 'bus-number-4', 'picked-stack-4', 'picked-number-4', 'bus-stack-3', 'bus-number-3']) allow(id);
        if (exp === 'hide-keepstop') hide('keep-off-stop-4');
        if (exp === 'hide-keepoff') hide('keep-off-4');
        if (exp === 'hide-others') { hide('hall-name-4'); hide('place-4'); }
        if (exp === 'hide-all-keepers') { hide('keep-off-stop-4'); hide('keep-off-4'); hide('hall-name-4'); hide('place-4'); hide('keep-off-bus-4'); }
        if (exp === 'jump166') { m.jumpTo({ zoom: 16.6 }); }
        if (exp === 'jump166spec') {
          // spec's lists() at 16.0 first, then jump (bisecting spec vs probe)
          const layers = m.getLayersOrder().filter((id) => /^(bus-stack|bus-number|picked-stack|picked-number)(-homeless)?-4$/.test(id));
          m.queryRenderedFeatures({ layers: layers.filter((id) => m.getLayer(id)) });
          m.jumpTo({ zoom: 16.6 });
        }
        if (exp === 'lc-allow') { allow('bus-stack-4'); allow('bus-number-4'); if (m.getLayer('bus-number-4')) m.setLayoutProperty('bus-number-4', 'symbol-placement', 'line-center'); }
        if (exp === 'sp160-allow') { allow('bus-stack-4'); allow('bus-number-4'); if (m.getLayer('bus-number-4')) m.setLayoutProperty('bus-number-4', 'symbol-spacing', 160); }
      }, EXP);
      await page.waitForTimeout(EXP.startsWith('jump166') ? 5000 : 1500);
    }
    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const z = m.getZoom();
      const drawing = z >= 16 ? 4 : z >= 15 ? 3.5 : z >= 14 ? 3 : 2.5;
      const pointOf = (g) => g.type === 'Point' ? g.coordinates : g.coordinates[Math.floor(g.coordinates.length / 2)];
      const inView = (c) => { const p = m.project(c); return p.x >= -60 && p.x <= 450 && p.y >= -60 && p.y <= 904; };
      const src = `sheet-${drawing}`;
      let source = [];
      try {
        source = m.querySourceFeatures(src, { sourceLayer: '_geojsonTileLayer', filter: ['in', ['get', 'kind'], ['literal', ['bus-stack', 'bus-label']]] })
          .filter((f) => inView(pointOf(f.geometry)))
          .map((f) => ({ kind: f.properties.kind, label: f.properties.label, homeless: f.properties.homeless ?? null, px: (() => { const p = m.project(pointOf(f.geometry)); return [Math.round(p.x), Math.round(p.y)]; })() }));
      } catch (e) { source = [{ error: e.message }]; }
      const layers = m.getLayersOrder();
      const listLayers = layers.filter((l) => /(bus-stack|bus-number|picked-stack|picked-number)/.test(l));
      let rendered = [];
      try {
        rendered = m.queryRenderedFeatures({ layers: listLayers.filter((l) => m.getLayer(l)) })
          .map((f) => ({ layer: f.layer.id, kind: f.properties.kind, label: f.properties.label, px: [Math.round(m.project(pointOf(f.geometry)).x), Math.round(m.project(pointOf(f.geometry)).y)] }));
      } catch (e) { rendered = [{ error: e.message }]; }
      return { zoom: z, drawing, source, rendered };
    });
    const tag = EXP ? `${name}-${EXP}` : name;
    await page.screenshot({ path: path.join(OUT, `png/probe-${tag}.png`) });
    out.push({ name, exp: EXP, errors, ...info });
    console.log(`\n== ${tag} z=${info.zoom} drawing=${info.drawing} errors=${errors.length}`);
    console.log(' source lists in view:', info.source.length);
    for (const s of info.source) console.log(`   SRC ${s.kind} ${JSON.stringify(s.label)} homeless=${s.homeless} px=${s.px}`);
    console.log(' rendered lists:', info.rendered.length);
    for (const s of info.rendered) console.log(`   RND ${s.layer} ${JSON.stringify(s.label)} px=${s.px}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, `probe${EXP ? '-' + EXP : ''}.json`), JSON.stringify(out, null, 2));
}
