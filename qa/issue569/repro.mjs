// #569 repro: real touchscreen taps on the A Line from several starting views.
// Selection is ONLY by page.touchscreen.tap at the projected screen point of a
// point on the A Line centreline (routes.geojson slot 0). The URL hash carries
// centre/zoom only -- never a pick. Usage: node repro.mjs <base> <outdir> [prefix]
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = process.argv[2];
const out = process.argv[3];
const prefix = process.argv[4] || '';
fs.mkdirSync(out, { recursive: true });

// Point at fraction f of the A Line centreline length.
const fc = JSON.parse(fs.readFileSync(new URL('../../../public/data/routes.geojson', import.meta.url), 'utf8'));
const a = fc.features.find((f) => f.properties.route === 'A' && f.properties.mode === 'rail' && f.properties.slot === 0);
const coords = a.geometry.coordinates;
const seg = [];
let total = 0;
for (let i = 1; i < coords.length; i++) {
  const d = Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]);
  seg.push(d); total += d;
}
const at = (f) => {
  let want = f * total;
  for (let i = 1; i < coords.length; i++) {
    if (want <= seg[i - 1]) {
      const t = seg[i - 1] ? want / seg[i - 1] : 0;
      return [coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1])];
    }
    want -= seg[i - 1];
  }
  return coords.at(-1);
};
// The centreline runs DEN -> Union (at(0) is the airport end).
const DEN = at(0), UNIONLL = [-105.00067, 39.7536], DENLL = [-104.673861, 39.847176], MID = at(0.5);
const UNION = at(1);
console.log('DEN-end', DEN, 'UNION-end', UNION, 'MID', MID);

const waitIdle = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && m.loaded() && !m.isMoving();
}, null, { timeout: 30000 }).catch(() => {});
const settle = async (page) => { await waitIdle(page); await page.waitForTimeout(900); await waitIdle(page); };

