// #1154 visual check: does the lazy drawing install change the picture?
// Serves public/ on PORT (8788), and for each theme takes the opening view (ready + 700 ms)
// and a zoom-12 view (after the neighbouring drawing installs), at 390x844. Compare two
// output folders (a before and an after run) with --diff:
//   node qa/1154-first-tap/shots.mjs --out qa/1154-first-tap/shots/before
//   node qa/1154-first-tap/shots.mjs --out qa/1154-first-tap/shots/after
//   node qa/1154-first-tap/shots.mjs --diff qa/1154-first-tap/shots/before qa/1154-first-tap/shots/after
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port } from '../../scripts/lib/ports.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const PORT = port('PORT', 8788);

const decode = async (file) => {
  const img = await loadImage(fs.readFileSync(file));
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return { w: img.width, h: img.height, data: ctx.getImageData(0, 0, img.width, img.height).data };
};

if (process.argv.includes('--diff')) {
  const [a, b] = [process.argv[process.argv.indexOf('--diff') + 1], process.argv[process.argv.indexOf('--diff') + 2]];
  let bad = 0;
  for (const name of fs.readdirSync(a).filter((f) => f.endsWith('.png')).sort()) {
    const [pa, pb] = [await decode(path.join(a, name)), await decode(path.join(b, name))];
    let changed = 0, worst = 0;
    if (pa.w !== pb.w || pa.h !== pb.h) { console.log(`${name}: size differs`); bad++; continue; }
    for (let i = 0; i < pa.data.length; i += 4) {
      const d = Math.max(Math.abs(pa.data[i] - pb.data[i]), Math.abs(pa.data[i + 1] - pb.data[i + 1]), Math.abs(pa.data[i + 2] - pb.data[i + 2]));
      if (d > 8) changed++;
      if (d > worst) worst = d;
    }
    console.log(`${name}: ${changed} changed pixels (of ${pa.w * pa.h}), worst channel delta ${worst}`);
    if (changed > 0) bad++;
  }
  process.exit(bad ? 1 : 0);
}

const OUT = path.resolve(arg('out', path.join(ROOT, 'qa/1154-first-tap/shots/run')));
fs.mkdirSync(OUT, { recursive: true });
const BASE = `http://127.0.0.1:${PORT}`;
const server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: 'ignore' });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ args: chromiumArgs() });
try {
  for (const theme of ['light', 'dark']) {
    const { defaultBrowserType, ...phone } = devices['iPhone 14'];
    const context = await browser.newContext({ ...phone, serviceWorkers: 'block', colorScheme: theme });
    const page = await context.newPage();
    await page.goto(`${BASE}/?qa=1`, { waitUntil: 'commit', timeout: 120000 });
    await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 120000, polling: 'raf' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, `${theme}-opening.png`) });
    await page.evaluate(() => window.sheetsMap.zoomTo(12, { duration: 0 }));
    await page.waitForTimeout(4000);
    await page.screenshot({ path: path.join(OUT, `${theme}-z12.png`) });
    await context.close();
    console.log(`${theme}: opening and z12 captured`);
  }
} finally {
  await browser.close();
  server.kill();
}
