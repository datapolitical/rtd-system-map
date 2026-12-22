// #1164: the layout matrix on small phones and in landscape. One page per size and
// theme, the seven states the issue names, a capture of each and the boxes of the
// controls measured in every state. Writes JSON beside the pictures.
//   node qa/small-landscape/capture.mjs before|after|live [url]
// `live` checks the deployed site (no dev server); SIZES=320x568,844x390 keeps a run to those sizes.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const label = process.argv[2];
if (!/^[a-z0-9-]+$/.test(label ?? '')) { console.error('usage: node qa/small-landscape/capture.mjs before|after|live [url]'); process.exit(64); }
const url = (process.argv[3] ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const out = `qa/small-landscape/${label}`;
await mkdir(out, { recursive: true });

const SIZES = [
  { id: '320x568', width: 320, height: 568 },
  { id: '360x740', width: 360, height: 740 },
  { id: '844x390', width: 844, height: 390 },
  { id: '390x844', width: 390, height: 844 }, // the baseline the issue says must not change
].filter((s) => !process.env.SIZES || process.env.SIZES.split(',').includes(s.id));
const CONTROLS = ['#finder .bar', '#finder .pop', '#mode-control', '#live-status', '#go-line', '#steps', '#locate-wrap', '#locate-status', '#locate-tip', '#key-toggle', '#key-panel', '#theme-toggle', '#credit', '#card', '#go-strip', '#inview', '#key'];

async function measure(page) {
  return page.evaluate((ids) => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1),
        shown: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && r.width > 0 && r.height > 0,
        scrollH: el.scrollHeight, clientH: el.clientHeight, scrollW: el.scrollWidth, clientW: el.clientWidth,
        overflowY: cs.overflowY,
      };
    };
    const vw = innerWidth, vh = innerHeight;
    const items = {};
    for (const id of ids) { const el = document.querySelector(id); if (el) items[id] = box(el); }
    const shown = Object.entries(items).filter(([, r]) => r.shown);
    const overlaps = [];
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
      const [a, ra] = shown[i], [b, rb] = shown[j];
      // a dropdown over the map and its controls is what a dropdown does; it is
      // still recorded, tagged, so the report can weigh it.
      const w = Math.min(ra.right, rb.right) - Math.max(ra.x, rb.x);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.y, rb.y);
      if (w > 0.5 && h > 0.5) {
        const pop = a === '#finder .pop' || b === '#finder .pop';
        overlaps.push({ a, b, w: +w.toFixed(1), h: +h.toFixed(1), ...(pop ? { dropdown: true } : {}) });
      }
    }
    const offscreen = shown.filter(([, r]) => r.x < -0.5 || r.y < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5).map(([id, r]) => ({ id, ...r }));
    const clipped = shown.filter(([id, r]) => (r.overflowY === 'hidden' || r.overflowY === 'visible') && (r.scrollH > r.clientH + 1 || r.scrollW > r.clientW + 1)).map(([id, r]) => ({ id, scrollH: r.scrollH, clientH: r.clientH, scrollW: r.scrollW, clientW: r.clientW }));
    return { vw, vh, items: Object.fromEntries(shown), overlaps, offscreen, clipped };
  }, CONTROLS);
}

const ready = async (page) => {
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  await page.waitForTimeout(400);
};
const settle = async (page) => {
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(350);
};
const home = (page) => page.evaluate(() => { const m = window.sheetsMap, c = m.getCenter(); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng }; });
const reset = async (page) => { await page.evaluate((h) => { window.sheetsMap.jumpTo({ zoom: h.zoom, center: [h.lon, h.lat] }); }, await home(page)); await settle(page); };

const browser = await chromium.launch({});
const results = [];
try {
  for (const size of SIZES) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: theme, serviceWorkers: 'block' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${url}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
      await ready(page);
      // A capture is only evidence if transit is actually drawn on it: count the
      // features the transit layers render, and fail rather than save a blank map.
      const drawn = await page.evaluate(() => {
        const m = window.sheetsMap;
        // Every RTD drawing layer reads one of the per-sheet sources ("sheet-<id>"); the
        // basemap reads ground/water/... instead, so this counts transit only.
        const ids = m.getStyle().layers.filter((l) => String(l.source ?? '').startsWith('sheet-')).map((l) => l.id).filter((id) => m.getLayer(id));
        let count = 0;
        for (const id of ids) { try { count += m.queryRenderedFeatures({ layers: [id] }).length; } catch {} }
        return count;
      });
      if (!drawn) throw new Error(`no transit features drawn at ${size.id} ${theme}`);
      console.log(`${size.id} ${theme}: ${drawn} transit features drawn`);
      const states = {};
      const shot = async (state) => {
        await settle(page);
        states[state] = await measure(page);
        await page.screenshot({ path: `${out}/${size.id}-${theme}-${state}.png` });
        console.log(`${size.id} ${theme} ${state}: overlaps=${JSON.stringify(states[state].overlaps)} offscreen=${JSON.stringify(states[state].offscreen.map((o) => o.id))} clipped=${JSON.stringify(states[state].clipped)}`);
      };
      await shot('opening');

      // Whole district, then back to the opening camera.
      await page.locator('#whole').click();
      await settle(page);
      await shot('whole');
      await reset(page);

      // Search open.
      await page.locator('#search').click();
      await page.locator('#search').fill('Union');
      await page.waitForSelector('#finder .opt', { timeout: 20_000 }).catch(() => {});
      await shot('search');

      // Station card, from the station result.
      const opts = page.locator('#finder .opt');
      const labels = await opts.evaluateAll((els) => els.map((e) => e.textContent));
      const stationAt = labels.findIndex((l) => /Union Station/.test(l) && /Rail station/.test(l));
      await opts.nth(stationAt < 0 ? 0 : stationAt).click();
      await page.waitForSelector('#card:not([hidden])', { timeout: 20_000 }).catch(() => {});
      await page.waitForTimeout(900);
      await shot('card');
      await page.locator('#card button.close').click().catch(() => {});
      await page.locator('#search').fill('');
      await page.locator('#finder .clear').click().catch(() => {});
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // The Key.
      await page.locator('#key-toggle').click();
      await page.waitForTimeout(400);
      await shot('key');
      await page.locator('#key-close').click();
      await page.waitForTimeout(250);

      // Live, then Go. The relay runs beside this server (npm run dev:live).
      await page.locator('#live-button').click();
      const liveMode = await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 30_000 }).then(() => true).catch(() => false);
      await page.waitForTimeout(2500);
      await shot('live');
      await page.locator('#go-button').click();
      const goMode = await page.waitForFunction(() => document.documentElement.classList.contains('go'), null, { timeout: 30_000 }).then(() => true).catch(() => false);
      await page.waitForTimeout(2500);
      await shot('go');
      const result = { size: size.id, theme, drawn, states, errors, liveMode, goMode };
      results.push(result);
      // One file per page as well, so an interrupted run keeps what it has measured.
      await writeFile(`${out}/measure-${size.id}-${theme}.json`, JSON.stringify(result, null, 2));
      console.log(`done ${size.id} ${theme}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
  await writeFile(`${out}/measure.json`, JSON.stringify(results, null, 2));
}
