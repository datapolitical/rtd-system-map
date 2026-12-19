// Read-only diagnostic: the two W 10th Ave labels at Perry (v31 dark / v32 light).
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
    await page.evaluate(goTo, { id: 'perry-14', zoom: 14, lat: 39.73472, lon: -105.039901, expectId: null });
    for (const delay of [0, 400, 1200]) {
      await page.waitForTimeout(delay);
      const out = await page.evaluate(() => {
        const map = window.sheetsMap;
        const layers = map.getStyle().layers;
        const rendered = [];
        for (const l of layers) {
          let f;
          try { f = map.queryRenderedFeatures({ layers: [l.id] }); } catch { continue; }
          for (const x of f) {
            const p = x.properties || {};
            const s = [p.text, p.name, p.label, p.ref].filter((v) => typeof v === 'string').join(' | ');
            if (/10th/i.test(s)) rendered.push({ layer: l.id, s, type: l.type, under: x.geometry?.type });
          }
        }
        // features at the point of the struck label (x~237,y~470)
        const at = map.queryRenderedFeatures([[217, 465], [257, 476]]).map((x) => ({ layer: x.layer.id, s: [x.properties?.text, x.properties?.name, x.properties?.label, x.properties?.ref].filter(Boolean).join('|') }));
        const src = [];
        for (const id of window.sheetsZooms.ids) {
          const srcId = `sheet-${id}`;
          if (!map.getSource(srcId)) continue;
          let feats;
          try { feats = map.querySourceFeatures(srcId, { sourceLayer: '_geojsonTileLayer' }); } catch { continue; }
          for (const f of feats) {
            const p = f.properties || {};
            const s = [p.name, p.label, p.text].filter((v) => typeof v === 'string').join('|');
            if (!/10th/i.test(s)) continue;
            const coords = f.geometry?.coordinates;
            const pt = f.geometry?.type === 'LineString' ? coords[Math.floor(coords.length / 2)] : (f.geometry?.type === 'Point' ? coords : null);
            if (!pt) continue;
            const q = map.project(pt);
            if (q.x > -100 && q.x < 490 && q.y > 300 && q.y < 600) src.push({ id, kind: p.kind, shape: p.shape, text: p.text, name: p.name, label: p.label, x: Math.round(q.x), y: Math.round(q.y) });
          }
        }
        return { rendered: [...new Map(rendered.map((r) => [JSON.stringify(r), r])).values()], at: [...new Map(at.map((r) => [JSON.stringify(r), r])).values()], src };
      });
      console.log(`\n### ${theme} delay ${delay}`);
      console.log('RENDERED', JSON.stringify(out.rendered));
      console.log('AT_POINT', JSON.stringify(out.at));
      console.log('SRC', JSON.stringify(out.src));
    }
    await context.close();
  }
} finally { await browser.close(); }
