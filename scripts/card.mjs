// The printable card and the slide for meetings and public comment (#188): the map's name, its
// address, a QR code that opens it, and a picture of the map. Both are drawn from the site just
// built, so the picture and the address are the ones that go live with them. The card is 4x6 in;
// card-sheet.pdf puts two on a US Letter sheet for printing at home; slide.pdf is 16:9.
//
//   node scripts/card.mjs [site] [--out public/share] [--preview qa/188-card]
//
// scripts/poster-build.mjs runs it on the site it serves from public/, after the icons.
import { chromium } from '@playwright/test';
import { chromiumArgs } from './lib/browser-args.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { qrSvg } from './lib/qrcode.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/share');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const siteArg = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'https://rtd-system-map.pages.dev/';
const PREVIEW = arg('--preview');

const themes = {
  light: { ground: '#f5f3ef', card: '#ffffff', ink: '#161c28', note: '#656a74', quiet: '#8b8f98' },
  dark: { ground: '#0e141d', card: '#1a222e', ink: '#f3f5f9', note: '#8592a6', quiet: '#5f6b82' },
};

const escapeHtml = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

async function still(browser, site, hub, { width, height, zoom, theme }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: theme });
  try {
    await page.goto(new URL(`#${zoom}/${hub[1]}/${hub[0]}`, site).href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap?.loaded() && !window.sheetsMap.isMoving(), null, { timeout: 90_000 });
    await page.addStyleTag({ content: 'body > :not(main):not(#map):not(.maplibregl-map), main > :not(#map):not(.maplibregl-map), .maplibregl-control-container { visibility: hidden !important }' });
    await page.waitForTimeout(200);
    return await page.screenshot();
  } finally {
    await page.close();
  }
}

const dataUrl = (png) => `data:image/png;base64,${png.toString('base64')}`;

function common(theme, font) {
  const t = themes[theme];
  return `@font-face { font-family: Overpass; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; font-style: normal; font-display: block; }
    :root { --ground: ${t.ground}; --card: ${t.card}; --ink: ${t.ink}; --note: ${t.note}; --quiet: ${t.quiet}; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body { font-family: Overpass, system-ui, sans-serif; color: var(--ink); background: var(--ground); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    h1 { font-weight: 800; letter-spacing: -0.018em; margin: 0; }
    .kicker { font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: var(--note); }
    .url { font-weight: 700; letter-spacing: -0.012em; }
    .scan { font-weight: 800; }
    .note { color: var(--note); }
    .qr { background: #fff; border-radius: 0.06in; padding: 0.045in; }
    .qr svg { display: block; width: 100%; height: 100%; }
    img.map { display: block; object-fit: cover; }`;
}

function cardHtml({ theme, font, url, host, map, qr }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>RTD system map card</title>
  <style>${common(theme, font)}
    @page { size: 4in 6in; margin: 0; }
    html, body { width: 4in; height: 6in; }
    .card { width: 4in; height: 6in; padding: 0.22in; background: var(--ground); display: flex; flex-direction: column; overflow: hidden; }
    .kicker { font-size: 8.5pt; }
    h1 { font-size: 21.5pt; line-height: 1.04; margin: 0.055in 0 0.14in; }
    img.map { width: 100%; height: 2.5in; border-radius: 0.07in; }
    .url { font-size: 15pt; margin-top: 0.14in; }
    .bottom { display: flex; gap: 0.17in; align-items: center; margin-top: auto; padding-top: 0.14in; }
    .qr { width: 1.12in; height: 1.12in; flex: none; }
    .copy .scan { font-size: 10.5pt; line-height: 1.1; }
    .copy .unofficial { font-size: 8pt; line-height: 1.3; color: var(--note); margin-top: 0.055in; }
  </style></head><body><div class="card">
    <div class="kicker">RTD system map</div>
    <h1>Every bus and train in Denver, and how often it comes.</h1>
    <img class="map" src="${dataUrl(map)}" alt="The map of central Denver, with its rail lines fanning out from Union Station.">
    <div class="url">${escapeHtml(host)}</div>
    <div class="bottom"><div class="qr">${qr}</div><div class="copy"><div class="scan">Scan to open the map</div><div class="unofficial">An unofficial map of RTD buses and trains.</div></div></div>
  </div></body></html>`;
}

function slideHtml({ theme, font, url, host, map, qr }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>RTD system map slide</title>
  <style>${common(theme, font)}
    @page { size: 13.333in 7.5in; margin: 0; }
    html, body { width: 13.333in; height: 7.5in; }
    .slide { width: 13.333in; height: 7.5in; padding: 0.55in; background: var(--ground); display: grid; grid-template-columns: 4.85in 1fr; gap: 0.5in; overflow: hidden; }
    .left { display: flex; flex-direction: column; min-width: 0; }
    .kicker { font-size: 12pt; }
    h1 { font-size: 40pt; line-height: 1.03; margin: 0.12in 0 0.2in; }
    .url { font-size: 25pt; }
    .bottom { display: flex; gap: 0.28in; align-items: center; margin-top: auto; padding-top: 0.2in; }
    .qr { width: 1.55in; height: 1.55in; flex: none; }
    .copy .scan { font-size: 15pt; line-height: 1.1; }
    .copy .unofficial { font-size: 10.5pt; line-height: 1.3; color: var(--note); margin-top: 0.08in; }
    img.map { width: 100%; height: 100%; border-radius: 0.1in; }
  </style></head><body><div class="slide">
    <div class="left">
      <div class="kicker">RTD system map</div>
      <h1>Every bus and train in Denver, and how often it comes.</h1>
      <div class="url">${escapeHtml(host)}</div>
      <div class="bottom"><div class="qr">${qr}</div><div class="copy"><div class="scan">Scan to open the map</div><div class="unofficial">An unofficial map of RTD buses and trains.</div></div></div>
    </div>
    <img class="map" src="${dataUrl(map)}" alt="The map of central Denver, with its rail lines fanning out from Union Station.">
  </div></body></html>`;
}

