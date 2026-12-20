// #949 captures: the wide city names (DENVER, AURORA; BOULDER as a control)
// at z8.75 and z10, light and dark, on a phone 390x844.
//
// Run from qa/949-cities/run.sh, which prepares the tiles for each label:
//   before: the live build's tiles, with no basenames plan (what riders see)
//   after:  npm run build:basenames && node scripts/tiles.mjs
// The script serves this worktree's public/ on an ephemeral localhost port,
// reads the rendered place names and transit features from MapLibre, and
// writes the pictures and index.json under qa/949-cities/<label>/.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '../..');
const out = new URL('.', import.meta.url);
const label = process.argv[2] ?? 'after';
await mkdir(new URL(`${label}/`, out), { recursive: true });

// --- tiny static server for public/ with Range (PMTiles reads by range) ---
const serverSrc = `
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
const ROOT = ${JSON.stringify(path.join(ROOT, 'public'))};
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.geojson': 'application/geojson', '.pmtiles': 'application/octet-stream' };
const srv = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const size = (await stat(file)).size;
    const type = MIME[path.extname(file)] ?? 'application/octet-stream';
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\\d+)-(\\d*)/.exec(range);
      const start = Number(m[1]), end = m[2] ? Number(m[2]) : size - 1;
      const buf = await readFile(file);
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': \`bytes \${start}-\${end}/\${size}\`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
      res.end(buf.subarray(start, end + 1));
    } else {
      const buf = await readFile(file);
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
      res.end(buf);
    }
  } catch (e) { console.error('404', req.url, req.headers.range || '', e.message); res.writeHead(404).end('nf'); }
});
srv.listen(0, '127.0.0.1', () => console.log('PORT=' + srv.address().port));
`;
const server = spawn(process.execPath, ['--input-type=module', '-e', serverSrc], { stdio: ['ignore', 'pipe', 'inherit'] });
let startTimer;
const port = await new Promise((resolve, reject) => {
  let buf = '';
  server.stdout.on('data', (d) => { buf += d; const m = /PORT=(\d+)/.exec(buf); if (m) resolve(Number(m[1])); });
  server.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  startTimer = setTimeout(() => { server.kill('SIGKILL'); reject(new Error('server start timeout: ' + buf)); }, 30000);
});
clearTimeout(startTimer);
console.log(`serving public/ on ephemeral port ${port} (child pid ${server.pid})`);
const base = `http://127.0.0.1:${port}`;

const PLACES = {
  denver: { lat: 39.7392, lon: -104.9903 },
  aurora: { lat: 39.7294, lon: -104.8319 },
  boulder: { lat: 40.015, lon: -105.2705 },
};
const ZOOMS = [8.75, 10];
const shots = [];
for (const theme of ['light', 'dark']) {
  for (const place of Object.keys(PLACES)) {
    for (const zoom of ZOOMS) shots.push({ theme, place, zoom });
  }
}

