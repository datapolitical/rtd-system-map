// Before/after phone captures for #928 (the route-number stack on S Broadway at
// zoom 12). 390x664 CSS px, Chromium (iPhone 14 profile), light and dark, from a
// local dev server or --base URL. Run:
//   node qa/928-number-stack/capture.mjs --out qa/928-number-stack/after
import { mkdir } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const base = opt('--base') ?? process.env.RTD_SITE_URL ?? 'http://127.0.0.1:8788/';
const out = new URL(`./${opt('--out') ?? 'after'}/`, import.meta.url);
// The scorecard's downtown view; the Broadway list sits low in it.
const VIEW = { zoom: 12, lat: 39.7529, lon: -105.0002 };
// Around the list: the old two-row stack at (277, 550) and wherever the fix
// sets the street's list instead.
const CLIP = { x: 210, y: 430, width: 130, height: 200 };

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ ...phone, colorScheme: theme });
  const page = await context.newPage();
  await quietFaults(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}#${VIEW.zoom}/${VIEW.lat}/${VIEW.lon}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120_000 });
  await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 120_000 }).catch(() => {});
  await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const lists = await page.evaluate(() => window.sheetsMap.queryRenderedFeatures({ layers: ['bus-number-2', 'bus-stack-2'] })
    .map((f) => ({ layer: f.layer.id, label: f.properties.label })));
  await page.screenshot({ path: new URL(`downtown-${theme}.png`, out).pathname });
  await page.screenshot({ path: new URL(`number-stack-${theme}.png`, out).pathname, clip: CLIP });
  console.log(`${theme}: ${lists.map((l) => `${l.layer} ${JSON.stringify(l.label)}`).join(' | ')} errors=${errors.length}`);
  await context.close();
}
await browser.close();
