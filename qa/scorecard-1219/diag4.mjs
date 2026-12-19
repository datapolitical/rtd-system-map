// Read-only diagnostic: which layers render Sky Ridge (v37/v38) and W 10th Ave (v31/v32).
import { chromium } from '@playwright/test';
import { goTo } from '../screen/inpage.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
const url = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const theme of ['dark', 'light']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: theme });
    const page = await context.newPage();
    await stubAnalytics(page);
    await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 });
    for (const c of [
      { id: 'perry-14', zoom: 14, lat: 39.73472, lon: -105.039901, match: '10th' },
      { id: 'skyridge-14', zoom: 14, lat: 39.545363, lon: -104.869547, match: 'Sky Ridge' },
    ]) {
      await page.evaluate(goTo, { ...c, expectId: null });
      await page.waitForTimeout(1200);
      const out = await page.evaluate(({ match }) => {
        const map = window.sheetsMap;
        const style = map.getStyle();
        const textLayers = style.layers.filter((l) => l.layout && 'text-field' in l.layout).map((l) => l.id);
        const hits = [];
        for (const id of textLayers) {
          let feats;
          try { feats = map.queryRenderedFeatures({ layers: [id] }); } catch { continue; }
          for (const f of feats) {
            const p = f.properties || {};
            const s = [p.text, p.name, p.name_en, p.label, p.ref, p['name:latin']].filter((v) => typeof v === 'string').join(' | ');
            if (s.toLowerCase().includes(match.toLowerCase())) {
              hits.push({ layer: id, s, nid: p.nid, alt: p.alt, geom: f.geometry?.type, coord: f.geometry?.type === 'Point' ? f.geometry.coordinates : undefined });
            }
          }
        }
        const n = [...window.sheetsZooms.ids].find((id) => map.getLayer(`name-${id}`)?.minzoom < 24);
        const filter = JSON.stringify(map.getLayer(`name-${n}`)?.filter ?? null);
        return { n, hits, filter };
      }, { match: c.match });
      console.log(`\n### ${theme} ${c.id}`);
      console.log('N', out.n);
      console.log('HITS', JSON.stringify(out.hits, null, 1));
      console.log('NAMEFILTER', out.filter.slice(0, 1600));
    }
    await context.close();
  }
} finally { await browser.close(); }
