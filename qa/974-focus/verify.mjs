// Issue #974: keyboard focus in the sheets page on a phone-sized screen.
// Walks Tab through the page, the search results, the route and station cards, and
// the Load details dialog in both themes; measures each ring (theme colour, contrast,
// clipping against overflow containers and the viewport), runs axe's
// scrollable-region-focusable rule, and writes PNG captures plus evidence.json.
//
// Usage: node qa/974-focus/verify.mjs --mode=after   # current working tree
//        node qa/974-focus/verify.mjs --mode=before  # base commit 9b8b652c,
//          serving only the three changed source files from git over the local dev server
// The local dev server is expected on http://localhost:8788/ (PORT=8788 npm run dev).
// The "before" run intercepts just /, /js/loadlog.js and /js/panel/alerts.js so the
// same real data and everything else come from the running site.
import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { contrast } from '../../public/js/color.js';
import { inkOn } from '../../public/js/sheets/say.js';

const BASE_URL = process.env.RTD_SITE_URL || 'http://localhost:8788/';
const BASE_COMMIT = process.env.BASE_COMMIT || '9b8b652cb2f08e6fda74cf4177daeaba49e7ae92';
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const mode = arg('mode', 'after');
const before = mode === 'before';
const OUT = arg('out', `qa/974-focus/${mode}`);
await mkdir(OUT, { recursive: true });

const failures = [];
const check = (ok, message) => {
  if (!ok) {
    failures.push(message);
    console.log(`FAIL ${mode}: ${message}`);
  }
};

const baseFiles = before ? {
  index: execFileSync('git', ['show', `${BASE_COMMIT}:public/index.html`], { encoding: 'utf8' }),
  loadlog: execFileSync('git', ['show', `${BASE_COMMIT}:public/js/loadlog.js`], { encoding: 'utf8' }),
  alerts: execFileSync('git', ['show', `${BASE_COMMIT}:public/js/panel/alerts.js`], { encoding: 'utf8' }),
} : null;

const directory = JSON.parse(await readFile('public/data/directory.json', 'utf8'));
const sheets = JSON.parse(await readFile('public/data/sheets.json', 'utf8'));
const railColours = [...new Set(sheets.colors ?? [])].map((color) => ({
  color,
  ink: inkOn(color),
  contrast: Number(contrast(color, inkOn(color)).toFixed(2)),
}));
const minRailContrast = Math.min(...railColours.map((c) => c.contrast));
const busRoute = directory.routes
  .filter((r) => r.mode === 'bus' && r.wk)
  .sort((a, b) => (b.wk_trips ?? 0) - (a.wk_trips ?? 0) || a.route.localeCompare(b.route))[0].route;
const station = directory.stations
  .filter((x) => x.served)
  .sort((a, b) => b.lines.split(' ').length - a.lines.split(' ').length)[0].label;

