// #1038 captures: the theme switch in both directions on the Mac's real GPU,
// with transit actually drawn, for the pre-#978 build and main.
//
// For each build it takes a settled picture in the starting theme, taps the
// toggle, grabs a burst of frames, waits for the switch to finish, and takes a
// settled picture in the target theme; then it switches back. Every saved
// picture passes the transit guard (qa/lib/transit-guard.mjs). Each burst frame
// is pixel-diffed against the settled target picture (a mixed-theme frame would
// show as a large changed area), and the switched-to dark state is diffed
// against a freshly loaded dark page (a missing layer would show there).
//
//   PORT=8790 node qa/1038-theme-gpu/capture.mjs [--builds before,head] [--cpu 4]
import http from 'node:http';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';
import { countTransitFeatures, captureWhere } from '../lib/transit-guard.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };
const PORT = Number(process.env.PORT || 8790);
const BUILDS = arg('builds', 'before,head').split(',');
const CPU = Number(arg('cpu', 4));
const OUT = path.resolve(ROOT, arg('out', 'qa/1038-theme-gpu/captures'));
const PHONE = { width: 390, height: 844 };
const VIEW = { lat: 39.747, lon: -104.993, zoom: 14 };
const OVERRIDE = {
  before: path.join(ROOT, 'qa/.scratch/1038/before/public'),
  after: path.join(ROOT, 'qa/.scratch/1038/after978/public'),
  head: null,
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.pmtiles': 'application/octet-stream', '.pbf': 'application/octet-stream' };

let roots = [path.join(ROOT, 'public')];
const archives = JSON.parse(await readFile(path.join(ROOT, 'public/tiles/archives.json'), 'utf8'));
const archiveList = Array.isArray(archives) ? archives : archives.archives ?? [];
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    let f = null;
    for (const root of roots) {
      const candidate = path.join(root, p);
      if (!candidate.startsWith(root)) continue;
      try { if ((await stat(candidate)).isFile()) { f = candidate; break; } } catch { /* next root */ }
    }
    if (!f) { res.writeHead(404); res.end('not found'); return; }
    let body = await readFile(f);
    if (p.endsWith('/index.html') || p === 'index.html') {
      const { html } = prepareStamp(body.toString('utf8'), archiveList, { mode: 'strip', label: `1038 ${path.basename(path.dirname(f))}` });
      body = Buffer.from(html);
    }
    const type = TYPES[path.extname(f)] ?? 'application/octet-stream';
    const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
    const headers = { 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range,content-length,etag' };
    if (range) {
      const start = +range[1], end = range[2] ? Math.min(+range[2], body.length - 1) : body.length - 1;
      const part = body.subarray(start, end + 1);
      res.writeHead(206, { ...headers, 'content-type': type, 'content-length': part.length, 'content-range': `bytes ${start}-${end}/${body.length}` });
      res.end(req.method === 'HEAD' ? undefined : part);
    } else {
      res.writeHead(200, { ...headers, 'content-type': type, 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    }
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
console.log(`serving on ${PORT} (pid ${process.pid})`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// In the page: remember when the theme attribute changes and when the map idles after it.
const WATCH = () => {
  const q = window.__q = { theme: null, themeIdle: false };
  const de = document.documentElement;
  const watch = () => {
    q.theme = de.dataset.theme;
    new MutationObserver(() => {
      if (de.dataset.theme === q.theme) return;
      q.theme = de.dataset.theme; q.themeIdle = false;
      const m = window.sheetsMap;
      if (m) m.once('idle', () => { q.themeIdle = true; });
    }).observe(de, { attributes: true, attributeFilter: ['data-theme'] });
  };
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch, { once: true });
};

const browser = await chromium.launch({ args: chromiumArgs() });
const phone = { ...devices['iPhone 14'], viewport: PHONE };
delete phone.defaultBrowserType;
await mkdir(OUT, { recursive: true });

async function openPage(theme, { throttle = true } = {}) {
  const context = await browser.newContext({ ...phone, viewport: PHONE, colorScheme: theme, deviceScaleFactor: phone.deviceScaleFactor });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(WATCH);
  await page.goto(`http://127.0.0.1:${PORT}/?theme=${theme}#${VIEW.zoom}/${VIEW.lat}/${VIEW.lon}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsMap?.loaded?.() && window.sheetsReady, null, { timeout: 120000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 }).catch(() => {});
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  let transit = await page.evaluate(countTransitFeatures);
  for (let tries = 0; transit < 1 && tries < 10; tries++) {
    await page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
    await wait(1000);
    transit = await page.evaluate(countTransitFeatures);
  }
  if (transit < 1) throw new Error(`${theme}: no transit drew at ${await page.evaluate(captureWhere)}; refusing to capture a blank map`);
  let cdp = null;
  if (throttle && CPU !== 1) {
    cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  }
  await page.evaluate(() => new Promise((r) => { const m = window.sheetsMap; if (!m.isMoving() && m.loaded()) r(); else m.once('idle', r); }));
  await wait(800);
  return { context, page, errors, transit, cdp };
}

/** Save a picture only if transit is drawn; returns the PNG buffer. */
async function shot(session, name) {
  const n = await session.page.evaluate(countTransitFeatures);
  if (n < 1) throw new Error(`${name}: no transit drew at ${await session.page.evaluate(captureWhere)}`);
  const buf = await session.page.screenshot();
  await writeFile(path.join(OUT, name), buf);
  console.log(`  ${name}: ${n} transit features`);
  return buf;
}

/** Compare two PNG buffers in the page: changed pixels (channel delta > 2) and the max delta. */
async function diff(page, a, b) {
  return page.evaluate(async ([ab, bb]) => {
    const load = async (b64) => createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const [ia, ib] = await Promise.all([load(ab), load(bb)]);
    const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height);
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d');
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, w, h).data;
    x.clearRect(0, 0, w, h); x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, w, h).data;
    let changed = 0, max = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      if (d > 2) changed++;
      if (d > max) max = d;
    }
    return { changed, max, total: w * h };
  }, [a.toString('base64'), b.toString('base64')]);
}

/** Mean RGB of a 60x60 patch near the top-left (under the header), to read a frame's theme. */
async function patch(page, buf) {
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(10, 380, 60, 60).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return [r / n, g / n, b / n].map((v) => Math.round(v));
  }, buf.toString('base64'));
}

const report = { at: new Date().toISOString(), view: VIEW, viewport: PHONE, dpr: phone.deviceScaleFactor, cpu: CPU, gpuArgs: chromiumArgs(), builds: {} };

for (const build of BUILDS) {
  const override = OVERRIDE[build];
  roots = override ? [override, path.join(ROOT, 'public')] : [path.join(ROOT, 'public')];
  const out = report.builds[build] = { root: override ? path.relative(ROOT, override) : 'public', switches: [] };
  console.log(`build ${build} (${out.root})`);
  const session = await openPage('light');
  const { page } = session;
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  out.renderer = renderer;
  const box = await page.evaluate(() => { const r = document.querySelector('#theme-toggle').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const send = (type, buttons) => session.cdp.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', buttons, clickCount: 1 });
  // Settled means the picture stops changing (the before build never fires
  // MapLibre's idle at 4x CPU with transit drawn, but its pixels do settle).
  const settle = async (target, timeoutMs = 90000) => {
    const t0 = Date.now();
    let prev = await page.screenshot();
    for (;;) {
      const theme = await page.evaluate(() => document.documentElement.dataset.theme);
      await wait(400);
      const next = await page.screenshot();
      const d = await diff(page, prev, next);
      if (theme === target && d.changed < 100) return next;
      if (Date.now() - t0 > timeoutMs) throw new Error(`theme switch to ${target} did not settle (${theme}, ${d.changed} px changing)`);
      if ((Date.now() - t0) % 5000 < 1500) console.log(`  waiting for ${target}: theme ${theme}, ${d.changed}/${d.total} px changing, max ${d.max}`);
      prev = next;
    }
  };

  const light = await shot(session, `${build}-light-settled.png`);
  let settledDark;
  for (const [from, to, burstName] of [['light', 'dark', 'to-dark'], ['dark', 'light', 'to-light']]) {
    await send('mousePressed', 1);
    await send('mouseReleased', 0);
    const burst = [];
    for (let k = 0; k < 6; k++) {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      burst.push(await page.screenshot());
    }
    const settled = await settle(to);
    const transitAfter = await page.evaluate(countTransitFeatures);
    if (transitAfter < 1) throw new Error(`${build} ${to}: no transit drew after the switch at ${await page.evaluate(captureWhere)}`);
    await writeFile(path.join(OUT, `${build}-${to}-settled.png`), settled);
    if (to === 'dark') settledDark = settled;
    const frames = [];
    for (const [k, b] of burst.entries()) frames.push({ frame: k, ...(await diff(page, b, settled)), patch: await patch(page, b) });
    // Save the first burst frame: it is the one that would show a flash.
    await writeFile(path.join(OUT, `${build}-${burstName}-frame0.png`), burst[0]);
    const back = to === 'light' ? { ...(await diff(page, light, settled)), note: 'switched back to light vs the light page before any switch' } : null;
    out.switches.push({ from, to, transitBefore: session.transit, transitAfter, frames, back, themeAfter: await page.evaluate(() => document.documentElement.dataset.theme) });
    console.log(`  ${from} -> ${to}: ${frames.map((f) => `${f.changed}/${f.total}`).join(', ')} changed px per burst frame; max delta ${Math.max(...frames.map((f) => f.max))}`);
  }
  // A freshly loaded dark page is the reference for "no missing layer" in the switched-to dark state.
  await session.context.close();
  const fresh = await openPage('dark', { throttle: false });
  const freshDark = await shot(fresh, `${build}-fresh-dark.png`);
  out.darkVsFresh = await diff(fresh.page, settledDark, freshDark);
  console.log(`  switched-to dark vs a fresh dark page: ${out.darkVsFresh.changed}/${out.darkVsFresh.total} changed px, max delta ${out.darkVsFresh.max}`);
  await fresh.context.close();
  await writeFile(path.join(OUT, 'capture.json'), JSON.stringify(report, null, 1) + '\n');
}

await browser.close();
server.close();
