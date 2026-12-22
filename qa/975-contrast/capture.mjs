// Issue #975: light-theme contrast of the pressed mode ring, the Live dot,
// the card's live-departure dots and the credit footer. Real-pixel and
// computed-style evidence on the local live build, 390x844 at DPR 2, both
// themes, Chromium.
//
// Run before and after the CSS change on the same local build:
//   PHASE=before CAPTURE_URL=http://127.0.0.1:8788 node qa/975-contrast/capture.mjs
//   PHASE=after  CAPTURE_URL=http://127.0.0.1:8788 node qa/975-contrast/capture.mjs
// Writes qa/975-contrast/<phase>/{results.json,*.png}. Station is derived from
// the build's sheets.json, never named here.
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadImage, createCanvas } from '@napi-rs/canvas';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.CAPTURE_URL || 'http://127.0.0.1:8788').replace(/\/$/, '');
const PHASE = process.env.PHASE === 'before' ? 'before' : 'after';
const OUT = path.join(HERE, PHASE);
await mkdir(OUT, { recursive: true });

const VIEW = { width: 390, height: 844 };
const DPR = 2;
const sheets = await (await fetch(`${BASE}/data/sheets.json`)).json();
const station = sheets.stations?.[0];
if (!station) throw new Error('no station in /data/sheets.json');

// ---- colour maths ----------------------------------------------------------
const parseCssColor = (value) => {
  const s = String(value ?? '').trim();
  let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i.exec(s);
  if (m) {
    const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: alpha };
  }
  m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(s);
  if (m) {
    const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return { r: Number(m[1]) * 255, g: Number(m[2]) * 255, b: Number(m[3]) * 255, a: alpha };
  }
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  throw new Error(`unsupported CSS colour: ${value}`);
};
const over = (fg, bg) => ({
  r: fg.a * fg.r + (1 - fg.a) * bg.r,
  g: fg.a * fg.g + (1 - fg.a) * bg.g,
  b: fg.a * fg.b + (1 - fg.a) * bg.b,
});
const luminance = ({ r, g, b }) => {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const rgbStr = (c) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
const dist = (a, b) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);

// ---- image helpers ---------------------------------------------------------
const imageAt = async (source) => {
  const img = await loadImage(source);
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return { width: img.width, height: img.height, data: ctx.getImageData(0, 0, img.width, img.height).data };
};
const pixel = (img, x, y) => {
  const px = Math.max(0, Math.min(img.width - 1, Math.round(x)));
  const py = Math.max(0, Math.min(img.height - 1, Math.round(y)));
  const i = (py * img.width + px) * 4;
  return { r: img.data[i], g: img.data[i + 1], b: img.data[i + 2] };
};
const scaleOf = (img) => img.width / VIEW.width;