// Keyboard focus info for one element (or whatever is active), in the browser.
async function ringOf(page, { selector = null, active = false } = {}) {
  return page.evaluate(({ selector, active }) => {
    const el = active ? document.activeElement : document.querySelector(selector);
    if (!el) return { missing: true, selector, active };
    const parseColor = (text) => {
      let m = String(text).trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (m) {
        const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
        return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
      }
      m = String(text).trim().match(/^rgba?\(([^)]+)\)$/i);
      if (m) {
        const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
        return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
      }
      m = String(text).trim().match(/^color\(srgb\s+([^)]+)\)$/i);
      if (m) {
        const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
        return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p[3] ?? 1 };
      }
      return null;
    };
    const blend = (top, bottom) => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    });
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      if (!a || !b) return null;
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const desc = (p) => {
      const cls = typeof p.className === 'string' && p.className.trim() ? `.${p.className.trim().split(/\s+/).join('.')}` : '';
      return `${p.tagName.toLowerCase()}${p.id ? `#${p.id}` : ''}${cls}`;
    };
    const rectOf = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const style = cs.outlineStyle;
    const width = parseFloat(cs.outlineWidth) || 0;
    const offset = parseFloat(cs.outlineOffset) || 0;
    const expand = style !== 'none' && width > 0 ? width + offset : 0;
    const ring = { left: r.left - expand, top: r.top - expand, right: r.right + expand, bottom: r.bottom + expand };
    const isClip = (v) => ['auto', 'scroll', 'hidden', 'clip'].includes(v);
    const clips = [];
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const ps = getComputedStyle(p);
      const cx = isClip(ps.overflowX), cy = isClip(ps.overflowY);
      if (!cx && !cy) continue;
      const pr = p.getBoundingClientRect();
      const left = pr.left + p.clientLeft, top = pr.top + p.clientTop;
      const right = left + p.clientWidth, bottom = top + p.clientHeight;
      const edges = [];
      if (cx && ring.left < left - 0.6) edges.push('left');
      if (cx && ring.right > right + 0.6) edges.push('right');
      if (cy && ring.top < top - 0.6) edges.push('top');
      if (cy && ring.bottom > bottom + 0.6) edges.push('bottom');
      if (edges.length) clips.push({ ancestor: desc(p), clip: [left, top, right, bottom], edges, overflow: `${ps.overflowX} ${ps.overflowY}` });
    }
    const vpEdges = [];
    if (ring.left < -0.6) vpEdges.push('left');
    if (ring.top < -0.6) vpEdges.push('top');
    if (ring.right > innerWidth + 0.6) vpEdges.push('right');
    if (ring.bottom > innerHeight + 0.6) vpEdges.push('bottom');
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const bg = parseColor(getComputedStyle(p).backgroundColor);
      if (bg && bg.a > 0) { layers.push(bg); if (bg.a >= 0.999) break; }
    }
    let base = parseColor(getComputedStyle(document.documentElement).getPropertyValue('--ground').trim()) || { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = blend(layers[i], base);
    const ink = parseColor(cs.outlineColor);
    const cr = ratio(ink, base);
    return {
      selector: desc(el),
      tag: el.tagName,
      id: el.id || null,
      cls: typeof el.className === 'string' ? el.className : '',
      role: el.getAttribute('role'),
      ariaLabel: el.getAttribute('aria-label'),
      tabindex: el.getAttribute('tabindex'),
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70),
      active: document.activeElement === el,
      focusVisible: el.matches(':focus-visible'),
      outlineStyle: style,
      outlineWidth: cs.outlineWidth,
      outlineOffset: cs.outlineOffset,
      outlineColor: cs.outlineColor,
      backgroundColor: cs.backgroundColor,
      effectiveBackground: base,
      contrast: cr == null ? null : Number(cr.toFixed(2)),
      rect: rectOf(r),
      ringBox: rectOf({ ...ring, width: ring.right - ring.left, height: ring.bottom - ring.top }),
      clipped: clips.length > 0,
      clips,
      viewportClipped: vpEdges.length > 0,
      viewportEdges: vpEdges,
    };
  }, { selector, active });
}

const focusWithKeyboard = async (page, locator) => {
  await page.keyboard.press('Shift');
  await locator.focus();
  await page.waitForTimeout(80);
};

const describeActive = async (page) => page.evaluate(() => {
  const el = document.activeElement;
  if (!el) return null;
  const cs = getComputedStyle(el);
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  const pad = el.id === 'search' ? el.closest('.bar') : null;
  const padStyle = pad ? getComputedStyle(pad) : null;
  return {
    tag: el.tagName,
    id: el.id || null,
    cls: typeof el.className === 'string' ? el.className : '',
    role: el.getAttribute('role'),
    ariaLabel: el.getAttribute('aria-label'),
    tabindex: el.getAttribute('tabindex'),
    text,
    outlineStyle: cs.outlineStyle,
    outlineWidth: cs.outlineWidth,
    outlineOffset: cs.outlineOffset,
    outlineColor: cs.outlineColor,
    focusVisible: el.matches(':focus-visible'),
    ringOn: pad ? padStyle.outlineStyle : cs.outlineStyle,
    ringWidth: pad ? padStyle.outlineWidth : cs.outlineWidth,
    inCredit: Boolean(el.closest?.('#credit')),
    isCredit: el.id === 'credit',
    inDialog: Boolean(el.closest?.('#load-details')),
  };
});

const axeScan = async (page) => {
  const { violations } = await new AxeBuilder({ page }).withRules(['scrollable-region-focusable']).analyze();
  return violations.map((v) => ({
    id: v.id,
    nodes: v.nodes.length,
    targets: v.nodes.map((n) => n.target.join(' ')),
  }));
};

const browser = await chromium.launch();
const evidence = {
  issue: 974,
  mode,
  base: BASE_URL,
  baseCommit: before ? BASE_COMMIT : null,
  viewport: { width: 390, height: 844, deviceScaleFactor: 2 },
  derived: { busRoute, station, railColours, minRailContrast },
  themes: {},
};

