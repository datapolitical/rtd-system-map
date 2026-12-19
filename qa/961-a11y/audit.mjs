// Issue #961: accessibility audit of the live map (keyboard, screen-reader names,
// control contrast, reduced motion). Read-only: this script never changes the site.
// Usage: node qa/961-a11y/audit.mjs
// Output: qa/961-a11y/results.json and qa/961-a11y/shots/*.png. Nothing is pushed.
import { chromium, devices } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadImage, createCanvas } from '@napi-rs/canvas';

const BASE = (process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com/').replace(/\/?$/, '/');
const ONLY_REDUCED = process.argv.includes('--reduced-only');
const OUT = path.resolve('qa/961-a11y');
const SHOTS = path.join(OUT, 'shots');
await mkdir(SHOTS, { recursive: true });

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
phone.viewport = { width: 390, height: 844 };
phone.screen = { width: 390, height: 844 };
phone.deviceScaleFactor = 2;

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

const getJSON = async (p) => {
  const r = await fetch(new URL(p, BASE));
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return r.json();
};
const build = await getJSON('/deploy-manifest.json').catch(() => null);
const sheets = await getJSON('/data/sheets.json');
const directory = await getJSON('/data/directory.json');
const station = sheets.stations[0];
const routeCandidate = directory.routes
  .filter((r) => r.mode === 'bus' && /^\d+$/.test(String(r.route)))
  .sort((a, b) => (b.wk_trips ?? 0) - (a.wk_trips ?? 0))[0]?.route ?? directory.routes.find((r) => r.mode === 'bus')?.route;
console.log(`live build: ${build?.commit ?? 'unknown'} dirty=${build?.dirty} built=${build?.builtAt ?? build?.built ?? '?'} station=${station} route=${routeCandidate}`);

const existing = ONLY_REDUCED ? JSON.parse(await readFile(path.join(OUT, 'results.json'), 'utf8')) : null;
const results = existing ?? {
  issue: 961,
  auditedAt: new Date().toISOString(),
  base: BASE,
  live: { finalUrl: null, build, sheetsHub: sheets.hub, station, routeCandidate },
  viewport: phone.viewport,
  browser: null,
  states: [],
  axeStates: [],
  focusWalks: [],
  escape: [],
  accessibleNames: [],
  contrast: [],
  creditBackdrops: [],
  reducedMotion: null,
  errors: [],
};
const save = async () => writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2) + '\n');