/** Most frequent exact colour inside a CSS rect (the element's own fill). */
function modeColor(img, rect, scale) {
  const counts = new Map();
  const x0 = Math.round(rect.x * scale), x1 = Math.round((rect.x + rect.width) * scale);
  const y0 = Math.round(rect.y * scale), y1 = Math.round((rect.y + rect.height) * scale);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const c = pixel(img, x, y);
    const key = `${c.r},${c.g},${c.b}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [key, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const [r, g, b] = key.split(',').map(Number);
  return { color: { r, g, b }, count };
}

/** Pixels inside a CSS rect close to an expected colour; returns centre and box. */
function findColor(img, rect, scale, target, tolerance = 16) {
  const hits = [];
  const x0 = Math.max(0, Math.floor(rect.x * scale)), x1 = Math.min(img.width, Math.ceil((rect.x + rect.width) * scale));
  const y0 = Math.max(0, Math.floor(rect.y * scale)), y1 = Math.min(img.height, Math.ceil((rect.y + rect.height) * scale));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const c = pixel(img, x, y);
    if (Math.max(Math.abs(c.r - target.r), Math.abs(c.g - target.g), Math.abs(c.b - target.b)) <= tolerance) hits.push({ x, y, ...c });
  }
  if (!hits.length) return null;
  const cx = hits.reduce((s, p) => s + p.x, 0) / hits.length;
  const cy = hits.reduce((s, p) => s + p.y, 0) / hits.length;
  let centre = hits[0], best = Infinity;
  for (const p of hits) { const d = Math.hypot(p.x - cx, p.y - cy); if (d < best) { best = d; centre = p; } }
  return {
    pixels: hits.length,
    centre: { r: centre.r, g: centre.g, b: centre.b },
    centreAt: { x: centre.x, y: centre.y },
    bbox: {
      x: Math.min(...hits.map((p) => p.x)) / scale, y: Math.min(...hits.map((p) => p.y)) / scale,
      width: (Math.max(...hits.map((p) => p.x)) - Math.min(...hits.map((p) => p.x)) + 1) / scale,
      height: (Math.max(...hits.map((p) => p.y)) - Math.min(...hits.map((p) => p.y)) + 1) / scale,
    },
  };
}

/** Sample the inset ring on all four straight sides of a pressed mode button. */
function sampleRing(img, rect) {
  const scale = scaleOf(img);
  const xL = rect.x * scale, xR = (rect.x + rect.width) * scale;
  const yT = rect.y * scale, yB = (rect.y + rect.height) * scale;
  const cx = Math.round((xL + xR) / 2), cy = Math.round((yT + yB) / 2);
  const sides = [
    { side: 'left', from: Math.round(xL), dir: 1, other: cy, horizontal: true },
    { side: 'right', from: Math.round(xR) - 1, dir: -1, other: cy, horizontal: true },
    { side: 'top', from: Math.round(yT), dir: 1, other: cx, horizontal: false },
    { side: 'bottom', from: Math.round(yB) - 1, dir: -1, other: cx, horizontal: false },
  ];
  const out = [];
  for (const s of sides) {
    const at = (offset) => s.horizontal
      ? pixel(img, s.from + s.dir * offset, s.other)
      : pixel(img, s.other, s.from + s.dir * offset);
    const fill = at(8);
    const card = at(-5);
    // The inset 1.5 CSS px ring is 3 device px at DPR 2; pick the most ring-like
    // pixel of the edge run (the one furthest from the fill it is drawn over).
    let ring = fill, best = -1;
    for (let offset = 0; offset <= 4; offset++) {
      const c = at(offset);
      const d = dist(c, fill);
      if (d > best) { best = d; ring = c; }
    }
    out.push({
      side: s.side,
      ring: rgbStr(ring), fill: rgbStr(fill), card: rgbStr(card),
      ringVsFill: round(contrast(ring, fill)), ringVsCard: round(contrast(ring, card)),
    });
  }
  const min = (key) => Math.min(...out.map((r) => r[key]));
  const median = (key) => {
    const vals = out.map((r) => r[key]).sort((a, b) => a - b);
    return round((vals[1] + vals[2]) / 2);
  };
  return {
    sides: out,
    ringVsFill: { min: min('ringVsFill'), median: median('ringVsFill') },
    ringVsCard: { min: min('ringVsCard'), median: median('ringVsCard') },
  };
}

// ---------------------------------------------------------------------------
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
delete phone.defaultBrowserType;
phone.browserName = 'chromium';
phone.viewport = VIEW;
phone.screen = VIEW;
phone.deviceScaleFactor = DPR;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = {
  issue: 975,
  phase: PHASE,
  capturedAt: new Date().toISOString(),
  base: BASE,
  browser: await browser.version(),
  viewport: VIEW,
  deviceScaleFactor: DPR,
  station,
  themes: {},
  errors: [],
};

const pageHelpers = () => {
  const parse = (s) => {
    if (!s) return null;
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i.exec(s);
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
    const c = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i.exec(s);
    if (c) return { r: +c[1] * 255, g: +c[2] * 255, b: +c[3] * 255, a: c[4] === undefined ? 1 : +c[4] };
    return null;
  };
  const over = (fg, bg) => ({ r: fg.a * fg.r + (1 - fg.a) * bg.r, g: fg.a * fg.g + (1 - fg.a) * bg.g, b: fg.a * fg.b + (1 - fg.a) * bg.b, a: 1 });
  const backdrop = (el) => {
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
    let bg = { r: 0, g: 0, b: 0, a: 0 };
    for (const n of chain) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) bg = over(c, bg);
    }
    if (bg.a < 1) {
      const ground = parse(getComputedStyle(document.documentElement).getPropertyValue('--ground').trim()) ?? { r: 255, g: 255, b: 255, a: 1 };
      bg = over(bg, ground);
    }
    return bg;
  };
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  };
  window.__qa975 = { parse, over, backdrop, rectOf };
};

const settle = async (page) => {
  await page.waitForFunction(() => window.sheetsMap?.isStyleLoaded() && window.sheetsMap.areTilesLoaded() && !window.sheetsMap.isMoving(), null, { timeout: 90000 }).catch(() => {});
  await page.waitForFunction(() => !document.getElementById('poster'), null, { timeout: 10000 }).catch(() => {});
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};

const readIndicators = (page) => page.evaluate(() => {
  const { parse, backdrop, rectOf } = window.__qa975;
  const pressed = document.querySelector('#mode-control button[aria-pressed="true"]');
  const pressedStyle = pressed ? getComputedStyle(pressed) : null;
  const shadowColors = pressedStyle ? [...pressedStyle.boxShadow.matchAll(/(?:rgba?\([^)]*\)|color\([^)]*\))/g)].map((m) => m[0]) : [];
  const ring = shadowColors.length ? parse(shadowColors[shadowColors.length - 1]) : null;
  const cardBackdrop = pressed ? backdrop(pressed.parentElement) : null;
  const live = document.querySelector('#live-button');
  const liveBefore = live ? getComputedStyle(live, '::before') : null;
  const card = document.querySelector('#card');
  const times = [...document.querySelectorAll('#card .next time.live')];
  return {
    theme: document.documentElement.dataset.theme,
    mode: ['network', 'live', 'go'].find((m) => document.querySelector(`#${m}-button`)?.getAttribute('aria-pressed') === 'true') ?? null,
    pressed: pressed ? {
      id: pressed.id,
      rect: rectOf(pressed),
      backgroundColor: pressedStyle.backgroundColor,
      boxShadow: pressedStyle.boxShadow,
      ring,
      pressedFill: backdrop(pressed),
      card: cardBackdrop,
    } : null,
    liveDot: live && live.getAttribute('aria-pressed') === 'true' && liveBefore ? {
      rect: rectOf(live),
      background: liveBefore.backgroundColor,
      color: parse(liveBefore.backgroundColor),
      pressedFill: backdrop(live),
      card: backdrop(live.parentElement),
    } : null,
    cardDots: times.map((t) => {
      const before = getComputedStyle(t, '::before');
      return {
        rect: rectOf(t),
        background: before.backgroundColor,
        color: parse(before.backgroundColor),
        card: backdrop(card),
      };
    }),
    cardRect: card ? rectOf(card) : null,
  };
});

