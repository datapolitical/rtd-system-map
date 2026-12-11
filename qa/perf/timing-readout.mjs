// The page's own ?timing readout (js/timing.js) from N cold first visits, written to files.
// Same phone, network and CPU profiles as first-visit.mjs. Headless Chromium uses software GL
// (SwiftShader) unless CHROME_ARGS asks for the GPU; the first line of each file says which.
//   node qa/perf/timing-readout.mjs <url> [reps=3] [outdir=qa/.scratch/perf/timing] [cpu=1]
import { chromium, webkit, devices } from 'playwright';
// WEBKIT=1: Playwright's WebKit with an iPhone profile (Metal GPU on a Mac, the closest thing to the
// phone; it has no network or CPU throttling, so the numbers are an open connection).
const WK = !!process.env.WEBKIT;
import { mkdirSync, writeFileSync } from 'node:fs';
const [url, reps = '3', out = 'qa/.scratch/perf/timing', cpu = '1'] = process.argv.slice(2);
if (!url) { console.error('usage: timing-readout.mjs <url> [reps] [outdir] [cpu]'); process.exit(2); }
mkdirSync(out, { recursive: true });
const browser = await (WK ? webkit : chromium).launch({ executablePath: process.env.CHROMIUM || undefined, args: process.env.CHROME_ARGS ? process.env.CHROME_ARGS.split(' ') : [] });
for (let i = 1; i <= Number(reps); i++) {
  const ctx = await browser.newContext({ ...devices[WK ? 'iPhone 14' : 'Pixel 7'], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  if (!WK) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
    if (Number(cpu) > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) });
  }
  await page.goto(url + (url.includes('?') ? '&' : '?') + 'timing', { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => window.loadTiming, null, { timeout: 90000, polling: 100 });
  const text = await page.evaluate(() => window.loadTiming);
  const gl = await page.evaluate(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c?.getExtension('WEBGL_debug_renderer_info'); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
  writeFileSync(`${out}/run${i}.txt`, `GL: ${gl}\n${text}\n`);
  await page.screenshot({ path: `${out}/run${i}.png` });
  console.log(`run ${i}: ${gl}; ${text.split('\n').filter((l) => /^(page arrived|map style loaded|first GL draw|downloads in)/.test(l)).join(' | ')}`);
  await ctx.close();
}
await browser.close();
