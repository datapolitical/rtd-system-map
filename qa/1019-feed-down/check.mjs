// #1019: Go must not answer as if it had current data when the live feed is down.
// The relay is mocked on the page's own WebSocket (the same way qa/screen/live.mjs
// replays its recorded feed), so both cases are exact and repeatable:
//
//   never  the feed never connects: after the wait Go says it is unavailable
//   cut    one real snapshot, then the feed drops: Go stops counting it (says it
//          is not loading, or ages it) and fades its markers
//
// Real RTD positions and alerts come from qa/screen/fixtures/live-feed.json (a
// recording of the Live relay, not invented or moved); only their timestamps are
// shifted to the run's clock so the first snapshot is current.
//
//   PORT=8792 npm run dev
//   node qa/1019-feed-down/check.mjs [--url http://127.0.0.1:8792] [--out qa/1019-feed-down]
//
// The dev server must serve a page whose tiles match public/data: on a
// checkout carrying a copied build, run `npm run build:sheets` once first.
//
// Judged by pixels in the screenshots, not by asking the map what it drew: the
// line's text has to be inked on screen, and a marker's ink has to dim while
// staying at its reported position. Writes <out>/<theme>/{never,cut-before,cut-after}.png
// and <out>/summary.json; exits non-zero if any case fails.
import { chromium } from '@playwright/test';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURE = path.join(ROOT, 'qa/screen/fixtures/live-feed.json');
const VIEWPORT = { width: 390, height: 844 };
const DPR = 2;
const CAMERA = '#14.5/39.7542/-104.9996'; // the recorded feed's first vehicle
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const URL_BASE = arg('--url', 'http://127.0.0.1:8792').replace(/\/$/, '');
const OUT = path.resolve(ROOT, arg('--out', 'qa/1019-feed-down'));

const doc = JSON.parse(await readFile(FIXTURE, 'utf8'));
const nowS = Math.floor(Date.now() / 1000);
const shift = nowS - doc.snapshot.vehicles.at;
/** The recorded snapshot on this run's clock: every timestamp moved, no position, route or alert changed. */
const snapshot = {
  ...doc.snapshot,
  at: Date.now(),
  vehicles: { ...doc.snapshot.vehicles, at: doc.snapshot.vehicles.at + shift, list: doc.snapshot.vehicles.list.map((r) => r.map((v, i) => (i === 7 ? v + shift : v))) },
};

// ---------------------------------------------------------------------------------------------
// Pixels.

