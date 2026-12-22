// Issue #1141: blocked map tiles leave a blank map with no explanation and
// never retry when the network returns. Captured on the real build, 390x844
// Chromium, light and dark, with the service worker blocked so every tile read
// is a page request the script can block and restore.
//
//   node qa/1141-network/capture.mjs --label=after [--url=http://127.0.0.1:8790/]
//
// For each theme: a reference load with the network up, then a load whose
// /tiles/ requests are all aborted (a lost network), then the same reads
// restored. The restored picture is compared pixel by pixel with the
// reference, and the waiting notice is read from the page.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { chromiumArgs } from '../perf/browser-args.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const s = a.replace(/^--/, ''), i = s.indexOf('=');
  return [i < 0 ? s : s.slice(0, i), i < 0 ? 'true' : s.slice(i + 1)];
}));
const SITE = (args.url || process.env.RTD_SITE_URL || 'http://127.0.0.1:8790/').replace(/\/?$/, '/');
const LABEL = args.label || 'after';
const THEMES = (args.themes || 'light,dark').split(',');
const OUT = new URL('.', import.meta.url).pathname;
const DIR = `${OUT}${LABEL}`;
mkdirSync(DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function context(browser, theme) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: theme,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  let tiles = 0;
  page.on('response', (r) => { if (r.url().includes('/tiles/')) tiles++; });
  return { ctx, page, errors, tiles: () => tiles };
}

const shot = async (page, name) => {
  const file = `${LABEL}/${name}.png`;
  await page.screenshot({ path: `${OUT}${file}` });
  return file;
};

const state = (page) => page.evaluate(() => ({
  sheetsReady: window.sheetsReady === true,
  notice: document.querySelector('#tile-status')?.textContent?.trim() ?? '',
  noticeShown: (() => { const el = document.querySelector('#tile-status'); return !!el && !el.hidden; })(),
  poster: document.querySelector('#poster')?.className ?? '',
}));

// How much of two phone captures is the same ink (a pixel matches when every
// channel is within 16 levels): the restored map against the reference.
async function alike(a, b) {
  const [ia, ib] = await Promise.all([loadImage(`${OUT}${a}`), loadImage(`${OUT}${b}`)]);
  const canvas = createCanvas(ia.width, ia.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(ia, 0, 0);
  const da = ctx.getImageData(0, 0, ia.width, ia.height).data;
  ctx.clearRect(0, 0, ia.width, ia.height);
  ctx.drawImage(ib, 0, 0);
  const db = ctx.getImageData(0, 0, ia.width, ia.height).data;
  let same = 0;
  for (let i = 0; i < da.length; i += 4) {
    if (Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])) <= 16) same++;
  }
  return same / (da.length / 4);
}

const results = [];
const record = (entry) => { results.push(entry); console.log(JSON.stringify(entry)); };

const browser = await chromium.launch({ args: chromiumArgs() });
try {
  // Normal loading, for the paired before/after timing: three cold loads.
  const normal = [];
  for (let i = 0; i < 3; i++) {
    const { ctx, page, errors } = await context(browser, 'light');
    const t0 = Date.now();
    await page.goto(SITE, { waitUntil: 'load', timeout: 60_000 }).catch((e) => errors.push(String(e).slice(0, 120)));
    await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 60_000 }).catch(() => {});
    normal.push(Date.now() - t0);
    await ctx.close();
  }
  normal.sort((a, b) => a - b);
  record({ label: LABEL, scenario: 'normal', ms: normal, median: normal[1] });

  for (const theme of THEMES) {
    const ref = await context(browser, theme);
    await ref.page.goto(SITE, { waitUntil: 'load', timeout: 60_000 });
    await ref.page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 60_000 }).catch(() => {});
    await sleep(1500);
    const reference = await shot(ref.page, `reference-${theme}`);
    await ref.ctx.close();

    const { ctx, page, errors, tiles } = await context(browser, theme);
    await page.route(/\/tiles\/[^/]+\.pmtiles$/, (route) => route.abort('internetdisconnected'));
    await page.goto(SITE, { waitUntil: 'load', timeout: 60_000 }).catch((e) => errors.push(String(e).slice(0, 120)));
    await sleep(8000);
    const blocked = await shot(page, `blocked-${theme}`);
    const blockedState = await state(page);
    const blockedTiles = tiles();

    await page.unroute(/\/tiles\/[^/]+\.pmtiles$/);
    const t0 = Date.now();
    let firstTile = null, ready = null;
    while (Date.now() - t0 < 20_000 && firstTile == null) {
      if (tiles() > blockedTiles) firstTile = Date.now() - t0;
      else await sleep(100);
    }
    await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 20_000 })
      .then(() => { ready = Date.now() - t0; }).catch(() => {});
    await sleep(1500);
    const restored = await shot(page, `restored-${theme}`);
    const restoredState = await state(page);
    record({
      label: LABEL, scenario: 'blocked', theme, blocked, restored,
      blockedState, restoredState, blockedTiles,
      firstTileMs: firstTile, sheetsReadyMs: ready,
      restoredAlike: Math.round((await alike(reference, restored)) * 1000) / 10,
      restoredTiles: tiles() - blockedTiles, errors: errors.slice(-4),
    });
    await ctx.close();
  }
} finally {
  await browser.close();
}
writeFileSync(`${DIR}/results.json`, JSON.stringify({ ranAt: new Date().toISOString(), site: new URL(SITE).pathname, results }, null, 1));
