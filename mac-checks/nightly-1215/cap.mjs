// Nightly 2026-12-15 key 99ee25415814: letter-chip at station 64 (39.579757,-105.025175),
// drawing 0 dark z9.36. Capture exact view + probe rendered features/layers at the station.
// Usage: node mac-checks/nightly-1215/cap.mjs <outdir> <label> [base]
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const [out = 'qa/.scratch/nightly-1215', label = 'before'] = process.argv.slice(2);
const base = process.env.BASE || 'http://127.0.0.1:8788';
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const STATION = [39.579757, -105.025175];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = [];
for (const theme of ['dark', 'light']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // exact detector view: hash from new.md url (centre 39.79534,-105.01159 z9.3583)
  await page.goto(`${base}/?theme=${theme}&qa=nightly1215&tiles=loose#9.3583/39.79534/-105.01159`);
  await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  for (const wait of [1800, 5000, 10000]) {
    await page.waitForTimeout(wait);
    await page.screenshot({ path: `${out}/chip-wide-${theme}-${label}-w${wait}.png` });
    const hit = await page.evaluate((st) => { const m = window.sheetsMap; const pt = m.project([st[1], st[0]]);
      const out = {}; for (const id of ['letter-chip-0','station-0','name-0','letter-0']) { try { out[id] = m.queryRenderedFeatures(pt, { layers: [id], tolerance: 30 }).length; } catch (e) { out[id] = String(e.message); } } return out; }, STATION);
    console.log(theme, 'after', wait, 'ms hit=', JSON.stringify(hit));
  }
  await page.screenshot({ path: `${out}/chip-wide-${theme}-${label}.png` });
  const filt = await page.evaluate(() => { const m = window.sheetsMap;
    const sels = ['#finder .bar','#steps','#theme-toggle','#locate-toggle','#mode-control','#locate-status','#live-status','#live-button','#go-line','.go-panel','#key','#key-toggle','#key-panel','#credit'];
    const rects = sels.map((s) => { const el = document.querySelector(s); if (!el) return [s, null]; const r = el.getBoundingClientRect(); const c = getComputedStyle(el); return [s, [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), c.display, c.visibility, c.opacity, (el.textContent||'').trim().slice(0,30)]]; });
    return { filterChip: m.getFilter('letter-chip-0'), filterName: m.getFilter('name-0'), rects }; });
  console.log(theme, 'FILTER', JSON.stringify(filt));
  const probe = await page.evaluate((st) => {
    const m = window.sheetsMap;
    const pt = m.project([st[1], st[0]]);
    const layers = (m.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => /letter|station|^name/.test(id));
    const rendered = {};
    for (const id of layers) {
      try {
        const fs = m.queryRenderedFeatures([pt.x-30, pt.y-30, pt.x+30, pt.y+30], { layers: [id] });
        if (fs.length) rendered[id] = fs.map((f) => ({ props: f.properties, geom: f.geometry?.type }));
      } catch (e) { rendered[id] = `ERR ${e.message}`; }
    }
    const layerInfo = {};
    for (const id of layers) {
      const l = m.getLayer(id);
      if (l) layerInfo[id] = { visibility: m.getLayoutProperty(id, 'visibility'), type: l.type, minzoom: l.minzoom, maxzoom: l.maxzoom };
    }
    return { zoom: m.getZoom(), center: [m.getCenter().lat, m.getCenter().lng], pt: [pt.x, pt.y], layers, layerInfo, rendered,
      transit: m.queryRenderedFeatures({ layers: (m.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => /^rail-\d/.test(id) && !id.includes('rim')) }).length, sourceLetters: (() => { try { return m.querySourceFeatures('routes-0').filter((f) => f.properties.kind === 'letter').slice(0,3).map((f) => f.properties); } catch (e) { return String(e.message); } })() };
  }, STATION);
  report.push({ theme, probe, filt, errors: [...new Set(errors)].slice(0, 8) });
  console.log(theme, 'zoom', probe.zoom, 'layers', probe.layers.join(','), 'rendered', Object.keys(probe.rendered).join(',') || 'NONE');
  // close view centred on the station, same zoom and a nearer one
  for (const z of [9.3583, 11.5]) {
    await page.evaluate(([z, st]) => window.sheetsMap.jumpTo({ zoom: z, center: [st[1], st[0]] }), [z, STATION]);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/chip-station-z${z}-${theme}-${label}.png` });
    console.log(theme, 'station z', z);
  }
  await ctx.close();
}
writeFileSync(`${out}/probe-${label}.json`, JSON.stringify(report, null, 1));
await b.close();
