// The drawing install's pixels, before against after (#970): the sliced install only changes
// when the layers are added, never what is drawn, so the same camera in both themes must be
// the same picture. Serves public/ on PORT (8788), swaps the committed bundle for HEAD's
// between captures, and compares the screenshots pixel by pixel.
// Usage: node qa/970-tap-latency/same.mjs
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port } from '../../scripts/lib/ports.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PORT = port('PORT', 8788);
const BASE = `http://127.0.0.1:${PORT}`;
const BUNDLE = path.join(ROOT, 'public/js/sheets/first.js');
const OUT = path.join(ROOT, 'qa/.scratch/970');
fs.mkdirSync(OUT, { recursive: true });
const after = fs.readFileSync(BUNDLE);
const before = execSync('git show HEAD:public/js/sheets/first.js', { cwd: ROOT, maxBuffer: 10 * 1024 * 1024 });

const server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 100)); }

const views = {
  opening: '#10.25/39.7459/-105.0018',
  z12: '#12/39.75/-104.99',
  z14: '#14/39.74/-104.97',
  z16: '#16/39.7530/-105.0003',
};
const browser = await chromium.launch({ args: chromiumArgs() });
const grab = async (hash, scheme) => {
  const context = await browser.newContext({ ...(({ defaultBrowserType, ...p }) => p)(devices['iPhone 14']), colorScheme: scheme, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.sheetsMap?.loaded?.(), null, { timeout: 120000 });
  await page.waitForFunction(() => window.sheetsAll, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const png = await page.screenshot();
  await context.close();
  return png;
};
const diff = async (a, b) => {
  const [ia, ib] = await Promise.all([loadImage(a), loadImage(b)]);
  const ca = createCanvas(ia.width, ia.height).getContext('2d'); ca.drawImage(ia, 0, 0);
  const cb = createCanvas(ib.width, ib.height).getContext('2d'); cb.drawImage(ib, 0, 0);
  const da = ca.getImageData(0, 0, ia.width, ia.height).data, db = cb.getImageData(0, 0, ib.width, ib.height).data;
  let n = 0, max = 0;
  for (let i = 0; i < da.length; i += 4) { const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])); if (d > 0) n++; if (d > max) max = d; }
  return { changedPx: n, of: da.length / 4, maxChannelDiff: max };
};
try {
  for (const scheme of ['light', 'dark']) for (const [name, hash] of Object.entries(views)) {
    fs.writeFileSync(BUNDLE, before);
    const a = await grab(hash, scheme);
    fs.writeFileSync(BUNDLE, after);
    const b = await grab(hash, scheme);
    fs.writeFileSync(path.join(OUT, `same-${scheme}-${name}-before.png`), a);
    fs.writeFileSync(path.join(OUT, `same-${scheme}-${name}-after.png`), b);
    console.log(scheme, name, JSON.stringify(await diff(a, b)));
  }
} finally {
  fs.writeFileSync(BUNDLE, after);
  await browser.close();
  server.kill();
}
