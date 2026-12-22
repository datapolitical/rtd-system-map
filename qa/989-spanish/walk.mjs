// Spanish walk of the live RTD map (#989).
// Playwright Chromium, 390x844 phone, light and dark themes, every main screen
// and error state. Records visible text (including screen-reader-only text) and
// attributes, flags untranslated interface words and clipped/wrapped controls,
// and saves small PNG captures for the cited findings.
//
// Run: node qa/989-spanish/walk.mjs
// Live site only: RTD_SITE_URL or the public site; no local build/dev server.
import { mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

const BASE = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const HERE = new URL('./', import.meta.url);
const OUT = new URL('./', import.meta.url);
const CAP = new URL('./captures/', import.meta.url);
const ALL_THEMES = ['light', 'dark'];
const THEMES = (process.env.THEMES || 'light,dark').split(',').map((t) => t.trim()).filter(Boolean);
const VIEWPORT = { width: 390, height: 844 };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

// Captures cited in REPORT.md. Only these are kept; scratch shots are deleted.
const CAPTURES = new Set([
  'key-top', 'key-marks', 'key-agencies', 'key-saturday', 'key-saturday-marks', 'key-evening', 'key-live',
  'station-card', 'stop-card', 'route-card', 'route-more', 'vehicle-card', 'hop-route',
  'load-details-build', 'startup-error',
]);

// Interface strings whose Spanish output still holds English words (or that are
// clipped/wrapped), with the lang.js key or why there is none.
const FINDING_RULES = [
  { id: 'key-time-showing', re: /^Showing /, key: 'none — main.js builds `Showing ${timeLabel(...)}`; no `Showing` entry/pattern in lang.js (only fragments inside the label translate)' },
  { id: 'key-time-aria', re: /^Time of service shown$/i, key: 'none — static aria-label in index.html (#key-times); no lang.js entry' },
  { id: 'key-time-buttons', re: /^(Weekday daytime|Weekday evenings)$/, key: 'none — times.js NAMES; no lang.js entry' },
  { id: 'key-time-show-aria', re: /^Show (?:Weekday|Entre semana|Sábado|Domingo)/, key: 'none — main.js builds `Show ${timeLabel(...)}` for aria-label; no lang.js entry (inner label fragments translate)' },
  { id: 'key-live-now', re: /^En vivo, next 90 minutes$/, key: 'PATTERNS /^Live, (.+)$/ (partial: translates `Live,` to `En vivo,` but not `next 90 minutes`)' },
  { id: 'key-bright-dashes', re: /^Bright dashes down a bus line$/, key: 'none — lang.js has a stale key for `Pale dashes down a bus line`; key.js now says `Bright dashes down a bus line`' },
  { id: 'key-bright-dashes-sub', re: /^an express or airport bus that runs often, over its solid line/, key: 'none — lang.js has only the stale shorter key `an express or airport bus that runs often`' },
  { id: 'key-part-time-sub', re: /^Dashed or dotted wherever you are\./, key: 'none — lang.js has only the stale key `Drawn this way only far out. Close in, these are plain thin lines like the quietest buses above.`' },
  { id: 'key-few-trips', re: /^A few trips at this time$/, key: 'none — lang.js only has `A few trips a day`' },
  { id: 'key-other-title', re: /^Other agencies’ buses$/, key: 'none — key.js section title; no lang.js entry' },
  { id: 'key-other-sub', re: /^Drawn like RTD’s buses of the same frequency, but run by another agency — not RTD\.$/, key: 'none — key.js section subtitle; no lang.js entry' },
  { id: 'key-other-operator', re: /^operated by /, key: 'none — key.js row subtitle; no entry/pattern (the operator name itself is a fact and stays)' },
  { id: 'route-alerts-head', re: /^Alerts$/, key: 'none — panel/alerts.js `.head` says `Alerts`; lang.js has `Service alert`, `Alert details`, `RTD alert` only' },
  { id: 'route-vehicles-head', re: /^Vehicles now$/, key: 'none — main.js route card heading; no lang.js entry' },
  { id: 'route-vehicle-more', re: /^and \d+ more$/, key: 'none — main.js `.more-row`; lang.js only has `and N more routes in the next N hours`' },
  { id: 'departures-live-sr', re: /^, live$/, key: 'none — panel/departures.js `<span class="sr">, live</span>`; no lang.js entry' },
  { id: 'departures-every-min', re: /^every \d+ min$/, key: 'none — panel/departures.js lowercase `every N min`; lang.js patterns/fragments match capital `Every N min` only' },
  { id: 'stop-last-trip', re: /^Last trip tonight:/, key: 'none — panel/departures.js lastTripHtml; no lang.js entry or pattern' },
  { id: 'route-operator', re: /service, operated by .+ — not RTD$/, key: 'none — panel/route.js `operator` line; no lang.js entry or pattern' },
  { id: 'hop-site-link', re: /^The HOP on the City of Boulder’s site$/, key: 'none — directory.json `urlText` shown as the route link; data-provided English label, no lang.js entry (lang.js only translates `Timetable on RTD’s site`)' },
  { id: 'vehicle-next-stop', re: /\bnext stop\b/i, key: 'none — panel/vehicle.js vehicleLines (`next stop ...` / `Next stop ...`); no lang.js entry' },
  { id: 'vehicle-late', re: /\b(?:\d+ min (?:late|early)|On time)\b/, key: 'none — panel/vehicle.js delayText; no lang.js entry' },
  { id: 'load-uncommitted', re: /\(uncommitted\)/, key: 'none — loadlog.js appends the literal English `(uncommitted)` to the build; lang.js has no entry (FRAGMENTS translates `unknown`, not `uncommitted`)' },
  { id: 'stop-say-bus-stop', re: /\bBus stop \d+, /, key: 'none — say.js cardSaid joins note with ". " and turns `·` into `, `; the mixed screen-reader sentence does not match lang.js PATTERNS (`^Bus stop ... · Direction` / `^Bus stop ...`)' },
  { id: 'route-say-fallback', re: /\. Route\. Bus\. /, key: 'none — route card screen-reader announcement keeps `Route` and `Bus` in English; both words have lang.js keys, but the composed #say sentence is not translated' },
];

const STARTUP_ENGLISH = [
  'Search the map', 'Search routes, stations, places and stops', 'List what\'s in view', 'Key',
  'Map mode', 'Network', 'Live', 'Go', 'Show my location', 'Show whole district', 'Zoom in',
  'Dark mode', 'Unofficial. Data: RTD', 'Details',
  'The map couldn’t load. Reload the page to try again.',
];

const mkContext = async (browser, theme, extra = {}) => {
  const context = await browser.newContext({
    browserName: 'chromium', viewport: VIEWPORT, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, colorScheme: theme, userAgent: UA, ...extra,
  });
  await quietFaults(context);
  return context;
};

async function ready(page) {
  await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 90_000 });
  await page.waitForTimeout(2300);
  // A capture proves nothing if the map drew no transit (the data or tiles are
  // missing): wait for a rendered bus or rail feature before walking on.
  await page.waitForFunction(() => {
    const map = window.sheetsMap;
    const layers = map?.getStyle?.()?.layers?.map((l) => l.id).filter((id) => /^(bus|rail)/.test(id)) ?? [];
    return layers.some((id) => {
      try { return map.queryRenderedFeatures({ layers: [id] }).length > 0; } catch { return false; }
    });
  }, null, { timeout: 30_000 });
}