// Browser-side helpers: color parsing/compositing, visibility, selector and name.
const pageHelpers = () => {
  const parseColor = (s) => {
    if (!s) return { r: 0, g: 0, b: 0, a: 0 };
    s = String(s).trim();
    if (s === 'transparent' || s === 'none') return { r: 0, g: 0, b: 0, a: 0 };
    if (s.startsWith('#')) {
      let h = s.slice(1);
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      if (h.length === 4) h = h.split('').map((c) => c + c).join('');
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }
    let m = s.match(/^rgba?\(\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)(?:[,\s/]+([-\d.]+%?))?\s*\)$/);
    if (m) {
      let a = 1;
      if (m[4] != null) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: parseFloat(m[1]), g: parseFloat(m[2]), b: parseFloat(m[3]), a };
    }
    m = s.match(/^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([-\d.e]+%?))?\)$/);
    if (m) {
      let a = 1;
      if (m[4] != null) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: parseFloat(m[1]) * 255, g: parseFloat(m[2]) * 255, b: parseFloat(m[3]) * 255, a };
    }
    // Fallback through canvas for other CSS color syntaxes.
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 1;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = s; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      const a = d[3] / 255;
      if (!a) return { r: 0, g: 0, b: 0, a: 0 };
      return { r: Math.min(255, d[0] / a), g: Math.min(255, d[1] / a), b: Math.min(255, d[2] / a), a };
    } catch { return null; }
  };
  const over = (top, bottom) => {
    if (!top) return bottom;
    if (!bottom) bottom = { r: 0, g: 0, b: 0, a: 0 };
    const a = top.a + bottom.a * (1 - top.a);
    if (!a) return { r: 0, g: 0, b: 0, a: 0 };
    return { r: (top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / a, g: (top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / a, b: (top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / a, a };
  };
  const rgb = (c) => c ? `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})` : 'unparsed';
  const lum = (c) => {
    const f = (v) => { v = Math.max(0, Math.min(255, v)) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const contrast = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.closest('[hidden]')) return false;
    let n = el;
    while (n && n.nodeType === 1) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
      if (parseFloat(s.opacity) === 0) return false;
      n = n.parentElement;
    }
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const s = getComputedStyle(el);
    if (s.clipPath && s.clipPath !== 'none' && r.width <= 4 && r.height <= 4) return false;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
    return true;
  };
  const sel = (el) => {
    if (!el) return '';
    if (el === document.body) return 'body';
    if (el === document.documentElement) return 'html';
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1) {
      if (n === document.body) { parts.unshift('body'); break; }
      if (n.id) { parts.unshift('#' + n.id); break; }
      const cls = typeof n.className === 'string' ? n.className.split(/\s+/).filter(Boolean).slice(0, 3) : [];
      let part = n.tagName.toLowerCase() + (cls.length ? '.' + cls.join('.') : '');
      const par = n.parentElement;
      if (par) {
        const same = [...par.children].filter((c) => c.tagName === n.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`;
      }
      parts.unshift(part);
      n = n.parentElement;
    }
    return parts.join(' > ').replace(/^body > /, '');
  };
  const textOf = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const accessibleName = (el) => {
    if (!el) return '';
    const al = el.getAttribute && el.getAttribute('aria-label');
    if (al && al.trim()) return al.trim();
    const lb = el.getAttribute && el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
      if (t) return t;
    }
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
      const ph = el.getAttribute('placeholder'); const ti = el.getAttribute('title');
      const lab = el.labels && el.labels.length ? [...el.labels].map(textOf).join(' ') : '';
      return (lab || ph || ti || el.value || '').trim();
    }
    const txt = textOf(el);
    if (txt) return txt.slice(0, 200);
    const t = el.getAttribute && el.getAttribute('title');
    return t ? t.trim() : '';
  };
  const backdrop = (el, overrideBottom) => {
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
    let bg = { r: 0, g: 0, b: 0, a: 0 };
    for (const n of chain) {
      const s = getComputedStyle(n);
      const c = parseColor(s.backgroundColor);
      if (c && c.a > 0) bg = over(c, bg);
    }
    let base = overrideBottom;
    if (!base) {
      const bodyBg = parseColor(getComputedStyle(document.body).backgroundColor);
      if (bodyBg && bodyBg.a >= 1) base = bodyBg;
      else {
        const g = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim();
        base = parseColor(g) || { r: 255, g: 255, b: 255, a: 1 };
      }
    }
    if (bg.a < 1) bg = over(bg, base);
    return bg;
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity) || 0;
    return o;
  };
  window.__qaA11y = { parseColor, over, rgb, lum, contrast, visible, sel, textOf, accessibleName, backdrop, opacityOf };
};

const contextOptions = (theme, reducedMotion = 'no-preference') => ({
  ...phone,
  browserName: 'chromium',
  colorScheme: theme,
  reducedMotion,
  geolocation: { latitude: sheets.hub[1], longitude: sheets.hub[0] },
  permissions: ['geolocation'],
});

let visitN = 0;
const settle = async (page) => {
  await page.waitForFunction(() => window.sheetsMap?.isStyleLoaded() && window.sheetsMap.areTilesLoaded() && !window.sheetsMap.isMoving(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => !document.getElementById('poster'), null, { timeout: 6000 }).catch(() => {});
  await page.evaluate(() => { document.getElementById('poster')?.remove(); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
};
const visit = async (page, label) => {
  const url = new URL(BASE);
  url.searchParams.set('qa-a11y', `961-${label}-${++visitN}`);
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsAll, null, { timeout: 90000 });
  await settle(page);
  await page.evaluate(pageHelpers);
  const meta = await page.evaluate(() => ({ url: location.href, title: document.title, theme: document.documentElement.dataset.theme, lang: document.documentElement.lang, screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, build: document.querySelector('#credit')?.textContent?.trim()?.slice(0, 40) }));
  if (!results.live.finalUrl) results.live.finalUrl = meta.url.split('?')[0];
  results.states.push({ label, ...meta });
  return meta;
};

const shot = async (page, name) => {
  const file = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file });
  return `shots/${name}.png`;
};

const simplifyAxe = (data) => {
  const one = (r) => ({
    id: r.id, impact: r.impact, help: r.help, helpUrl: r.helpUrl, description: r.description,
    nodes: r.nodes.map((n) => ({
      target: n.target, html: n.html, impact: n.impact, failureSummary: n.failureSummary,
      any: n.any?.map((a) => ({ id: a.id, impact: a.impact, message: a.message, data: a.data })),
      all: n.all?.map((a) => ({ id: a.id, impact: a.impact, message: a.message, data: a.data })),
      none: n.none?.map((a) => ({ id: a.id, impact: a.impact, message: a.message, data: a.data })),
    })),
  });
  const out = {
    violations: (data.violations || []).map(one),
    incomplete: (data.incomplete || []).map(one),
    passesCount: (data.passes || []).reduce((s, r) => s + r.nodes.length, 0),
    inapplicableCount: (data.inapplicable || []).length,
    counts: {
      violations: (data.violations || []).reduce((s, r) => s + r.nodes.length, 0),
      incomplete: (data.incomplete || []).reduce((s, r) => s + r.nodes.length, 0),
      incompleteRules: Object.fromEntries((data.incomplete || []).map((r) => [r.id, r.nodes.length])),
    },
  };
  return out;
};
const runAxe = async (page, state, theme) => {
  const data = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const res = simplifyAxe(data);
  results.axeStates.push({ state, theme, ...res });
  const v = res.counts.violations;
  const inc = res.counts.incomplete;
  console.log(`axe ${theme} ${state}: violations=${v} incomplete=${inc} (${JSON.stringify(res.counts.incompleteRules)})`);
  return res;
};

const contrastAudit = async (page, state, theme) => {
  const raw = await page.evaluate(() => {
    const A = window.__qaA11y;
    const failures = [];
    let textChecked = 0, textSkippedDisabled = 0, iconsChecked = 0, indicatorsChecked = 0;
    const allTextFailures = [];
    const recordText = (el, text, colorStr, threshold, extra = {}) => {
      const s = getComputedStyle(el);
      const bg = A.backdrop(el);
      let fg = A.parseColor(colorStr) || A.parseColor(s.color);
      if (!fg) return;
      const op = A.opacityOf(el);
      if (op < 1) fg = { ...fg, a: fg.a * op };
      if (fg.a < 1) fg = A.over(fg, bg);
      const ratio = A.contrast(fg, bg);
      const item = {
        kind: 'text', selector: A.sel(el), text: text.replace(/\s+/g, ' ').trim().slice(0, 90),
        color: colorStr, bg: A.rgb(bg), ratio: Math.round(ratio * 100) / 100, threshold,
        fontSize: parseFloat(s.fontSize), fontWeight: parseInt(s.fontWeight) || 400,
        pass: ratio + 0.005 >= threshold, ...extra,
      };
      if (extra.disabled) return;
      textChecked++;
      if (!item.pass) { failures.push(item); allTextFailures.push(item); }
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const el = node.parentElement;
      if (!el) continue;
      if (el.closest('script, style, noscript, template')) continue;
      if (!A.visible(el)) continue;
      if (el.closest('.sr')) continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      if (el.closest('option')) continue;
      const disabled = Boolean(el.closest(':disabled'));
      if (disabled) { textSkippedDisabled++; continue; }
      const s = getComputedStyle(el);
      const fs = parseFloat(s.fontSize), fw = parseInt(s.fontWeight) || 400;
      const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
      recordText(el, text, s.color, large ? 3 : 4.5);
    }
    // Input text / placeholder (text nodes are not exposed for inputs).
    for (const el of document.querySelectorAll('input, textarea')) {
      if (!A.visible(el) || el.disabled) continue;
      const s = getComputedStyle(el);
      if ((el.value || '').trim()) {
        const fs = parseFloat(s.fontSize), fw = parseInt(s.fontWeight) || 400;
        recordText(el, el.value, s.color, fs >= 24 || (fs >= 18.66 && fw >= 700) ? 3 : 4.5, { input: 'value' });
      } else if (el.getAttribute('placeholder')) {
        const ps = getComputedStyle(el, '::placeholder');
        const fs = parseFloat(s.fontSize), fw = parseInt(s.fontWeight) || 400;
        recordText(el, el.getAttribute('placeholder'), ps.color, fs >= 24 || (fs >= 18.66 && fw >= 700) ? 3 : 4.5, { input: 'placeholder' });
      }
    }
    // Icon controls: an SVG inside a button/link draws with currentColor; check against control background.
    const seenIconControls = new Set();
    for (const svg of document.querySelectorAll('svg')) {
      if (!A.visible(svg)) continue;
      const control = svg.closest('button, a[href], [role="button"]');
      if (!control || !A.visible(control) || control.disabled) continue;
      if (seenIconControls.has(control)) continue;
      seenIconControls.add(control);
      const s = getComputedStyle(control);
      const bg = A.backdrop(control);
      const fg = A.parseColor(s.color);
      if (!fg) continue;
      const ratio = A.contrast(A.over(fg, bg), bg);
      const item = {
        kind: 'icon', selector: A.sel(control), name: A.accessibleName(control), color: s.color, bg: A.rgb(bg),
        ratio: Math.round(ratio * 100) / 100, threshold: 3, pass: ratio + 0.005 >= 3,
        hasVisibleText: [...control.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim() || n.nodeType === 1 && !n.matches('svg') && !n.classList.contains('sr') && n.textContent.trim()),
      };
      iconsChecked++;
      if (!item.pass) failures.push(item);
    }
    // Status dots / indicator pseudo-elements.
    const checkPseudo = (el, pseudo, label, threshold = 3) => {
      if (!el || !A.visible(el)) return;
      const ps = getComputedStyle(el, pseudo);
      const has = ps.content && ps.content !== 'none' && ps.content !== 'normal';
      const bgc = A.parseColor(ps.backgroundColor);
      if (!has || !bgc || bgc.a === 0) return;
      const bg = A.backdrop(el);
      const fg = bgc.a < 1 ? A.over(bgc, bg) : bgc;
      const ratio = A.contrast(fg, bg);
      const item = {
        kind: 'indicator', selector: `${A.sel(el)}${pseudo}`, label, color: ps.backgroundColor, bg: A.rgb(bg),
        ratio: Math.round(ratio * 100) / 100, threshold, pass: ratio + 0.005 >= threshold,
      };
      indicatorsChecked++;
      if (!item.pass) failures.push(item);
    };
    checkPseudo(document.querySelector('#live-button'), '::before', 'Live pressed indicator');
    for (const t of document.querySelectorAll('#card .next time.live')) checkPseudo(t, '::before', 'Live departure marker');
    // Mode control active-state ring (inset box-shadow). Record its contrast when visible.
    const pressed = document.querySelector('#mode-control button[aria-pressed="true"]');
    if (pressed) {
      const ps = getComputedStyle(pressed);
      const m = [...ps.boxShadow.matchAll(/(?:rgba?\([^)]*\)|color\([^)]*\))/g)].map((x) => x[0]);
      if (m.length) {
        const ring = A.parseColor(m[m.length - 1]);
        const card = A.backdrop(pressed.parentElement);
        const fg = ring && ring.a < 1 ? A.over(ring, card) : ring;
        if (fg) {
          const ratio = A.contrast(fg, card);
          const item = { kind: 'indicator', selector: `${A.sel(pressed)} (active ring)`, label: 'Mode active-state ring', color: m[m.length - 1], bg: A.rgb(card), ratio: Math.round(ratio * 100) / 100, threshold: 3, pass: ratio + 0.005 >= 3 };
          indicatorsChecked++;
          if (!item.pass) failures.push(item);
        }
      }
    }
    return { failures, textChecked, textSkippedDisabled, iconsChecked, indicatorsChecked, totalChecked: textChecked + iconsChecked + indicatorsChecked };
  });
  raw.state = state; raw.theme = theme;
  results.contrast.push(raw);
  console.log(`contrast ${theme} ${state}: checked=${raw.totalChecked} failures=${raw.failures.length}${raw.failures.length ? ' [' + raw.failures.map((f) => `${f.selector}:${f.ratio}<${f.threshold}`).join('; ') + ']' : ''}`);
  return raw;
};

const readFocusInfo = async (page) => page.evaluate(() => {
  const A = window.__qaA11y;
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  const s = getComputedStyle(el);
  const num = (v) => parseFloat(v) || 0;
  const ring = (node, style, source) => {
    const width = num(style.outlineWidth);
    const color = style.outlineColor;
    const parsed = A.parseColor(color);
    const has = style.outlineStyle !== 'none' && width > 0 && parsed && parsed.a > 0;
    if (!has) return null;
    const bg = A.backdrop(node);
    const fg = parsed.a < 1 ? A.over(parsed, bg) : parsed;
    return {
      source, element: A.sel(node), outlineStyle: style.outlineStyle, outlineWidth: width, outlineColor: color,
      outlineOffset: style.outlineOffset, contrast: Math.round(A.contrast(fg, bg) * 100) / 100,
      background: A.rgb(bg), isAuto: style.outlineStyle === 'auto',
    };
  };
  let ringInfo = ring(el, s, 'self');
  if (!ringInfo) {
    for (let p = el.parentElement; p && p.nodeType === 1; p = p.parentElement) {
      if (!p.matches(':focus-within')) continue;
      const ps = getComputedStyle(p);
      const r = ring(p, ps, 'focus-within-parent');
      if (r) { ringInfo = r; break; }
    }
  }
  const boxShadow = s.boxShadow && s.boxShadow !== 'none' ? s.boxShadow : null;
  // Does an outside outline fall outside a clipping ancestor/viewport?
  const r = el.getBoundingClientRect();
  let clipped = false;
  let clipDetail = null;
  if (ringInfo) {
    const offset = num(ringInfo.outlineOffset);
    const w = ringInfo.outlineWidth;
    const side = offset >= 0 ? offset + w : Math.max(0, w - Math.abs(offset));
    const outer = { left: r.left - side, top: r.top - side, right: r.right + side, bottom: r.bottom + side };
    if (outer.left < -0.5 || outer.top < -0.5 || outer.right > innerWidth + 0.5 || outer.bottom > innerHeight + 0.5) {
      clipped = true; clipDetail = 'outside viewport';
    }
    for (let p = el.parentElement; p && p.nodeType === 1; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (!/(hidden|clip|auto|scroll)/.test(`${ps.overflowX} ${ps.overflowY}`)) continue;
      const pr = p.getBoundingClientRect();
      if (outer.left < pr.left - 0.5 || outer.top < pr.top - 0.5 || outer.right > pr.right + 0.5 || outer.bottom > pr.bottom + 0.5) {
        clipped = true; clipDetail = `outside overflow of ${A.sel(p)}`; break;
      }
    }
  }
  // Contrast of box-shadow focus rings if no outline.
  let boxShadowContrast = null;
  if (!ringInfo && boxShadow) {
    const colors = [...boxShadow.matchAll(/(?:rgba?\([^)]*\)|color\([^)]*\))/g)].map((x) => x[0]);
    if (colors.length) {
      const c = A.parseColor(colors[colors.length - 1]);
      const bg = A.backdrop(el);
      if (c) boxShadowContrast = Math.round(A.contrast(c.a < 1 ? A.over(c, bg) : c, bg) * 100) / 100;
    }
  }
  const role = el.getAttribute('role') || '';
  return {
    selector: A.sel(el), tag: el.tagName.toLowerCase(), id: el.id || null, cls: typeof el.className === 'string' ? el.className : '',
    type: el.getAttribute('type'), role, name: A.accessibleName(el), ariaLabel: el.getAttribute('aria-label'),
    text: A.textOf(el).slice(0, 120), disabled: !!el.disabled,
    rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} offset ${s.outlineOffset}`,
    ring: ringInfo, boxShadow: boxShadow ? boxShadow.slice(0, 200) : null, boxShadowContrast,
    clipped, clipDetail, visible: A.visible(el), focusVisible: el.matches(':focus-visible'),
    parentFocusWithin: Boolean(el.closest(':focus-within')),
  };
});

const focusWalk = async (page, state, theme) => {
  // Reset the sequential-focus start point to the top of the document (a plain blur()
  // keeps the last clicked control as the start point, which would skip earlier controls).
  await page.evaluate(() => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    document.body.setAttribute('tabindex', '-1');
    document.body.focus({ preventScroll: true });
    document.body.removeAttribute('tabindex');
  });
  const stops = [];
  const seen = new Set();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const info = await readFocusInfo(page);
    if (!info) break;
    const key = `${info.selector}|${info.tag}`;
    if (seen.has(key)) break;
    seen.add(key);
    stops.push(info);
  }
  // Visible controls in this state (for reachability + accessible name coverage).
  const controls = await page.evaluate(() => {
    const A = window.__qaA11y;
    const sel = 'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      if (!A.visible(el)) continue;
      if (el.closest('[hidden]')) continue;
      if (el.matches('#card, #key, #load-details, dialog')) continue;
      // Skip containers that are not controls? Keep footer/dialog etc. to expose semantics.
      out.push({
        selector: A.sel(el), tag: el.tagName.toLowerCase(), id: el.id || null, cls: typeof el.className === 'string' ? el.className : '',
        role: el.getAttribute('role') || '', tabindex: el.getAttribute('tabindex'), tabIndex: el.tabIndex,
        name: A.accessibleName(el), ariaLabel: el.getAttribute('aria-label'), title: el.getAttribute('title'),
        ariaDescription: el.getAttribute('aria-description'), ariaKeyshortcuts: el.getAttribute('aria-keyshortcuts'),
        ariaPressed: el.getAttribute('aria-pressed'), ariaExpanded: el.getAttribute('aria-expanded'),
        text: A.textOf(el).slice(0, 140),
      });
    }
    return out;
  });
  const walked = new Set(stops.map((s) => s.selector));
  for (const c of controls) {
    c.reachableByTab = walked.has(c.selector);
    c.hasAccessibleName = Boolean(c.name && c.name.trim());
  }
  const focusedControls = stops.map((s) => s.selector);
  const focusIssues = stops.filter((s) => {
    const ring = s.ring;
    if (!ring) return true;
    if (s.clipped) return true;
    if (ring.isAuto) return true;
    return false;
  });
  const result = { state, theme, stops, controls, focusIssues: focusIssues.map((s) => ({ selector: s.selector, name: s.name, ring: s.ring, clipped: s.clipped, clipDetail: s.clipDetail, boxShadow: s.boxShadow })), summary: {
    stops: stops.length, controls: controls.length, unreachable: controls.filter((c) => !c.reachableByTab).map((c) => c.selector),
    unnamed: controls.filter((c) => !c.hasAccessibleName).map((c) => c.selector),
    focusIssues: focusIssues.map((s) => s.selector),
  } };
  results.focusWalks.push(result);
  console.log(`focus ${theme} ${state}: stops=${stops.length} controls=${controls.length} unnamed=${result.summary.unnamed.length} unreachable=${result.summary.unreachable.length} ringIssues=${result.summary.focusIssues.join(',') || 'none'}`);
  return result;
};

