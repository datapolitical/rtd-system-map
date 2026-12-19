// Read-only diagnostic: explains why names rendered or not at specific cameras.
import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
const url = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 });
    const cams = [
      { id: 'hub-12', zoom: 12, lat: 39.754289, lon: -105.001789, match: /Ball Arena|Empower|Union Station|Auraria/ },
      { id: 'hub-14', zoom: 14, lat: 39.754289, lon: -105.001789, match: /Ball Arena|Empower|Union Station|Auraria/ },
      { id: 'auraria-14', zoom: 14, lat: 39.741672, lon: -105.010795, match: /Empower|Ball Arena|Auraria/ },
      { id: 'skyridge-14', zoom: 14, lat: 39.545363, lon: -104.869547, match: /Sky Ridge|Lincoln/ },
      { id: 'perry-14', zoom: 14, lat: 39.73472, lon: -105.039901, match: /Perry/ },
    ];
    for (const c of cams) {
      await page.evaluate(goTo, { id: c.id, zoom: c.zoom, lat: c.lat, lon: c.lon, expectId: null });
      await page.waitForTimeout(900);
      const info = await page.evaluate(({ match }) => {
        const map = window.sheetsMap;
        const re = new RegExp(match);
        const n = [...window.sheetsZooms.ids].find((id) => map.getLayer(`name-${id}`)?.minzoom < 24);
        const box = map.getContainer().getBoundingClientRect();
        const controls = [...document.querySelectorAll('button, .search, input, [role="search"], header, footer, .credit, .toolbar, .controls, #card, .card, nav, a')]
          .filter((el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && r.width > 0 && r.height > 0; })
          .map((el) => ({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), r: { l: Math.round(el.getBoundingClientRect().left), t: Math.round(el.getBoundingClientRect().top), r: Math.round(el.getBoundingClientRect().right), b: Math.round(el.getBoundingClientRect().bottom) } }));
        const src = map.querySourceFeatures(`sheet-${n}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
        const feats = [];
        for (const f of src) {
          const p = f.properties;
          if (!re.test(String(p.text ?? '')) || f.geometry?.type !== 'Point') continue;
          const q = map.project(f.geometry.coordinates);
          const bx = String(p.bx ?? '').split(',').map(Number);
          const b = bx.length === 4 ? { l: Math.round(q.x + bx[0]), t: Math.round(q.y + bx[1]), r: Math.round(q.x + bx[2]), b: Math.round(q.y + bx[3]) } : null;
          const covered = b ? controls.filter((c) => b.l < c.r.r && b.r > c.r.l && b.t < c.r.b && b.b > c.r.t).map((c) => c.id || c.cls || c.tag) : [];
          const off = b ? (b.l < 0 || b.t < 0 || b.r > box.width || b.b > box.height) : null;
          feats.push({ nid: p.nid, text: p.text, alt: p.alt, edge: p.edge, anchor: p.anchor, justify: p.justify, x: Math.round(q.x), y: Math.round(q.y), bx: p.bx, box: b, off, covered });
        }
        const rendered = map.queryRenderedFeatures({ layers: [`name-${n}`] }).map((f) => ({ text: f.properties.text, nid: f.properties.nid })).filter((f) => re.test(String(f.text)));
        const filter = map.getLayer(`name-${n}`)?.filter;
        const droppedLiteral = [];
        if (Array.isArray(filter)) {
          const s = JSON.stringify(filter);
          const m = s.match(/\["in","nid",\["literal",\[(.*?)\]\]\]/);
          if (m) for (const x of m[1].match(/"([^"]*)"/g) ?? []) droppedLiteral.push(x.replace(/"/g, ''));
        }
        const streets = map.getLayer(`street-name-${n}`) ? map.queryRenderedFeatures({ layers: [`street-name-${n}`] }).filter((f) => /10th/.test(String(f.properties.name ?? f.properties.ref ?? ''))).map((f) => ({ name: f.properties.name, ref: f.properties.ref })) : [];
        return { n, feats, rendered, droppedLiteral, controls, streets };
      }, { match: c.match.source });
      console.log(`\n### ${theme} ${c.id} drawing ${info.n}`);
      for (const f of info.feats) console.log('FEAT', JSON.stringify(f));
      console.log('RENDERED', JSON.stringify(info.rendered));
      console.log('DROPPED_BY_FILTER', JSON.stringify(info.droppedLiteral.filter((id) => info.feats.some((f) => String(f.nid) === id))));
      console.log('CONTROLS', JSON.stringify(info.controls));
      console.log('STREETS10', JSON.stringify(info.streets));
    }
    await context.close();
  }
} finally { await browser.close(); }
if (errors.length) console.log('ERRORS', errors);