for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: theme,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (before) {
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === '/' || u.pathname.endsWith('/index.html')) return route.fulfill({ status: 200, contentType: 'text/html', body: baseFiles.index });
      if (u.pathname.endsWith('/js/loadlog.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: baseFiles.loadlog });
      if (u.pathname.endsWith('/js/panel/alerts.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: baseFiles.alerts });
      return route.continue();
    });
  }
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) });
  const visit = async (tag) => {
    await page.goto(`${BASE_URL}?qa=974-${mode}-${theme}-${tag}&theme=${theme}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll, null, { timeout: 120000 });
    await page.waitForFunction(() => window.sheetsMap?.isStyleLoaded() && window.sheetsMap.areTilesLoaded() && !window.sheetsMap.isMoving(), null, { timeout: 60000 }).catch(() => {});
    await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(450);
  };

  const themeE = { axe: {}, targets: {}, hitSizes: {} };
  await visit('main');

  // 1. Map canvas.
  await focusWithKeyboard(page, page.locator('canvas.maplibregl-canvas'));
  await shot('canvas');
  themeE.targets.canvas = await ringOf(page, { selector: 'canvas.maplibregl-canvas' });

  // 2. Footer: links and Details button, plus the footer's own accessors.
  themeE.credit = await page.evaluate(() => {
    const credit = document.querySelector('#credit');
    const details = document.querySelector('#credit-details');
    const cs = getComputedStyle(credit);
    return {
      tag: credit.tagName,
      role: credit.getAttribute('role'),
      tabindex: credit.getAttribute('tabindex'),
      tabIndexProp: credit.tabIndex,
      ariaKeyshortcuts: credit.getAttribute('aria-keyshortcuts'),
      ariaDescription: credit.getAttribute('aria-description'),
      outlineStyle: cs.outlineStyle,
      detailsCount: credit.querySelectorAll('button').length,
      detailsId: details?.id ?? null,
      detailsType: details?.type ?? null,
      detailsTag: details?.tagName ?? null,
      detailsText: details?.textContent ?? null,
    };
  });
  themeE.targets.creditLinks = [];
  const links = page.locator('#credit a');
  for (let i = 0; i < await links.count(); i++) {
    await focusWithKeyboard(page, links.nth(i));
    const info = await ringOf(page, { selector: '#credit a', active: true });
    themeE.targets.creditLinks.push(info);
    if (i === 0) await shot('credit-link');
  }
  await focusWithKeyboard(page, page.locator('#credit-details'));
  themeE.targets.creditDetails = await ringOf(page, { selector: '#credit-details' });
  themeE.hitSizes.creditDetails = { width: themeE.targets.creditDetails.rect.width, height: themeE.targets.creditDetails.rect.height };
  await shot('credit-details');

  // 3. Tab walk from the top of the page, through the footer and round again.
  await page.evaluate(() => document.activeElement?.blur());
  const walk = [];
  for (let i = 0; i < 32; i++) {
    await page.keyboard.press('Tab');
    const at = await describeActive(page);
    if (!at) break;
    walk.push(at);
    if (walk.length > 2 && walk.slice(0, -1).some((p) => p.tag === at.tag && p.id === at.id && p.cls === at.cls && p.text === at.text)) break;
  }
  themeE.tabWalk = walk;

  // 4. Search results: Tab from the box to the scrolling results popup.
  await page.locator('#search').fill('1');
  await page.locator('#finder .pop:not([hidden])').waitFor();
  await page.waitForTimeout(300);
  await focusWithKeyboard(page, page.locator('#search'));
  await page.keyboard.press('Tab');
  const popWalk = [await describeActive(page)];
  await page.keyboard.press('Tab');
  popWalk.push(await describeActive(page));
  await page.waitForTimeout(150);
  themeE.popTabWalk = popWalk;
  themeE.targets.pop = await ringOf(page, { selector: '#finder .pop' });
  themeE.axe.searchOpen = await axeScan(page);
  await shot('pop');

  // 5. Route card and its picked chip; then long service alerts in its scroll box.
  await page.locator('#search').fill(busRoute);
  await page.locator('#finder .pop:not([hidden])').waitFor();
  await page.waitForFunction((r) => [...document.querySelectorAll('#finder .opt')].some((o) => (o.getAttribute('aria-label') ?? '').startsWith(`Route ${r},`)), busRoute, { timeout: 25000 });
  const routeIndex = await page.locator('#finder .opt').evaluateAll((els, r) => els.findIndex((e) => (e.getAttribute('aria-label') ?? '').startsWith(`Route ${r},`)), busRoute);
  await page.locator('#finder .opt').nth(routeIndex).click();
  await page.locator('#card:not([hidden])').waitFor();
  await page.locator('#card .routes button[data-route]').first().waitFor({ timeout: 25000 });
  await page.waitForTimeout(900);
  const routeChip = page.locator('#card .routes button[aria-pressed="true"]').first();
  await focusWithKeyboard(page, routeChip);
  themeE.targets.routeChip = await ringOf(page, { selector: '#card .routes button[aria-pressed="true"]' });
  themeE.hitSizes.routeChip = { width: themeE.targets.routeChip.rect.width, height: themeE.targets.routeChip.rect.height };
  themeE.routeChipBox = await routeChip.evaluate((b) => {
    const p = b.parentElement;
    const br = b.getBoundingClientRect(), pr = p.getBoundingClientRect();
    return { parent: [pr.x, pr.y, pr.width, pr.height], parentOverflow: getComputedStyle(p).overflow, parentPadding: getComputedStyle(p).padding };
  });
  await shot('route-chip');
  themeE.axe.routeCard = await axeScan(page);

  await page.evaluate(async () => {
    const mod = await import('/js/panel/alerts.js?qa=974-inject');
    const list = Array.from({ length: 6 }, (_, i) => ({
      id: `qa-${i}`,
      header: `Detour ${i + 1} on this route`,
      description: 'Buses use a different street for several stops during construction. Expect up to 15 minutes extra travel time.',
      url: '',
    }));
    const html = mod.panelAlertsHtml(list);
    let box = document.querySelector('#card .route-alerts');
    if (!box) { box = document.createElement('div'); box.className = 'route-alerts'; document.querySelector('#card').append(box); }
    box.innerHTML = html;
    box.hidden = false;
  });
  await page.locator('#card .route-alerts ul').waitFor();
  await page.waitForTimeout(150);
  await focusWithKeyboard(page, page.locator('#card .route-alerts ul'));
  themeE.targets.alertsUl = await ringOf(page, { selector: '#card .route-alerts ul' });
  themeE.alertsBox = await page.evaluate(() => {
    const ul = document.querySelector('#card .route-alerts ul');
    return {
      clientHeight: ul.clientHeight,
      scrollHeight: ul.scrollHeight,
      role: ul.getAttribute('role'),
      ariaLabel: ul.getAttribute('aria-label'),
      tabindex: ul.getAttribute('tabindex'),
      ariaSnapshot: null,
    };
  });
  themeE.alertsBox.ariaSnapshot = await page.locator('#card .route-alerts').ariaSnapshot();
  themeE.axe.alerts = await axeScan(page);
  await shot('alerts');

  // 6. Load details dialog: focus return, themed rings, and Tab staying inside.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  await focusWithKeyboard(page, page.locator('#credit-details'));
  await page.keyboard.press('Enter');
  await page.locator('#load-details[open]').waitFor();
  await page.waitForTimeout(120);
  themeE.dialog = { initial: await describeActive(page), forward: [], backward: [] };
  themeE.targets.dialogShare = await ringOf(page, { active: true });
  await shot('dialog-share');
  themeE.axe.dialog = await axeScan(page);
  let preShot = false;
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(40);
    const at = await describeActive(page);
    const ring = await ringOf(page, { active: true });
    themeE.dialog.forward.push({ step: i + 1, at, ring });
    if (ring.selector?.includes('pre') && !preShot) {
      themeE.targets.dialogPre = ring;
      await shot('dialog-pre');
      preShot = true;
    }
  }
  // From Share (after 8 forward Tabs), Shift+Tab backwards around the dialog.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(40);
    const at = await describeActive(page);
    themeE.dialog.backward.push({ step: i + 1, at, ring: await ringOf(page, { active: true }) });
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);
  themeE.dialog.afterEscape = await page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName ?? null);

  // 7. A station card with rail departure chips.
  await visit('station');
  await page.locator('#search').fill(station);
  await page.locator('#finder .pop:not([hidden])').waitFor();
  await page.waitForTimeout(450);
  await page.waitForFunction((s) => [...document.querySelectorAll('#finder .opt')].some((o) => (o.getAttribute('aria-label') ?? '').startsWith(`${s},`)), station, { timeout: 25000 });
  const stationIndex = await page.locator('#finder .opt').evaluateAll((els, s) => els.findIndex((e) => (e.getAttribute('aria-label') ?? '').startsWith(`${s},`)), station);
  await page.locator('#finder .opt').nth(stationIndex).click();
  await page.locator('#card:not([hidden])').waitFor();
  await page.waitForSelector('#card .departures:not([hidden])', { timeout: 30000 });
  await page.waitForFunction(() => window.sheetsMap?.isStyleLoaded() && window.sheetsMap.areTilesLoaded() && !window.sheetsMap.isMoving(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(900);
  const stationChipLoc = page.locator('#card .next button.chip').first();
  await stationChipLoc.waitFor({ timeout: 20000 });
  await focusWithKeyboard(page, stationChipLoc);
  themeE.targets.stationChip = await ringOf(page, { selector: '#card .next button.chip' });
  themeE.hitSizes.stationChip = { width: themeE.targets.stationChip.rect.width, height: themeE.targets.stationChip.rect.height };
  themeE.stationChipInfo = await stationChipLoc.evaluate((b) => {
    const p = b.closest('.next');
    const br = b.getBoundingClientRect(), pr = p.getBoundingClientRect();
    return {
      cls: b.className,
      mode: b.dataset.mode,
      parent: [pr.x, pr.y, pr.width, pr.height],
      parentOverflow: getComputedStyle(p).overflow,
      parentPadding: getComputedStyle(p).padding,
      background: getComputedStyle(b).backgroundColor,
      color: getComputedStyle(b).color,
    };
  });
  themeE.axe.stationCard = await axeScan(page);
  await shot('station-chip');

  // 8. At rest page axe.
  await visit('rest');
  themeE.axe.rest = await axeScan(page);
  themeE.errors = errors;

  // Assertions: after the fix every checked stop is visible, ≥3:1 and unclipped, the
  // dialog holds focus, and axe finds no scrollable-region-focusable node.
  if (!before) {
    const all = [
      ['canvas', themeE.targets.canvas],
      ...themeE.targets.creditLinks.map((x, i) => [`credit link ${i + 1}`, x]),
      ['credit details', themeE.targets.creditDetails],
      ['search pop', themeE.targets.pop],
      ['route chip', themeE.targets.routeChip],
      ['alerts ul', themeE.targets.alertsUl],
      ['station chip', themeE.targets.stationChip],
      ['dialog share', themeE.targets.dialogShare],
      ['dialog pre', themeE.targets.dialogPre],
    ];
    for (const [name, info] of all) {
      check(info && !info.missing, `${theme} ${name}: found`);
      if (!info || info.missing) continue;
      check(info.active && info.focusVisible, `${theme} ${name}: focused and :focus-visible`);
      check(info.outlineStyle === 'solid', `${theme} ${name}: solid themed outline (was ${info.outlineStyle})`);
      check(parseFloat(info.outlineWidth) >= 2, `${theme} ${name}: outline at least 2px (was ${info.outlineWidth})`);
      check(info.contrast != null && info.contrast >= 3, `${theme} ${name}: ring contrast ${info.contrast}:1 ≥3:1`);
      check(!info.clipped, `${theme} ${name}: ring not clipped by an overflow ancestor (${JSON.stringify(info.clips)})`);
      check(!info.viewportClipped, `${theme} ${name}: ring inside the viewport (${info.viewportEdges?.join(',')})`);
      check(info.rect.width > 0 && info.rect.height > 0, `${theme} ${name}: visible box`);
    }
    check(themeE.credit.tabindex == null && themeE.credit.tabIndexProp !== 0, `${theme}: #credit is not a Tab stop`);
    check(themeE.credit.ariaKeyshortcuts == null && themeE.credit.ariaDescription == null, `${theme}: #credit has no keyboard-widget attributes`);
    check(themeE.credit.detailsCount === 1 && themeE.credit.detailsTag === 'BUTTON' && themeE.credit.detailsId === 'credit-details', `${theme}: one Details button trigger`);
    const creditStops = themeE.tabWalk.filter((x) => x.inCredit || x.isCredit);
    check(!creditStops.some((x) => x.isCredit), `${theme}: Tab walk never stops on #credit itself`);
    check(creditStops.filter((x) => x.id === 'credit-details').length === 1, `${theme}: Details appears once in the Tab walk`);
    check(themeE.tabWalk.every((x) => x.tag === 'BODY' || (x.ringOn === 'solid' && parseFloat(x.ringWidth) >= 2)), `${theme}: every whole-page Tab stop has a solid ring`);
    check(themeE.targets.pop.role === 'region' && themeE.targets.pop.ariaLabel === 'Search results' && themeE.targets.pop.tabindex === '0', `${theme}: search pop is a named focusable region`);
    check(themeE.popTabWalk.some((x) => x?.cls === 'pop' && x.role === 'region' && x.ariaLabel === 'Search results'), `${theme}: Tab reaches the named search-region stop`);
    check(themeE.alertsBox.tabindex === '0' && themeE.alertsBox.ariaLabel === 'Service alerts', `${theme}: alerts ul is a named focusable region`);
    check(themeE.alertsBox.scrollHeight > themeE.alertsBox.clientHeight, `${theme}: alerts list actually scrolls for the axe check`);
    check(/list "Service alerts"/.test(themeE.alertsBox.ariaSnapshot) || /region "Service alerts"/.test(themeE.alertsBox.ariaSnapshot), `${theme}: accessibility tree names the alerts scroll box`);
    check(themeE.dialog.initial?.tag === 'BUTTON' && themeE.dialog.initial?.text === 'Share', `${theme}: dialog opens on Share`);
    for (const [i, step] of themeE.dialog.forward.entries()) {
      check(step.ring && !step.ring.missing && step.at?.inDialog, `${theme}: forward Tab ${i + 1} stays in the dialog (got ${step.at?.tag}#${step.at?.id ?? ''}.${step.at?.cls ?? ''})`);
      check(step.ring?.outlineStyle === 'solid' && step.ring?.contrast >= 3 && !step.ring?.clipped && !step.ring?.viewportClipped, `${theme}: forward Tab ${i + 1} ring is visible, ≥3:1 and unclipped (${step.ring?.selector})`);
    }
    for (const [i, step] of themeE.dialog.backward.entries()) {
      check(step.ring && !step.ring.missing && step.at?.inDialog, `${theme}: Shift+Tab ${i + 1} stays in the dialog (got ${step.at?.tag}#${step.at?.id ?? ''}.${step.at?.cls ?? ''})`);
    }
    const forwardOrder = themeE.dialog.forward.map((x) => (x.ring?.selector?.includes('pre') ? 'pre' : x.ring?.text?.slice(0, 5)));
    check(JSON.stringify(forwardOrder) === JSON.stringify(['Copy', 'Close', 'pre', 'Share', 'Copy', 'Close', 'pre', 'Share']), `${theme}: Tab cycles Share→Copy→Close→pre (got ${forwardOrder.join('→')})`);
    check(themeE.dialog.afterEscape === 'credit-details', `${theme}: Escape returns focus to Details (got ${themeE.dialog.afterEscape})`);
    for (const [state, list] of Object.entries(themeE.axe)) {
      const flagged = list.filter((v) => v.id === 'scrollable-region-focusable');
      check(flagged.length === 0, `${theme} axe ${state}: zero scrollable-region-focusable (${JSON.stringify(flagged)})`);
    }
    check(minRailContrast >= 3, `all build rail chip inks keep ≥3:1 (min ${minRailContrast})`);
    check(themeE.errors.length === 0, `${theme}: no page errors (${themeE.errors.join('; ')})`);
  }

  evidence.themes[theme] = themeE;
  await context.close();
}
await browser.close();

// Chip hit sizes must match the base commit's (read before/evidence.json when available).
if (!before) {
  try {
    const prior = JSON.parse(await readFile('qa/974-focus/before/evidence.json', 'utf8'));
    const compare = {};
    for (const theme of ['light', 'dark']) {
      compare[theme] = {};
      for (const key of ['routeChip', 'stationChip']) {
        const a = prior.themes?.[theme]?.hitSizes?.[key];
        const b = evidence.themes[theme].hitSizes[key];
        const same = a && b && Math.abs(a.width - b.width) < 0.01 && Math.abs(a.height - b.height) < 0.01;
        compare[theme][key] = { before: a, after: b, same };
        check(same, `${theme} ${key} hit size unchanged (before ${JSON.stringify(a)}, after ${JSON.stringify(b)})`);
      }
    }
    evidence.hitSizeCompare = compare;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    evidence.hitSizeCompare = 'qa/974-focus/before/evidence.json not present';
  }
}
evidence.failures = failures;
await writeFile(path.join(OUT, 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
console.log(`${mode}: ${failures.length} failure(s), screenshots and evidence in ${OUT}/`);
if (!before && failures.length) process.exitCode = 1;