const readCredit = (page) => page.evaluate(() => {
  const { parse, rectOf } = window.__qa975;
  const el = document.getElementById('credit');
  const cs = getComputedStyle(el);
  return {
    rect: rectOf(el),
    color: cs.color,
    textColor: parse(cs.color),
    background: cs.backgroundColor,
    backgroundRGBA: parse(cs.backgroundColor),
    note: getComputedStyle(document.documentElement).getPropertyValue('--note').trim(),
    ground: getComputedStyle(document.documentElement).getPropertyValue('--ground').trim(),
  };
});

const measureCredit = async (page, visiblePng, shotInfo) => {
  const info = await readCredit(page);
  const { rect, backgroundRGBA, textColor } = info;
  const full = await imageAt(visiblePng);
  const scale = scaleOf(full);
  const stripY = Math.round((rect.y + 1) * scale);
  const x0 = Math.round((rect.x + 12) * scale), x1 = Math.round((rect.x + rect.width - 12) * scale);
  const strip = [];
  for (let x = x0; x <= x1; x++) {
    const c = pixel(full, x, stripY);
    strip.push({ rgb: c, contrast: contrast(textColor, c) });
  }
  const sortedStrip = strip.map((p) => p.contrast).sort((a, b) => a - b);
  const stripStat = { min: round(sortedStrip[0]), median: round(sortedStrip[Math.floor(sortedStrip.length / 2)]), max: round(sortedStrip.at(-1)) };

  // Hide the credit and photograph the real map beneath its box; blend the
  // credit's own CSS colour over each backdrop pixel (alpha 1 stays its own colour).
  await page.evaluate(() => { document.getElementById('credit').style.visibility = 'hidden'; });
  const clip = { x: Math.max(0, Math.floor(rect.x)), y: Math.max(0, Math.floor(rect.y)), width: Math.min(Math.ceil(rect.width), VIEW.width - Math.max(0, Math.floor(rect.x))), height: Math.min(Math.ceil(rect.height), VIEW.height - Math.max(0, Math.floor(rect.y))) };
  const bgPng = await page.screenshot({ clip });
  await page.evaluate(() => { document.getElementById('credit').style.visibility = ''; });
  const hidden = await imageAt(bgPng);
  const ratios = [];
  for (let i = 0; i < hidden.data.length; i += 4) {
    const backdrop = { r: hidden.data[i], g: hidden.data[i + 1], b: hidden.data[i + 2] };
    const painted = backgroundRGBA.a >= 1 ? backgroundRGBA : over(backgroundRGBA, backdrop);
    ratios.push(contrast(textColor, painted));
  }
  ratios.sort((a, b) => a - b);
  const q = (p) => round(ratios[Math.min(ratios.length - 1, Math.floor(p * ratios.length))]);
  const below = ratios.filter((r) => r < 4.5).length;
  await writeFile(path.join(OUT, shotInfo.backdropShot), bgPng);
  return {
    ...info,
    backdropShot: shotInfo.backdropShot,
    renderedTopStrip: { y: rect.y + 1, pixels: strip.length, ...stripStat, sample: rgbStr(strip[Math.floor(strip.length / 2)].rgb) },
    overMapBackdrop: {
      min: q(0), p05: q(0.05), median: q(0.5), p95: q(0.95), max: q(0.99),
      below4_5: round(below / ratios.length, 4),
    },
  };
};

