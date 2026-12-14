// #160 z9-12 capture: real RTD data, / page, 390x844, light+dark.
// Zooms straddle every drawing boundary in 9-12: drawings at 10 (sheet1),
// 11 (sheet1.5), 12 (sheet2). So sample 9, 9.9, 10.1, 10.5, 10.9, 11.1, 11.5, 11.9, 12, 12.2
// Places: Union Station (hub, 6 rail lines), Civic Center (bus hall/downtown),
// Downtown Boulder (bus hall, terminal), Aurora Metro (R-line, bus hub).
// Plus selected rail (A Line tap) and selected bus (route 0 tap) at z10.5/11.5/12-ish,
// terminals at z12. Headed Chromium on real GPU; hash carries centre/zoom only,
// selections are real taps. Usage: node qa/160-z9-12/capture.mjs <base> <outdir> [prefix]
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2];
const out = process.argv[3];
const prefix = process.argv[4] || '';
fs.mkdirSync(out, { recursive: true });

const places = {
  union:     { lon: -105.00067, lat: 39.7536,  label: 'Union Station Transit Center' },
  civic:     { lon: -104.9868,  lat: 39.74106, label: 'Wade Blank Civic Center Station' },
  boulder:   { lon: -105.27653, lat: 40.01703, label: 'Downtown Boulder Station' },
  aurora:    { lon: -104.819113, lat: 39.70874, label: 'Aurora Metro Center Station' },
  downtown:  { lon: -104.99, lat: 39.74, label: 'downtown generic' },
  whole:     { lon: -105.0, lat: 39.75, label: 'whole-ish' },
};

const zooms = [9, 9.9, 10.1, 10.5, 10.9, 11.1, 11.5, 11.9, 12.1];
const hubZooms = [9.9, 10.1, 11, 11.9, 12.1]; // both sides of 10, 11, 12 handovers

const browser = await chromium.launch({ headless: false, args: ['--use-gl=angle', '--use-angle=default'] });
const gl = await (async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const r = await p.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') || c.getContext('webgl');
    if (!g) return 'no-webgl';
    const ext = g.getExtension('WEBGL_debug_renderer_info');
    return ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  await ctx.close();
  return r;
})();
console.log('GL:', gl);

async function shot(theme, name, hash) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, colorScheme: theme,
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(`${base}/?theme=${theme}#${hash}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => {
    const m = window.sheetsMap;
    return { zoom: m.getZoom(), center: m.getCenter().toArray(), pick: window.sheetsPick ?? null };
  });
  const file = `${prefix}${name}-${theme}.png`;
  await page.screenshot({ path: path.join(out, file) });
  console.log(`${file} zoom=${info.zoom.toFixed(2)} pick=${JSON.stringify(info.pick)} errs=${errs.length ? errs.join('|') : '-'}`);
  await ctx.close();
  return info;
}

// --- Matrix: hubs at handover zooms, both themes ---
for (const theme of ['light', 'dark']) {
  for (const [key, pl] of Object.entries(places)) {
    if (key === 'whole' || key === 'downtown') continue;
    for (const z of hubZooms) {
      await shot(theme, `${key}-z${z}`, `${z}/${pl.lat}/${pl.lon}`);
    }
  }
  // whole network at z9
  await shot(theme, 'whole-z9', `9/${places.whole.lat}/${places.whole.lon}`);
  await shot(theme, 'whole-z10', `10/${places.whole.lat}/${places.whole.lon}`);
  await shot(theme, 'downtown-z10.5', `10.5/${places.downtown.lat}/${places.downtown.lon}`);
  await shot(theme, 'downtown-z11.5', `11.5/${places.downtown.lat}/${places.downtown.lon}`);
}

// --- Mid-band zooms at Union (in-between frames) ---
for (const theme of ['light', 'dark']) {
  for (const z of [9, 10.5, 11.1, 11.5]) {
    await shot(theme, `union-mid-z${z}`, `${z}/${places.union.lat}/${places.union.lon}`);
  }
}

// --- Selected rail: real tap on A Line (route 0 line in routes.geojson) ---
// and selected bus: route 0 Broadway. Tap the projected point of a point on
// each line's centreline inside the current view.
const fc = JSON.parse(fs.readFileSync(new URL('../../public/data/routes.geojson', import.meta.url), 'utf8'));
function linePoint(route, mode, frac) {
  const f = fc.features.find((x) => x.properties.route === route && x.properties.mode === mode && (x.properties.slot ?? 0) === 0);
  if (!f) return null;
  const coords = f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates[0];
  let total = 0; const seg = [];
  for (let i = 1; i < coords.length; i++) { const d = Math.hypot(coords[i][0]-coords[i-1][0], coords[i][1]-coords[i-1][1]); seg.push(d); total += d; }
  let want = frac * total;
  for (let i = 1; i < coords.length; i++) {
    if (want <= seg[i-1]) { const t = seg[i-1] ? want/seg[i-1] : 0; return [coords[i-1][0]+(coords[i][0]-coords[i-1][0])*t, coords[i-1][1]+(coords[i][1]-coords[i-1][1])*t]; }
    want -= seg[i-1];
  }
  return coords[coords.length-1];
}

async function tappedShot(theme, name, startHash, route, mode, frac) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, colorScheme: theme,
  });
  const page = await ctx.newPage();
  await page.goto(`${base}/?theme=${theme}#${startHash}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  const pt = linePoint(route, mode, frac);
  const scr = await page.evaluate(([lon, lat]) => {
    const m = window.sheetsMap;
    const p = m.project([lon, lat]);
    return { x: p.x, y: p.y, zoom: m.getZoom() };
  }, pt);
  console.log(`${name}/${theme} tap target route=${route} at screen ${scr.x.toFixed(0)},${scr.y.toFixed(0)} z=${scr.zoom.toFixed(2)}`);
  // nudge into visible area if tapped point is under card/pill: keep as-is for truth
  await page.touchscreen.tap(scr.x, scr.y);
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => {
    const m = window.sheetsMap;
    const card = document.querySelector('#card');
    return { pick: window.sheetsPick ?? null, zoom: m.getZoom(), cardHidden: card?.hidden,
      title: card?.querySelector('#card-title')?.textContent ?? '' };
  });
  const file = `${prefix}${name}-${theme}.png`;
  await page.screenshot({ path: path.join(out, file) });
  console.log(`  -> ${file} pick=${JSON.stringify(info.pick)} title=${JSON.stringify(info.title)} z=${info.zoom.toFixed(2)}`);
  await ctx.close();
  return info;
}

// A Line near Union at z10.5 and z11.5 (point ~18% along from Union end)
for (const theme of ['light', 'dark']) {
  await tappedShot(theme, 'sel-railA-z10.5', '10.5/39.7536/-105.0007', 'A', 'rail', 0.18);
  await tappedShot(theme, 'sel-railA-z11.5', '11.5/39.7536/-105.0007', 'A', 'rail', 0.18);
}
// Bus route 0 (Broadway) at z11.5 downtown and z10.5
for (const theme of ['light', 'dark']) {
  await tappedShot(theme, 'sel-bus0-z11.5', '11.5/39.72/-104.987', '0', 'bus', 0.5);
  await tappedShot(theme, 'sel-bus0-z10.5', '10.5/39.72/-104.987', '0', 'bus', 0.5);
}

await browser.close();
console.log('done');