async function scenario(browser, theme, name, hash, tapFrac, { zoomTrip = false, placeAt = null } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`${base}/?theme=${theme}#${hash}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await settle(page);
  if (zoomTrip) {
    // Real zoom-button taps out to ~z11 and back in, then tap.
    await page.tap('#out'); await page.waitForTimeout(900); await settle(page);
    await page.tap('#out'); await page.waitForTimeout(900); await settle(page);
    const zOut = await page.evaluate(() => window.sheetsMap.getZoom());
    await page.screenshot({ path: `${out}/${prefix}zoomed-out-${theme}.png` });
    await page.tap('#in'); await page.waitForTimeout(900); await settle(page);
    await page.tap('#in'); await page.waitForTimeout(900); await settle(page);
    const zIn = await page.evaluate(() => window.sheetsMap.getZoom());
    console.log(`${name}/${theme}: zoom trip ${zOut.toFixed(2)} -> ${zIn.toFixed(2)}`);
  }
  let tapLL = at(tapFrac);
  if (!placeAt) {
    // Rider taps a visible stretch: among nearby fractions around tapFrac, take
    // the first whose projection sits well inside the screen, clear of the
    // search bar (top) and the card zone (bottom).
    const candidates = [];
    for (let f = 0.01; f <= 0.99; f += 0.0025) candidates.push({ f, ll: at(f) });
    candidates.sort((a2, b2) => Math.abs(a2.f - tapFrac) - Math.abs(b2.f - tapFrac));
    const chosen = await page.evaluate((cands) => {
      const m = window.sheetsMap;
      for (const c of cands) {
        const p = m.project(c.ll);
        if (p.x >= 50 && p.x <= 340 && p.y >= 140 && p.y <= 600) return c.ll;
      }
      return null;
    }, candidates);
    if (chosen) tapLL = chosen;
    else console.log(`  !! no candidate for ${name}/${theme} landed in the safe box; using fraction point`);
  }
  if (placeAt) {
    // Starting view only: put the tap point at a chosen screen pixel (low / high).
    await page.evaluate(([ll, px, py]) => {
      const m = window.sheetsMap;
      const p = m.project(ll);
      const c = m.unproject([m.project(m.getCenter()).x - (px - p.x), m.project(m.getCenter()).y - (py - p.y)]);
      m.jumpTo({ center: c });
    }, [tapLL, placeAt[0], placeAt[1]]);
    await settle(page);
  }
  const pt = await page.evaluate((ll) => {
    const p = window.sheetsMap.project(ll);
    return { x: p.x, y: p.y, zoom: window.sheetsMap.getZoom(), center: window.sheetsMap.getCenter().toArray() };
  }, tapLL);
  console.log(`${name}/${theme}: tap at screen (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) zoom ${pt.zoom.toFixed(2)} ll ${tapLL.map((v) => v.toFixed(5)).join(',')}`);
  await page.screenshot({ path: `${out}/${prefix}before-${name}-${theme}.png` });
  if (pt.x < 8 || pt.x > 382 || pt.y < 8 || pt.y > 836) {
    console.log(`  !! tap point off-screen, skipping tap`);
    await ctx.close();
    return { name, theme, tapped: false, pt };
  }
  await page.touchscreen.tap(pt.x, pt.y);
  // Let the card fill (directory name arrives) and keepVisible pan, then idle.
  await page.waitForTimeout(2600);
  await settle(page);
  await page.waitForTimeout(600);
  const info = await page.evaluate((ll) => {
    const m = window.sheetsMap;
    const card = document.querySelector('#card');
    const cr = card.getBoundingClientRect();
    const p = m.project(ll);
    return {
      pick: window.sheetsPick, cardHidden: card.hidden,
      cardTitle: card.querySelector('#card-title')?.textContent ?? card.querySelector('b')?.textContent ?? '',
      cardText: card.textContent.replace(/\s+/g, ' ').trim().slice(0, 160),
      cardRect: { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right },
      tapScreen: { x: p.x, y: p.y },
      zoom: m.getZoom(), center: m.getCenter().toArray(), hash: location.hash,
    };
  }, tapLL);
  console.log(`  after: pick=${JSON.stringify(info.pick)} title=${JSON.stringify(info.cardTitle)} cardTop=${info.cardRect.top.toFixed(0)} tapScreen=(${info.tapScreen.x.toFixed(1)},${info.tapScreen.y.toFixed(1)}) zoom=${info.zoom.toFixed(2)}`);
  if (errors.length) console.log('  pageerrors:', errors.slice(0, 3).join(' | '));
  await page.screenshot({ path: `${out}/${prefix}after-${name}-${theme}.png` });
  await ctx.close();
  return { name, theme, tapped: true, pt, info };
}

const browser = await chromium.launch({ headless: false });
const gpu = await (async () => {
  const p = await browser.newPage();
  const s = await p.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return 'no-webgl';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  await p.close();
  return s;
})();
console.log('GPU renderer:', gpu);

const themes = (process.env.THEMES || 'light,dark').split(',');
const results = [];
for (const theme of themes) {
  // Centre on the line just out of Union Station (the line leaves it hard NE,
  // so centring on the station point itself puts the line's end off-edge).
  const uNear = at(0.97);
  results.push(await scenario(browser, theme, 'union-z13', `13/${uNear[1].toFixed(4)}/${uNear[0].toFixed(4)}`, 0.965));
  results.push(await scenario(browser, theme, 'den-z13', `13/${DENLL[1].toFixed(4)}/${DENLL[0].toFixed(4)}`, 0.035));
  results.push(await scenario(browser, theme, 'mid-z13.5', `13.5/${MID[1].toFixed(4)}/${MID[0].toFixed(4)}`, 0.505));
  results.push(await scenario(browser, theme, 'zoomtrip', `13/${uNear[1].toFixed(4)}/${uNear[0].toFixed(4)}`, 0.965, { zoomTrip: true }));
  results.push(await scenario(browser, theme, 'lowtap-z13', `13/${UNIONLL[1].toFixed(4)}/${UNIONLL[0].toFixed(4)}`, 0.955, { placeAt: [170, 700] }));
  results.push(await scenario(browser, theme, 'hightap-z13', `13/${DENLL[1].toFixed(4)}/${DENLL[0].toFixed(4)}`, 0.045, { placeAt: [220, 120] }));
}
await browser.close();
fs.writeFileSync(`${out}/${prefix}results.json`, JSON.stringify({ gpu, results }, null, 1));
console.log('done ->', out);
