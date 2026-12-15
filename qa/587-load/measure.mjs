// Issue #587 load measurement. First-visit (cold context, service workers
// blocked, cache disabled), 390x844 Chromium, CPU 4x, Fast-4G slow profile:
// 1.6 Mbps down / 150 ms RTT. Five runs per theme (light, dark); records the
// page's rtd:main mark (main.js execution, after its module graph incl.
// maplibre-gl.mjs has downloaded and parsed), rtd:load/sheetsready, and the
// full request waterfall with initiator + encoded bytes, plus an opening-view
// screenshot per run.
//
//   node qa/587-load/measure.mjs <url> <out.json> <shotdir> [reps=5] [themes=light,dark]
//
// Serve public/ with qa/perf/serve.mjs (gzip, no caching) on PORT=8788.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromiumArgs } from '../perf/browser-args.mjs';

const [url, out, shotdir, repsArg, themesArg] = process.argv.slice(2);
const reps = Number(repsArg || 5);
const themes = (themesArg || 'light,dark').split(',');
if (!url || !out || !shotdir) { console.error('usage: measure.mjs <url> <out.json> <shotdir> [reps] [themes]'); process.exit(2); }
mkdirSync(shotdir, { recursive: true });

const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const spread = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? [s[0], s[s.length - 1]] : [null, null]; };

async function once(browser, theme, runIdx) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: theme,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    const init = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null);
    reqs.set(e.requestId, { url: e.request.url, t0: e.timestamp, init, itype: e.initiator?.type, type: e.type, bytes: 0, end: null, resp: null, status: null, proto: null, enc: '' });
  });
  cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) { r.status = e.response.status; r.proto = e.response.protocol; r.resp = e.timestamp; r.enc = e.response.headers['content-encoding'] || ''; r.mime = e.response.mimeType; } });
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; } });
  await page.addInitScript(() => {
    window.__m = { ready: null };
    const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
  });
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 120000, polling: 50 });
  // Let the poster finish fading (250 ms transition + removal) so the shot is the opening map.
  await page.waitForTimeout(900);
  const shotPath = `${shotdir}/${theme}-run${runIdx}.png`;
  await page.screenshot({ path: shotPath }).catch(() => {});
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const mark = (n) => performance.getEntriesByName(n)[0]?.startTime ?? null;
    const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
    return {
      ttfb: Math.round(nav.responseStart), fcp: fcp ? Math.round(fcp.startTime) : null,
      rtdMain: mark('rtd:main') != null ? Math.round(mark('rtd:main')) : null,
      rtdLoad: mark('rtd:load') != null ? Math.round(mark('rtd:load')) : null,
      ready: window.__m?.ready != null ? Math.round(window.__m.ready) : null,
      theme: document.documentElement.dataset.theme,
    };
  }).catch(() => ({ ttfb: null, fcp: null, rtdMain: null, rtdLoad: null, ready: null, theme: null }));
  const all = [...reqs.values()];
  const base = all.length ? Math.min(...all.map((r) => r.t0)) : 0;
  const rel = (t) => (t == null ? null : Math.round((t - base) * 1000));
  const strip = (u) => u ? u.replace(/^https?:\/\/[^/]+/, '') : u;
  const rows = all.map((r) => ({
    url: strip(r.url), init: strip(r.init), itype: r.itype, type: r.type,
    s: rel(r.t0), resp: rel(r.resp), e: rel(r.end), kb: Math.round(r.bytes / 102.4) / 10,
    enc: r.enc, proto: r.proto, status: r.status,
  })).sort((a, b) => a.s - b.s);
  const ml = rows.find((r) => r.url.includes('maplibre-gl.mjs'));
  const byEnd = [...rows].filter((r) => r.e != null).sort((a, b) => a.e - b.e);
  const mlFinishRank = ml ? byEnd.findIndex((r) => r.url.includes('maplibre-gl.mjs')) + 1 : null;
  const beforeMain = rows.filter((r) => r.e != null && m.rtdMain != null && r.e <= m.rtdMain + 5);
  await ctx.close();
  return { ...m, shotPath, errors, mlStart: ml?.s ?? null, mlResp: ml?.resp ?? null, mlEnd: ml?.e ?? null, mlKb: ml?.kb ?? null, mlFinishRank, nBeforeMain: beforeMain.length, kbBeforeMain: Math.round(beforeMain.reduce((a, r) => a + r.kb, 0)), waterfall: rows };
}

const browser = await chromium.launch({ args: chromiumArgs() });
const result = { url, profile: '390x844 chromium, CPU 4x, 1.6Mbps/150ms, cold cache, SW blocked', reps, themes: {} };
for (const theme of themes) {
  result.themes[theme] = [];
  for (let i = 0; i < reps; i++) {
    const r = await once(browser, theme, i + 1);
    console.log(`${theme} run${i + 1}: rtdMain=${r.rtdMain} rtdLoad=${r.rtdLoad} ready=${r.ready} mlEnd=${r.mlEnd} (rank ${r.mlFinishRank}) n=${r.nBeforeMain} kb=${r.kbBeforeMain}${r.errors.length ? ' ERRORS ' + r.errors.join(';') : ''}`);
    r.screenshot = r.shotPath; delete r.shotPath;
    result.themes[theme].push(r);
  }
}
await browser.close();
for (const theme of themes) {
  const rs = result.themes[theme];
  const pick = (k) => rs.map((r) => r[k]);
  result.themes[theme].summary = {
    rtdMain: pick('rtdMain'), rtdMainMedian: median(pick('rtdMain')), rtdMainSpread: spread(pick('rtdMain')),
    rtdLoadMedian: median(pick('rtdLoad')), readyMedian: median(pick('ready')),
    mlEnd: pick('mlEnd'), mlEndMedian: median(pick('mlEnd')),
  };
}
writeFileSync(out, JSON.stringify(result, null, 1));
for (const theme of themes) { const s = result.themes[theme].summary; console.log(`${theme}: rtdMain median=${s.rtdMainMedian} runs=[${s.rtdMain.join(', ')}] spread=[${s.rtdMainSpread.join(', ')}] mlEndMedian=${s.mlEndMedian}`); }
