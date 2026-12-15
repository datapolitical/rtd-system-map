// Capture job for #114 residuals 19/40/41/46 (viewport-framing class).
// Real built data in public/ (job-prepare), served by the page's own wrangler
// dev server. Chromium + software GL, Live off. The brief recuts the tile
// folders with scripts/tiles.mjs; because the copied index.html keeps its old
// archive stamp, every URL carries ?tiles=loose so the recut loose tiles are
// served. Writes PNGs here plus manifest.json (measured zoom/centre, rendered
// feature count as a not-blank control, and .pbf response statuses per shot).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const PORT = process.env.PORT || '8788';
const BASE = `http://127.0.0.1:${PORT}`;
mkdirSync(DIR, { recursive: true });

const wrangler = path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js');
const server = spawn(process.execPath, [wrangler, 'pages', 'dev', 'public', '--port', PORT, '--inspector-port', '0'], {
  cwd: ROOT,
  detached: true,
  stdio: 'ignore',
  env: { ...process.env, WRANGLER_REGISTRY_PATH: path.join(ROOT, '.wrangler/dev-registry') },
});
const stopServer = () => {
  try { process.kill(-server.pid, 'SIGTERM'); } catch { try { server.kill('SIGTERM'); } catch {} }
};
process.on('exit', stopServer);

async function waitReady() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/`, { redirect: 'manual' });
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`dev server never came up on ${PORT}`);
}

const DENVER = [39.7392, -105.0];
const views = [];
const shot = (name, theme, w, h, lat, lon, z) =>
  views.push({ name: `${name}-${theme}.png`, theme, w, h, hash: z ? `#${z}/${lat}/${lon}` : null });

// Residual 19 (N badge/Eastlake at the top) + 40 (edge-cut names) + 46 (T chip
// under Key at 402x655): plain-visit openings, both sizes, both themes.
for (const theme of ['light', 'dark']) {
  shot('open-402x655', theme, 402, 655, 0, 0, null);
  shot('open-390x844', theme, 390, 844, 0, 0, null);
}
// Residual 41: DENVER / EDGEWATER crossed by W/Colfax below z10, and DENVER
// crossed at z10.5 light. Centred on downtown; the wide 390 view keeps
// Edgewater (west) and Union Station in frame.
for (const z of [9.5, 9.75]) for (const theme of ['light', 'dark']) shot(`downtown-z${String(z).replace('.', '_')}`, theme, 390, 844, DENVER[0], DENVER[1], z);
// Residual 46: E/T chips under the Key at z10.5, both phone widths.
shot('downtown-z10_5', 'light', 390, 844, DENVER[0], DENVER[1], 10.5);
shot('downtown-z10_5-402', 'light', 402, 655, DENVER[0], DENVER[1], 10.5);
shot('downtown-z10_5', 'dark', 390, 844, DENVER[0], DENVER[1], 10.5);

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
delete phone.viewport;

async function setupPage(browser, { theme, w, h }) {
  const context = await browser.newContext({
    ...phone,
    viewport: { width: w, height: h },
    colorScheme: theme,
    baseURL: BASE,
  });
  const page = await context.newPage();
  const errors = [];
  const pbf = {};
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    const u = r.url();
    if (/\/tiles\/.*\.pbf(\?|$)/.test(u)) pbf[r.status()] = (pbf[r.status()] || 0) + 1;
  });
  await page.route(/^https:\/\/static\.cloudflareinsights\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route(/^https:\/\/cloudflareinsights\.com\//, (route) =>
    route.fulfill({ status: 204, body: '' }));
  await page.route('**/js/sheets/main.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace('window.sheetsZooms =', 'window.__map = map; window.sheetsZooms =');
    await route.fulfill({ response: res, body });
  });
  await page.addInitScript(() => localStorage.setItem('live', 'off'));
  return { context, page, errors, pbf };
}

const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
const list = only ? views.filter((v) => only.has(v.name.replace(/\.png$/, ''))) : views;

let browser;
const manifest = [];
try {
  await waitReady();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const v of list) {
    const { context, page, errors, pbf } = await setupPage(browser, v);
    const url = `${BASE}/?tiles=loose${v.hash ?? ''}`;
    let measured = null;
    let status = null;
    try {
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      status = res?.status() ?? null;
      await page.waitForFunction(() => Boolean(window.__map), null, { timeout: 60_000 });
      await page.waitForFunction(() => window.__map.loaded(), null, { timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(1800);
      measured = await page.evaluate(() => {
        const m = window.__map;
        return { zoom: +m.getZoom().toFixed(3), centre: m.getCenter().toArray().map((n) => +n.toFixed(5)), hash: location.hash,
          rendered: m.queryRenderedFeatures().length };
      }).catch(() => null);
      await page.screenshot({ path: path.join(DIR, v.name) });
    } catch (e) {
      errors.push(`capture: ${e.message}`);
    }
    manifest.push({ file: v.name, url, status, measured, pbf, pageErrors: errors });
    console.log(`${v.name} status=${status} zoom=${measured?.zoom ?? '?'} errors=${errors.length}`);
    await context.close();
  }
  writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify({
    commit: process.env.CHECK_COMMIT ?? null, base: BASE, shots: manifest,
  }, null, 2));
} finally {
  await browser?.close().catch(() => {});
  stopServer();
}
console.log(`done: ${manifest.length} shots`);
