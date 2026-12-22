// Issue #1139: on a phone, Back closes what the rider opened (a card, search,
// the Key, Go) before it leaves the site, and a reload keeps the view.
//
// Scripts the issue's steps on a locally served build, recording the URL, what
// is open and the camera after each step, with a capture. Real built RTD data
// (public/data), 390x844 Chromium (the iPhone 14 profile's geometry, Chromium
// engine, as qa/playwright.config.mjs runs it), light and dark.
//
// Run with the dev server up: PORT=8794 node qa/back-button/check.mjs [before|after]
// Writes results-<label>.json and <label>/<step>.png beside this file.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const out = new URL('.', import.meta.url);
const label = process.argv[2] ?? 'before';
const themes = (process.argv[3] ?? 'light,dark').split(',');
await mkdir(new URL(`${label}/`, out), { recursive: true });

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];

const settled = (page) => page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.isStyleLoaded(), null, { timeout: 90_000 });
const state = (page) => page.evaluate(() => {
  const m = window.sheetsMap;
  const card = document.querySelector('#card');
  return {
    url: location.href,
    open: {
      card: card ? !card.hidden : null,
      cardTitle: card?.querySelector('#card-title')?.textContent ?? null,
      search: document.querySelector('#finder .pop') ? !document.querySelector('#finder .pop').hidden : null,
      key: document.querySelector('#key-panel') ? !document.querySelector('#key-panel').hidden : null,
      go: document.documentElement.classList.contains('go'),
      mode: document.querySelector('#mode-control [aria-pressed="true"]')?.id?.replace('-button', '') ?? null,
    },
    camera: m ? { center: m.getCenter().toArray().map((n) => +n.toFixed(5)), zoom: +m.getZoom().toFixed(2) } : null,
    history: { state: history.state, length: history.length },
  };
});
const leftSite = (page) => !page.url().startsWith(base);

