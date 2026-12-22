// #1154 check: at ready the page installs only the drawings the camera needs (the
// opening style's), and a zoom installs the next drawing when the handoff needs it.
// Fails on the tree before the fix, which installed every drawing right after ready.
// Serves public/ on PORT (8788).
import { spawn } from 'node:child_process';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port } from '../../scripts/lib/ports.mjs';

const PORT = port('PORT', 8788);
const server = spawn(process.execPath, ['qa/perf/serve-range.mjs', 'public', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: chromiumArgs() });
const fail = [];
try {
  const { defaultBrowserType, ...phone } = devices['iPhone 14'];
  const ctx = await browser.newContext({ ...phone, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${PORT}/?qa=1`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000, polling: 'raf' });
  await page.waitForTimeout(1000);
  const count = () => page.evaluate(() => window.sheetsMap.getStyle().layers.length);
  const atReady = await count();
  const needed = await page.evaluate(() => window.__handoffDebug?.().needed);
  // The opening style carries the drawings the opening camera needs; the rest wait.
  if (atReady > 120) fail.push(`${atReady} layers at ready: every drawing was installed (opening is about 48)`);
  await page.evaluate(() => window.sheetsMap.zoomTo(12, { duration: 0 }));
  await page.waitForTimeout(4000);
  const afterZoom = await count();
  if (!(afterZoom > atReady)) fail.push(`zoom 12 installed no drawing (${atReady} -> ${afterZoom})`);
  if (errors.length) fail.push(`page errors: ${errors.join('; ')}`);
  console.log(JSON.stringify({ atReady, needed, afterZoom, errors, pass: fail.length === 0 }, null, 1));
  for (const f of fail) console.log(`FAIL ${f}`);
} finally {
  await browser.close();
  server.kill();
}
process.exit(fail.length ? 1 : 0);