const axeAndContrast = async (page, state, theme, { focus = false, shotName = null } = {}) => {
  const out = { state, theme, shot: null, axe: null, contrast: null, focus: null };
  await page.waitForTimeout(350);
  if (shotName) out.shot = await shot(page, `${shotName}-${theme}`);
  out.axe = await runAxe(page, state, theme);
  out.contrast = await contrastAudit(page, state, theme);
  if (focus) out.focus = await focusWalk(page, state, theme);
  await save();
  return out;
};

const openSearch = async (page, query) => {
  await page.locator('#search').click();
  await page.locator('#search').fill(query);
  await page.waitForSelector('#search-list .opt', { timeout: 30000 });
  await page.waitForTimeout(200);
};

const escapeTest = async (page, label, fn) => {
  const info = await fn();
  results.escape.push({ label, ...info });
  console.log(`escape ${label}: ${JSON.stringify(info).slice(0, 260)}`);
  return info;
};

const stateInfo = async (page) => page.evaluate(() => ({
  focus: document.activeElement ? (document.activeElement.id || document.activeElement.getAttribute('data-do') || document.activeElement.tagName.toLowerCase()) : null,
  cardHidden: document.querySelector('#card')?.hidden, cardClass: document.querySelector('#card')?.className,
  keyHidden: document.querySelector('#key-panel')?.hidden, keyExpanded: document.querySelector('#key-toggle')?.getAttribute('aria-expanded'),
  searchValue: document.querySelector('#search')?.value, searchExpanded: document.querySelector('#search')?.getAttribute('aria-expanded'),
  popHidden: document.querySelector('#finder .pop')?.hidden, clearHidden: document.querySelector('#finder .clear')?.hidden,
  goSearch: document.documentElement.classList.contains('go-search'), go: document.documentElement.classList.contains('go'),
  dialogOpen: document.querySelector('#load-details')?.open ?? null, mode: ['network', 'live', 'go'].find((m) => document.querySelector(`#${m}-button`)?.getAttribute('aria-pressed') === 'true'),
  liveStatus: document.querySelector('#live-status')?.textContent, liveStatusClass: document.querySelector('#live-status')?.className,
  vehicles: window.sheetsMap?.querySourceFeatures('live-vehicles')?.length ?? null,
  goLine: document.querySelector('#go-line')?.textContent,
}));

