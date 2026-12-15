// Temporary diagnostic for #31: what the edge-letter pass does on a view whose
// short stubs still lack a letter. Not part of the acceptance run.
import { test, siteData } from './fixtures.mjs';
import { seededViews } from '../../lib/views.mjs';

test('edge-letter diagnostic for one seeded view', async ({ mapPage }) => {
  const views = seededViews(await siteData('routes.geojson'));
  await mapPage.goto(views[0], { settle: 1000 });
  await mapPage.jump(views[4]);
  const info = await mapPage.page.evaluate(async () => {
    const mod = await import('/js/edgeletters.js');
    const m = window.__map;
    const feats = mod.placeEdgeLetters(m);
    const drawn = m.queryRenderedFeatures({ layers: ['rail-bullets', 'rail-edge-letters'] }).map((f) => {
      const p = m.project(f.geometry.coordinates);
      return [f.properties.route, Math.round(p.x), Math.round(p.y)];
    });
    const controls = [...document.querySelectorAll('#finder,#legend,#live-button,.maplibregl-ctrl-top-left,.maplibregl-ctrl-top-right,.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right,#panel:not([hidden])')].map((el) => {
      const r = el.getBoundingClientRect();
      return [el.id || el.className, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
    });
    const rail = {};
    for (const f of m.queryRenderedFeatures({ layers: ['rail'] })) rail[f.properties.route] = (rail[f.properties.route] ?? 0) + 1;
    return { zoom: m.getZoom(), area: mod.uncovered(m), feats: feats.map((f) => f.properties.route), drawn, controls, rail };
  });
  console.log(`DIAG ${JSON.stringify(info)}`);
});
