// Issue #961 supplementary live checks: keyboard focus of auto-focusable scroll regions,
// focus-ring clipping in card containers, the load-details dialog tab cycle, and Escape
// focus return from a selected card. Read-only; writes qa/961-a11y/extra.json and shots/.
import { chromium, devices } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com/').replace(/\/?$/, '/');
const OUT = path.resolve('qa/961-a11y');
const SHOTS = path.join(OUT, 'shots');
await mkdir(SHOTS, { recursive: true });
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
phone.viewport = { screen: undefined, width: 390, height: 844 };
delete phone.screen;
phone.screen = { width: 390, height: 844 };
phone.deviceScaleFactor = 2;
const getJSON = async (p) => (await fetch(new URL(p, BASE))).json();
const sheets = await getJSON('/data/sheets.json');
const directory = await getJSON('/data/directory.json');
const station = sheets.stations[0];
const routeCandidate = String(directory.routes
  .filter((r) => r.mode === 'bus' && /^\d+$/.test(String(r.route)))
  .sort((a, b) => (b.wk_trips ?? 0) - (a.wk_trips ?? 0))[0]?.route ?? directory.routes.find((r) => r.mode === 'bus')?.route);

const out = { issue: 961, auditedAt: new Date().toISOString(), base: BASE, station, route: routeCandidate, states: [], checks: {}, errors: [] };
const save = async () => writeFile(path.join(OUT, 'extra.json'), JSON.stringify(out, null, 2) + '\n');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({
  ...phone, browserName: 'chromium', colorScheme: 'light', reducedMotion: 'no-preference',
  geolocation: { latitude: sheets.hub[1], longitude: sheets.hub[0] }, permissions: ['geolocation'],
});
const page = await context.newPage();
await page.addInitScript(() => {
  window.__ex = {
    parseColor(s) {
      if (!s) return null;
      s = String(s).trim();
      let m = s.match(/^rgba?\(\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)(?:[,\s/]+([-\d.]+%?))?\s*\)$/);
      if (m) { const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]); return { r: +m[1], g: +m[2], b: +m[3], a }; }
      m = s.match(/^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([-\d.e]+%?))?\)$/);
      if (m) { const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]); return { r: +m[1] * 255, g: +m[2] * 255, b: +m[3] * 255, a }; }
      if (s.startsWith('#')) { const h = s.slice(1); return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 }; }
      return null;
    },
    over(t, b) { if (!t) return b; const a = t.a + b.a * (1 - t.a); return a ? { r: (t.r * t.a + b.r * b.a * (1 - t.a)) / a, g: (t.g * t.a + b.g * b.a * (1 - t.a)) / a, b: (t.b * t.a + b.b * b.a * (1 - t.a)) / a, a } : { r: 0, g: 0, b: 0, a: 0 }; },
    lum(c) { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); },
    contrast(a, b) { const x = this.lum(a), y = this.lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); },
    backdrop(el) { const chain = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n); let bg = { r: 0, g: 0, b: 0, a: 0 }; for (const n of chain) { const c = this.parseColor(getComputedStyle(n).backgroundColor); if (c && c.a > 0) bg = this.over(c, bg); } const g = this.parseColor(getComputedStyle(document.documentElement).getPropertyValue('--ground').trim()) || { r: 255, g: 255, b: 255, a: 1 }; return bg.a < 1 ? this.over(bg, g) : bg; },
    sel(el) { const parts = []; let n = el; while (n && n.nodeType === 1) { if (n === document.body) { parts.unshift('body'); break; } if (n.id) { parts.unshift('#' + n.id); break; } const cls = typeof n.className === 'string' ? n.className.split(/\s+/).filter(Boolean).slice(0, 3) : []; let part = n.tagName.toLowerCase() + (cls.length ? '.' + cls.join('.') : ''); const par = n.parentElement; if (par) { const same = [...par.children].filter((c) => c.tagName === n.tagName); if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`; } parts.unshift(part); n = n.parentElement; } return parts.join(' > ').replace(/^body > /, ''); },
    describe(el) {
      if (!el) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const ring = { outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} offset ${s.outlineOffset}`, boxShadow: s.boxShadow === 'none' ? null : s.boxShadow };
      const oc = this.parseColor(s.outlineColor);
      const bg = this.backdrop(el);
      let ringContrast = null;
      if (oc && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) { const fg = oc.a < 1 ? this.over(oc, bg) : oc; ringContrast = Math.round(this.contrast(fg, bg) * 100) / 100; }
      let shadowContrast = null;
      if (!s.boxShadow || s.boxShadow === 'none') { /* no box shadow ring */ } else {
        const m = [...s.boxShadow.matchAll(/(?:rgba?\([^)]*\)|color\([^)]*\))/g)].map((x) => x[0]);
        const c = m.length ? this.parseColor(m[m.length - 1]) : null;
        if (c) shadowContrast = Math.round(this.contrast(c.a < 1 ? this.over(c, bg) : c, bg) * 100) / 100;
      }
      const ancestors = [];
      for (let p = el.parentElement; p && p.nodeType === 1; p = p.parentElement) {
        const ps = getComputedStyle(p);
        const pr = p.getBoundingClientRect();
        const overflow = `${ps.overflowX} ${ps.overflowY}`;
        const scrollable = /(hidden|clip|auto|scroll)/.test(overflow);
        const clip = scrollable && (r.left < pr.left || r.right > pr.right || r.top < pr.top || r.bottom > pr.bottom);
        ancestors.push({ sel: this.sel(p), overflow, scrollable, clip, rect: [Math.round(pr.left), Math.round(pr.top), Math.round(pr.width), Math.round(pr.height)], scroll: p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1, client: [p.clientWidth, p.clientHeight], scrollSize: [p.scrollWidth, p.scrollHeight] });
        if (ancestors.length >= 6) break;
      }
      return {
        selector: this.sel(el), tag: el.tagName.toLowerCase(), id: el.id || null, cls: typeof el.className === 'string' ? el.className : '',
        role: el.getAttribute('role'), ariaLabel: el.getAttribute('aria-label'), tabindex: el.getAttribute('tabindex'),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100),
        rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        outline: ring.outline, outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, outlineOffset: s.outlineOffset, outlineColor: s.outlineColor,
        ringContrast, boxShadow: ring.boxShadow, shadowContrast, focusVisible: el.matches(':focus-visible'),
        background: bg, ancestors,
      };
    },
    active() { return this.describe(document.activeElement); },
  };
});
page.on('pageerror', (e) => out.errors.push(e.message));
await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
let n = 0;
const visit = async (label) => {
  const url = new URL(BASE); url.searchParams.set('qa-a11y', `961x-${label}-${++n}`);
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsAll, null, { timeout: 90000 });
  await page.waitForFunction(() => window.sheetsMap?.isStyleLoaded() && window.sheetsMap.areTilesLoaded() && !window.sheetsMap.isMoving(), null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(() => { document.getElementById('poster')?.remove(); document.body.setAttribute('tabindex', '-1'); document.body.focus({ preventScroll: true }); document.body.removeAttribute('tabindex'); });
  await page.waitForTimeout(250);
  out.states.push({ label, url: page.url() });
};
const resetFocus = async () => page.evaluate(() => {
  if (document.activeElement?.blur) document.activeElement.blur();
  document.body.setAttribute('tabindex', '-1'); document.body.focus({ preventScroll: true }); document.body.removeAttribute('tabindex');
});
const tabTo = async (predicate, limit = 60) => {
  await resetFocus();
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    const ok = await page.evaluate(predicate);
    if (ok) return i + 1;
  }
  return null;
};
const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}-light.png`) }).then(() => `shots/${name}-light.png`);
const openSearch = async (q) => {
  await page.locator('#search').click();
  await page.locator('#search').fill(q);
  await page.waitForSelector('#search-list .opt', { timeout: 30000 });
  await page.waitForTimeout(250);
};

// 1. Station card: rail chip focus ring clipping.
await visit('station');
await openSearch(station);
await page.keyboard.press('Enter');
await page.waitForSelector('#card:not([hidden])', { timeout: 30000 });
await page.waitForFunction(() => document.querySelector('#card')?.classList.contains('arrival'), null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(700);
const tabToChip = await tabTo(() => document.activeElement?.matches('#card .next button.chip.rail'));
out.checks.stationChip = { tabStopsFromTop: tabToChip, active: await page.evaluate(() => window.__ex.active()), shot: await shot('focus-station-chip') };
// Tab to next chip as well, to see if every rail chip clips the same way.
await page.keyboard.press('Tab');
out.checks.stationChip2 = await page.evaluate(() => window.__ex.active());
// Escape with focus inside the card (on a chip): where does focus go?
await page.keyboard.press('Escape');
await page.waitForTimeout(250);
out.checks.stationCardEscapeFromChip = await page.evaluate(() => ({ focus: window.__ex.sel(document.activeElement), cardHidden: document.querySelector('#card').hidden, cardFocusWasInside: true }));
await save();
console.log('station chip', JSON.stringify(out.checks.stationChip.active).slice(0, 600));

// 2. Search popup: focusable scrollable region and its focus ring.
await visit('search');
await openSearch(station);
const tabToPop = await tabTo(() => document.activeElement?.matches('#finder .pop'));
out.checks.searchPop = {
  tabStopsFromTop: tabToPop,
  active: await page.evaluate(() => window.__ex.active()),
  pop: await page.evaluate(() => {
    const p = document.querySelector('#finder .pop');
    return { role: p.getAttribute('role'), ariaLabel: p.getAttribute('aria-label'), tabindex: p.getAttribute('tabindex'), clientHeight: p.clientHeight, scrollHeight: p.scrollHeight, focusableInside: p.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])').length, listbox: !!p.querySelector('[role="listbox"]'), options: p.querySelectorAll('[role="option"]').length, popHidden: p.hidden };
  }),
  shot: await shot('focus-search-pop'),
};
console.log('search pop', JSON.stringify(out.checks.searchPop).slice(0, 700));
await save();

// 3. Route card: highlighted route chip focus ring clipping; scrollable alert list; axe check on alerts list.
await visit('route');
let opened = false;
for (const candidate of [routeCandidate, ...directory.routes.filter((r) => r.mode === 'bus' && /^\d+$/.test(String(r.route))).sort((a, b) => (b.wk_trips ?? 0) - (a.wk_trips ?? 0)).map((r) => String(r.route)).filter((r) => r !== routeCandidate)]) {
  await openSearch(candidate);
  const idx = await page.evaluate((r) => [...document.querySelectorAll('#search-list .opt')].findIndex((o) => (o.getAttribute('aria-label') || '').startsWith(`Route ${r},`)), candidate);
  if (idx < 0) { await page.locator('#search').fill(''); await page.keyboard.press('Escape'); await page.waitForTimeout(150); continue; }
  for (let i = 0; i < idx; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#card:not([hidden])', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('#card')?.classList.contains('route'), null, { timeout: 15000 }).catch(() => {});
  if (await page.evaluate(() => document.querySelector('#card')?.classList.contains('route'))) { opened = candidate; break; }
  await page.locator('#search').fill(''); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
}
await page.waitForTimeout(900);
if (!opened) throw new Error('no route card opened');
const tabToRouteChip = await tabTo(() => document.activeElement?.matches('#card .routes button'));
out.checks.routeChip = { route: opened, tabStopsFromTop: tabToRouteChip, active: await page.evaluate(() => window.__ex.active()), shot: await shot('focus-route-chip') };
await page.keyboard.press('Tab');
const afterRouteChip = await page.evaluate(() => window.__ex.active());
out.checks.routeAlerts = {
  afterRouteChip: afterRouteChip,
  alertPresent: await page.evaluate(() => !!document.querySelector('#card .card-alerts ul')),
  shot: afterRouteChip?.selector?.includes('ul') ? await shot('focus-route-alerts') : null,
  alertsHtml: await page.evaluate(() => document.querySelector('#card .card-alerts')?.outerHTML?.slice(0, 1600) || null),
};
console.log('route chip', JSON.stringify({ tab: tabToRouteChip, sel: out.checks.routeChip.active?.selector, outline: out.checks.routeChip.active?.outline, ancestors: out.checks.routeChip.active?.ancestors?.slice(0, 4) }).slice(0, 900));
console.log('route alerts', JSON.stringify({ sel: afterRouteChip?.selector, role: afterRouteChip?.role, outline: afterRouteChip?.outline, ringContrast: afterRouteChip?.ringContrast, ancestors: afterRouteChip?.ancestors?.slice(0, 3) }).slice(0, 900));
await save();

// 4. Dialog: Tab cycle, scrollable pre focus ring.
await visit('dialog');
await page.locator('#credit').focus();
await page.keyboard.press('Enter');
await page.waitForSelector('#load-details[open]', { timeout: 10000 });
await page.waitForTimeout(300);
const dialogSeq = [];
const first = await page.evaluate(() => window.__ex.active());
dialogSeq.push({ step: 'opened', ...first });
for (let i = 1; i <= 8; i++) {
  await page.keyboard.press('Tab');
  const d = await page.evaluate(() => window.__ex.active());
  dialogSeq.push({ step: `Tab ${i}`, ...d });
}
// Find pre focus with Shift+Tab from Share (open focus) to check its ring.
await page.locator('#load-details .row button').first().focus();
await page.keyboard.press('Shift+Tab');
const preFocus = await page.evaluate(() => window.__ex.active());
out.checks.dialog = {
  initial: first,
  sequence: dialogSeq.map((d) => ({ step: d.step, selector: d.selector, role: d.role, outline: d.outline, focusVisible: d.focusVisible, rect: d.rect })),
  preFocus: { selector: preFocus?.selector, outline: preFocus?.outline, ringContrast: preFocus?.ringContrast, focusVisible: preFocus?.focusVisible, ancestors: preFocus?.ancestors?.slice(0, 3) },
  preShot: await shot('focus-dialog-pre'),
  dialogInfo: await page.evaluate(() => {
    const d = document.querySelector('#load-details');
    const pre = d.querySelector('pre');
    return { tag: d.tagName.toLowerCase(), role: d.getAttribute('role'), ariaModal: d.getAttribute('aria-modal'), ariaLabelledby: d.getAttribute('aria-labelledby'), preTabindex: pre.getAttribute('tabindex'), preClientHeight: pre.clientHeight, preScrollHeight: pre.scrollHeight, buttons: [...d.querySelectorAll('button')].map((b) => b.textContent.trim()) };
  }),
};
console.log('dialog', JSON.stringify({ seq: out.checks.dialog.sequence, pre: out.checks.dialog.preFocus, info: out.checks.dialog.dialogInfo }).slice(0, 1500));
await save();

await context.close();
await browser.close();
await save();
console.log('wrote qa/961-a11y/extra.json');