let backCamera = null;
async function back(page) {
  // The camera just before Back, so the step after it can say whether Back moved the map.
  backCamera = await page.evaluate(() => (window.sheetsMap ? { center: window.sheetsMap.getCenter().toArray().map((n) => +n.toFixed(5)), zoom: +window.sheetsMap.getZoom().toFixed(2) } : null)).catch(() => null);
  await page.goBack({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
}
let themeTag = '';
async function shot(page, name) {
  const file = new URL(`${label}/${themeTag}-${name}.png`, out).pathname;
  await page.screenshot({ path: file });
  return file.slice(file.indexOf('qa/'));
}
async function step(page, scenario, id, expected, name = id) {
  const s = await state(page);
  const cameraKept = backCamera && s.camera ? JSON.stringify(backCamera) === JSON.stringify(s.camera) : null;
  backCamera = null;
  const row = { scenario, theme: themeTag, step: id, expected, url: s.url, cameraKept, open: s.open, camera: s.camera, leftSite: leftSite(page), history: s.history, shot: await shot(page, `${scenario}-${name}`) };
  results.push(row);
  console.log(`${scenario}/${id}: ${JSON.stringify({ expected, open: row.open, leftSite: row.leftSite, camera: row.camera })}`);
  return row;
}

async function openMap(page, hash = '#15/39.7459/-105.0018') {
  await page.goto(`${base}/?lang=en${hash}`, { waitUntil: 'domcontentloaded' });
  await settled(page);
  await page.waitForTimeout(1500);
}
async function freshPage(theme) {
  const ctx = await browser.newContext({ ...phone, colorScheme: theme });
  await ctx.grantPermissions(['geolocation']);
  await ctx.setGeolocation({ latitude: 39.7459, longitude: -105.0018 });
  const page = await ctx.newPage();
  page.on('pageerror', () => {});
  return { ctx, page };
}

const union = await (await fetch(`${base}/data/directory.json`)).json()
  .then((d) => d.stations.find((s) => /union station/i.test(s.name)) ?? d.stations[0]);
const [lon, lat] = union.at;
// A route the sheets draw, for a link that opens its card.
const busRoute = await (await fetch(`${base}/data/sheets.json`)).json().then((d) => d.routes?.bus?.[0]).catch(() => null);

for (const theme of themes) {
  themeTag = theme;
  // 1. A station card from a tap.
  {
    const { ctx, page } = await freshPage(theme);
    await page.goto('about:blank');
    await openMap(page, `#16/${lat}/${lon}`);
    const at = await page.evaluate(() => {
      const m = window.sheetsMap;
      const f = m.queryRenderedFeatures().find((x) => x.layer.id.startsWith('station'));
      if (!f) return null;
      const p = m.project(f.geometry.coordinates);
      return { x: p.x, y: p.y, name: f.properties.name };
    });
    if (at) await page.touchscreen.tap(at.x, at.y);
    await page.waitForFunction(() => !document.querySelector('#card').hidden, null, { timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(800);
    await step(page, 'station-card', '1-open', 'card open on the tapped station', '1-open');
    await back(page);
    await step(page, 'station-card', '2-back', 'card closed, still on the site, camera unchanged', '2-back');
    await back(page);
    await step(page, 'station-card', '3-back-again', 'left the site', '3-back-again');
    await ctx.close();
  }

  // 2. Search, pick a result, then Back twice.
  {
    const { ctx, page } = await freshPage(theme);
    await page.goto('about:blank');
    await openMap(page, '#14/39.7459/-105.0018');
    await page.locator('#search').tap();
    await page.keyboard.type('Union Station');
    await page.waitForSelector('#finder .pop:not([hidden]) .opt', { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(800);
    await step(page, 'search', '1-list-open', 'search results open', '1-list-open');
    await page.locator('#finder .opt').first().tap();
    await page.waitForFunction(() => !document.querySelector('#card').hidden, null, { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await step(page, 'search', '2-result-picked', 'result card open, search list closed', '2-result-picked');
    await back(page);
    await step(page, 'search', '3-back-once', 'card closed, still on the site', '3-back-once');
    await back(page);
    await step(page, 'search', '4-back-twice', 'left the site', '4-back-twice');
    await ctx.close();
  }

  // 2b. Back with the search list open, before a result is picked.
  {
    const { ctx, page } = await freshPage(theme);
    await page.goto('about:blank');
    await openMap(page, '#14/39.7459/-105.0018');
    await page.locator('#search').tap();
    await page.keyboard.type('Union Station');
    await page.waitForSelector('#finder .pop:not([hidden]) .opt', { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(800);
    await step(page, 'search-list', '1-open', 'search results open', '1-open');
    await back(page);
    await step(page, 'search-list', '2-back', 'search list closed, still on the site', '2-back');
    await back(page);
    await step(page, 'search-list', '3-back-again', 'left the site', '3-back-again');
    await ctx.close();
  }

  // 3. The Key.
  {
    const { ctx, page } = await freshPage(theme);
    await page.goto('about:blank');
    await openMap(page, '#14/39.7459/-105.0018');
    await page.locator('#key-toggle').tap();
    await page.waitForFunction(() => !document.querySelector('#key-panel').hidden, null, { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(800);
    await step(page, 'key', '1-open', 'Key panel open', '1-open');
    await back(page);
    await step(page, 'key', '2-back', 'Key closed, still on the site', '2-back');
    await back(page);
    await step(page, 'key', '3-back-again', 'left the site', '3-back-again');
    await ctx.close();
  }

  // 4. Go.
  {
    const { ctx, page } = await freshPage(theme);
    await page.goto('about:blank');
    await openMap(page, '#14/39.7459/-105.0018');
    await page.locator('#go-button').tap();
    await page.waitForFunction(() => document.documentElement.classList.contains('go'), null, { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await step(page, 'go', '1-open', 'Go on', '1-open');
    await back(page);
    await step(page, 'go', '2-back', 'Go off (Network), still on the site', '2-back');
    await back(page);
    await step(page, 'go', '3-back-again', 'left the site', '3-back-again');
    await ctx.close();
  }

  // 5. A deep link to a station, opened as the first page of the tab.
  {
    const { ctx, page } = await freshPage(theme);
    await page.goto('about:blank');
    await openMap(page, `#16/${lat}/${lon}`);
    await step(page, 'deep-link', '1-open', 'station view open from the link', '1-open');
    await back(page);
    await step(page, 'deep-link', '2-back', 'left the site (no trap on the first view)', '2-back');
    await ctx.close();
  }

  // 5b. A deep link that opens a route card, as the first page of the tab.
  if (busRoute) {
    const { ctx, page } = await freshPage(theme);
    await page.goto('about:blank');
    await page.goto(`${base}/?lang=en#14/${lat}/${lon}/bus/${encodeURIComponent(busRoute)}`, { waitUntil: 'domcontentloaded' });
    await settled(page);
    await page.waitForFunction(() => !document.querySelector('#card').hidden, null, { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await step(page, 'deep-link-card', '1-open', `the link's Route ${busRoute} card open`, '1-open');
    await back(page);
    await step(page, 'deep-link-card', '2-back', 'left the site (a link\'s card is the first view)', '2-back');
    await ctx.close();
  }

  // 6. A reload keeps the view.
  {
    const { ctx, page } = await freshPage(theme);
    await openMap(page, '#13.5/39.7423/-104.9921');
    const before = await state(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await settled(page);
    await page.waitForTimeout(1500);
    const after = await state(page);
    results.push({
      scenario: 'reload', theme, step: '1-reload', expected: 'same URL and camera after a reload',
      url: after.url, open: after.open, camera: after.camera, leftSite: leftSite(page),
      same: { url: before.url === after.url, camera: JSON.stringify(before.camera) === JSON.stringify(after.camera), before: before.camera },
      shot: await shot(page, 'reload-1-after'),
    });
    console.log(`reload/1-reload: ${JSON.stringify({ before: before.camera, after: after.camera, url: before.url === after.url })}`);
    await ctx.close();
  }
}

await browser.close();
await writeFile(new URL(`results-${label}.json`, out), JSON.stringify({ label, at: new Date().toISOString(), base, themes, results }, null, 2));
