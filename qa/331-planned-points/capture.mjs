// #331 stage 2 captures: planned place sides (place-<n>-planned).
// Run: node qa/331-planned-places/capture.mjs [before|after]
// Serves this worktree's public/ on an ephemeral localhost port (the assigned
// 8788 was held by a concurrent job's server; this server is a child of this
// script, killed by exact PID when it exits). Tiles must already be baked:
//   npm run build:basenames && node scripts/tiles.mjs
// Before = the same baked tiles with HEAD's style.js (side ignored, the old
// drawing). After = this branch's style.js. Live off. 390x844, Chromium.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '../..');
const out = new URL('.', import.meta.url);
const label = process.argv[2] ?? 'after';
await mkdir(new URL(`shots-${label}/`, out), { recursive: true });

// --- tiny static server for public/ with Range (PMTiles reads by range) ---
const serverSrc = `
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
const ROOT = ${JSON.stringify(path.join(ROOT, 'public'))};
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.geojson': 'application/geojson' };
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
const port = await new Promise((resolve, reject) => {
  let buf = '';
  server.stdout.on('data', (d) => { buf += d; const m = /PORT=(\d+)/.exec(buf); if (m) resolve(Number(m[1])); });
  server.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  setTimeout(() => { server.kill('SIGKILL'); reject(new Error('server start timeout: ' + buf)); }, 30000);
});
console.log(`serving public/ on ephemeral port ${port} (child pid ${server.pid})`);
const base = `http://127.0.0.1:${port}`;

// Moved centres from public/data/basenames.json (build:basenames): plan entries
// flagged `moved` at their planned centre `at`. One unmoved centre as control.
import { readFileSync } from 'node:fs';
const plan = JSON.parse(readFileSync(path.join(ROOT, 'public/data/basenames.json'), 'utf8'));
const moved = plan.names.filter((n) => n.moved && (n.side ?? 'center') === 'center');
const control = plan.names.find((n) => !n.moved && (n.side ?? 'center') === 'center' && ['city', 'town'].includes(n.cls));
const pick = [moved[0], moved[Math.floor(moved.length / 2)], moved[moved.length - 1]].filter(Boolean);
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const PLACES = {};
for (const n of [...pick, control]) if (n) PLACES[slug(n.text)] = { lat: n.at[1], lon: n.at[0], name: n.text, cls: n.cls, moved: !!n.moved, zoom: Math.min(12, Math.max(9, (n.from ?? 9) + 1)) };
const shots = Object.entries(PLACES).flatMap(([key, p]) => [{ theme: 'light', place: key, zoom: p.zoom }, { theme: 'dark', place: key, zoom: p.zoom }]);
console.log('places:', JSON.stringify(PLACES));
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 90_000 });
const results = [];
try {
  for (const theme of (process.argv[3] ? [process.argv[3]] : ['light', 'dark'])) {
    const mine = shots.filter((s) => s.theme === theme);
    if (!mine.length) continue;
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
      await page.screenshot({ path: new URL(`shots-${label}/${name}`, out).pathname });
      const info = await page.evaluate((want) => {
        const m = window.sheetsMap;
        const all = m.getStyle().layers.map((l) => l.id);
        const feats = m.querySourceFeatures('ground', { sourceLayer: 'place' })
          .filter((f) => String(f.properties.name).toUpperCase() === want)
          .map((f) => ({ name: f.properties.name, side: f.properties.side, place_moved: f.properties.place_moved ?? null, place_lon: f.properties.place_lon ?? null, place_lat: f.properties.place_lat ?? null, geometry: f.geometry.coordinates }));
        return { zoom: m.getZoom(), plannedLayers: all.filter((id) => id.includes('-planned')).length, feats };
      }, PLACES[s.place].name.toUpperCase()).catch((e) => ({ error: String(e).slice(0, 300) }));
      results.push({ name, ...info });
      console.log(name, JSON.stringify(info));
    }
    console.log(theme, 'pageerrors:', errors.slice(0, 40));
    await ctx.close();
  }
} finally {
  await browser.close().catch(() => {});
  server.kill('SIGKILL');
  console.log(`stopped server child pid ${server.pid}`);
}
await writeFile(new URL(`shots-${label}/index.json`, out), JSON.stringify({ label, port: 'ephemeral', results }, null, 2));
console.log('done', results.length);
