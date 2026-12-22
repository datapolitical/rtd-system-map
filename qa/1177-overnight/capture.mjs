// #1177: what Live says when the feed reports no vehicles, at fixed clocks.
// The clock is pinned (Playwright's setFixedTime: Date is frozen, timers run) and
// the relay is mocked on the page's own WebSocket (as qa/screen/live.mjs does), so
// each state is exact and repeatable: no waiting for a real night.
//
//   PORT=8788 npm run dev
//   node qa/1177-overnight/capture.mjs [--url http://127.0.0.1:8788] [--out qa/1177-overnight]
//
// Writes live-empty-<hhmm>-<theme>.png for 02:30 and 04:30 on a Tuesday, both
// themes, and summary.json with the line written and how much transit was drawn
// (a capture with no transit proves nothing). Also reports the Dec 25 overnight
// lines so the holiday service (#1176) is checked, without extra captures.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VIEWPORT = { width: 390, height: 844 };
const DPR = 2;
const CAMERA = '#14.5/39.7536/-105.0007';
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const URL_BASE = arg('--url', 'http://127.0.0.1:8788').replace(/\/$/, '');
const OUT = path.resolve(ROOT, arg('--out', 'qa/1177-overnight'));

// The issue's clock: a Tuesday in the current GTFS, and Christmas Day for #1176.
const STATES = [
  { at: '2026-12-22T09:30:00Z', tag: '0230', capture: true },
  { at: '2026-12-22T11:30:00Z', tag: '0430', capture: true },
  { at: '2026-12-25T09:30:00Z', tag: '1225-0230', capture: false },
  { at: '2026-12-25T11:30:00Z', tag: '1225-0430', capture: false },
];

/** A healthy relay snapshot with no vehicles: the empty Live the issue describes. */
const emptySnapshot = (ms) => {
  const at = Math.floor(ms / 1000);
  return { v: 2, kind: 'snapshot', at: ms, vehicles: { at, list: [] }, alerts: { at, list: [] } };
};

async function open(browser, { at, theme }) {
  const ms = new Date(at).getTime();
  const context = await browser.newContext({ viewport: { width: VIEWPORT.width, height: VIEWPORT.height }, deviceScaleFactor: DPR, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.setFixedTime(new Date(ms));
  await page.routeWebSocket('**/live/stream*', (ws) => { ws.send(JSON.stringify(emptySnapshot(ms))); });
  await page.goto(`${URL_BASE}/?theme=${theme}&qa=1${CAMERA}?mode=live`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsLive && window.sheetsLive.on, null, { timeout: 60_000 });
  // The empty state, once the departures are in: the feed alone would say the plain line first.
  await page.waitForFunction(() => /^No vehicles running right now\. Next line starts /.test(document.querySelector('#live-status')?.textContent ?? ''), null, { timeout: 90_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  await page.waitForTimeout(400);
  const read = await page.evaluate(() => {
    const m = window.sheetsMap;
    let transit = 0;
    for (const l of m.getStyle().layers) if (/bus-|rail/.test(l.id)) { try { transit += m.queryRenderedFeatures({ layers: [l.id] }).length; } catch { /* not drawn */ } }
    const status = document.querySelector('#live-status');
    const box = status.getBoundingClientRect();
    return { line: status.textContent, transit, statusBox: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } };
  });
  let file = null;
  if (STATES.find((s) => s.at === at)?.capture) {
    file = `live-empty-${STATES.find((s) => s.at === at).tag}-${theme}.png`;
    await page.screenshot({ path: path.join(OUT, file), timeout: 60_000, animations: 'disabled' });
  }
  await context.close();
  return { ...read, theme, at, file, errors };
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const results = [];
try {
  for (const state of STATES) for (const theme of ['light', 'dark']) results.push(await open(browser, { at: state.at, theme }));
} finally { await browser.close(); }

const summary = { viewport: VIEWPORT, camera: CAMERA, feed: 'empty snapshot', states: results };
await writeFile(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
let bad = 0;
for (const r of results) {
  const ok = /^No vehicles running right now\. Next line starts /.test(r.line) && r.transit > 0 && !r.errors.length;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.at} ${r.theme}: transit ${r.transit}, line "${r.line}"${r.errors.length ? ` errors ${r.errors.join(' | ')}` : ''}${r.file ? ` -> ${r.file}` : ''}`);
}
process.exitCode = bad ? 1 : 0;
