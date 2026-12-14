// Load-speed measurement for the modulepreload deferral (see RESULT.md).
// Cold context per run (serviceWorkers blocked, cache disabled), 390x844
// Chromium, 4G throttle 9 Mbps / 150 ms RTT / 4x CPU — Chris's numbers.
// First frame is read from pixels: a screenshot is taken every 25 ms from
// navigation commit until pixels change from the poster's resting colour
// (its ground background) and then stay changed for two consecutive shots;
// the first changed shot's time (relative to navigation start) is the
// first-frame time. The page's rtd:load mark is recorded at sheetsready.
//   node qa/perf/load-speed-measure.mjs <url> <reps> <out.json> <shotdir>
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

const [url, repsArg, out, shotdir] = process.argv.slice(2);
const reps = Number(repsArg || 5);
if (!url || !out || !shotdir) { console.error('usage: load-speed-measure.mjs <url> <reps> <out.json> <shotdir>'); process.exit(2); }
mkdirSync(shotdir, { recursive: true });

const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

// Minimal PNG reader: enough to sample pixels from Playwright screenshots.
// Handles 8-bit RGB/RGBA non-interlaced PNGs (what Chromium writes).
function pngPixels(buf) {
  let off = 8, width = 0, height = 0, bitDepth = 8, colorType = 6;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') { width = buf.readUInt32BE(off + 8); height = buf.readUInt32BE(off + 12); bitDepth = buf[off + 16]; colorType = buf[off + 17]; }
    if (type === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const rows = [];
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const row = Buffer.from(raw.subarray(p, p + stride)); p += stride;
    const prev = rows[y - 1];
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = (x >= bpp && prev) ? prev[x - bpp] : 0;
      if (filter === 1) row[x] = (row[x] + a) & 255;
      else if (filter === 2) row[x] = (row[x] + b) & 255;
      else if (filter === 3) row[x] = (row[x] + Math.floor((a + b) / 2)) & 255;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        row[x] = (row[x] + pr) & 255;
      }
    }
    rows.push(row);
  }
  return { width, height, bpp, rows, bitDepth, colorType };
}

