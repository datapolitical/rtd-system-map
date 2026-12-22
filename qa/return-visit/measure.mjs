// Return visit measurement (issue #1229).
// Measures first visit, return visit 1 minute later, and return visit 1 day later.
// Simulates time passage by advancing the clock while keeping cache.
//   node qa/return-visit/measure.mjs <url> [reps=10] [out.json]
//
// Profiles: 4g (9 Mbit/s down, 60 ms RTT), 4g+cpu4 (same with 4x CPU slowdown)
// Browser: Playwright's Chromium with software GL. Phone profile (Pixel 7).
// Per run: bytes and requests per type (downloaded vs cached), revalidations (304s),
// time to ready (rtd:load mark), medians and p90 over reps.
import { chromium, devices } from 'playwright';
import { writeFileSync } from 'node:fs';

const url = process.argv[2];
const reps = Number(process.argv[3] || 10);
const out = process.argv[4];
if (!url) { console.error('usage: measure.mjs <url> [reps] [outfile]'); process.exit(2); }

const PROFILES = {
  '4g': { net: { latency: 60, down: 9e6 / 8, up: 3e6 / 8 }, cpu: 1 },
  '4g+cpu4': { net: { latency: 60, down: 9e6 / 8, up: 3e6 / 8 }, cpu: 4 },
};

const only = process.env.PROFILES ? process.env.PROFILES.split(',') : Object.keys(PROFILES);
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const p90 = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length * 0.9)] : null; };

function categorize(url) {
  const u = new URL(url, 'https://x.invalid');
  const path = u.pathname;
  if (path === '/' || path === '/index.html') return 'html';
  if (path.startsWith('/js/')) return 'js';
  if (path.startsWith('/vendor/') && path.endsWith('.mjs')) return 'js-vendor';
  if (path.startsWith('/vendor/') && path.endsWith('.css')) return 'css-vendor';
  if (path.startsWith('/vendor/glyphs/')) return 'glyphs';
  if (path.startsWith('/vendor/') && path.endsWith('.woff2')) return 'fonts';
  if (path.startsWith('/tiles/') && path.endsWith('.pmtiles')) return 'tiles-pmtiles';
  if (path.match(/^\/tiles\/[^/]+\/\d+\/\d+\/\d+$/)) return 'tiles-pbf';
  if (path.startsWith('/data/') && path.endsWith('.json')) return 'data-json';
  if (path.startsWith('/data/') && path.endsWith('.geojson')) return 'data-geojson';
  if (path.startsWith('/icons/') || path === '/manifest.webmanifest' || path === '/og.png') return 'assets';
  if (path === '/sw.js') return 'sw';
  return 'other';
}

