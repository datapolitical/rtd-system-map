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

// Planned non-centre sides from public/data/basenames.json (build:basenames):
// PARKER city bottom-left (from 8.75), SUPERIOR town top-right (from 10),
// NIWOT town left (from 10). Controls: Union (centre places), Boulder.
const PLACES = {
  parker: { lat: 39.518443, lon: -104.761269 },
  superior: { lat: 39.952764, lon: -105.1686 },
  niwot: { lat: 40.103877, lon: -105.17081 },
  union: { lat: 39.7536, lon: -105.00067 },
  boulder: { lat: 40.01703, lon: -105.27653 },
};
const shots = [
  { theme: 'light', place: 'parker', zoom: 10 },
  { theme: 'dark', place: 'parker', zoom: 10 },
  { theme: 'light', place: 'superior', zoom: 10.5 },
  { theme: 'dark', place: 'niwot', zoom: 10.5 },
  { theme: 'light', place: 'union', zoom: 12 },
  { theme: 'dark', place: 'boulder', zoom: 10 },
];
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 90_000 });
const results = [];
try {
  for (const theme of ['light', 'dark']) {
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
      const info = await page.evaluate(() => {
        const m = window.sheetsMap;
        const all = m.getStyle().layers.map((l) => l.id);
        return { zoom: m.getZoom(), plannedLayers: all.filter((id) => id.includes('-planned')).length };
      }).catch((e) => ({ error: String(e).slice(0, 300) }));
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