const screenshot = async (page, name) => {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file });
  return file;
};
const cropShot = async (page, rect, name, pad = 6) => {
  const clip = {
    x: Math.max(0, Math.floor(rect.x - pad)),
    y: Math.max(0, Math.floor(rect.y - pad)),
    width: Math.min(Math.ceil(rect.width + pad * 2), VIEW.width - Math.max(0, Math.floor(rect.x - pad))),
    height: Math.min(Math.ceil(rect.height + pad * 2), VIEW.height - Math.max(0, Math.floor(rect.y - pad))),
  };
  await page.screenshot({ path: path.join(OUT, name), clip });
};

for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ ...phone, colorScheme: theme, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await quietFaults(page);
  await page.addInitScript(pageHelpers);
  await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
  page.on('pageerror', (e) => results.errors.push(`${theme} pageerror: ${e.message}`));
  let consoleErrors = 0;
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors++; });

  // The local build's packed archives are stamped in public/index.html; the loose
  // tiles cut on disk are the same drawings (see qa/961-retest/REPORT.md).
  await page.goto(`${BASE}/?qa=975-${PHASE}-${theme}&tiles=loose&theme=${theme}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsAll, null, { timeout: 90000 });
  await settle(page);
  await page.waitForTimeout(600);

  const themeResult = { network: {}, live: {}, card: {}, credit: {} };

  // --- Network pressed ring + credit ---------------------------------------
  const networkPng = await screenshot(page, `network-${theme}.png`);
  const networkIndicators = await readIndicators(page);
  const networkImg = await imageAt(networkPng);
  themeResult.network = {
    photo: `network-${theme}.png`,
    indicators: networkIndicators,
    ringPixels: networkIndicators.pressed ? sampleRing(networkImg, networkIndicators.pressed.rect) : null,
  };
  if (networkIndicators.pressed) await cropShot(page, networkIndicators.pressed.rect, `ring-${theme}.png`, 10);
  themeResult.credit = await measureCredit(page, networkPng, { backdropShot: `credit-backdrop-${theme}.png` });
  await cropShot(page, themeResult.credit.rect, `credit-${theme}.png`, 8);
  themeResult.network.creditPixels = themeResult.credit.renderedTopStrip;

  // --- Live pressed ring + Live dot ----------------------------------------
  await page.click('#live-button');
  await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true' && Boolean(window.sheetsLive), null, { timeout: 60000 });
  await page.waitForFunction(() => !/Loading live positions/.test(document.querySelector('#live-status')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1800);
  const livePng = await screenshot(page, `live-${theme}.png`);
  const liveIndicators = await readIndicators(page);
  const liveImg = await imageAt(livePng);
  const liveDotPixels = (() => {
    const meta = liveIndicators.liveDot;
    if (!meta) return null;
    const found = findColor(liveImg, meta.rect, scaleOf(liveImg), meta.color);
    if (!found) return { found: false };
    const fill = modeColor(liveImg, meta.rect, scaleOf(liveImg));
    return {
      found: true,
      dotPixel: rgbStr(found.centre),
      dotBBox: found.bbox,
      pixels: found.pixels,
      buttonFillPixel: rgbStr(fill.color),
      contrastVsButtonFill: round(contrast(found.centre, fill.color)),
      contrastVsCard: round(contrast(found.centre, meta.card)),
    };
  })();
  themeResult.live = {
    photo: `live-${theme}.png`,
    indicators: liveIndicators,
    liveDotPixels,
    ringPixels: liveIndicators.pressed ? sampleRing(liveImg, liveIndicators.pressed.rect) : null,
  };
  if (liveIndicators.pressed) await cropShot(page, liveIndicators.pressed.rect, `live-ring-${theme}.png`, 10);

  // --- Station card with live departures -----------------------------------
  await page.locator('#search').click();
  await page.locator('#search').fill(station);
  await page.waitForFunction(() => document.querySelectorAll('#search-list .opt').length > 0, null, { timeout: 30000 });
  const idx = await page.evaluate((st) => [...document.querySelectorAll('#search-list .opt')].findIndex((o) => o.innerText.includes(st) && /Rail station/.test(o.innerText)), station);
  if (idx < 0) throw new Error(`${theme}: no rail-station search result for ${station}`);
  for (let i = 0; i < idx; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#card:not([hidden])', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('#card .next time.live').length > 0, null, { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(700);
  const cardPng = await screenshot(page, `live-card-${theme}.png`);
  const cardIndicators = await readIndicators(page);
  const cardImg = await imageAt(cardPng);
  const cardScale = scaleOf(cardImg);
  const cardDots = cardIndicators.cardDots.map((meta, i) => {
    const found = findColor(cardImg, meta.rect, cardScale, meta.color);
    if (!found) return { index: i, found: false, comma: Math.round(meta.rect.x * 100) / 100 };
    const bg = modeColor(cardImg, cardIndicators.cardRect, cardScale);
    return {
      index: i,
      found: true,
      dotPixel: rgbStr(found.centre),
      dotBBox: found.bbox,
      pixels: found.pixels,
      backgroundPixel: rgbStr(bg.color),
      contrastVsBackground: round(contrast(found.centre, bg.color)),
      contrastVsCard: round(contrast(found.centre, meta.card)),
      declared: meta.background,
    };
  });
  themeResult.card = {
    photo: `live-card-${theme}.png`,
    indicators: cardIndicators,
    dotPixels: cardDots,
    allDotsPass: cardDots.length > 0 && cardDots.every((d) => d.found && d.contrastVsBackground >= 3),
  };
  if (cardIndicators.cardRect) await cropShot(page, cardIndicators.cardRect, `card-${theme}.png`, 4);

  themeResult.consoleErrors = consoleErrors;
  results.themes[theme] = themeResult;
  console.log(`${theme}: network ring=${JSON.stringify(themeResult.network.ringPixels?.ringVsCard ?? null)} live dot=${JSON.stringify(liveDotPixels)} cardDots=${JSON.stringify(cardDots.map((d) => d.contrastVsBackground ?? null))} credit=${JSON.stringify(themeResult.credit.overMapBackdrop)}`);
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  await context.close();
}

await browser.close();
await writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2) + '\n');
console.log(`wrote ${path.join(OUT, 'results.json')}`);