const openStationCard = async (page) => {
  await openSearch(page, station);
  const opts = await page.evaluate(() => [...document.querySelectorAll('#search-list .opt')].slice(0, 5).map((o) => ({ label: o.getAttribute('aria-label'), text: o.innerText.replace(/\s+/g, ' ').trim() })));
  const stationIndex = await page.evaluate((st) => [...document.querySelectorAll('#search-list .opt')].findIndex((o) => new RegExp(st.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(o.innerText) && /Rail station/.test(o.innerText)), station);
  if (stationIndex > 0) for (let i = 0; i < stationIndex; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#card:not([hidden])', { timeout: 30000 });
  await page.waitForFunction(() => /arrival|route|list/.test(document.querySelector('#card')?.className || ''), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
  return opts;
};

const openRouteCard = async (page) => {
  let route = routeCandidate;
  let opts = [];
  for (const candidate of [routeCandidate, ...directory.routes.filter((r) => r.mode === 'bus' && /^\d+$/.test(String(r.route))).sort((a, b) => (b.wk_trips ?? 0) - (a.wk_trips ?? 0)).map((r) => r.route).filter((r) => r !== routeCandidate)]) {
    await openSearch(page, String(candidate));
    opts = await page.evaluate(() => [...document.querySelectorAll('#search-list .opt')].slice(0, 3).map((o) => ({ label: o.getAttribute('aria-label'), text: o.innerText.replace(/\s+/g, ' ').trim() })));
    const idx = await page.evaluate((r) => [...document.querySelectorAll('#search-list .opt')].findIndex((o) => (o.getAttribute('aria-label') || '').startsWith(`Route ${r},`) || (o.querySelector('.main')?.textContent || '').trim() === String(r)), String(candidate));
    if (idx >= 0) {
      for (let i = 0; i < idx; i++) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.waitForSelector('#card:not([hidden])', { timeout: 30000 });
      await page.waitForFunction(() => document.querySelector('#card')?.classList.contains('route'), null, { timeout: 15000 }).catch(() => {});
      if (await page.evaluate(() => document.querySelector('#card')?.classList.contains('route'))) { route = candidate; await page.waitForTimeout(700); return { route: String(route), opts }; }
    }
    await page.locator('#search').fill('');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  throw new Error('No route card opened for candidate routes');
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
results.browser = await browser.version();
console.log(`browser: ${results.browser}`);

if (!ONLY_REDUCED) for (const theme of ['light', 'dark']) {
  console.log(`\n===== ${theme.toUpperCase()} =====`);
  const context = await browser.newContext(contextOptions(theme));
  const page = await context.newPage();
  await page.addInitScript(pageHelpers);
  page.on('pageerror', (e) => results.errors.push(`${theme}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') results.errors.push(`${theme} console: ${m.text().slice(0, 200)}`); });
  await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));

  // --- Network at rest -------------------------------------------------------------
  await visit(page, `${theme}-network`);
  let state = await axeAndContrast(page, 'network-rest', theme, { focus: true, shotName: 'network-rest' });
  results.states.at(-1).data = state;

  // --- Key open --------------------------------------------------------------------
  await page.locator('#key-toggle').click();
  await page.waitForSelector('#key-panel:not([hidden])');
  await page.waitForTimeout(500);
  await axeAndContrast(page, 'key-open', theme, { focus: true, shotName: 'key-open' });
  // Escape inside the panel (focus starts on #key-close).
  await escapeTest(page, `${theme} key-open Escape with focus on close button`, async () => {
    await page.locator('#key-close').focus();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    return stateInfo(page);
  });
  // Reopen and move focus outside the panel before pressing Escape.
  await page.locator('#key-toggle').click();
  await page.waitForSelector('#key-panel:not([hidden])');
  await page.locator('#network-button').focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const keyOutside = await escapeTest(page, `${theme} key-open Escape with focus outside panel (#network-button)`, async () => stateInfo(page));
  // Close it again for the next state (click toggle, or close button).
  if (!keyOutside.keyHidden) { await page.locator('#key-toggle').click(); await page.waitForTimeout(150); }

  // --- Search open, station card ---------------------------------------------------
  await visit(page, `${theme}-search`);
  const stationOpts = await openSearch(page, station);
  await axeAndContrast(page, 'search-open', theme, { focus: true, shotName: 'search-open' });
  // Reopen the popup after the Tab walk (focusout closes it) for the Escape tests.
  await openSearch(page, station);
  const sOpt = await page.evaluate(() => ({
    input: { name: document.querySelector('#search').getAttribute('aria-label'), role: document.querySelector('#search').getAttribute('role'), expanded: document.querySelector('#search').getAttribute('aria-expanded'), activedescendant: document.querySelector('#search').getAttribute('aria-activedescendant') },
    options: [...document.querySelectorAll('#search-list .opt')].map((o) => ({ role: o.getAttribute('role'), label: o.getAttribute('aria-label'), ariaSelected: o.getAttribute('aria-selected'), tabindex: o.getAttribute('tabindex'), id: o.id })),
    groups: [...document.querySelectorAll('#search-list [role="group"]')].map((g) => ({ label: document.getElementById(g.getAttribute('aria-labelledby'))?.textContent })),
  }));
  results.accessibleNames.push({ theme, state: 'search-open', ...sOpt });
  await escapeTest(page, `${theme} search Escape #1 (popup open)`, async () => {
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); return stateInfo(page);
  });
  await escapeTest(page, `${theme} search Escape #2 (value present)`, async () => {
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); return stateInfo(page);
  });

  // Station card via search.
  await visit(page, `${theme}-station`);
  const optsStation = await openStationCard(page);
  results.accessibleNames.push({ theme, state: 'station-card', searchOptions: optsStation, cardTree: await page.locator('#card').ariaSnapshot().catch((e) => `error: ${e.message}`) });
  await axeAndContrast(page, 'station-card', theme, { focus: true, shotName: 'station-card' });
  await escapeTest(page, `${theme} station card Escape`, async () => {
    await page.keyboard.press('Escape'); await page.waitForTimeout(250); return stateInfo(page);
  });

  // Route card + more expanded.
  await visit(page, `${theme}-route`);
  const routeInfo = await openRouteCard(page);
  results.accessibleNames.push({ theme, state: 'route-card', routeInfo });
  await axeAndContrast(page, 'route-card', theme, { focus: true, shotName: 'route-card' });
  if (await page.locator('#card button.more').count()) {
    await page.locator('#card button.more').click();
    await page.waitForSelector('#route-more:not([hidden])', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(400);
    await axeAndContrast(page, 'route-card-more', theme, { focus: true, shotName: 'route-card-more' });
    const linkInfo = await page.evaluate(() => {
      const a = document.querySelector('#route-more a.link');
      if (!a) return null;
      return { text: a.textContent.replace(/\s+/g, ' ').trim(), href: a.href, target: a.target, rel: a.rel, ariaLabel: a.getAttribute('aria-label') };
    });
    results.accessibleNames.push({ theme, state: 'route-more-link', linkInfo });
  }

  // --- Live mode -------------------------------------------------------------------
  await visit(page, `${theme}-live`);
  await page.locator('#live-button').click();
  await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true' && Boolean(window.sheetsLive), null, { timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-busy') === 'false', null, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => (window.sheetsMap?.querySourceFeatures('live-vehicles')?.length ?? 0) > 0, null, { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => !/Loading live positions/.test(document.querySelector('#live-status')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await axeAndContrast(page, 'live-mode', theme, { focus: true, shotName: 'live-mode' });
  // Open the station card while live, to catch live departure rows if present.
  await openStationCard(page);
  const liveCard = await page.evaluate(() => ({ liveTimes: document.querySelectorAll('#card .next time.live').length, cardText: document.querySelector('#card')?.innerText.slice(0, 300) }));
  results.states.at(-1).data = liveCard;
  await axeAndContrast(page, 'live-station-card', theme, { focus: false, shotName: 'live-station-card' });
  await page.locator('#card button.close').click().catch(() => {});
  await page.waitForTimeout(200);

  // --- Go mode ---------------------------------------------------------------------
  await visit(page, `${theme}-go`);
  await page.locator('#go-button').click();
  await page.waitForFunction(() => document.documentElement.classList.contains('go') && document.querySelector('#go-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 60000 });
  await page.waitForFunction(() => !/finding what is heading/.test(document.querySelector('#go-line')?.textContent || ''), null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector('#locate-toggle')?.getAttribute('aria-pressed') === 'true' || document.querySelector('#locate-off')?.hidden === false, null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const goInfo = await stateInfo(page);
  results.states.at(-1).data = { ...goInfo, locateLabel: await page.locator('#locate-toggle').getAttribute('aria-label'), locateOffHidden: await page.locator('#locate-off').getAttribute('hidden') };
  await axeAndContrast(page, 'go-mode', theme, { focus: true, shotName: 'go-mode' });
  // Go search folded button: focus opens the field, query works, Escape behaviour.
  await page.locator('#search').focus();
  await page.waitForTimeout(250);
  await openSearch(page, station);
  await axeAndContrast(page, 'go-search-open', theme, { focus: true, shotName: 'go-search-open' });
  // Reopen Go's search field and popup after the Tab walk collapsed it.
  await page.locator('#search').focus();
  await openSearch(page, station);
  await escapeTest(page, `${theme} go search Escape #1`, async () => {
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); return stateInfo(page);
  });
  await escapeTest(page, `${theme} go search Escape #2`, async () => {
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); return stateInfo(page);
  });
  await escapeTest(page, `${theme} go search Tab away`, async () => {
    await page.keyboard.press('Tab'); await page.waitForTimeout(250); return stateInfo(page);
  });

  // --- Load details dialog ---------------------------------------------------------
  await visit(page, `${theme}-dialog`);
  await page.locator('#credit').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#load-details[open]', { timeout: 10000 });
  await page.waitForTimeout(400);
  const dialogInfo = await page.evaluate(() => {
    const d = document.querySelector('#load-details');
    return {
      tag: d.tagName.toLowerCase(), role: d.getAttribute('role'), ariaLabelledby: d.getAttribute('aria-labelledby'), ariaModal: d.getAttribute('aria-modal'),
      heading: d.querySelector('h2')?.textContent, controls: [...d.querySelectorAll('button, [tabindex]')].map((el) => ({ tag: el.tagName.toLowerCase(), text: el.textContent.trim(), ariaLabel: el.getAttribute('aria-label'), tabindex: el.getAttribute('tabindex'), dataDo: el.getAttribute('data-do') })),
      focus: document.activeElement?.getAttribute('data-do') || document.activeElement?.tagName,
    };
  });
  results.accessibleNames.push({ theme, state: 'load-details-dialog', dialogInfo });
  await axeAndContrast(page, 'load-details-dialog', theme, { focus: true, shotName: 'load-details-dialog' });
  await escapeTest(page, `${theme} load details dialog Escape returns focus`, async () => {
    await page.keyboard.press('Escape'); await page.waitForTimeout(300); return stateInfo(page);
  });

  // --- Footer semantics / credit measured backdrop / focus ring captures ------------
  const footerInfo = await page.evaluate(() => {
    const c = document.getElementById('credit');
    const A = window.__qaA11y;
    return {
      tag: c.tagName.toLowerCase(), tabindex: c.getAttribute('tabindex'), role: c.getAttribute('role'),
      ariaLabel: c.getAttribute('aria-label'), ariaDescription: c.getAttribute('aria-description'), ariaKeyshortcuts: c.getAttribute('aria-keyshortcuts'),
      accessibleName: A.accessibleName(c), links: [...c.querySelectorAll('a')].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') })),
      detailsButton: (() => { const b = document.getElementById('credit-details'); return b ? { text: b.textContent, ariaLabel: b.getAttribute('aria-label'), title: b.getAttribute('title'), style: b.getAttribute('style') } : null; })(),
      snapshot: null,
    };
  });
  footerInfo.snapshot = await page.locator('#credit').ariaSnapshot().catch((e) => `error: ${e.message}`);
  results.accessibleNames.push({ theme, state: 'credit-footer', footerInfo });
  // Capture focused suspects: canvas, credit-details, footer link (focused via real Tab to canvas).
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  // Walk until canvas gets focus, capture the whole screen and details.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => document.activeElement?.tagName.toLowerCase() + '#' + (document.activeElement?.id || ''));
    if (id.startsWith('canvas')) break;
  }
  const canvasFocus = await readFocusInfo(page);
  const canvasShot = await shot(page, `focus-canvas-${theme}`);
  results.focusWalks.push({ state: 'canvas-focused-suspect', theme, info: canvasFocus, shot: canvasShot });
  // Direct keyboard focus with :focus-visible on credit-details and first footer link.
  await page.evaluate(() => document.querySelector('#credit-details')?.focus());
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); // make focus-visible from keyboard
  const detailsFocus = await readFocusInfo(page);
  const detailsShot = await shot(page, `focus-credit-details-${theme}`);
  await page.evaluate(() => document.querySelector('#credit a')?.focus());
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  const linkFocus = await readFocusInfo(page);
  const linkShot = await shot(page, `focus-credit-link-${theme}`);
  results.focusWalks.push({ state: 'footer-focus-suspects', theme, details: { info: detailsFocus, shot: detailsShot }, link: { info: linkFocus, shot: linkShot }, canvas: { info: canvasFocus, shot: canvasShot } });

  // Credit backdrop measurement: hide the text (keep layout), screenshot its box, sample underlying pixels.
  {
    const box = await page.locator('#credit').boundingBox();
    if (box) {
      const clip = { x: Math.max(0, Math.floor(box.x)), y: Math.max(0, Math.floor(box.y)), width: Math.min(Math.ceil(box.width), 390), height: Math.ceil(box.height) };
      await page.evaluate(() => { document.getElementById('credit').style.visibility = 'hidden'; });
      const png = await page.screenshot({ clip });
      await page.evaluate(() => { document.getElementById('credit').style.visibility = ''; });
      const img = await loadImage(png);
      const cv = createCanvas(img.width, img.height); const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, img.width, img.height).data;
      const tokens = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        const note = cs.getPropertyValue('--note').trim();
        const ground = cs.getPropertyValue('--ground').trim();
        return { note, ground };
      });
      const parseHex = (h) => { h = h.replace('#', ''); return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) }; };
      const note = parseHex(tokens.note), ground = parseHex(tokens.ground);
      const comp = (r, g, b) => ({ r: ground.r * 0.82 + r * 0.18, g: ground.g * 0.82 + g * 0.18, b: ground.b * 0.82 + b * 0.18 });
      const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const lum = (c) => 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
      const noteL = lum(note);
      const ratios = [];
      for (let i = 0; i < d.length; i += 4) {
        const bg = comp(d[i], d[i + 1], d[i + 2]);
        const bl = lum(bg);
        ratios.push((Math.max(noteL, bl) + 0.05) / (Math.min(noteL, bl) + 0.05));
      }
      ratios.sort((a, b) => a - b);
      const q = (p) => Math.round(ratios[Math.min(ratios.length - 1, Math.floor(p * ratios.length))] * 100) / 100;
      const below = ratios.filter((r) => r < 4.5).length / ratios.length;
      const rec = { theme, box, clip, tokens, note, ground, backgroundOverMap: null, ratio: { min: q(0), p05: q(0.05), median: q(0.5), p95: q(0.95), max: q(0.99) }, fractionBelow4_5: Math.round(below * 1000) / 1000, screenshotOmitted: true };
      results.creditBackdrops.push(rec);
      console.log(`credit backdrop ${theme}: min=${rec.ratio.min} p05=${rec.ratio.p05} median=${rec.ratio.median} below4.5=${rec.fractionBelow4_5}`);
    }
  }

  await context.close();
}

// --- Reduced motion (two contexts, both themes not needed: CSS variables checked both) -----
console.log('\n===== REDUCED MOTION =====');
const reduced = {};
for (const rm of ['no-preference', 'reduce']) {
  const context = await browser.newContext(contextOptions('light', rm));
  const page = await context.newPage();
  await page.addInitScript(pageHelpers);
  await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
  await visit(page, `rm-${rm}`);
  // Instrument MapLibre's camera functions and sample frames inside the page.
  await page.evaluate(() => {
    const map = window.sheetsMap;
    window.__rm = { ops: [], frames: [], sampling: false };
    const wrap = (name) => {
      const orig = map[name].bind(map);
      map[name] = (opts, ...rest) => {
        const copy = opts && typeof opts === 'object' ? { ...opts } : opts;
        if (copy && typeof copy.easing === 'function') copy.easing = '[function]';
        window.__rm.ops.push({ name, t: performance.now(), opts: copy, rest: rest.map((x) => (x && typeof x === 'object' ? { ...x } : x)) });
        return orig(opts, ...rest);
      };
    };
    wrap('easeTo'); wrap('jumpTo'); wrap('flyTo');
    const any = map.any;
    if (any && typeof any === 'object') {
      for (const key of Reflect.ownKeys(any)) {
        const v = any[key];
        if (typeof v === 'function' && /To$/.test(String(key))) {
          try {
            any[key] = (...args) => { window.__rm.ops.push({ name: `any.${String(key)}`, t: performance.now(), opts: typeof args[0] === 'object' ? args[0] : args }); return v.apply(any, args); };
          } catch {}
        }
      }
    }
    const sample = () => {
      if (window.__rm.sampling) {
        window.__rm.frames.push({ t: performance.now(), zoom: +map.getZoom().toFixed(4), center: map.getCenter().toArray().map((v) => +v.toFixed(5)), moving: map.isMoving() });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  const measureMotion = async (label, action) => {
    await page.evaluate(() => { window.__rm.ops = []; window.__rm.frames = []; window.__rm.sampling = true; const s = { zoom: window.sheetsMap.getZoom(), center: window.sheetsMap.getCenter().toArray(), t: performance.now() }; window.__rm.start = s; });
    await action();
    await page.waitForTimeout(700);
    const data = await page.evaluate(() => {
      window.__rm.sampling = false;
      const rm = window.__rm;
      const frames = rm.frames;
      const movingFrames = frames.filter((f) => f.moving).length;
      const changed = frames.filter((f, i) => i > 0 && (f.zoom !== frames[0].zoom || f.center[0] !== frames[0].center[0] || f.center[1] !== frames[0].center[1]));
      const lastChange = changed.length ? changed[changed.length - 1].t - frames[0].t : 0;
      return { ops: rm.ops, frameCount: frames.length, movingFrames, changedFrames: changed.length, firstFrame: frames[0], lastFrame: frames[frames.length - 1], lastChangeMs: Math.round(lastChange), start: rm.start };
    });
    console.log(`rm ${rm} ${label}: ops=${data.ops.map((c) => c.name + JSON.stringify(c.opts)).join(' ')} movingFrames=${data.movingFrames} changedFrames=${data.changedFrames} lastChangeMs=${data.lastChangeMs}`);
    return { label, ...data };
  };
  const zoomIn = await measureMotion('zoom-in-button', async () => { await page.evaluate(() => document.querySelector('#in').click()); });
  await page.waitForTimeout(500);
  const whole = await measureMotion('whole-district-button', async () => { await page.evaluate(() => document.querySelector('#whole').click()); });
  await page.waitForTimeout(500);
  // Search a station and open it: the map eases to the chosen place.
  const searchGo = await measureMotion('search-station-select', async () => {
    await page.locator('#search').click();
    await page.locator('#search').fill(station);
    await page.waitForSelector('#search-list .opt', { timeout: 30000 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
  });
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);
  // Locate (geolocation granted): easing to the rider.
  const locate = await measureMotion('locate-button', async () => { await page.evaluate(() => document.querySelector('#locate-toggle').click()); });
  await page.waitForTimeout(800);
  // Go entry.
  const goEntry = await measureMotion('go-entry', async () => { await page.evaluate(() => document.querySelector('#go-button').click()); });
  await page.waitForTimeout(1500);
  // CSS animation/transition computed values under this preference.
  const cssMotion = await page.evaluate(() => {
    const cs = (sel, pseudo) => { const el = document.querySelector(sel); if (!el) return null; const s = getComputedStyle(el, pseudo); return { transitionProperty: s.transitionProperty, transitionDuration: s.transitionDuration, animationName: s.animationName, animationDuration: s.animationDuration }; };
    const lb = document.querySelector('#live-button');
    const hadPulse = lb?.classList.contains('pulsing');
    lb?.classList.add('pulsing');
    const liveButtonPseudo = cs('#live-button', '::before');
    if (lb && !hadPulse) lb.classList.remove('pulsing');
    const mediaRules = [];
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      const walk = (list) => { for (const r of list) { if (r.media && [...r.media].some((m) => /prefers-reduced-motion/.test(m))) mediaRules.push(r.cssText.slice(0, 700)); if (r.cssRules) walk(r.cssRules); } };
      walk(rules);
    }
    return {
      reduceMatches: matchMedia('(prefers-reduced-motion: reduce)').matches,
      liveStatus: cs('#live-status'), liveButtonPseudo, poster: cs('#poster'), key: cs('#key'), mediaRules,
    };
  });
  // Exercise the route-more arrow and its reduced-motion transition in a real route card.
  let routeMoreSvg = null;
  try {
    await page.locator('#network-button').click();
    await page.waitForTimeout(400);
    await page.locator('#search').fill('');
    await page.keyboard.press('Escape');
    const routeOpened = await openRouteCard(page);
    await page.locator('#card button.more').click();
    await page.waitForTimeout(120);
    routeMoreSvg = await page.evaluate(() => { const el = document.querySelector('#card button.more svg'); if (!el) return null; const s = getComputedStyle(el); return { transitionProperty: s.transitionProperty, transitionDuration: s.transitionDuration, transform: s.transform, routeCardOpen: document.querySelector('#card button.more')?.getAttribute('aria-expanded') }; });
    routeMoreSvg.route = routeOpened.route;
  } catch (e) { routeMoreSvg = { error: e.message.split('\n')[0] }; }
  reduced[rm] = { zoomIn, whole, searchGo, locate, goEntry, cssMotion, routeMoreSvg };
  await context.close();
}
results.reducedMotion = reduced;

await browser.close();
await save();
console.log('\nWrote qa/961-a11y/results.json and shots/');
