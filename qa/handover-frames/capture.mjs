// Records per-frame station-name and line-badge counts through one 2 s easeTo
// zoom sweep at Union Station: Chromium and WebKit, phone (390x844) and desktop
// (1440x900), light and dark, out (z15 -> z11) and in (z11 -> z15).
//
//   PORT=8788 node qa/handover-frames/capture.mjs [--browsers chromium,webkit]
//     [--views phone,desktop] [--themes light,dark] [--dirs out,in] [--url URL]
//     [--duration 2000]
//
// Chromium frames come from a CDP screencast (every compositor frame);
// WebKit frames from page.screenshot in a tight loop. Counts are read in a
// requestAnimationFrame loop over the name-<n> and letter* layers. Without
// --url the script serves public/ itself on PORT with qa/perf/serve-range.mjs,
// which strips a stale #poster stamp; every run asserts transit drew (the
// shared capture guard, qa/lib/transit-guard.mjs).
//
// Evidence only: it changes no map code. It writes one JSON per run to
// qa/handover-frames/ and every frame's PNG to
// qa/.scratch/handover-frames/png/<run>/ (git-ignored). summarize.mjs builds
// REPORT.md from the JSON and copies the PNGs the report names.
import { spawn, execSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { assertTransitRendered } from '../lib/transit-guard.mjs';
import { stampMismatch } from '../../scripts/lib/page-stamp.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const list = (name, fallback) => arg(name, fallback).split(',').map((s) => s.trim()).filter(Boolean);

const BROWSERS = list('browsers', 'chromium,webkit');
const VIEWS = list('views', 'phone,desktop');
const THEMES = list('themes', 'light,dark');
const DIRS = list('dirs', 'out,in');
const DURATION = Number(arg('duration', 2000));
const PORT = Number(process.env.PORT ?? 8788);
const UNION = { lat: 39.75291, lon: -105.00006 };
const VIEWPORT = { phone: { width: 390, height: 844, dpr: 2 }, desktop: { width: 1440, height: 900, dpr: 1 } };
const JSON_OUT = path.join(HERE);
const PNG_OUT = path.join(ROOT, 'qa/.scratch/handover-frames/png');
const SETTLE_MS = 1500;

let server = null;
let BASE = arg('url', process.env.CHECK_URL ?? '');
if (!BASE) {
  BASE = `http://127.0.0.1:${PORT}`;
  server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve-range.mjs'), path.join(ROOT, 'public'), String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
  process.on('exit', () => { try { server?.kill(); } catch {} });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('serve-range did not start')), 15000);
    server.stdout.on('data', (d) => { if (/serve-range/.test(String(d))) { clearTimeout(t); resolve(); } });
    server.on('exit', (code) => reject(new Error(`serve-range exited ${code}`)));
  });
}
BASE = BASE.replace(/\/$/, '');

const commit = execSync('git rev-parse HEAD', { cwd: ROOT }).toString().trim();
const stamp = await (async () => {
  try {
    const html = await readFile(path.join(ROOT, 'public/index.html'), 'utf8');
    const archives = JSON.parse(await readFile(path.join(ROOT, 'public/tiles/archives.json'), 'utf8')).archives ?? [];
    return { stale: Boolean(stampMismatch(html, archives)), reason: stampMismatch(html, archives) };
  } catch (err) { return { stale: null, reason: String(err.message) }; }
})();

const pad = (n) => String(n).padStart(4, '0');
const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;
const nearest = (rows, wall) => rows.reduce((best, row) => (Math.abs(row.wall - wall) < Math.abs(best.wall - wall) ? row : best), rows[0]);