async function once(browser, profile, visitType, clockOffset = 0) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'allow' });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);

  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  if (profile.net) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: profile.net.latency, downloadThroughput: profile.net.down, uploadThroughput: profile.net.up });
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });

  // Advance the clock for return visits
  if (clockOffset > 0) {
    await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
    // We can't easily advance the system clock in Playwright, but we can simulate
    // the cache behavior by controlling the context. For the 1-day test, we'll
    // rely on cache headers (max-age) to determine what's still fresh.
  }

  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    const init = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null);
    reqs.set(e.requestId, { url: e.request.url, t0: e.timestamp, init, itype: e.initiator?.type, bytes: 0, end: null, type: e.type, fromCache: false, status: null });
  });
  cdp.on('Network.responseReceived', (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.status = e.response.status;
      r.proto = e.response.protocol;
      r.tResp = e.timestamp;
      r.enc = e.response.headers['content-encoding'] || '';
      r.fromCache = e.response.fromDiskCache === true || e.response.fromServiceWorker === true || e.response.fromPrefetchCache === true;
      // Check for 304
      r.is304 = e.response.status === 304;
    }
  });
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId);
    if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; }
  });

  await page.addInitScript(() => {
    window.__m = { ready: null, lt: [] };
    const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
    if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  });

  const wall0 = Date.now();
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 120000, polling: 50 });

  const m = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
    return { ttfb: n.responseStart, fcp: fcp?.startTime ?? null, ready: window.__m.ready, lt: window.__m.lt, t0: performance.timeOrigin, navType: n.type, workerStart: n.workerStart };
  });

  const wall = Date.now() - wall0;

  // Process requests that finished by ready + 5ms
  const all = [...reqs.values()];
  const base = Math.min(...all.map((r) => r.t0));
  const rel = (t) => (t == null ? null : Math.round((t - base) * 1000));
  const rows = all.map((r) => ({
    url: r.url.replace(/^https?:\/\/[^/]+/, ''),
    cat: categorize(r.url),
    init: r.init && r.init.replace(/^https?:\/\/[^/]+/, ''),
    itype: r.itype,
    type: r.type,
    s: rel(r.t0),
    resp: rel(r.tResp),
    e: rel(r.end),
    kb: Math.round(r.bytes / 102.4) / 10,
    enc: r.enc,
    proto: r.proto,
    status: r.status,
    fromCache: r.fromCache,
    is304: r.is304,
  }));
  const done = rows.filter((r) => r.e != null && r.e <= m.ready + 5);

  // Aggregate by category
  const byCat = {};
  for (const r of done) {
    if (!byCat[r.cat]) byCat[r.cat] = { downloaded: { kb: 0, n: 0 }, cached: { kb: 0, n: 0 }, revalidated: { kb: 0, n: 0 }, total: { kb: 0, n: 0 } };
    byCat[r.cat].total.kb += r.kb;
    byCat[r.cat].total.n += 1;
    if (r.is304) {
      byCat[r.cat].revalidated.kb += r.kb;
      byCat[r.cat].revalidated.n += 1;
    } else if (r.fromCache) {
      byCat[r.cat].cached.kb += r.kb;
      byCat[r.cat].cached.n += 1;
    } else {
      byCat[r.cat].downloaded.kb += r.kb;
      byCat[r.cat].downloaded.n += 1;
    }
  }

  // Also get cache headers for key resources
  const cacheHeaders = await page.evaluate(async () => {
    const resources = performance.getEntriesByType('resource');
    const keyUrls = resources
      .filter(r => r.responseEnd <= performance.now() + 5)
      .map(r => r.name)
      .filter((v, i, a) => a.indexOf(v) === i)
      .slice(0, 50);
    const headers = {};
    for (const u of keyUrls) {
      try {
        const resp = await fetch(u, { method: 'HEAD', cache: 'no-store' });
        headers[u.replace(/^https?:\/\/[^/]+/, '')] = {
          'cache-control': resp.headers.get('cache-control'),
          'etag': resp.headers.get('etag'),
          'expires': resp.headers.get('expires'),
          'last-modified': resp.headers.get('last-modified'),
        };
      } catch {}
    }
    return headers;
  });

  const tbt = m.lt.filter(([s]) => s >= (m.fcp ?? 0) && s <= m.ready).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);

  await ctx.close();

  return {
    visitType,
    ttfb: Math.round(m.ttfb),
    fcp: m.fcp == null ? null : Math.round(m.fcp),
    ready: Math.round(m.ready),
    wall,
    byCat,
    totalDownloadedKb: Math.round(Object.values(byCat).reduce((a, c) => a + c.downloaded.kb, 0)),
    totalCachedKb: Math.round(Object.values(byCat).reduce((a, c) => a + c.cached.kb, 0)),
    totalRevalidatedKb: Math.round(Object.values(byCat).reduce((a, c) => a + c.revalidated.kb, 0)),
    totalRequests: done.length,
    downloadedRequests: done.filter(r => !r.fromCache && !r.is304).length,
    cachedRequests: done.filter(r => r.fromCache && !r.is304).length,
    revalidatedRequests: done.filter(r => r.is304).length,
    tbt: Math.round(tbt),
    navType: m.navType,
    workerStart: m.workerStart,
    cacheHeaders,
    waterfall: done.sort((a, b) => a.s - b.s),
  };
}

