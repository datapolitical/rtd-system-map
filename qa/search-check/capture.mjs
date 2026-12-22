// #1209, step 3: tap the first result for a sample of 20 and capture it.
//
// For each sampled station, route and Park-n-Ride: type its exact name, tap
// the first row, and check the map moved to it (a station or place) and its
// card opened with the right title. Captures are 390x844 Chromium, light and
// dark, in captures/.
//
// Run against the dev server: PORT=8788 npm run dev, then
//   node qa/search-check/capture.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { loadWorld, targetsOf, firstOf } from './matrix.mjs';
import { describe } from '../../public/js/search/find.js';

const base = process.env.RTD_URL ?? 'http://127.0.0.1:8788';
const HERE = new URL('./', import.meta.url);
const CAP = new URL('./captures/', HERE);
mkdirSync(CAP, { recursive: true });

const world = loadWorld();
const { index } = world;
const byKind = { station: [], route: [], place: [] };
for (const t of targetsOf(world)) byKind[t.kind].push(t);
const natural = new Intl.Collator('en', { numeric: true }).compare;
for (const list of Object.values(byKind)) list.sort((a, b) => natural(a.name, b.name));

// Evenly spaced picks, so the sample is every part of each list, not its first rows.
const spread = (list, n) => Array.from({ length: n }, (_, i) => list[Math.floor((i + 0.5) * list.length / n)]);
const sample = [...spread(byKind.station, 8), ...spread(byKind.route, 6), ...spread(byKind.place, 6)];
// Union Station is the one every rider knows: keep it, dropping the nearest other station.
const union = byKind.station.findIndex((t) => /union/i.test(t.name));
if (union >= 0 && !sample.some((t) => t.kind === 'station' && /union/i.test(t.name))) sample[3] = byKind.station[union];

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const metres = (a, b) => {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.hypot(x, y) * 6371000;
};

const rows = [];
const browser = await chromium.launch();
try {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 });
    await page.locator('#search').click();
    await page.locator('#search').fill('Union Station');
    await page.waitForFunction(() => document.querySelectorAll('#finder [role="option"]').length > 0, null, { timeout: 90_000 });
    await page.waitForTimeout(3000); // the stops file settles the list
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    for (const [i, t] of sample.entries()) {
      const expected = describe(firstOf(index, t.name)).main.trim();
      await page.locator('#search').fill(t.name);
      await page.locator('#finder [role="option"]').first().click();
      await page.waitForFunction(() => document.querySelector('#card')?.hidden === false, null, { timeout: 30_000 });
      const title = (await page.locator('#card #card-title').textContent())?.trim() ?? '';
      let moved = null;
      if (t.kind !== 'route' && t.at) {
        await page.waitForFunction(([lon, lat]) => {
          const c = window.sheetsMap?.getCenter();
          return c && Math.hypot(c.lng - lon, c.lat - lat) < 0.002;
        }, t.at, { timeout: 15_000 }).catch(() => {});
        const center = await page.evaluate(() => { const c = window.sheetsMap.getCenter(); return [c.lng, c.lat]; });
        moved = Math.round(metres(center, t.at));
      }
      const file = `${String(i + 1).padStart(2, '0')}-${t.kind}-${slug(t.name)}-${theme}.png`;
      await page.waitForTimeout(700); // the 380 ms move and the card's first paint
      await page.screenshot({ path: new URL(file, CAP).pathname });
      const ok = title === expected && (moved === null || moved < 250);
      rows.push({ target: t.name, kind: t.kind, theme, query: t.name, cardTitle: title, expected, moved, file, ok });
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme} ${t.kind} ${t.name} -> card ${JSON.stringify(title)}${moved === null ? '' : `, ${moved} m from the place`}`);
      await page.locator('#card .close').click().catch(() => {});
    }
    await page.close();
  }
} finally {
  await browser.close();
}
writeFileSync(new URL('captures.json', HERE), JSON.stringify(rows, null, 2));
const bad = rows.filter((r) => !r.ok);
console.log(`${rows.length - bad.length}/${rows.length} captures right`);
if (bad.length) process.exitCode = 1;