async function capture(browserName, browser, view, theme, dir) {
  const run = `${browserName}-${view}-${theme}-${dir}`;
  const vp = VIEWPORT[view];
  const from = dir === 'out' ? 15 : 11;
  const to = dir === 'out' ? 11 : 15;
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, colorScheme: theme, serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`); });
  page.on('response', (res) => { if (res.status() >= 400) errors.push(`http ${res.status()}: ${res.url().slice(0, 300)}`); });
  const startedAt = new Date().toISOString();
  const pngDir = path.join(PNG_OUT, run);
  await mkdir(pngDir, { recursive: true });
  try {
    await page.goto(`${BASE}/?theme=${theme}#${from}/${UNION.lat}/${UNION.lon}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180000 });
    await page.waitForFunction(() => {
      const m = window.sheetsMap;
      return m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
    }, null, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(SETTLE_MS);
    const transitStart = await assertTransitRendered(page, { label: `${run} start z${from}` });
    const layers = await page.evaluate(() => {
      const m = window.sheetsMap;
      const ids = m.getStyle().layers.map((l) => l.id);
      const names = ids.filter((id) => /^name-\d+$/.test(id));
      const badges = ids.filter((id) => /^letter(-chip|-disc|-square)?-\d+$/.test(id));
      window.__h = { frames: [], done: false, moved: false };
      const count = (group) => { let n = 0; for (const id of group) { try { n += m.queryRenderedFeatures({ layers: [id] }).length; } catch {} } return n; };
      let stop = false;
      const tick = () => {
        window.__h.frames.push({
          t: performance.now(), wall: Date.now(), zoom: m.getZoom(), names: count(names), badges: count(badges),
          drawing: window.__handoffDebug?.().active ?? null, styleLoaded: m.isStyleLoaded(), loaded: m.loaded(),
        });
        if (!stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      window.__h.stop = () => { stop = true; };
      return { names, badges };
    });

    let raw;
    let captureKind;
    if (browserName === 'chromium') {
      captureKind = 'cdp-screencast';
      const cdp = await context.newCDPSession(page);
      const cast = [];
      cdp.on('Page.screencastFrame', (f) => {
        cast.push({ wall: f.metadata.timestamp * 1000, data: f.data });
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
      });
      await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
      const raf = await page.evaluate(async ({ to, duration }) => {
        const m = window.sheetsMap;
        window.__h.start = performance.now();
        m.easeTo({ zoom: to, duration, essential: true });
        await new Promise((resolve) => m.once('moveend', resolve));
        await new Promise((resolve) => setTimeout(resolve, 120));
        window.__h.done = true;
        window.__h.stop();
        return window.__h.frames.map((f) => ({ ...f, t: f.t - window.__h.start }));
      }, { to, duration: DURATION });
      await new Promise((resolve) => setTimeout(resolve, 100));
      await cdp.send('Page.stopScreencast').catch(() => {});
      raw = { raf, shots: cast };
    } else {
      captureKind = 'screenshot-loop';
      await page.evaluate(({ to, duration }) => {
        const m = window.sheetsMap;
        window.__h.start = performance.now();
        m.easeTo({ zoom: to, duration, essential: true });
        m.once('moveend', () => { window.__h.moved = true; setTimeout(() => { window.__h.done = true; window.__h.stop(); }, 120); });
      }, { to, duration: DURATION });
      const shots = [];
      const t0 = Date.now();
      while (!(await page.evaluate(() => window.__h.done))) {
        const a = Date.now();
        const data = await page.screenshot();
        const b = Date.now();
        shots.push({ wall: (a + b) / 2, data });
        if (Date.now() - t0 > 15000) break;
      }
      const raf = await page.evaluate(() => window.__h.frames.map((f) => ({ ...f, t: f.t - window.__h.start })));
      raw = { raf, shots };
    }

    const transitEnd = await assertTransitRendered(page, { label: `${run} end z${to}` });
    const startWall = raw.raf[0]?.wall ?? -Infinity;
    const endWall = raw.raf.at(-1)?.wall ?? Infinity;
    const inSweep = raw.shots
      .filter((s) => s.wall >= startWall - 10 && s.wall <= endWall + 40)
      .sort((a, b) => a.wall - b.wall);
    const frames = inSweep.map((s, i) => {
      const near = nearest(raw.raf, s.wall);
      const png = `png/${run}/f${pad(i)}.png`;
      writeFileSync(path.join(pngDir, `f${pad(i)}.png`), Buffer.isBuffer(s.data) ? s.data : Buffer.from(s.data, 'base64'));
      return {
        i, wall: Math.round(s.wall), t: r1(near.t), zoom: r3(near.zoom), names: near.names, badges: near.badges,
        drawing: near.drawing, styleLoaded: near.styleLoaded, loaded: near.loaded, joinMs: r1(s.wall - near.wall), png, kept: false,
      };
    });
    const record = {
      run, browser: browserName, viewport: view, width: vp.width, height: vp.height, dpr: vp.dpr, theme, direction: dir,
      from, to, durationMs: DURATION, union: UNION, capture: captureKind, commit, startedAt, stamp,
      transitStart, transitEnd, layers,
      frameCount: frames.length, rafFrames: raw.raf.length,
      raf: raw.raf.map((f) => ({ t: r1(f.t), wall: f.wall, zoom: r3(f.zoom), names: f.names, badges: f.badges, drawing: f.drawing, styleLoaded: f.styleLoaded, loaded: f.loaded })),
      frames,
      errors: [...new Set(errors)].slice(0, 20),
    };
    await writeFile(path.join(JSON_OUT, `${run}.json`), JSON.stringify(record, null, 1));
    console.log(`${run}: ${frames.length} frames captured (${raw.raf.length} rAF), z${from}->${to}, transit ${transitStart}->${transitEnd}, errors ${record.errors.length}`);
    return record;
  } finally {
    await context.close();
  }
}

const launchers = { chromium, webkit };
const results = [];
for (const browserName of BROWSERS) {
  const launcher = launchers[browserName];
  if (!launcher) throw new Error(`unknown browser ${browserName}`);
  const browser = await launcher.launch(browserName === 'chromium' ? { args: chromiumArgs() } : {});
  try {
    for (const view of VIEWS) for (const theme of THEMES) for (const dir of DIRS) {
      results.push(await capture(browserName, browser, view, theme, dir));
    }
  } finally {
    await browser.close();
  }
}

try { server?.kill(); server = null; } catch {}
await writeFile(path.join(ROOT, 'qa/.scratch/handover-frames/done.json'), JSON.stringify({ at: new Date().toISOString(), runs: results.map((r) => r.run) }, null, 1));
console.log('done:', results.map((r) => `${r.run}(${r.frameCount})`).join(' '));