function sheetHtml({ theme, font, url, host, map, qr }) {
  const card = cardHtml({ theme, font, url, host, map, qr });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>RTD system map cards</title>
  <style>${common(theme, font)}
    @page { size: 11in 8.5in; margin: 0; }
    html, body { width: 11in; height: 8.5in; background: #fff; }
    .sheet { width: 11in; height: 8.5in; display: flex; align-items: center; justify-content: center; gap: 0.5in; background: #fff; }
    .frame { width: 4in; height: 6in; position: relative; }
    .cut { position: absolute; width: 0.22in; height: 0.22in; border-color: #b9bcc2; border-style: solid; }
    iframe { width: 4in; height: 6in; border: 0; display: block; }
  </style></head><body><div class="sheet">
    ${['a', 'b'].map((id) => `<div class="frame"><iframe id="${id}" srcdoc="${escapeHtml(card)}"></iframe><span class="cut" style="left:-0.01in;top:-0.01in;border-width:1px 0 0 1px"></span><span class="cut" style="right:-0.01in;top:-0.01in;border-width:1px 1px 0 0"></span><span class="cut" style="left:-0.01in;bottom:-0.01in;border-width:0 0 1px 1px"></span><span class="cut" style="right:-0.01in;bottom:-0.01in;border-width:0 1px 1px 0"></span></div>`).join('')}
  </div></body></html>`;
}

async function renderPdf(browser, html, { width, height, pdf, png }) {
  const page = await browser.newPage({ viewport: { width: Math.round(width * 96), height: Math.round(height * 96) }, deviceScaleFactor: 3, colorScheme: 'light' });
  try {
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: pdf, width: `${width}in`, height: `${height}in`, printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    if (png) await page.screenshot({ path: png });
  } finally {
    await page.close();
  }
}

export async function writeCard(site = siteArg, { out = OUT, preview = PREVIEW } = {}) {
  const html = await readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const canonical = html.match(/<meta property="og:url" content="([^"]+)"/)?.[1];
  if (!canonical) throw new Error('index.html has no og:url to take the map address from');
  const url = new URL(canonical);
  const host = url.host;
  const { hub } = JSON.parse(await readFile(path.join(ROOT, 'public/data/sheets.json'), 'utf8'));
  if (!Array.isArray(hub)) throw new Error('sheets.json names no hub to picture');
  const font = await readFile(path.join(ROOT, 'public/vendor/overpass-latin.woff2'));
  const fontB64 = font.toString('base64');
  const qr = qrSvg(url.href, { size: 600, margin: 4, dark: '#10151f', light: '#ffffff' });

  await mkdir(out, { recursive: true });
  if (preview) await mkdir(preview, { recursive: true });
  const browser = await chromium.launch({ args: chromiumArgs() });
  try {
    const cardMap = await still(browser, site, hub, { width: 712, height: 520, zoom: 12.1, theme: 'light' });
    const slideMap = await still(browser, site, hub, { width: 660, height: 640, zoom: 12.35, theme: 'dark' });
    await writeFile(path.join(out, 'map-card-light.png'), cardMap);
    await writeFile(path.join(out, 'map-slide-dark.png'), slideMap);

    const card = cardHtml({ theme: 'light', font: fontB64, url: url.href, host, map: cardMap, qr });
    const slide = slideHtml({ theme: 'dark', font: fontB64, url: url.href, host, map: slideMap, qr });
    const sheet = sheetHtml({ theme: 'light', font: fontB64, url: url.href, host, map: cardMap, qr });

    await renderPdf(browser, card, { width: 4, height: 6, pdf: path.join(out, 'card.pdf'), png: preview && path.join(preview, 'card.png') });
    await renderPdf(browser, sheet, { width: 11, height: 8.5, pdf: path.join(out, 'card-sheet.pdf'), png: preview && path.join(preview, 'card-sheet.png') });
    await renderPdf(browser, slide, { width: 13.333, height: 7.5, pdf: path.join(out, 'slide.pdf'), png: preview && path.join(preview, 'slide.png') });
  } finally {
    await browser.close();
  }
  console.log(`card: wrote ${path.relative(ROOT, out)}/card.pdf, card-sheet.pdf, slide.pdf and their map pictures (for ${host})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await writeCard(siteArg, { out: arg('--out') ?? OUT, preview: arg('--preview') ?? null });