const safe = async (id, fn, log) => {
  try { await fn(); } catch (error) {
    log.push({ screen: id, error: String(error?.message ?? error) });
    console.log(`  ! ${id}: ${error?.message ?? error}`);
  }
};

// Visible text (including .sr), attributes, and clipped/wrapped controls.
async function observe(page) {
  return page.evaluate(() => {
    const hiddenCls = (el) => {
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        if (n.hidden) return true;
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden') return true;
      }
      return false;
    };
    const skipTag = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'svg', 'CANVAS', 'path']);
    const pathOf = (el) => {
      const bits = [];
      for (let n = el; n && n.nodeType === 1 && n !== document.body && bits.length < 5; n = n.parentElement) {
        const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
        bits.unshift(`${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}${cls ? `.${cls}` : ''}`);
      }
      return bits.join('>');
    };
    const attrs = ['aria-label', 'title', 'placeholder', 'alt'];
    const strings = [];
    const layout = [];
    const isSr = (el) => Boolean(el.closest('.sr')) || el.matches?.('.sr') || Boolean(el.matches?.('#inview:not(:focus)'));
    const inAlerts = (el) => Boolean(el.closest('.card-alerts li b, .card-alerts li p, .live-alert-popup b, .live-alert-popup p'));
    const add = (el, text, extra = {}) => {
      const t = String(text ?? '').replace(/\s+/g, ' ').trim();
      if (!t) return;
      strings.push({
        path: pathOf(el), tag: el.tagName, id: el.id || undefined,
        cls: typeof el.className === 'string' ? el.className.trim().slice(0, 80) || undefined : undefined,
        sr: isSr(el) || undefined, data: inAlerts(el) || undefined,
        text: t, ...extra,
      });
    };
    const lineCount = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      const tops = [];
      for (const r of rects) {
        if (!tops.some((t) => Math.abs(t - r.top) < 3)) tops.push(r.top);
      }
      return tops.length;
    };
    const checkLayout = (el) => {
      if (isSr(el) || skipTag.has(el.tagName)) return;
      const cs = getComputedStyle(el);
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
      if (!own && !el.matches('button, a, p, dt, dd, b, strong, span, time, li, h2, h3, label')) return;
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim() || el.textContent.replace(/\s+/g, ' ').trim();
      if (!text) return;
      const trunc = (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 1;
      const vclip = (cs.overflowY === 'hidden' || cs.overflowY === 'clip') && el.scrollHeight > el.clientHeight + 1;
      if (trunc || vclip) {
        layout.push({ kind: 'clipped', path: pathOf(el), text: text.slice(0, 200), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, overflow: `${cs.overflowX}/${cs.overflowY}`, textOverflow: cs.textOverflow });
        return;
      }
      const oneLine = el.matches('#mode-control button, #mode-control .live-text, #key-times button, #key-time-now, #card.route .head b, #finder .main, #finder .sub, .go-badge, button.all-departures, .vehicle-row, #card .about');
      if (text.length <= 1) return;
      if (oneLine) {
        const lines = lineCount(el);
        if (lines > 1) {
          layout.push({ kind: 'wrapped', path: pathOf(el), text: text.slice(0, 200), lines, height: Math.round(el.getBoundingClientRect().height), width: Math.round(el.getBoundingClientRect().width) });
        }
      }
    };
    const walk = (el) => {
      if (skipTag.has(el.tagName) || hiddenCls(el)) return;
      // Direct text nodes of this element, joined.
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ');
      if (own.trim()) {
        if (el.tagName === 'PRE') {
          for (const line of own.split('\n')) {
            const t = line.trim();
            if (t) add(el, t, { line: true });
          }
        } else {
          add(el, own);
        }
      }
      for (const a of attrs) {
        const v = el.getAttribute?.(a);
        if (v) add(el, v, { attr: a });
      }
      checkLayout(el);
      for (const c of el.children) walk(c);
    };
    walk(document.body);
    // De-duplicate identical path+text+attr records.
    const seen = new Set();
    const uniq = strings.filter((s) => {
      const k = `${s.path}|${s.attr ?? ''}|${s.text}`;
      if (seen.has(k)) return false; seen.add(k); return true;
    });
    return { strings: uniq, layout };
  });
}

