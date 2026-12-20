// One view, one theme: what the source holds for a name pattern, where each
// placement's box lands, and which nids the runtime drop filter holds off.
// Run: node qa/947-confirm/debug.mjs [base] [zoom] [lat] [lon] [theme] [regex]
import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
const [base = 'http://localhost:8788', zoom = '14', lat = '39.754289', lon = '-105.001789', theme = 'light', wanted = 'Union Station'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
const page = await context.newPage();
await page.goto(`${base}/?theme=${theme}#${zoom}/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded() && m.loaded(); }, null, { timeout: 120000 });
const actual = await page.evaluate(goTo, { zoom: Number(zoom), lat: Number(lat), lon: Number(lon), expectId: null });
await page.waitForTimeout(2000);
const out = await page.evaluate((wanted) => {
  const map = window.sheetsMap;
  const re = new RegExp(wanted);
  const res = { layers: {}, features: [], rendered: {}, chrome: [] };
  res.sources = [];
  for (const s of Object.keys(map.getStyle().sources)) {
    if (!/^sheet-/.test(s) || !map.getSource(s)) continue;
    const src = map.getSource(s);
    const st = map.getStyle().sources[s];
    res.sources.push({ s, minzoom: src.minzoom, maxzoom: src.maxzoom, styleMin: st.minzoom, styleMax: st.maxzoom, features: map.querySourceFeatures(s).length });
    for (const x of map.querySourceFeatures(s)) {
      const p = x.properties ?? {};
      if (p.shape !== 'name' || !re.test(p.name ?? '')) continue;
      const at = map.project(x.geometry.coordinates);
      const bx = String(p.bx).split(',').map(Number);
      res.features.push({ source: s, name: p.name, nid: p.nid, anchor: p.anchor, text: p.text, under: p.under, alt: p.alt,
        at: [Math.round(at.x), Math.round(at.y)], box: [Math.round(at.x + bx[0]), Math.round(at.y + bx[1]), Math.round(at.x + bx[2]), Math.round(at.y + bx[3])] });
    }
  }
  for (const l of map.getStyle().layers) {
    if (!/^name-\d/.test(l.id)) continue;
    const f = JSON.stringify(map.getFilter(l.id) ?? []);
    const lit = /\["literal",\[([^\]]*)\]\]/.exec(f);
    res.layers[l.id] = lit ? lit[1].replace(/"/g, '') : '';
    const got = map.queryRenderedFeatures({ layers: [l.id] }).filter((x) => re.test(x.properties?.name ?? ''));
    if (got.length) res.rendered[l.id] = got.map((x) => [x.properties.name, x.properties.text]);
  }
  const box = map.getContainer().getBoundingClientRect();
  for (const sel of ['#finder .bar', '#steps', '#theme-toggle', '#locate-toggle', '#mode-control', '#locate-status', '#live-status', '#live-button', '#go-line', '#key', '#key-toggle', '#key-panel', '#credit']) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const c = getComputedStyle(el), r = el.getBoundingClientRect();
    if (el.hidden || c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) <= 0.05 || !r.width || !r.height) continue;
    res.chrome.push({ sel, rect: [Math.round(r.left - box.left), Math.round(r.top - box.top), Math.round(r.right - box.left), Math.round(r.bottom - box.top)] });
  }
  return res;
}, wanted);
const seen = new Set();
console.log('ACTUAL', JSON.stringify(actual));
console.log('CHROME', JSON.stringify(out.chrome));
console.log('SOURCES', JSON.stringify(out.sources));
for (const [k, v] of Object.entries(out.layers)) if (v) console.log('LAYER', k, 'dropped:', v);
for (const x of out.features) { const k = x.name + x.nid; if (seen.has(k)) continue; seen.add(k); console.log('FEAT', x.source, x.name, x.nid, x.anchor, 'at', x.at.join(','), 'box', x.box.join(','), 'under', x.under || '', 'alt', x.alt || ''); }
console.log('RENDERED', JSON.stringify(out.rendered));
await page.screenshot({ path: `qa/.scratch/947/debug-${zoom}-${theme}-${wanted.replace(/\W+/g, '-')}.png` });
await browser.close();
