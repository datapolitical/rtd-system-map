// Captures for #114 still-real LOW items 16, 21(edge), 33(W), 39 + item12 residual (sheet0).
// Adapted from qa/161-recheck-b/capture.mjs: real built data in public/, wrangler pages dev.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const BASE = 'http://127.0.0.1:8788';
const OUT = process.env.OUT ? path.resolve(process.env.OUT) : DIR;
mkdirSync(OUT, { recursive: true });
const wrangler = path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js');
const server = spawn(process.execPath, [wrangler, 'pages', 'dev', 'public', '--port', '8788', '--inspector-port', '0'], {
  cwd: ROOT, detached: true, stdio: 'ignore',
  env: { ...process.env, WRANGLER_REGISTRY_PATH: path.join(ROOT, '.wrangler/dev-registry650') },
});
const stopServer = () => { try { process.kill(-server.pid, 'SIGTERM'); } catch { try { server.kill('SIGTERM'); } catch {} } };
process.on('exit', stopServer);
async function waitReady() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try { const r = await fetch(`${BASE}/`, { redirect: 'manual' }); if (r.status < 500) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('dev server never came up');
}
const views = [];
const both = (name, hash, w = 390, h = 844) => {
  for (const theme of ['light', 'dark']) views.push({ name: `${name}-${theme}.png`, theme, w, h, hash });
};
both('open-402x655', null, 402, 655);
both('open-390x844', null);
both('union-z10_25', '#10.25/39.7536/-105.00067');
both('us36-z11', '#11/39.88/-105.06');
both('boulder-z10', '#10/40.01/-105.23');
both('whole-z8_75', '#8.75/39.85/-105.0');

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType; delete phone.viewport;
async function setupPage(browser, { theme, w, h }) {
  const context = await browser.newContext({ ...phone, viewport: { width: w, height: h }, colorScheme: theme, baseURL: BASE });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route(/^https:\/\/cloudflareinsights\.com\//, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/js/sheets/main.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace('window.sheetsZooms =', 'window.__map = map; window.sheetsZooms =');
    await route.fulfill({ response: res, body });
  });
  await page.addInitScript(() => localStorage.setItem('live', 'off'));
  return { context, page, errors };
}
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
const list = only ? views.filter((v) => only.has(v.name.replace(/\.png$/, ''))) : views;
let browser; const manifest = [];
try {
  await waitReady();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const v of list) {
    const { context, page, errors } = await setupPage(browser, v);
    let measured = null, status = null;
    try {
      const res = await page.goto(`${BASE}/${v.hash ?? ''}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      status = res?.status() ?? null;
      await page.waitForFunction(() => Boolean(window.__map), null, { timeout: 60_000 });
      await page.waitForFunction(() => window.__map.loaded(), null, { timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(1800);
      measured = await page.evaluate(() => { const m = window.__map; return { zoom: +m.getZoom().toFixed(3), centre: m.getCenter().toArray().map((n) => +n.toFixed(5)) }; }).catch(() => null);
      await page.screenshot({ path: path.join(OUT, v.name) });
    } catch (e) { errors.push(`capture: ${e.message}`); }
    manifest.push({ file: v.name, hash: v.hash, status, measured, pageErrors: errors });
    console.log(`${v.name} zoom=${measured?.zoom ?? '?'} errors=${errors.length}`);
    await context.close();
  }
  writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ commit: process.env.CHECK_COMMIT ?? null, shots: manifest }, null, 2));
} finally { await browser?.close().catch(() => {}); stopServer(); }
console.log(`done: ${manifest.length} shots`);
