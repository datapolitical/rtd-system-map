// #160 z9-12 follow-up: (a) real-tap selections with on-screen scan,
// (b) stepwise zoom frames across handovers at 10, 11, 12.
// Usage: node qa/160-z9-12/capture2.mjs <base> <outdir>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2];
const out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false });

const fc = JSON.parse(fs.readFileSync(new URL('../../public/data/routes.geojson', import.meta.url), 'utf8'));
function lineCoords(route, mode) {
  const f = fc.features.find((x) => x.properties.route === route && x.properties.mode === mode && (x.properties.slot ?? 0) === 0);
  if (!f) throw new Error(`no line ${route}/${mode}`);
  return f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates[0];
}
function pointAt(coords, frac) {
  const seg = []; let total = 0;
  for (let i = 1; i < coords.length; i++) { const d = Math.hypot(coords[i][0]-coords[i-1][0], coords[i][1]-coords[i-1][1]); seg.push(d); total += d; }
  let want = frac * total;
  for (let i = 1; i < coords.length; i++) {
    if (want <= seg[i-1]) { const t = seg[i-1] ? want/seg[i-1] : 0; return [coords[i-1][0]+(coords[i][0]-coords[i-1][0])*t, coords[i-1][1]+(coords[i][1]-coords[i-1][1])*t]; }
    want -= seg[i-1];
  }
  return coords[coords.length-1];
}

// Scan fractions for a point that projects inside the viewport (with margin),
// tap it for real, verify the pick. Returns the resulting pick JSON.
async function tapRoute(theme, name, startHash, route, mode, fracs) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(`${base}/?theme=${theme}#${startHash}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  const coords = lineCoords(route, mode);
  const candidates = [];
  for (const frac of fracs) {
    const pt = pointAt(coords, frac);
    const scr = await page.evaluate(([lon, lat]) => {
      const m = window.sheetsMap;
      const p = m.project([lon, lat]);
      const canvas = m.getCanvas();
      const scale = canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
      return { x: p.x / scale, y: p.y / scale, raw: [p.x, p.y], scale, w: canvas.clientWidth, h: canvas.clientHeight };
    }, pt);
    if (scr.x > 70 && scr.x < 320 && scr.y > 250 && scr.y < 600) candidates.push({ frac, ...scr });
  }
  console.log(`${name}/${theme} candidates: ${candidates.map((c) => `${c.frac}@${c.x.toFixed(0)},${c.y.toFixed(0)}`).join(' ')}`);
  if (!candidates.length) { console.log(`  NO on-screen point for ${route}`); await ctx.close(); return null; }
  // Prefer the candidate nearest vertical centre of the clear area.
  candidates.sort((a, b) => Math.abs(a.y - 430) - Math.abs(b.y - 430));
  for (const cand of candidates.slice(0, 4)) {
    await page.touchscreen.tap(cand.x, cand.y);
    await page.waitForTimeout(1800);
    const info = await page.evaluate(() => {
      const card = document.querySelector('#card');
      return { pick: window.sheetsPick ?? null, title: card?.querySelector('#card-title')?.textContent ?? '' };
    });
    console.log(`  tap frac=${cand.frac} -> pick=${JSON.stringify(info.pick)} title=${JSON.stringify(info.title)}`);
    await page.screenshot({ path: path.join(out, `${name}-${theme}.png`) });
    if (info.pick && String(info.pick.route) === String(route)) break;
    // clear selection between attempts
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
  }
  await ctx.close();
}

const railFracs = Array.from({ length: 17 }, (_, i) => 0.03 + i * 0.03);
const busFracs = Array.from({ length: 21 }, (_, i) => 0.08 + i * 0.04);
for (const theme of ['light', 'dark']) {
  await tapRoute(theme, 'sel2-railA-z10.5', '10.5/39.7536/-105.0007', 'A', 'rail', railFracs);
  await tapRoute(theme, 'sel2-railA-z11.5', '11.5/39.7536/-105.0007', 'A', 'rail', railFracs);
  await tapRoute(theme, 'sel2-bus0-z11.5', '11.5/39.72/-104.987', '0', 'bus', busFracs);
  await tapRoute(theme, 'sel2-bus0-z10.5', '10.5/39.72/-104.987', '0', 'bus', busFracs);
}

// Stepwise zoom across handovers 10 / 11 / 12 at Union and Boulder (light),
// plus Civic Center terminal appearance near 12.
async function zoomSteps(theme, place, lon, lat, from, to, step) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(`${base}/?theme=${theme}#${from}/${lat}/${lon}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  for (let z = from; z <= to + 1e-9; z += step) {
    await page.evaluate((zz) => { window.sheetsMap.jumpTo({ zoom: zz }); }, z);
    await page.waitForTimeout(700);
    const file = `seq-${place}-z${z.toFixed(2)}-${theme}.png`;
    await page.screenshot({ path: path.join(out, file) });
    console.log(file);
  }
  await ctx.close();
}
await zoomSteps('light', 'union', -105.00067, 39.7536, 9.75, 12.25, 0.25);
await zoomSteps('light', 'boulder', -105.27653, 40.01703, 9.75, 12.25, 0.25);
await zoomSteps('light', 'civic', -104.9868, 39.74106, 11.5, 12.75, 0.25);
await zoomSteps('dark', 'union', -105.00067, 39.7536, 9.9, 10.1, 0.1);

await browser.close();
console.log('done2');