const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 90_000 });
const results = [];
const themeErrors = {};
try {
  for (const theme of ['light', 'dark']) {
    const mine = shots.filter((s) => s.theme === theme);
    const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => { if (['warning', 'error'].includes(msg.type())) errors.push(msg.type() + ': ' + msg.text().slice(0, 300)); });
    await page.addInitScript(() => { localStorage.setItem('live', 'off'); localStorage.setItem('theme', location.search?.includes('dark') ? 'dark' : 'light'); });
    const first = mine[0]; const p0 = PLACES[first.place];
    await page.goto(`${base}/?theme=${theme}#${first.zoom}/${p0.lat}/${p0.lon}`, { waitUntil: 'domcontentloaded' });
    await settled(page);
    for (const s of mine) {
      const p = PLACES[s.place];
      await page.evaluate(({ lat, lon, zoom }) => {
        location.hash = `${zoom}/${lat}/${lon}`;
        window.sheetsMap.jumpTo({ center: [lon, lat], zoom });
      }, { lat: p.lat, lon: p.lon, zoom: s.zoom });
      await settled(page).catch(() => {});
      await page.waitForTimeout(900);
      const name = `${s.place}-z${s.zoom}-${theme}.png`;
      await page.screenshot({ path: new URL(`${label}/${name}`, out).pathname });
      const info = await page.evaluate(() => {
        const m = window.sheetsMap;
        const all = m.getStyle().layers;
        const placeLayers = all.filter((l) => /^place-[\d.]+(-planned)?$/.test(l.id)).map((l) => l.id);
        const rendered = m.queryRenderedFeatures();
        const places = rendered.filter((f) => /^place-/.test(String(f.layer?.id ?? '')))
          .map((f) => String(f.properties?.name ?? '').toUpperCase()).filter(Boolean);
        const transit = rendered.filter((f) => /^sheet-/.test(String(f.layer?.source ?? '')) && f.layer?.type === 'line').length;
        const sources = [...new Set(rendered.map((f) => String(f.layer?.source ?? '')))].sort();
        return { zoom: m.getZoom(), places: [...new Set(places)].sort(), transit, placeLayers: placeLayers.length, rendered: rendered.length, sources };
      }).catch((e) => ({ error: String(e).slice(0, 300) }));
      results.push({ name, place: s.place, zoom: s.zoom, theme, ...info });
      console.log(name, JSON.stringify(info));
    }
    themeErrors[theme] = errors.slice(0, 40);
    console.log(theme, 'pageerrors:', themeErrors[theme]);
    await ctx.close();
  }
  // One focused page at Denver: which place names MapLibre keeps, where the
  // baked DENVER copies project, and what changes when its anchor or collision
  // behavior is relaxed. Runs after every capture, so the pictures stay clean.
  if (label === 'after') {
    const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.addInitScript(() => { localStorage.setItem('live', 'off'); localStorage.setItem('theme', 'light'); });
    await page.goto(`${base}/?theme=light#8.75/39.7392/-104.9903`, { waitUntil: 'domcontentloaded' });
    await settled(page);
    const read = () => page.evaluate(() => {
      const m = window.sheetsMap;
      const rendered = m.queryRenderedFeatures();
      const placeFeats = rendered.filter((f) => /^place-/.test(String(f.layer?.id ?? '')));
      const names = [...new Set(placeFeats.map((f) => String(f.properties?.name ?? '')))].sort();
      const pairs = [...new Set(placeFeats.map((f) => `${f.properties?.name}:${f.layer?.id}`))].sort();
      const sourcePlace = (re) => m.querySourceFeatures('ground', { sourceLayer: 'place' })
        .filter((f) => re.test(String(f.properties?.name ?? ''))).map((f) => `${f.properties?.name}:${f.properties?.side}`);
      const denver = m.querySourceFeatures('ground', { sourceLayer: 'place' }).filter((f) => /^denver$/i.test(String(f.properties?.name ?? '')));
      const pts = denver.map((f) => { const q = m.project(f.geometry.coordinates); return [Math.round(q.x), Math.round(q.y), f.properties.side, f.properties.place_moved]; });
      const [dx, dy] = pts[0] ?? [0, 0];
      const near = rendered.filter((f) => f.geometry?.type === 'Point').map((f) => {
        const q = m.project(f.geometry.coordinates);
        return { l: f.layer?.id, t: f.properties?.name ?? f.properties?.text ?? f.properties?.route ?? '', x: Math.round(q.x), y: Math.round(q.y), d: Math.round(Math.hypot(q.x - dx, q.y - dy)) };
      }).filter((o) => o.d < 160).sort((a, b) => a.d - b.d).slice(0, 25);
      return { names, pairs, parker: sourcePlace(/^parker$/i), pts, near };
    });
    console.log('DENVER diag normal', JSON.stringify(await read()));
    const tryIt = async (what, fn) => {
      await page.evaluate(fn);
      await page.waitForTimeout(700);
      console.log(`DENVER diag ${what}`, JSON.stringify(await read()));
    };
    await tryIt('anchor centre', () => { window.sheetsMap.setLayoutProperty('place-0-planned', 'text-anchor', 'center'); });
    await tryIt('radial 0', () => { window.sheetsMap.setLayoutProperty('place-0-planned', 'text-radial-offset', 0); });
    await tryIt('allow overlap', () => { window.sheetsMap.setLayoutProperty('place-0-planned', 'text-allow-overlap', true); });
    await tryIt('overlap off again', () => { window.sheetsMap.setLayoutProperty('place-0-planned', 'text-allow-overlap', false); });
    const only = async (what, list) => {
      await page.evaluate((names) => { window.sheetsMap.setFilter('place-0-planned', ['in', ['get', 'name'], ['literal', names]]); }, list);
      await page.waitForTimeout(700);
      console.log(`DENVER diag only ${what}`, JSON.stringify(await read()));
    };
    await only('Denver', ['Denver']);
    await only('Denver+Parker', ['Denver', 'Parker']);
    await only('Denver+Longmont', ['Denver', 'Longmont']);
    await only('all', ['Aurora', 'Broomfield', 'Denver', 'Lakewood', 'Longmont', 'Parker', 'Thornton']);
    await page.evaluate(() => { window.sheetsMap.setFilter('place-0-planned', null); });
    const nudge = () => page.evaluate(() => { const m = window.sheetsMap; m.jumpTo({ center: [m.getCenter().lng + 0.0001, m.getCenter().lat], zoom: m.getZoom() }); });
    const hide = async (r, v) => page.evaluate(([re, vis]) => { const m = window.sheetsMap; for (const l of m.getStyle().layers) if (new RegExp(re).test(l.id)) m.setLayoutProperty(l.id, 'visibility', vis); }, [r, v]);
    for (const [what, re] of [['everything but planned places', '^(?!place-0-planned$)'], ['keep-off', '^keep-off-\\d'], ['letter', '^letter(-chip)?-\\d'], ['name', '^name-\\d'], ['station', '^station(-divider)?-\\d']]) {
      await hide(re, 'none');
      await nudge();
      await page.waitForTimeout(900);
      console.log(`DENVER diag without ${what}`, JSON.stringify(await read()));
      await hide(re, 'visible');
      await nudge();
      await page.waitForTimeout(300);
    }
    await ctx.close();
  }
} finally {
  await browser.close().catch(() => {});
  server.kill('SIGKILL');
  console.log(`stopped server child pid ${server.pid}`);
}
await writeFile(new URL(`${label}/index.json`, out), JSON.stringify({ label, results, themeErrors }, null, 2));
const bad = results.filter((r) => r.error || !r.transit || (label === 'after' && !r.places?.includes(r.place.toUpperCase())));
if (bad.length) { console.error('captures with no transit drawn or an error:', bad.map((b) => b.name)); process.exitCode = 1; }
console.log('done', results.length);
