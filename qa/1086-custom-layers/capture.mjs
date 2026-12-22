// The #1086 before/after captures: a fixed recorded Live snapshot at downtown z14.5, both themes.
//   node qa/1086-custom-layers/capture.mjs <tag> [zoom] [mode]
// Serves public/ itself (PORT 8788) and writes <tag>-<theme>-z<zoom>-<mode>.png here.
// The before pictures were taken with main's code; the after ones with the custom marker layers.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { countTransitFeatures } from '../lib/transit-guard.mjs';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';
import { vehiclesFrom, SCHEMA } from '../../public/js/realtime.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PORT = 8788, BASE = `http://127.0.0.1:${PORT}`;
const tag = process.argv[2] || 'shot';
const zoom = Number(process.argv[3] || 14.5);
const mode = process.argv[4] || 'live';
const RECORDING = path.join(ROOT, 'qa/fade-review/recorded/VehiclePosition-2026-10-13T1650-MDT.pb');
const rows = vehiclesFrom(decodeFeed(new Uint8Array(fs.readFileSync(RECORDING)))).list.filter((r) => Number.isFinite(r[4]) && Number.isFinite(r[5]));
const fresh = (at) => rows.map((r) => { const row = [...r]; row[7] = at; return row; });
const server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
const { defaultBrowserType, ...phone } = devices['iPhone 14'];
const browser = await chromium.launch({ args: chromiumArgs() });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const theme of (process.env.THEMES || 'light,dark').split(',')) {
  const context = await browser.newContext({ ...phone, serviceWorkers: 'block', colorScheme: theme });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.routeWebSocket(/\/live\/stream/, (ws) => {
    if (/for=card/.test(ws.url())) return;
    const at = Math.floor(Date.now() / 1000);
    ws.send(JSON.stringify({ v: SCHEMA, kind: 'snapshot', seq: 1, at: at * 1000, vehicles: { at, list: fresh(at) }, alerts: { at, list: [] } }));
  });
  await page.goto(`${BASE}/?qa=1`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsMap?.loaded?.(), null, { timeout: 120000 });
  await page.evaluate(({ zoom }) => { window.sheetsMap.jumpTo({ center: [-104.993, 39.747], zoom }); }, { zoom });
  await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 60000 });
  const transit = await page.evaluate(countTransitFeatures);
  if (!(transit > 0)) throw new Error('no transit drew');
  await page.click(`#${mode}-button`);
  await page.waitForFunction(() => (window.sheetsLive?.qa?.positions?.().length ?? 0) > 0, null, { timeout: 120000 });
  await wait(4000);
  const file = path.join(HERE, `${tag}-${theme}-z${zoom}-${mode}.png`);
  await page.screenshot({ path: file });
  console.log('saved', file);
  await context.close();
}
await browser.close(); server.kill();
