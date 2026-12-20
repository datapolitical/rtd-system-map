// Issue #961 follow-up live probes: focused alert list, station-card focus after
// opening from search, and footer focus ring clipping. Read-only; writes
// qa/961-a11y/probes.json and shots/.
import { chromium, devices } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com/').replace(/\/?$/, '/');
const OUT = path.resolve('qa/961-a11y');
const SHOTS = path.join(OUT, 'shots');
await mkdir(SHOTS, { recursive: true });
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
phone.viewport = { width: 390, height: 844 };
phone.screen = { width: 390, height: 844 };
phone.deviceScaleFactor = 2;
const getJSON = async (p) => (await fetch(new URL(p, BASE))).json();
const sheets = await getJSON('/data/sheets.json');
const directory = await getJSON('/data/directory.json');
const station = sheets.stations[0];
const routeCandidate = String(directory.routes
  .filter((r) => r.mode === 'bus' && /^\d+$/.test(String(r.route)))
  .sort((a, b) => (b.wk_trips ?? 0) - (a.wk_trips ?? 0))[0]?.route ?? directory.routes.find((r) => r.mode === 'bus')?.route);
const out = { issue: 961, auditedAt: new Date().toISOString(), base: BASE, station, route: routeCandidate, checks: {}, errors: [] };
const save = async () => writeFile(path.join(OUT, 'probes.json'), JSON.stringify(out, null, 2) + '\n');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({
  ...phone, browserName: 'chromium', colorScheme: 'light', reducedMotion: 'no-preference',
  geolocation: { latitude: sheets.hub[1], longitude: sheets.hub[0] }, permissions: ['geolocation'],
});
const page = await context.newPage();
page.on('pageerror', (e) => out.errors.push(e.message));
await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
let n = 0;
const visit = async (label) => {
  const url = new URL(BASE); url.searchParams.set('qa-a11y', `961p-${label}-${++n}`);
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsAll, null, { timeout: 90000 });
  await page.waitForFunction(() => window.sheetsMap?.isStyleLoaded() && window.sheetsMap.areTilesLoaded() && !window.sheetsMap.isMoving(), null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(() => { document.getElementById('poster')?.remove(); });
  await page.waitForTimeout(250);
};
const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}-light.png`) }).then(() => `shots/${name}-light.png`);
const openSearch = async (q) => {
  await page.locator('#search').click();
  await page.locator('#search').fill(q);
  await page.waitForSelector('#search-list .opt', { timeout: 30000 });
  await page.waitForTimeout(250);
};
const resetFocus = async () => page.evaluate(() => {
  if (document.activeElement?.blur) document.activeElement.blur();
  document.body.setAttribute('tabindex', '-1');
  document.body.focus({ preventScroll: true });
  document.body.removeAttribute('tabindex');
});
const active = () => page.evaluate(() => {
  const el = document.activeElement;
  if (!el) return null;
  const s = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  return {
    tag: el.tagName.toLowerCase(), id: el.id || null, cls: typeof el.className === 'string' ? el.className : '',
    role: el.getAttribute('role'), ariaLabel: el.getAttribute('aria-label'), tabindex: el.getAttribute('tabindex'),
    text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} offset ${s.outlineOffset}`,
    focusVisible: el.matches(':focus-visible'),
  };
});

// 1. Footer #credit focused itself: ring clipping at right viewport edge.
await visit('credit');
await resetFocus();
for (let i = 0; i < 30; i++) {
  await page.keyboard.press('Tab');
  if (await page.evaluate(() => document.activeElement?.id === 'credit')) break;
}
out.checks.creditFocused = { active: await active(), shot: await shot('focus-credit') };
await save();

// 2. Station card opened from search via Enter: where is focus before/after Escape?
await visit('station-escape');
await openSearch(station);
await page.keyboard.press('Enter');
await page.waitForSelector('#card:not([hidden])', { timeout: 30000 });
await page.waitForFunction(() => document.querySelector('#card')?.classList.contains('arrival'), null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(800);
const before = await active();
const cardHiddenBefore = await page.evaluate(() => document.querySelector('#card').hidden);
await page.keyboard.press('Escape');
await page.waitForTimeout(250);
out.checks.stationEscapeAfterEnter = { before, cardHiddenBefore, after: await active(), cardHiddenAfter: await page.evaluate(() => document.querySelector('#card').hidden) };
await save();

// 3. Route card: wait for the live alert list, tab onto it, capture the focus ring.
await visit('alerts');
await openSearch(routeCandidate);
let idx = await page.evaluate((r) => [...document.querySelectorAll('#search-list .opt')].findIndex((o) => (o.getAttribute('aria-label') || '').startsWith(`Route ${r},`)), routeCandidate);
for (let i = 0; i < idx; i++) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.waitForSelector('#card:not([hidden])', { timeout: 30000 });
await page.waitForFunction(() => document.querySelector('#card')?.classList.contains('route'), null, { timeout: 15000 }).catch(() => {});
await page.waitForSelector('#card .card-alerts ul', { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(300);
const alertMeta = await page.evaluate(() => {
  const p = document.querySelector('#card .card-alerts');
  const ul = p?.querySelector('ul');
  if (!ul) return { present: false };
  const r = ul.getBoundingClientRect();
  return {
    present: true, html: p.outerHTML.slice(0, 900), role: ul.getAttribute('role'), ariaLabel: ul.getAttribute('aria-label'),
    tabindex: ul.getAttribute('tabindex'), links: ul.querySelectorAll('a[href]').length, items: ul.children.length,
    clientHeight: ul.clientHeight, scrollHeight: ul.scrollHeight,
    rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
  };
});
await resetFocus();
let tabToAlerts = null;
for (let i = 0; i < 60; i++) {
  await page.keyboard.press('Tab');
  if (await page.evaluate(() => document.activeElement?.matches('#card .card-alerts ul'))) { tabToAlerts = i + 1; break; }
}
out.checks.routeAlerts = { alertMeta, tabToAlerts, active: tabToAlerts ? await active() : null, shot: tabToAlerts ? await shot('focus-route-alerts') : null };
await save();
await save();
await context.close();
await browser.close();
await save();
console.log('wrote qa/961-a11y/probes.json');
