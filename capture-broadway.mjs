// #1073 captures: Broadway at z15, light and dark, on a phone 390x844
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname);
const out = new URL('./qa/1073-broadway/', import.meta.url);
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

// Broadway coordinates at z15
const SHOTS = [
  { theme: 'light', zoom: 15, lat: 39.682622, lon: -104.98772, name: 'broadway-z15-light.png' },
  { theme: 'dark', zoom: 15, lat: 39.682622, lon: -104.98772, name: 'broadway-z15-dark.png' },
];

const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 90_000 });

try {
  for (const theme of ['light', 'dark']) {
    const mine = SHOTS.filter((s) => s.theme === theme);
    const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, colorScheme: theme });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => { if (['warning', 'error'].includes(msg.type())) errors.push(msg.type() + ': ' + msg.text().slice(0, 300)); });
    await page.addInitScript(() => { localStorage.setItem('live', 'off'); localStorage.setItem('theme', location.search?.includes('dark') ? 'dark' : 'light'); });
    const first = mine[0];
    await page.goto(`${base}/?theme=${theme}#${first.zoom}/${first.lat}/${first.lon}`, { waitUntil: 'domcontentloaded' });
    await settled(page);
    for (const s of mine) {
      await page.evaluate(({ lat, lon, zoom }) => {
        location.hash = `${zoom}/${lat}/${lon}`;
        window.sheetsMap.jumpTo({ center: [lon, lat], zoom });
      }, { lat: s.lat, lon: s.lon, zoom: s.zoom });
      await settled(page).catch(() => {});
      await page.waitForTimeout(900);
      await page.screenshot({ path: new URL(`${label}/${s.name}`, out).pathname });
      console.log(s.name, 'done');
    }
    console.log(theme, 'pageerrors:', errors);
    await ctx.close();
  }
} finally {
  await browser.close().catch(() => {});
  server.kill('SIGKILL');
  console.log(`stopped server child pid ${server.pid}`);
}
console.log('done');