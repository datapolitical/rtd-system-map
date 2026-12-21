// Search captures for #965: type a place into the box and photograph the list.
//
//   node qa/965-search/capture.mjs <tag> [base] [query...]
//
// Writes qa/965-search/<tag>-<theme>-<n>.png at 390x844, Chromium, light and dark.
// The first run against a build without landmarks is the "before" set.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [tag = 'before', base = 'http://localhost:8788', ...rest] = process.argv.slice(2);
const queries = rest.length ? rest : ['Coors Field', 'Denver Zoo', 'Denver International Airport', 'Downtown', 'Empower Field at Mile High'];
const out = path.join(ROOT, 'qa', '965-search');
fs.mkdirSync(out, { recursive: true });

const { chromium } = await import('@playwright/test');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    // TILES=loose for a local build whose packed archive names are not the ones the page
    // stamps (a recut); the deployed site needs nothing.
    await page.goto(`${base}/?theme=${theme}${process.env.TILES ? `&tiles=${process.env.TILES}` : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 120000 });
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(800);
    // Everything search reads lands after the box first has the focus.
    const files = ['directory.json', 'facilities.geojson', 'stops.geojson', 'routes.geojson', 'landmarks.geojson'];
    const waits = files.map((f) => page.waitForResponse((r) => r.url().endsWith(`/data/${f}`), { timeout: 60000 }).catch(() => null));
    await page.focus('#search');
    await Promise.all(waits);
    await page.waitForTimeout(400);
    const rest = () => page.evaluate(() => new Promise((ok) => {
      const m = window.sheetsMap;
      const t = setTimeout(ok, 6000);
      const go = () => { clearTimeout(t); ok(); };
      if (m.loaded() && !m.isMoving()) setTimeout(go, 150); else m.once('idle', go);
    }));
    let n = 0;
    for (const q of queries) {
      await page.fill('#search', '');
      await page.type('#search', q, { delay: 10 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(out, `${tag}-${theme}-${n}.png`) });
      if (process.env.PICK) {
        await page.keyboard.press('Enter');
        await rest();
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(out, `${tag}-${theme}-${n}-picked.png`) });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
      }
      n++;
    }
    await context.close();
  }
} finally {
  await browser.close();
}
