// #331 diagnostic: at z10.75, dump the live gates of neighbouring fade layers.
// Usage: node qa/331-fractional-letters/dump-gates.mjs [base-url]
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
let server, base = process.argv[2];
if (!base) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.pbf': 'application/octet-stream', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
  server = createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = join('public', normalize(p).replace(/^(\.\.[\\/])+/g, ''));
      try { const br = await readFile(`${file}.br`); res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-encoding': 'br' }); res.end(br); return; } catch {}
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }); res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
}
const browser = await chromium.launch(process.platform === 'darwin' ? { args: ['--use-angle=metal'] } : { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`${base}?theme=light#10.75/39.7458/-104.9981`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
await page.waitForFunction(() => window.sheetsAll, null, { timeout: 120000 });
await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
await page.waitForTimeout(3000);
const dump = await page.evaluate(async () => {
  const m = window.sheetsMap;
  const out = { zoom: m.getZoom(), layers: {} };
  for (const id of ['name-1', 'name-1.5', 'bus-number-2', 'bus-number-2.5', 'letter-1', 'letter-1.5']) {
    const l = m.getLayer(id);
    out.layers[id] = l ? { minzoom: l.minzoom, maxzoom: l.maxzoom, spec: m.getStyle().layers.find((x) => x.id === id) } : null;
    try { out.layers[id].rendered = m.queryRenderedFeatures({ layers: [id] }).length; } catch (e) { out.layers[id].rendered = `err:${e.message}`; }
    if (out.layers[id].spec) { delete out.layers[id].spec.layout; delete out.layers[id].spec.paint; }
  }
  out.handoff = window.__handoffDebug ? window.__handoffDebug() : 'missing';
  out.sheet15Used = m.style.tileManagers['sheet-1.5']?.used;
  await new Promise((resolve) => { m.jumpTo({ zoom: 10.9 }); setTimeout(resolve, 1500); });
  const l15 = m.getLayer('name-1.5');
  out.afterNudge = l15 ? { minzoom: l15.minzoom, maxzoom: l15.maxzoom } : null;
  try { out.afterNudge.rendered = m.queryRenderedFeatures(null, { layers: ['name-1.5'] }).length; } catch {}
  m.jumpTo({ zoom: 10.75 });
  out.sheet15Tiles = m.style.tileManagers['sheet-1.5']?.getIds().length;
  // Probe: force the incoming fade layers visible; if counts stay 0 the tiles/buckets are missing.
  for (const id of ['name-1.5', 'letter-1.5', 'bus-number-1.5']) { const l = m.getLayer(id); if (l) { l.minzoom = 0; l.maxzoom = 24; } }
  // The handoff's query wrapper filters its hidden set; bypass by querying the style directly.
  try { out.forced = m.queryRenderedFeatures(null, { layers: ['name-1.5'] }).length; } catch (e) { out.forced = `err:${e.message}`; }
  return out;
});
console.log(JSON.stringify(dump, null, 2));
await mkdir('qa/331-fractional-letters/captures', { recursive: true });
await writeFile('qa/331-fractional-letters/captures/dump.json', JSON.stringify(dump, null, 2));
await browser.close(); server?.close();
