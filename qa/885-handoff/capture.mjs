// Issue #885 visual check: Union Station at the deepest drawing, light and dark, 390x844.
//
//   node qa/885-handoff/capture.mjs [--out qa/885-handoff/after]
//
// Fails a capture that drew no transit features (the shared capture guard), so a blank
// frame cannot pass as a picture of the handoff.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = (arg('url', `http://127.0.0.1:${process.env.PORT ?? 8788}`)).replace(/\/$/, '');
const OUT = path.resolve(arg('out', 'qa/885-handoff/after'));
const UNION = { lat: 39.754278, lon: -105.001775 };

const browser = await chromium.launch({ args: chromiumArgs() });
try {
  await mkdir(OUT, { recursive: true });
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 14'], browserName: undefined, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?theme=${theme}#16/${UNION.lat}/${UNION.lon}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
    await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
    await page.waitForTimeout(1500);
    const check = await page.evaluate(() => {
      const m = window.sheetsMap;
      const transit = m.getStyle().layers.filter((l) => /^(rail|bus|pair|station|stop-letter|letter|group-stop|name|route)-/.test(l.id) && m.getLayer(l.id)).map((l) => l.id);
      let n = 0;
      try { n = m.queryRenderedFeatures({ layers: transit }).length; } catch { n = -1; }
      return { zoom: m.getZoom(), drawing: window.__handoffDebug?.().active ?? null, transit: n };
    });
    if (!(check.transit > 0)) throw new Error(`${theme}: no transit features drawn (${JSON.stringify(check)})`);
    const file = path.join(OUT, `union-z16-${theme}.png`);
    await page.screenshot({ path: file });
    console.log(`${theme}: ${JSON.stringify(check)} -> ${path.relative(process.cwd(), file)}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
