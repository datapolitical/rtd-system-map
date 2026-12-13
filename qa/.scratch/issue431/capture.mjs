// Issue #431 captures: before/after at z14, 375+390, light+dark, Network+Live.
// Usage: node capture.mjs before|after
import { chromium, devices } from '@playwright/test';
import fs from 'node:fs';

const BASE = 'http://127.0.0.1:8788';
const phase = process.argv[2] ?? 'before';
const OUT = 'qa/.scratch/issue431';
fs.mkdirSync(OUT, { recursive: true });

const VIEWS = [
  // Union Station centred. Bottom-left key covers Auraria (place) + Empower Field (station name).
  { place: 'union', hash: '#14/39.7536/-105.00067' },
  // Colfax / Civic Center area framed as in the #423 gate (15th & 17th St groups in view):
  // Arapahoe Square (place) falls in the top-right corner here.
  { place: 'colfax', hash: '#14/39.7465/-104.9925' },
];
const SIZES = [
  { w: 375, h: 667 },
  { w: 390, h: 844 },
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const phone = { ...devices['iPhone 14'], browserName: 'chromium' };
const manifest = [];

async function settlePage(page) {
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && !window.sheetsMap.isMoving() && window.sheetsMap.loaded(), null, { timeout: 90000 });
  await page.waitForTimeout(900);
  await page.waitForFunction(() => window.sheetsMap && !window.sheetsMap.isMoving() && window.sheetsMap.loaded(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(700);
}

async function keyInfo(page) {
  return page.evaluate(() => {
    const k = document.querySelector('#key');
    if (!k) return null;
    const r = k.getBoundingClientRect();
    return { slot: k.dataset.slot ?? null, off: k.classList.contains('off'), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], w: Math.round(r.width), h: Math.round(r.height) };
  }).catch(() => null);
}

for (const { w, h } of SIZES) {
  for (const theme of ['light', 'dark']) {
    for (const mode of ['network', 'live']) {
      const ctx = await browser.newContext({ ...phone, viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
      let liveReady = false;
      for (const view of VIEWS) {
        await page.goto(`${BASE}/?theme=${theme}&qa=1${view.hash}`);
        await settlePage(page);
        if (mode === 'live') {
          const pressed = await page.evaluate(() => document.querySelector('#live-button')?.getAttribute('aria-pressed'));
          if (pressed !== 'true') await page.click('#live-button');
          // Wait for the relay snapshot: alert source exists (may be non-empty citywide).
          await page.waitForFunction(() => {
            const m = window.sheetsMap;
            return m?.getSource('live-alerts') && m.getSource('live-vehicles');
          }, null, { timeout: 60000 }).catch(() => {});
          await page.waitForTimeout(2500);
          await settlePage(page);
          liveReady = await page.evaluate(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true');
        }
        // Wait briefly for the key itself (idle placement).
        await page.waitForFunction(() => {
          const k = document.querySelector('#key');
          return k && !k.classList.contains('off');
        }, null, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(500);
        const file = `${phase}-${view.place}-${w}x${h}-${theme}-${mode}.png`;
        const info = await keyInfo(page);
        await page.screenshot({ path: `${OUT}/${file}` });
        manifest.push({ file, place: view.place, size: `${w}x${h}`, theme, mode, hash: view.hash, key: info, livePressed: liveReady || mode === 'live' ? true : undefined, errors });
        console.log(file, JSON.stringify(info), errors.length ? `errors=${errors}` : '');
      }
      await ctx.close();
    }
  }
}

fs.writeFileSync(`${OUT}/manifest-${phase}.json`, JSON.stringify(manifest, null, 2));
await browser.close();
console.log(`wrote ${manifest.length} shots (${phase})`);