const shot = async (page, theme, name) => {
  if (!CAPTURES.has(name)) return;
  const file = new URL(`./captures/${name}-${theme}.png`, OUT);
  await page.screenshot({ path: file.pathname, scale: 'css', animations: 'disabled' });
  return `captures/${name}-${theme}.png`;
};

async function collect(page, bucket, def, theme) {
  await page.waitForTimeout(350);
  const { strings, layout } = await observe(page);
  const findings = [];
  for (const s of strings) {
    if (s.data) continue; // RTD alert text: data, never translated
    for (const rule of FINDING_RULES) {
      if (rule.re.test(s.text)) findings.push({ rule: rule.id, text: s.text, key: rule.key, path: s.path, attr: s.attr, sr: s.sr || undefined, lang: 'es' });
    }
  }
  bucket.screens.push({
    id: def.id, label: def.label, theme, url: page.url(), strings, layout, findings,
    captures: def.captures || [],
  });
  console.log(`  ${theme} ${def.id}: ${strings.length} strings, ${findings.length} findings, ${layout.length} layout`);
}

async function runTheme(browser, theme, bucket, log) {
  console.log(`\n== ${theme} ==`);
  const ctx = await mkContext(browser, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

  // 1. Network, Key, other times, search, cards
  await safe(`${theme}/network`, async () => {
    await page.goto(`${BASE}/?lang=es&theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    const def = { id: 'network', label: 'Network (opening)', captures: [] };
    await collect(page, bucket, def, theme);
  }, log);

  await safe(`${theme}/key`, async () => {
    await page.locator('#key-toggle').click();
    await page.waitForTimeout(800);
    const def = { id: 'key', label: 'Key panel, weekday daytime', captures: [await shot(page, theme, 'key-top')] };
    await collect(page, bucket, def, theme);
    // Log each clipped/wrapped detail for review; also capture scrolled sections.
    await page.evaluate(() => {
      const sec = [...document.querySelectorAll('#key-panel section')].find((x) => /Bright dashes|Guiones brillantes/.test(x.textContent));
      if (sec) sec.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(250);
    const marks = await observe(page);
    bucket.screens.push({
      id: 'key-marks', label: 'Key panel scrolled to bus marks', theme, url: page.url(),
      strings: marks.strings.filter((s) => /Bright|Guiones|dashed|guiones|express|exprés|airport|aeropuerto|Numbers|Números|hall|sala/i.test(s.text)),
      layout: marks.layout, findings: marks.strings.filter((s) => !s.data && /Bright|express or airport/.test(s.text)).flatMap((s) => FINDING_RULES.filter((r) => r.re.test(s.text)).map((r) => ({ rule: r.id, text: s.text, key: r.key, path: s.path }))),
      captures: [await shot(page, theme, 'key-marks')],
    });
    await page.evaluate(() => {
      const sec = [...document.querySelectorAll('#key-panel section')].find((x) => /Other agencies|otras agencias/.test(x.textContent));
      if (sec) sec.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(250);
    const ag = await observe(page);
    bucket.screens.push({
      id: 'key-agencies', label: 'Key panel scrolled to other agencies', theme, url: page.url(),
      strings: ag.strings.filter((s) => /agencies|agencias|operated by|operado por|Drawn like|Dibujados como/.test(s.text)),
      layout: ag.layout, findings: ag.strings.filter((s) => !s.data && /agencies|agencias|operated by|operado por|Drawn like|Dibujados como/.test(s.text)).flatMap((s) => FINDING_RULES.filter((r) => r.re.test(s.text)).map((r) => ({ rule: r.id, text: s.text, key: r.key, path: s.path }))),
      captures: [await shot(page, theme, 'key-agencies')],
    });
  }, log);

  await safe(`${theme}/key-times`, async () => {
    // Key is still open from the previous step; click Saturday then weekday evenings.
    await page.locator('#key-times button[data-time="saturday"]').click();
    await page.waitForTimeout(1300);
    await page.locator('#key-panel').evaluate((el) => { el.scrollTop = 0; });
    const sat = { id: 'key-saturday', label: 'Key panel, Saturday chosen', captures: [await shot(page, theme, 'key-saturday')] };
    await collect(page, bucket, sat, theme);
    await page.evaluate(() => {
      const sec = [...document.querySelectorAll('#key-panel section')].find((x) => /only sometimes|solo pasan a veces/i.test(x.textContent));
      if (sec) sec.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(250);
    const satMarks = await observe(page);
    bucket.screens.push({
      id: 'key-saturday-marks', label: 'Key panel, Saturday, part-time section', theme, url: page.url(),
      strings: satMarks.strings.filter((s) => /Dashed|guiones|A few trips|Pocos viajes/i.test(s.text)), layout: satMarks.layout,
      findings: satMarks.strings.filter((s) => !s.data && /Dashed|guiones|A few trips|Pocos viajes/i.test(s.text)).flatMap((s) => FINDING_RULES.filter((r) => r.re.test(s.text)).map((r) => ({ rule: r.id, text: s.text, key: r.key, path: s.path }))),
      captures: [await shot(page, theme, 'key-saturday-marks')],
    });
    await page.locator('#key-times button[data-time="evening"]').click();
    await page.waitForTimeout(1200);
    await page.locator('#key-panel').evaluate((el) => { el.scrollTop = 0; });
    const eve = { id: 'key-evening', label: 'Key panel, weekday evening chosen', captures: [await shot(page, theme, 'key-evening')] };
    await collect(page, bucket, eve, theme);
    await page.locator('#key-close').click();
    await page.waitForTimeout(250);
  }, log);

  await safe(`${theme}/search-results`, async () => {
    await page.locator('#search').fill('Union');
    await page.waitForTimeout(1700);
    const def = { id: 'search-results', label: 'Search results for Union', captures: [await shot(page, theme, 'search-results')] };
    await collect(page, bucket, def, theme);
  }, log);

  await safe(`${theme}/search-none`, async () => {
    await page.locator('#search').fill('zzzzqqqq');
    await page.waitForTimeout(1500);
    const def = { id: 'search-none', label: 'Search with no matches', captures: [await shot(page, theme, 'search-none')] };
    await collect(page, bucket, def, theme);
    await page.locator('#search').fill('');
    await page.locator('#search').blur();
    await page.waitForTimeout(400);
  }, log);

  await safe(`${theme}/station-card`, async () => {
    await page.locator('#search').fill('Union');
    await page.waitForTimeout(1700);
    await page.locator('.opt').first().click();
    await page.waitForTimeout(4200);
    const def = { id: 'station-card', label: 'Union Station card', captures: [await shot(page, theme, 'station-card')] };
    await collect(page, bucket, def, theme);
    await page.locator('#card .close').click();
    await page.waitForTimeout(250);
  }, log);

  await safe(`${theme}/stop-card`, async () => {
    await page.locator('#search').fill('Union');
    await page.waitForTimeout(1700);
    const opts = await page.locator('.opt').allTextContents();
    const i = opts.findIndex((t) => /Parada|Stop/i.test(t));
    await page.locator('.opt').nth(Math.max(0, i)).click();
    await page.waitForTimeout(4200);
    const def = { id: 'stop-card', label: 'Union Station bus stop card (#33646)', captures: [await shot(page, theme, 'stop-card')] };
    await collect(page, bucket, def, theme);
    await page.locator('#card .close').click();
    await page.waitForTimeout(250);
    await page.locator('#search').fill('');
    await page.locator('#search').blur();
  }, log);

  // 2. Load details dialog
  await safe(`${theme}/load-details`, async () => {
    await page.goto(`${BASE}/?lang=es&theme=${theme}&v=details`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    await page.locator('#credit-details').click();
    await page.waitForTimeout(500);
    const def = { id: 'load-details', label: 'Load details dialog', captures: [] };
    await collect(page, bucket, def, theme);
    // Scroll the diagnostic block to the Build line and capture it.
    const pre = page.locator('#load-details pre, pre');
    if (await pre.count()) {
      await pre.first().evaluate((el) => {
        const line = [...el.textContent.split('\n')].findIndex((l) => /Build|Compilación/.test(l));
        const cs = getComputedStyle(el);
        const lh = parseFloat(cs.lineHeight) || 17;
        el.scrollTop = Math.max(0, (line - 2) * lh);
        el.closest('[role="dialog"], dialog, #load-details')?.scrollTo?.(0, 9999);
      });
      await page.waitForTimeout(250);
      const obs = await observe(page);
      const copy = await page.locator('#load-details, dialog, [role="dialog"]').first().textContent().catch(() => '');
      bucket.screens.push({
        id: 'load-details-build', label: 'Load details dialog, build line', theme, url: page.url(),
        strings: obs.strings.filter((s) => /Build|Compilaci|uncommitted/.test(s.text)),
        layout: obs.layout,
        findings: obs.strings.filter((s) => !s.data && /uncommitted/.test(s.text)).flatMap((s) => FINDING_RULES.filter((r) => r.re.test(s.text)).map((r) => ({ rule: r.id, text: s.text, key: r.key, path: s.path }))),
        captures: [await shot(page, theme, 'load-details-build')],
        copyHasBuildLine: /Build|Compilaci/.test(copy),
      });
    }
  }, log);

  // 3. Route 15 in Live, alerts, vehicles, vehicle card
  await safe(`${theme}/route`, async () => {
    await page.goto(`${BASE}/?lang=es&theme=${theme}#11/39.745/-104.99/bus/15?mode=live`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    await page.waitForTimeout(6500);
    const def = { id: 'route-card', label: 'Route 15 card in Live (alerts, vehicles now)', captures: [await shot(page, theme, 'route-card')] };
    await collect(page, bucket, def, theme);
    const more = page.locator('#card button.more');
    if (await more.count()) {
      await more.click();
      await page.waitForTimeout(600);
      const open = { id: 'route-more', label: 'Route 15 timetable expanded', captures: [await shot(page, theme, 'route-more')] };
      await collect(page, bucket, open, theme);
      await more.click();
      await page.waitForTimeout(400);
    }
    const rows = page.locator('#card .vehicle-row');
    const n = await rows.count();
    let v = { count: n };
    if (n) {
      await rows.first().click();
      await page.waitForTimeout(3200);
      const def2 = { id: 'vehicle-card', label: 'Vehicle card (from route 15)', captures: [await shot(page, theme, 'vehicle-card')] };
      await collect(page, bucket, def2, theme);
      v.opened = true;
    }
    bucket.screens.push({ id: 'vehicle-row-present', label: 'Vehicle rows count', theme, url: page.url(), strings: [], layout: [], findings: [], captures: [], vehicleRows: v });
  }, log);

  // 4. HOP route card (operator line, HOP site link)
  await safe(`${theme}/hop`, async () => {
    await page.goto(`${BASE}/?lang=es&theme=${theme}&v=hop#10/40.015/-105.27/bus/HOP`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    const more = page.locator('#card button.more');
    if (await more.count()) { await more.click(); await page.waitForTimeout(700); }
    const def = { id: 'hop-route', label: 'HOP route card expanded (operator line, data link)', captures: [await shot(page, theme, 'hop-route')] };
    await collect(page, bucket, def, theme);
  }, log);

  // 5. Live screen + Key in Live
  await safe(`${theme}/live`, async () => {
    await page.goto(`${BASE}/?lang=es&theme=${theme}&v=live#10.25/39.7459/-105.0018?mode=live`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    await page.waitForTimeout(7500);
    const def = { id: 'live', label: 'Live mode', captures: [await shot(page, theme, 'live')] };
    await collect(page, bucket, def, theme);
    await page.locator('#key-toggle').click();
    await page.waitForTimeout(900);
    const def2 = { id: 'key-live', label: 'Key panel while Live is on', captures: [await shot(page, theme, 'key-live')] };
    await collect(page, bucket, def2, theme);
    await page.locator('#key-close').click();
  }, log);

  // 6. Go screen (geolocation granted)
  await safe(`${theme}/go`, async () => {
    await ctx.grantPermissions(['geolocation']);
    await ctx.setGeolocation({ latitude: 39.742, longitude: -104.99 });
    await page.goto(`${BASE}/?lang=es&theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await ready(page);
    await page.locator('#go-button').click();
    await page.waitForTimeout(7500);
    const def = { id: 'go', label: 'Go mode, location granted', captures: [await shot(page, theme, 'go')] };
    await collect(page, bucket, def, theme);
  }, log);

  await ctx.close();

  // 7. Error states (fresh contexts so service-workered files and WebSocket are controlled)
  await safe(`${theme}/search-error`, async () => {
    const c = await mkContext(browser, theme, { serviceWorkers: 'block' });
    const p = await c.newPage();
    await p.goto(`${BASE}/?lang=es&theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await ready(p);
    for (const f of ['directory.json', 'facilities.geojson', 'stops.geojson', 'landmarks.geojson', 'routes.geojson']) {
      await p.route(`**/data/${f}`, (r) => r.abort());
    }
    await p.locator('#search').fill('Union');
    await p.waitForTimeout(1800);
    const def = { id: 'search-error', label: 'Search data failure', captures: [await shot(p, theme, 'search-error')] };
    await collect(p, bucket, def, theme);
    await c.close();
  }, log);

  await safe(`${theme}/live-error`, async () => {
    const c = await mkContext(browser, theme, { serviceWorkers: 'block' });
    const p = await c.newPage();
    await p.addInitScript(() => {
      class BadWS {
        constructor() { setTimeout(() => { this.onerror?.(); this.onclose?.(); }, 300); }
        close() {}
      }
      window.WebSocket = BadWS;
    });
    await p.goto(`${BASE}/?lang=es&theme=${theme}#14/39.7529/-105.0002?mode=live`, { waitUntil: 'domcontentloaded' });
    await ready(p);
    await p.waitForTimeout(3200);
    const def = { id: 'live-error', label: 'Live stream failure', captures: [await shot(p, theme, 'live-error')] };
    await collect(p, bucket, def, theme);
    await c.close();
  }, log);

  await safe(`${theme}/route-stops-error`, async () => {
    const c = await mkContext(browser, theme, { serviceWorkers: 'block' });
    const p = await c.newPage();
    await p.route('**/data/route-stops.geojson', (r) => r.abort());
    await p.goto(`${BASE}/?lang=es&theme=${theme}#10/39.745/-104.995/bus/15`, { waitUntil: 'domcontentloaded' });
    await ready(p);
    await p.waitForTimeout(3000);
    const def = { id: 'route-stops-error', label: 'Route stops failure', captures: [await shot(p, theme, 'route-stops-error')] };
    await collect(p, bucket, def, theme);
    await c.close();
  }, log);

  await safe(`${theme}/departures-error`, async () => {
    const c = await mkContext(browser, theme, { serviceWorkers: 'block' });
    const p = await c.newPage();
    await p.route('**/data/departures/index.json', (r) => r.abort());
    await p.goto(`${BASE}/?lang=es&theme=${theme}#14/39.7529/-105.0002`, { waitUntil: 'domcontentloaded' });
    await ready(p);
    await p.locator('#search').fill('Union');
    await p.waitForTimeout(1700);
    await p.locator('.opt').first().click();
    await p.waitForTimeout(3500);
    const def = { id: 'departures-error', label: 'Departures failure', captures: [await shot(p, theme, 'departures-error')] };
    await collect(p, bucket, def, theme);
    await c.close();
  }, log);

  await safe(`${theme}/go-error`, async () => {
    const c = await mkContext(browser, theme, { serviceWorkers: 'block' });
    const p = await c.newPage();
    await p.route('**/data/stops.geojson', (r) => r.abort());
    await p.goto(`${BASE}/?lang=es&theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await ready(p);
    await p.locator('#go-button').click();
    await p.waitForTimeout(4200);
    const def = { id: 'go-error', label: 'Go stop-list failure', captures: [await shot(p, theme, 'go-error')] };
    await collect(p, bucket, def, theme);
    await c.close();
  }, log);

  await safe(`${theme}/startup-error`, async () => {
    const c = await mkContext(browser, theme, { serviceWorkers: 'block' });
    const p = await c.newPage();
    await p.route('**/js/sheets/first.js', (r) => r.abort());
    await p.goto(`${BASE}/?lang=es&theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(4500);
    const { strings, layout } = await observe(p);
    const english = strings.filter((s) => STARTUP_ENGLISH.some((w) => s.text === w || s.text.includes(w)) && !s.data);
    const findings = english.map((s) => ({
      rule: 'startup-stays-english', text: s.text, path: s.path, attr: s.attr, sr: s.sr || undefined,
      key: 'lang.js keys exist for these words (e.g. `The map couldn’t load. Reload the page to try again.`, `Search the map`, `Key`, `Network`, `Live`, `Go`), but installLanguage() never runs because main.js never loads',
    }));
    bucket.screens.push({
      id: 'startup-error', label: 'Startup module failure (?lang=es)', theme, url: p.url(),
      strings, layout, findings, captures: [await shot(p, theme, 'startup-error')],
      loadingText: strings.find((s) => s.id === 'loading')?.text,
    });
    console.log(`  ${theme} startup-error: ${strings.length} strings, ${findings.length} findings`);
    await c.close();
  }, log);
}

// The no-WebGL path needs a browser that cannot create a WebGL context at all.
async function runNoWebgl(browserArgs, bucket, log) {
  console.log('\n== no WebGL ==');
  let browser;
  try {
    browser = await chromium.launch({ args: browserArgs });
    for (const theme of THEMES) {
      const ctx = await mkContext(browser, theme, { serviceWorkers: 'block' });
      const p = await ctx.newPage();
      await p.goto(`${BASE}/?lang=es&theme=${theme}`, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => {
        const el = document.querySelector('#loading');
        return el && el.textContent.trim().length > 8 && !/Cargando|Loading/.test(el.textContent);
      }, null, { timeout: 25_000 }).catch(() => {});
      await p.waitForTimeout(1200);
      const { strings, layout } = await observe(p);
      const def = { id: 'no-webgl', label: 'No WebGL startup failure', captures: [await shot(p, theme, 'no-webgl')] };
      bucket.screens.push({ id: def.id, label: def.label, theme, url: p.url(), strings, layout, findings: [], captures: [await shot(p, theme, 'no-webgl')] });
      console.log(`  ${theme} no-webgl: ${strings.length} strings, ${layout.length} layout`);
      await ctx.close();
    }
  } catch (error) {
    log.push({ screen: 'no-webgl', error: String(error?.message ?? error) });
    console.log(`  ! no-webgl: ${error?.message ?? error}`);
  } finally { await browser?.close(); }
}

await mkdir(CAP, { recursive: true });
if (process.env.MERGE !== '1') for (const f of await readdir(CAP).catch(() => [])) await rm(new URL(f, CAP));

let manifest = null;
try {
  manifest = await (await fetch(`${BASE}/deploy-manifest.json`, { cache: 'no-store' })).json();
} catch { /* recorded as null */ }

let previous = null;
if (process.env.MERGE === '1') {
  try { previous = JSON.parse(await readFile(new URL('./results.json', HERE), 'utf8')); } catch { /* fresh */ }
}
const bucket = { screens: previous ? previous.screens.filter((s) => !THEMES.includes(s.theme)) : [] };
const log = [];
for (const theme of THEMES) {
  const browser = await chromium.launch({ args: ARGS });
  try {
    await runTheme(browser, theme, bucket, log);
  } finally {
    await browser.close().catch(() => {});
  }
}
await runNoWebgl(['--disable-webgl', '--disable-webgl2', '--disable-gpu'], bucket, log);

const results = {
  issue: 989,
  measuredAt: new Date().toISOString(),
  base: BASE,
  deployManifest: manifest ? {
    commit: manifest.commit ?? null, branch: manifest.branch ?? null, dirty: manifest.dirty ?? null,
    built: manifest.built ?? null, deployed: manifest.deployed ?? null,
  } : null,
  method: {
    browser: 'Playwright Chromium (SwiftShader WebGL)',
    device: 'iPhone 14 profile, 390x844 CSS px, DPR 2, touch, mobile',
    language: '?lang=es (QA switch); RTD names/alert text left as RTD data',
    themes: THEMES,
    screens: [
      'Network', 'Live', 'Go', 'Key (weekday, evening, Saturday, Live)', 'Search results, no results, search data failure',
      'Station card (Union Station)', 'Stop card (#33646)', 'Route card (15, HOP) with alerts, vehicles now, vehicle card',
      'Load details', 'Live stream failure', 'Route stops failure', 'Departures failure', 'Go stop-list failure',
      'Startup module failure', 'No WebGL failure',
    ],
  },
  summary: {
    screens: bucket.screens.length,
    strings: bucket.screens.reduce((n, s) => n + s.strings.length, 0),
    findingMatches: bucket.screens.reduce((n, s) => n + s.findings.length, 0),
    layoutIssues: bucket.screens.reduce((n, s) => n + s.layout.length, 0),
    runErrors: log,
  },
  screens: bucket.screens,
};
await writeFile(new URL('./results.json', HERE), JSON.stringify(results, null, 2) + '\n');
await writeFile(new URL('./run.log', HERE), [
  `Spanish walk of ${BASE} at ${results.measuredAt}`,
  `deploy-manifest: ${JSON.stringify(results.deployManifest)}`,
  ...bucket.screens.map((s) => `${s.theme} ${s.id}: ${s.strings.length} strings, ${s.findings.length} findings, ${s.layout.length} layout issues`),
  ...log.map((e) => `ERROR ${e.screen}: ${e.error}`),
].join('\n') + '\n');
console.log(`\nwrote results.json: ${results.summary.screens} screens, ${results.summary.strings} strings, ${results.summary.findingMatches} finding matches, ${results.summary.layoutIssues} layout issues`);
if (log.length) console.log('run errors:', log);