/** Decode a PNG into pixels cropped to a CSS box (the screenshot is at DPR). */
async function crop(file, box) {
  const img = await loadImage(await readFile(file));
  const x = Math.max(0, Math.round(box.x * DPR)), y = Math.max(0, Math.round(box.y * DPR));
  const w = Math.min(img.width - x, Math.round(box.width * DPR)), h = Math.min(img.height - y, Math.round(box.height * DPR));
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
  return { w, h, data: ctx.getImageData(0, 0, w, h).data };
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The crop's most common colour, taken as its ground. */
function ground({ w, h, data }) {
  const counts = new Map();
  for (let i = 0; i < w * h; i++) {
    const key = `${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [key] = [...counts].sort((a, b) => b[1] - a[1])[0];
  return key.split(',').map(Number);
}

/** How much ink stands off the ground: its share of the crop, and the summed distance. */
function ink(img) {
  const bg = ground(img);
  let count = 0, sum = 0;
  for (let i = 0; i < img.w * img.h; i++) {
    const d = dist([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]], bg);
    if (d > 40) { count++; sum += d; }
  }
  return { share: count / (img.w * img.h), sum: Math.round(sum), px: count, ground: bg };
}

/**
 * A mark's opacity in `after`, read against `before` (the same place, the mark at full strength)
 * and `empty` (the same place with the mark's layers hidden): each inked pixel gives the alpha of
 * after = alpha * before + (1 - alpha) * empty, so the local background cancels exactly.
 */
function opacity(before, after, empty) {
  const alphas = [];
  for (let i = 0; i < before.w * before.h; i++) {
    const p = [before.data[i * 4], before.data[i * 4 + 1], before.data[i * 4 + 2]];
    const q = [after.data[i * 4], after.data[i * 4 + 1], after.data[i * 4 + 2]];
    const g = [empty.data[i * 4], empty.data[i * 4 + 1], empty.data[i * 4 + 2]];
    const v = [p[0] - g[0], p[1] - g[1], p[2] - g[2]], a = [q[0] - g[0], q[1] - g[1], q[2] - g[2]];
    const d2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
    if (d2 < 40 * 40) continue; // too little of the mark here to read a ratio from
    const alpha = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) / d2;
    if (alpha > 0.05 && alpha < 1.5) alphas.push(alpha);
  }
  alphas.sort((x, y) => x - y);
  const at = (f) => (alphas.length ? Math.round(alphas[Math.floor(alphas.length * f)] * 100) / 100 : null);
  return { px: alphas.length, median: at(0.5), p10: at(0.1), p90: at(0.9) };
}

// ---------------------------------------------------------------------------------------------
// The page.

const box = async (page, sel) => {
  const b = await page.locator(sel).boundingBox();
  if (!b) throw new Error(`${sel} has no box on screen`);
  return b;
};
const shot = async (page, file) => { await page.evaluate(() => new Promise((ok) => { const m = window.sheetsMap; if (m.isMoving()) m.once('idle', ok); else requestAnimationFrame(() => requestAnimationFrame(ok)); })); await page.waitForTimeout(300); return page.screenshot({ path: file, timeout: 60_000, animations: 'disabled' }); };
const read = (page) => page.evaluate(() => {
  const m = window.sheetsMap, line = document.querySelector('#go-line');
  const go = m.getSource('live-go')?.serialize?.().data;
  return {
    line: line.textContent, visuallyHidden: line.classList.contains('sr'), lineShown: !line.hidden && !!line.offsetHeight,
    go: go && typeof go === 'object' ? go.features.map((f) => ({ id: String(f.properties.id), stale: f.properties.stale === true, at: f.geometry.coordinates })) : [],
    // Transit really drawn: with no feed at all the map must still show the network, or the capture proves nothing.
    transit: (() => { let n = 0; for (const l of m.getStyle().layers) if (/bus-|rail/.test(l.id)) { try { n += m.queryRenderedFeatures({ layers: [l.id] }).length; } catch { /* layer not drawn yet */ } } return n; })(),
    feedAt: window.sheetsLive?.go?.feedAt?.() ?? null, now: Date.now() / 1000,
  };
});
/** Wait for the page's Go line to say `re` (the line is redrawn from Live's refresh or a feed message). */
const waitLine = (page, re, timeout = 30_000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#go-line')?.textContent ?? ''), re.source, { timeout });

async function open(browser, theme, onSocket) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: DPR, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // A clock offset the check can move, so the 2-minute stale boundary is crossed without waiting.
  await page.addInitScript(() => { const real = Date.now.bind(Date); window.__skewMs = 0; Date.now = () => real() + window.__skewMs; });
  await page.routeWebSocket('**/live/stream*', onSocket);
  await page.goto(`${URL_BASE}/?theme=${theme}&qa=1${CAMERA}?mode=go`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsLive?.on, null, { timeout: 60_000 });
  return { context, page, errors };
}

async function never(browser, theme) {
  const { context, page, errors } = await open(browser, theme, (ws) => ws.close());
  const dir = path.join(OUT, theme);
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => { window.__skewMs = 15_000; }); // past the wait for a first snapshot
  await waitLine(page, /aren’t loading right now|aren't loading right now/, 40_000);
  const state = await read(page);
  const file = path.join(dir, 'never.png');
  await shot(page, file);
  const pixels = ink(await crop(file, await box(page, '#go-line')));
  const fail = [];
  if (state.visuallyHidden) fail.push('the line is hidden from sight (sr)');
  if (!state.lineShown) fail.push('the line has no height on screen');
  if (/nothing heading this way|\d+ heading this way/.test(state.line)) fail.push(`the line still claims: ${state.line}`);
  if (pixels.share < 0.02) fail.push(`the line's words are not inked (ink share ${pixels.share.toFixed(3)})`);
  if (state.go.length) fail.push(`${state.go.length} markers drawn with no feed`);
  if (!(state.transit > 0)) fail.push('no transit drawn on the map');
  if (errors.length) fail.push(`page errors: ${errors.join(' | ')}`);
  await context.close();
  return { view: `${theme}/never`, pass: fail.length === 0, fail, line: state.line, ink: pixels, markers: state.go.length, transit: state.transit };
}

async function cut(browser, theme) {
  let first = null, dropped = false;
  const { context, page, errors } = await open(browser, theme, (ws) => {
    if (!first && !dropped) { first = ws; ws.send(JSON.stringify(snapshot)); } else ws.close();
  });
  const dir = path.join(OUT, theme);
  await mkdir(dir, { recursive: true });
  await page.waitForFunction(() => (window.sheetsMap.getSource('live-go')?.serialize?.().data?.features?.length ?? 0) > 0, null, { timeout: 30_000 });
  const before = await read(page);
  const fileBefore = path.join(dir, 'cut-before.png');
  await shot(page, fileBefore);
  // The same place with Go's marker layers hidden: the exact ground each marker pixel sits on.
  const fileEmpty = path.join(dir, 'cut-ground.png');
  await page.evaluate(() => { const m = window.sheetsMap; for (const id of ['live-go-pill', 'live-go-tip']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none'); });
  await shot(page, fileEmpty);
  await page.evaluate(() => { const m = window.sheetsMap; for (const id of ['live-go-pill', 'live-go-tip']) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'visible'); });
  // The feed drops: no more messages, and the page's clock moves past the stale boundary.
  // #1142: a dropped connection is known at once, so Go may say it is not loading (with
  // the last positions shown) instead of giving their age; both are honest, neither counts.
  dropped = true; first?.close();
  await page.evaluate(() => { window.__skewMs = 5 * 60 * 1000; });
  await waitLine(page, /last updated \d+ min ago|aren’t loading\. Showing the last positions/, 20_000);
  const after = await read(page);
  const fileAfter = path.join(dir, 'cut-after.png');
  await shot(page, fileAfter);
  const fail = [];
  if (/heading this way/.test(after.line)) fail.push(`the line still counts: ${after.line}`);
  if (!/last updated \d+ min ago|aren’t loading\. Showing the last positions/.test(after.line)) fail.push(`the line is not honest about the last positions: ${after.line}`);
  if (after.visuallyHidden) fail.push('the age line is hidden from sight (sr)');
  if (!(before.transit > 0 && after.transit > 0)) fail.push(`no transit drawn on the map (${before.transit} -> ${after.transit})`);
  if (before.go.length !== after.go.length) fail.push(`markers changed: ${before.go.length} -> ${after.go.length}`);
  for (const a of after.go) {
    const b = before.go.find((x) => x.id === a.id);
    if (!b) fail.push(`marker ${a.id} appeared`);
    else if (Math.abs(a.at[0] - b.at[0]) > 1e-9 || Math.abs(a.at[1] - b.at[1]) > 1e-9) fail.push(`marker ${a.id} moved`);
    if (!a.stale) fail.push(`marker ${a.id} is not marked not current`);
  }
  // A marker on screen, clear of the controls: its ink before and after the feed dropped.
  const centre = await page.evaluate(() => { const m = window.sheetsMap; return m.project(m.getCenter()); });
  const onScreen = after.go.map((v) => ({ v, p: null })).filter((x) => x.v.at);
  let marker = null;
  for (const x of onScreen) {
    const p = await page.evaluate((at) => { const q = window.sheetsMap.project(at); return { x: q.x, y: q.y }; }, x.v.at);
    if (p.x > 80 && p.x < VIEWPORT.width - 80 && p.y > 160 && p.y < VIEWPORT.height - 160) { marker = { id: x.v.id, ...p }; break; }
  }
  let fadeReading = null;
  if (marker) {
    const b = { x: marker.x - 24, y: marker.y - 24, width: 48, height: 48 };
    const f = opacity(await crop(fileBefore, b), await crop(fileAfter, b), await crop(fileEmpty, b));
    fadeReading = { id: marker.id, at: [Math.round(marker.x), Math.round(marker.y)], ...f };
    if (f.px < 100) fail.push(`marker ${marker.id} has only ${f.px} px to read`);
    if (!(f.median != null && f.median >= 0.25 && f.median <= 0.7)) fail.push(`marker ${marker.id} is not faded to Live's stale strength (median ${f.median})`);
  } else fail.push('no marker on screen to measure');
  if (errors.length) fail.push(`page errors: ${errors.join(' | ')}`);
  await context.close();
  return { view: `${theme}/cut`, pass: fail.length === 0, fail, before: before.line, after: after.line, markers: after.go.length, transit: after.transit, fade: fadeReading, feedAt: after.feedAt, now: after.now };
}

// ---------------------------------------------------------------------------------------------

const browser = await chromium.launch();
const results = [];
try {
  for (const theme of ['light', 'dark']) {
    results.push(await never(browser, theme));
    results.push(await cut(browser, theme));
  }
} finally {
  await browser.close();
}
await mkdir(OUT, { recursive: true });
await writeFile(path.join(OUT, 'summary.json'), JSON.stringify({ version: 1, made: new Date().toISOString(), url: URL_BASE, viewport: VIEWPORT, dpr: DPR, results }, null, 1));
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.view}${r.line ? `: ${r.line}` : r.after ? `: ${r.after}` : ''}${r.fail.length ? `\n  ${r.fail.join('\n  ')}` : ''}`);
if (results.some((r) => !r.pass)) process.exitCode = 1;