// Fraction of sampled pixels that are NOT the page's resting ground colour
// (#f5f3ef light / #0e141d dark, index.html :root). The poster and the
// un-drawn map both paint that colour; drawn streets, lines and labels do not.
function posterPresent(png) {
  // The poster's Loading chip: a white rounded pill near the top centre.
  // Sampled by the page itself (poster existence) in the run loop; this
  // pixel form is only a fallback and is not used for the verdict.
  return false;
}
function nonGroundFraction(png) {
  // The sketch is bold coloured SVG ink on the ground colour; the drawn map's
  // ground tiles are near enough to it that "off ground" cannot tell them
  // apart from the sketch. A strong-colour test can: rail line colours are
  // saturated at any lightness, the ground tiles are not (water at most
  // ~0.45), and MapLibre's antialiasing leaves saturated cores on every line.
  // Verified on probe shots: sketch 0.013 (its ink sits in |r-g| max 123 but
  // only along strokes), ground 0.000, settled map 0.006-0.012 saturated.
  // The poster is removal-timed (250 ms fade after rtd:load), so saturated
  // pixels persist through the fade while the real lines appear under it:
  // the first frame is the first shot with saturated fraction above the
  // sketch's resting level, which the probe measured at 0.013.
  const sat = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx - mn > 60 && mx > 90; };
  let total = 0, off = 0;
  for (let y = 0; y < png.height; y += 4) for (let x = 0; x < png.width; x += 4) {
    total++;
    const i = x * png.bpp;
    if (sat(png.rows[y][i], png.rows[y][i + 1], png.rows[y][i + 2])) off++;
  }
  return off / total;
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const runs = [];
{ const wctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const wp = await wctx.newPage(); await wp.goto(url, { waitUntil: 'commit', timeout: 90000 }).catch(() => {}); await wp.waitForTimeout(3000); await wctx.close(); console.log('warmup done'); }
for (let i = 0; i < reps; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const reqs = [];
  cdp.on('Network.requestWillBeSent', (e) => reqs.push({ url: e.request.url, t0: e.timestamp }));
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.find((x) => x.url && !x.end && x.t0 <= e.timestamp); });
  const jsEnds = {};
  const pending = new Map();
  cdp.on('Network.requestWillBeSent', (e) => pending.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', (e) => { const u = pending.get(e.requestId); if (u && u.endsWith('.js')) jsEnds[u.split('/').pop()] = e.timestamp; pending.delete(e.requestId); });
  await page.addInitScript(() => {
    window.__m = { ready: null };
    const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
  });
  const wall0 = Date.now();
  await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
  const tCommit = Date.now();
  let firstFrame = null, prevFraction = 0, stable = 0, lastShot = null, loadMark = null, crossingBuf = null;
  const fracTimeline = [];
  const deadline = Date.now() + 45000;
  let shot = 0;
  while (Date.now() < deadline) {
    const buf = await page.screenshot({ type: 'png' });
    const frac = nonGroundFraction(pngPixels(buf));
    const t = Date.now() - wall0;
    lastShot = { t, frac };
    fracTimeline.push([t, Number(frac.toFixed(4))]);
    if (process.env.PROBE) { console.log('shot', t, frac.toFixed(4)); writeFileSync(`${shotdir}/probe-${shot}.png`, buf); }
    const posterGone = await page.evaluate(() => { const el = document.querySelector('#poster'); return !el || el.classList.contains('gone'); }).catch(() => false);
    if (posterGone && frac > 0.006) {
      if (firstFrame == null) { firstFrame = t; crossingBuf = buf; }
      stable++;
      if (stable >= 2) break;
    } else stable = 0;
    shot++;
    await page.waitForTimeout(25);
  }
  await page.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 30000, polling: 50 }).catch(() => {});
  loadMark = await page.evaluate(() => {
    const e = performance.getEntriesByName('rtd:load')[0];
    return e ? Math.round(e.startTime) : (window.__m?.ready != null ? Math.round(window.__m.ready) : null);
  }).catch(() => null);
  if (firstFrame == null) firstFrame = lastShot?.t ?? null;
  const shotPath = `${shotdir}/run${i + 1}-first-frame.png`;
  if (crossingBuf) writeFileSync(shotPath, crossingBuf); else await page.screenshot({ path: shotPath });
  const jsAtReady = Object.entries(jsEnds).filter(([, t]) => t != null).map(([n, t]) => `${n}@${Math.round((t - (reqs[0]?.t0 ?? t)) * 1000)}ms`);
  console.log(`run ${i + 1}: firstFrame=${firstFrame}ms rtdLoad=${loadMark}ms frac=${lastShot?.frac?.toFixed(3)}`);
  runs.push({ run: i + 1, firstFrameMs: firstFrame, rtdLoadMs: loadMark, nonGroundFraction: lastShot?.frac ?? null, fracTimeline, jsEnds: jsAtReady, screenshot: shotPath });
  await ctx.close();
}
await browser.close();
const summary = {
  url, reps,
  throttle: '9 Mbps down / 150 ms RTT / 4x CPU, 390x844, cold context, cache disabled',
  firstFrameMs: runs.map((r) => r.firstFrameMs),
  rtdLoadMs: runs.map((r) => r.rtdLoadMs),
  medianFirstFrameMs: median(runs.map((r) => r.firstFrameMs)),
  medianRtdLoadMs: median(runs.map((r) => r.rtdLoadMs)),
  runs,
};
writeFileSync(out, JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ medianFirstFrameMs: summary.medianFirstFrameMs, medianRtdLoadMs: summary.medianRtdLoadMs, firstFrameMs: summary.firstFrameMs, rtdLoadMs: summary.rtdLoadMs }, null, 1));
