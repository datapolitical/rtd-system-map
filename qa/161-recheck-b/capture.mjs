// One-off capture job for the #161 recheck (issues #114, #115, #80).
// Real built data in public/ (mini's live build), served by wrangler pages dev
// on 8788. The server is spawned detached and stopped by its process group;
// nothing is killed by name or port. Chromium + software GL, Live off.
// Writes PNGs here plus manifest.json (measured zoom/centre per shot).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const BASE = 'http://127.0.0.1:8788';
mkdirSync(DIR, { recursive: true });

const wrangler = path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js');
const server = spawn(process.execPath, [wrangler, 'pages', 'dev', 'public', '--port', '8788', '--inspector-port', '0'], {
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
  throw new Error('dev server never came up on 8788');
}

const UNION = [39.7536, -105.00067];
const views = [];
const both = (name, suffix, lat, lon, zoom, w = 390, h = 844) => {
  for (const theme of ['light', 'dark']) {
    views.push({ name: `${name}-${theme}.png`, theme, w, h, hash: suffix === null ? null : `#${zoom}/${lat}/${lon}` });
  }
};
// Plain-visit openings (no hash): the #114/#115 opening-view cases.
both('open-390x844', null, 0, 0, 0);
views.push(
  { name: 'open-402x655-light.png', theme: 'light', w: 402, h: 655, hash: null },
  { name: 'open-402x655-dark.png', theme: 'dark', w: 402, h: 655, hash: null },
);
// #115 done-when grid at Union Station, zooms 9 to 10.5 in 0.25 steps.
for (const z of [9, 9.25, 9.5, 9.75, 10, 10.25, 10.5]) {
  both(`union-z${String(z).replace('.', '_')}`, '', UNION[0], UNION[1], z);
}
both('union-z13', '', UNION[0], UNION[1], 13);
// #114 Boulder additions (items 53-59), about zoom 10.
both('boulder-z10', '', 40.01, -105.23, 10);
// #80 places: downtown, Federal & Colfax, Civic Center, 38th & Fox ramps,
// a divided road (Federal Blvd at Colfax), the Lincoln/Broadway couplet,
// plus the two named RTD-geometry jogs left open in #80.
both('downtown-z13', '', 39.75, -104.99, 13);
both('federal-colfax-z13', '', 39.74144, -105.02397, 13);
both('civiccenter-z14', '', 39.74106, -104.9868, 14);
both('fox38-z14', '', 39.776, -105.004, 14);
both('couplet-z14', '', 39.735, -104.986, 14);
both('jog8-z12', '', 39.78741, -104.98642, 12);
both('jogABFF-z14', '', 40.01217, -105.25859, 14);
// Probe: /zoom/ no longer exists in the build (DESIGN.md); record what a visit gets.
views.push({ name: 'zoom-probe-dark.png', theme: 'dark', w: 390, h: 844, path: '/zoom/' });

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
delete phone.viewport; // set per shot below

async function setupPage(browser, { theme, w, h }) {
  const context = await browser.newContext({
    ...phone,
    viewport: { width: w, height: h },
    colorScheme: theme,
    baseURL: BASE,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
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
  return { context, page, errors };
}

const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
const list = only ? views.filter((v) => only.has(v.name.replace(/\.png$/, ''))) : views;

let browser;
const manifest = [];
try {
  await waitReady();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const v of list) {
    const { context, page, errors } = await setupPage(browser, v);
    const url = `${BASE}${v.path ?? '/'}${v.hash ?? ''}`;
    let measured = null;
    let status = null;
    try {
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      status = res?.status() ?? null;
      await page.waitForFunction(() => Boolean(window.__map), null, { timeout: 60_000 });
      await page.waitForFunction(() => window.__map.loaded(), null, { timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(1500);
      measured = await page.evaluate(() => {
        const m = window.__map;
        return { zoom: +m.getZoom().toFixed(3), centre: m.getCenter().toArray().map((n) => +n.toFixed(5)), hash: location.hash };
      }).catch(() => null);
      await page.screenshot({ path: path.join(DIR, v.name) });
    } catch (e) {
      errors.push(`capture: ${e.message}`);
    }
    manifest.push({ file: v.name, url, status, measured, pageErrors: errors });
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