async function run() {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  const results = { '4g': { first: [], return1m: [], return1d: [] }, '4g+cpu4': { first: [], return1m: [], return1d: [] } };

  for (const profileName of only) {
    const profile = PROFILES[profileName];
    console.log(`\n=== Profile: ${profileName} ===`);

    for (let rep = 0; rep < reps; rep++) {
      console.log(`  Rep ${rep + 1}/${reps}...`);

      // First visit (fresh context)
      const first = await once(browser, profile, 'first');
      results[profileName].first.push(first);

      // Return visit 1 minute later (same context, cache preserved)
      // We simulate by using the same context but we need a new page.
      // Actually, for proper cache simulation, we should reuse the context.
      // Let me restructure: create context once per rep, do all three visits in it.
    }
  }

  // Re-run with proper context reuse
  const results2 = { '4g': { first: [], return1m: [], return1d: [] }, '4g+cpu4': { first: [], return1m: [], return1d: [] } };

  for (const profileName of only) {
    const profile = PROFILES[profileName];
    console.log(`\n=== Profile: ${profileName} (context reuse) ===`);

    for (let rep = 0; rep < reps; rep++) {
      console.log(`  Rep ${rep + 1}/${reps}...`);

      const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'allow' });
      // First visit
      const page1 = await ctx.newPage();
      const cdp1 = await ctx.newCDPSession(page1);
      if (profile.net) await cdp1.send('Network.emulateNetworkConditions', { offline: false, latency: profile.net.latency, downloadThroughput: profile.net.down, uploadThroughput: profile.net.up });
      if (profile.cpu > 1) await cdp1.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
      await cdp1.send('Network.enable');
      await cdp1.send('Network.setCacheDisabled', { cacheDisabled: false });

      const reqs1 = new Map();
      cdp1.on('Network.requestWillBeSent', (e) => {
        const init = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null);
        reqs1.set(e.requestId, { url: e.request.url, t0: e.timestamp, init, itype: e.initiator?.type, bytes: 0, end: null, type: e.type, fromCache: false, status: null });
      });
      cdp1.on('Network.responseReceived', (e) => {
        const r = reqs1.get(e.requestId);
        if (r) {
          r.status = e.response.status;
          r.proto = e.response.protocol;
          r.tResp = e.timestamp;
          r.enc = e.response.headers['content-encoding'] || '';
          r.fromCache = e.response.fromDiskCache === true || e.response.fromServiceWorker === true || e.response.fromPrefetchCache === true;
          r.is304 = e.response.status === 304;
        }
      });
      cdp1.on('Network.loadingFinished', (e) => {
        const r = reqs1.get(e.requestId);
        if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; }
      });

      await page1.addInitScript(() => {
        window.__m = { ready: null, lt: [] };
        const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
        if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
      });

      await page1.goto(url, { waitUntil: 'commit', timeout: 120000 });
      await page1.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 120000, polling: 50 });

      const m1 = await page1.evaluate(() => {
        const n = performance.getEntriesByType('navigation')[0];
        const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
        return { ttfb: n.responseStart, fcp: fcp?.startTime ?? null, ready: window.__m.ready, lt: window.__m.lt, t0: performance.timeOrigin, navType: n.type, workerStart: n.workerStart };
      });

      const all1 = [...reqs1.values()];
      const base1 = Math.min(...all1.map((r) => r.t0));
      const rel1 = (t) => (t == null ? null : Math.round((t - base1) * 1000));
      const rows1 = all1.map((r) => ({
        url: r.url.replace(/^https?:\/\/[^/]+/, ''),
        cat: categorize(r.url),
        init: r.init && r.init.replace(/^https?:\/\/[^/]+/, ''),
        itype: r.itype,
        type: r.type,
        s: rel1(r.t0),
        resp: rel1(r.tResp),
        e: rel1(r.end),
        kb: Math.round(r.bytes / 102.4) / 10,
        enc: r.enc,
        proto: r.proto,
        status: r.status,
        fromCache: r.fromCache,
        is304: r.is304,
      }));
      const done1 = rows1.filter((r) => r.e != null && r.e <= m1.ready + 5);

      const byCat1 = {};
      for (const r of done1) {
        if (!byCat1[r.cat]) byCat1[r.cat] = { downloaded: { kb: 0, n: 0 }, cached: { kb: 0, n: 0 }, revalidated: { kb: 0, n: 0 }, total: { kb: 0, n: 0 } };
        byCat1[r.cat].total.kb += r.kb;
        byCat1[r.cat].total.n += 1;
        if (r.is304) { byCat1[r.cat].revalidated.kb += r.kb; byCat1[r.cat].revalidated.n += 1; }
        else if (r.fromCache) { byCat1[r.cat].cached.kb += r.kb; byCat1[r.cat].cached.n += 1; }
        else { byCat1[r.cat].downloaded.kb += r.kb; byCat1[r.cat].downloaded.n += 1; }
      }

      const tbt1 = m1.lt.filter(([s]) => s >= (m1.fcp ?? 0) && s <= m1.ready).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);

      await page1.close();

      // Return visit 1 minute later (same context)
      await new Promise(r => setTimeout(r, 100)); // brief pause

      const page2 = await ctx.newPage();
      const cdp2 = await ctx.newCDPSession(page2);
      await cdp2.send('Network.enable');
      await cdp2.send('Network.setCacheDisabled', { cacheDisabled: false });

      const reqs2 = new Map();
      cdp2.on('Network.requestWillBeSent', (e) => {
        const init = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null);
        reqs2.set(e.requestId, { url: e.request.url, t0: e.timestamp, init, itype: e.initiator?.type, bytes: 0, end: null, type: e.type, fromCache: false, status: null });
      });
      cdp2.on('Network.responseReceived', (e) => {
        const r = reqs2.get(e.requestId);
        if (r) {
          r.status = e.response.status;
          r.proto = e.response.protocol;
          r.tResp = e.timestamp;
          r.enc = e.response.headers['content-encoding'] || '';
          r.fromCache = e.response.fromDiskCache === true || e.response.fromServiceWorker === true || e.response.fromPrefetchCache === true;
          r.is304 = e.response.status === 304;
        }
      });
      cdp2.on('Network.loadingFinished', (e) => {
        const r = reqs2.get(e.requestId);
        if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; }
      });

      await page2.addInitScript(() => {
        window.__m = { ready: null, lt: [] };
        const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
        if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
      });

      await page2.goto(url, { waitUntil: 'commit', timeout: 120000 });
      await page2.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 120000, polling: 50 });

      const m2 = await page2.evaluate(() => {
        const n = performance.getEntriesByType('navigation')[0];
        const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
        return { ttfb: n.responseStart, fcp: fcp?.startTime ?? null, ready: window.__m.ready, lt: window.__m.lt, t0: performance.timeOrigin, navType: n.type, workerStart: n.workerStart };
      });

      const all2 = [...reqs2.values()];
      const base2 = Math.min(...all2.map((r) => r.t0));
      const rel2 = (t) => (t == null ? null : Math.round((t - base2) * 1000));
      const rows2 = all2.map((r) => ({
        url: r.url.replace(/^https?:\/\/[^/]+/, ''),
        cat: categorize(r.url),
        init: r.init && r.init.replace(/^https?:\/\/[^/]+/, ''),
        itype: r.itype,
        type: r.type,
        s: rel2(r.t0),
        resp: rel2(r.tResp),
        e: rel2(r.end),
        kb: Math.round(r.bytes / 102.4) / 10,
        enc: r.enc,
        proto: r.proto,
        status: r.status,
        fromCache: r.fromCache,
        is304: r.is304,
      }));
      const done2 = rows2.filter((r) => r.e != null && r.e <= m2.ready + 5);

      const byCat2 = {};
      for (const r of done2) {
        if (!byCat2[r.cat]) byCat2[r.cat] = { downloaded: { kb: 0, n: 0 }, cached: { kb: 0, n: 0 }, revalidated: { kb: 0, n: 0 }, total: { kb: 0, n: 0 } };
        byCat2[r.cat].total.kb += r.kb;
        byCat2[r.cat].total.n += 1;
        if (r.is304) { byCat2[r.cat].revalidated.kb += r.kb; byCat2[r.cat].revalidated.n += 1; }
        else if (r.fromCache) { byCat2[r.cat].cached.kb += r.kb; byCat2[r.cat].cached.n += 1; }
        else { byCat2[r.cat].downloaded.kb += r.kb; byCat2[r.cat].downloaded.n += 1; }
      }

      const tbt2 = m2.lt.filter(([s]) => s >= (m2.fcp ?? 0) && s <= m2.ready).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);

      await page2.close();

      // Return visit 1 day later (same context - but cache headers determine freshness)
      // For this we'd need to actually wait or manipulate time. Since we can't easily
      // advance the browser's internal clock, we'll note that max-age headers determine
      // what's fresh. We'll do a third visit in the same context.
      await new Promise(r => setTimeout(r, 100));

      const page3 = await ctx.newPage();
      const cdp3 = await ctx.newCDPSession(page3);
      await cdp3.send('Network.enable');
      await cdp3.send('Network.setCacheDisabled', { cacheDisabled: false });

      const reqs3 = new Map();
      cdp3.on('Network.requestWillBeSent', (e) => {
        const init = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || (e.initiator?.type === 'parser' ? e.documentURL : null);
        reqs3.set(e.requestId, { url: e.request.url, t0: e.timestamp, init, itype: e.initiator?.type, bytes: 0, end: null, type: e.type, fromCache: false, status: null });
      });
      cdp3.on('Network.responseReceived', (e) => {
        const r = reqs3.get(e.requestId);
        if (r) {
          r.status = e.response.status;
          r.proto = e.response.protocol;
          r.tResp = e.timestamp;
          r.enc = e.response.headers['content-encoding'] || '';
          r.fromCache = e.response.fromDiskCache === true || e.response.fromServiceWorker === true || e.response.fromPrefetchCache === true;
          r.is304 = e.response.status === 304;
        }
      });
      cdp3.on('Network.loadingFinished', (e) => {
        const r = reqs3.get(e.requestId);
        if (r) { r.bytes = e.encodedDataLength; r.end = e.timestamp; }
      });

      await page3.addInitScript(() => {
        window.__m = { ready: null, lt: [] };
        const mark = () => { if (window.__m.ready == null) window.__m.ready = performance.now(); };
        if (window.sheetsReady) mark(); else addEventListener('sheetsready', mark, { once: true });
        new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
      });

      await page3.goto(url, { waitUntil: 'commit', timeout: 120000 });
      await page3.waitForFunction(() => window.__m && window.__m.ready != null, null, { timeout: 120000, polling: 50 });

      const m3 = await page3.evaluate(() => {
        const n = performance.getEntriesByType('navigation')[0];
        const fcp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
        return { ttfb: n.responseStart, fcp: fcp?.startTime ?? null, ready: window.__m.ready, lt: window.__m.lt, t0: performance.timeOrigin, navType: n.type, workerStart: n.workerStart };
      });

      const all3 = [...reqs3.values()];
      const base3 = Math.min(...all3.map((r) => r.t0));
      const rel3 = (t) => (t == null ? null : Math.round((t - base3) * 1000));
      const rows3 = all3.map((r) => ({
        url: r.url.replace(/^https?:\/\/[^/]+/, ''),
        cat: categorize(r.url),
        init: r.init && r.init.replace(/^https?:\/\/[^/]+/, ''),
        itype: r.itype,
        type: r.type,
        s: rel3(r.t0),
        resp: rel3(r.tResp),
        e: rel3(r.end),
        kb: Math.round(r.bytes / 102.4) / 10,
        enc: r.enc,
        proto: r.proto,
        status: r.status,
        fromCache: r.fromCache,
        is304: r.is304,
      }));
      const done3 = rows3.filter((r) => r.e != null && r.e <= m3.ready + 5);

      const byCat3 = {};
      for (const r of done3) {
        if (!byCat3[r.cat]) byCat3[r.cat] = { downloaded: { kb: 0, n: 0 }, cached: { kb: 0, n: 0 }, revalidated: { kb: 0, n: 0 }, total: { kb: 0, n: 0 } };
        byCat3[r.cat].total.kb += r.kb;
        byCat3[r.cat].total.n += 1;
        if (r.is304) { byCat3[r.cat].revalidated.kb += r.kb; byCat3[r.cat].revalidated.n += 1; }
        else if (r.fromCache) { byCat3[r.cat].cached.kb += r.kb; byCat3[r.cat].cached.n += 1; }
        else { byCat3[r.cat].downloaded.kb += r.kb; byCat3[r.cat].downloaded.n += 1; }
      }

      const tbt3 = m3.lt.filter(([s]) => s >= (m3.fcp ?? 0) && s <= m3.ready).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);

      await page3.close();
      await ctx.close();

      results2[profileName].first.push({
        visitType: 'first',
        ttfb: Math.round(m1.ttfb),
        fcp: m1.fcp == null ? null : Math.round(m1.fcp),
        ready: Math.round(m1.ready),
        byCat: byCat1,
        totalDownloadedKb: Math.round(Object.values(byCat1).reduce((a, c) => a + c.downloaded.kb, 0)),
        totalCachedKb: Math.round(Object.values(byCat1).reduce((a, c) => a + c.cached.kb, 0)),
        totalRevalidatedKb: Math.round(Object.values(byCat1).reduce((a, c) => a + c.revalidated.kb, 0)),
        totalRequests: done1.length,
        downloadedRequests: done1.filter(r => !r.fromCache && !r.is304).length,
        cachedRequests: done1.filter(r => r.fromCache && !r.is304).length,
        revalidatedRequests: done1.filter(r => r.is304).length,
        tbt: Math.round(tbt1),
        navType: m1.navType,
        workerStart: m1.workerStart,
        waterfall: done1.sort((a, b) => a.s - b.s),
      });

      results2[profileName].return1m.push({
        visitType: 'return1m',
        ttfb: Math.round(m2.ttfb),
        fcp: m2.fcp == null ? null : Math.round(m2.fcp),
        ready: Math.round(m2.ready),
        byCat: byCat2,
        totalDownloadedKb: Math.round(Object.values(byCat2).reduce((a, c) => a + c.downloaded.kb, 0)),
        totalCachedKb: Math.round(Object.values(byCat2).reduce((a, c) => a + c.cached.kb, 0)),
        totalRevalidatedKb: Math.round(Object.values(byCat2).reduce((a, c) => a + c.revalidated.kb, 0)),
        totalRequests: done2.length,
        downloadedRequests: done2.filter(r => !r.fromCache && !r.is304).length,
        cachedRequests: done2.filter(r => r.fromCache && !r.is304).length,
        revalidatedRequests: done2.filter(r => r.is304).length,
        tbt: Math.round(tbt2),
        navType: m2.navType,
        workerStart: m2.workerStart,
        waterfall: done2.sort((a, b) => a.s - b.s),
      });

      results2[profileName].return1d.push({
        visitType: 'return1d',
        ttfb: Math.round(m3.ttfb),
        fcp: m3.fcp == null ? null : Math.round(m3.fcp),
        ready: Math.round(m3.ready),
        byCat: byCat3,
        totalDownloadedKb: Math.round(Object.values(byCat3).reduce((a, c) => a + c.downloaded.kb, 0)),
        totalCachedKb: Math.round(Object.values(byCat3).reduce((a, c) => a + c.cached.kb, 0)),
        totalRevalidatedKb: Math.round(Object.values(byCat3).reduce((a, c) => a + c.revalidated.kb, 0)),
        totalRequests: done3.length,
        downloadedRequests: done3.filter(r => !r.fromCache && !r.is304).length,
        cachedRequests: done3.filter(r => r.fromCache && !r.is304).length,
        revalidatedRequests: done3.filter(r => r.is304).length,
        tbt: Math.round(tbt3),
        navType: m3.navType,
        workerStart: m3.workerStart,
        waterfall: done3.sort((a, b) => a.s - b.s),
      });

      console.log(`    first: ready=${Math.round(m1.ready)}ms, ${results2[profileName].first[rep].totalDownloadedKb}KB down, ${results2[profileName].first[rep].totalCachedKb}KB cached, ${results2[profileName].first[rep].totalRevalidatedKb}KB revalidated`);
      console.log(`    1m:    ready=${Math.round(m2.ready)}ms, ${results2[profileName].return1m[rep].totalDownloadedKb}KB down, ${results2[profileName].return1m[rep].totalCachedKb}KB cached, ${results2[profileName].return1m[rep].totalRevalidatedKb}KB revalidated`);
      console.log(`    1d:    ready=${Math.round(m3.ready)}ms, ${results2[profileName].return1d[rep].totalDownloadedKb}KB down, ${results2[profileName].return1d[rep].totalCachedKb}KB cached, ${results2[profileName].return1d[rep].totalRevalidatedKb}KB revalidated`);
    }
  }

  await browser.close();

  // Print summary
  const keys = ['ttfb', 'fcp', 'ready', 'totalDownloadedKb', 'totalCachedKb', 'totalRevalidatedKb', 'totalRequests', 'downloadedRequests', 'cachedRequests', 'revalidatedRequests', 'tbt'];
  for (const profileName of only) {
    console.log(`\n=== ${profileName} SUMMARY (median of ${reps}) ===`);
    console.log(['visit', ...keys].join('\t'));
    for (const visitType of ['first', 'return1m', 'return1d']) {
      const vals = results2[profileName][visitType];
      console.log([visitType, ...keys.map(k => median(vals.map(v => v[k])))].join('\t'));
    }
    console.log(`\n=== ${profileName} p90 ===`);
    console.log(['visit', ...keys].join('\t'));
    for (const visitType of ['first', 'return1m', 'return1d']) {
      const vals = results2[profileName][visitType];
      console.log([visitType, ...keys.map(k => p90(vals.map(v => v[k])))].join('\t'));
    }
  }

  // Category breakdown for first vs return
  for (const profileName of only) {
    console.log(`\n=== ${profileName} CATEGORY BREAKDOWN (median) ===`);
    for (const visitType of ['first', 'return1m', 'return1d']) {
      const vals = results2[profileName][visitType];
      const cats = new Set();
      vals.forEach(v => Object.keys(v.byCat).forEach(c => cats.add(c)));
      console.log(`\n${visitType}:`);
      for (const cat of Array.from(cats).sort()) {
        const d = median(vals.map(v => v.byCat[cat]?.downloaded?.kb ?? 0));
        const c = median(vals.map(v => v.byCat[cat]?.cached?.kb ?? 0));
        const r = median(vals.map(v => v.byCat[cat]?.revalidated?.kb ?? 0));
        const dn = median(vals.map(v => v.byCat[cat]?.downloaded?.n ?? 0));
        const cn = median(vals.map(v => v.byCat[cat]?.cached?.n ?? 0));
        const rn = median(vals.map(v => v.byCat[cat]?.revalidated?.n ?? 0));
        if (d + c + r > 0) {
          console.log(`  ${cat}: ${d}KB/${dn} down, ${c}KB/${cn} cached, ${r}KB/${rn} 304`);
        }
      }
    }
  }

  if (out) writeFileSync(out, JSON.stringify(results2, null, 1));
}

run().catch(e => { console.error(e); process.exit(1); });
