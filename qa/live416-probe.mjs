// Issue #416 BEFORE-fix reproduction probe — local build 50e83a6d, real RTD data + real Live relay.
// No synthetic positions are injected; no localStorage 'live' override; service workers allowed.
// Run with both servers up on this job's ports:
//   PORT=8792 LIVE_PORT=8793 npm run dev         (terminal 1)
//   PORT=8792 LIVE_PORT=8793 npm run dev:live    (terminal 2)
//   PORT=8792 LIVE_PORT=8793 node qa/.scratch/live416-before/probe.mjs
// Chromium, fresh browser context per load (isolated cache/storage/service-worker per load,
// so nothing carries between loads), viewport 390x844 CSS px. Theme reuses prodcheck.mjs
// exactly: context colorScheme + page.emulateMedia({colorScheme}), NO ?theme= (prodcheck
// did not use it; an earlier swiftshader+?theme= variant is kept in
// supplementary-swiftshader-theme/ and did not reproduce #416 — see REPORT.md).
// Live loads: /#15/39.7536/-105.0000?mode=live  ; controls: / (Network, no mode).
// Plain chromium.launch() as in prodcheck. Waits for sheetsReady (up to 90s) + 2s, then
// pads to ~15s from navigation start per load, then records pageerrors, live-vehicles
// source presence, live status text, a screenshot, and vehicle counts.
// Outputs in this directory: PNGs, console.txt, summary.json/md.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(OUT, { recursive: true });
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8792}`).replace(/\/$/, '');
const WAIT_MS = 15000;
const LIVE_HASH = '#15/39.7536/-105.0000?mode=live';

const loads = [];
for (const theme of ['light', 'dark']) {
  for (let i = 1; i <= 5; i++) loads.push({ kind: 'live', theme, n: i, file: `live-${theme}-${String(i).padStart(2, '0')}.png` });
}
loads.push({ kind: 'control-network', theme: 'light', n: 1, file: 'control-network-light-01.png' });
loads.push({ kind: 'control-network', theme: 'dark', n: 1, file: 'control-network-dark-01.png' });

const consoleLines = [];
function clog(label, text) {
  const line = `${new Date().toISOString()} [${label}] ${text}`;
  consoleLines.push(line);
  console.log(line);
}
function flushConsole() {
  writeFileSync(path.join(OUT, 'console.txt'), consoleLines.length ? consoleLines.join('\n') + '\n' : '(no console lines recorded)\n');
}

async function collectState(page) {
  return page.evaluate(() => {
    const out = {
      url: location.href,
      hash: location.hash,
      datasetTheme: document.documentElement.dataset.theme ?? null,
      datasetThemeManual: document.documentElement.dataset.themeManual ?? null,
      computedColorScheme: null,
      zoom: null,
      center: null,
      pressed: {
        network: document.querySelector('#network-button')?.getAttribute('aria-pressed') ?? null,
        live: document.querySelector('#live-button')?.getAttribute('aria-pressed') ?? null,
        go: document.querySelector('#go-button')?.getAttribute('aria-pressed') ?? null,
      },
      liveButtonText: document.querySelector('#live-button')?.textContent?.trim() ?? null,
      liveStatus: document.querySelector('#live-status')?.textContent?.trim() ?? '',
      liveStatusClass: document.querySelector('#live-status')?.className ?? null,
      sheetsMapPresent: false,
      sheetsLivePresent: false,
      liveVehiclesSourcePresent: null,
      liveVehiclesSourceError: null,
      serializeCount: null,
      sourceFeatureCount: null,
      renderedUnique: null,
      renderedFeatures: null,
      liveVehicleLayerIds: [],
      internalVehicles: null,
      swController: null,
    };
    try { out.computedColorScheme = getComputedStyle(document.documentElement).colorScheme; } catch {}
    try { out.swController = navigator.serviceWorker?.controller ? navigator.serviceWorker.controller.state : null; } catch (e) { out.swController = `err:${e.message}`; }
    const m = window.sheetsMap;
    out.sheetsMapPresent = Boolean(m);
    out.sheetsLivePresent = Boolean(window.sheetsLive);
    try { out.internalVehicles = window.sheetsLive?.go?.vehicles?.().length ?? null; } catch (e) { out.internalVehicles = `err:${e.message}`; }
    if (!m) return out;
    try { out.zoom = m.getZoom?.() ?? null; } catch {}
    try { out.center = m.getCenter ? m.getCenter().toArray() : null; } catch {}
    try {
      const src = m.getSource ? m.getSource('live-vehicles') : null;
      out.liveVehiclesSourcePresent = Boolean(src);
      if (src) {
        try { out.serializeCount = src.serialize?.()?.data?.features?.length ?? null; } catch (e) { out.serializeCount = `err:${e.message}`; }
        try { out.sourceFeatureCount = m.querySourceFeatures('live-vehicles')?.length ?? null; } catch (e) { out.sourceFeatureCount = `err:${e.message}`; }
      }
    } catch (e) {
      out.liveVehiclesSourcePresent = null;
      out.liveVehiclesSourceError = String(e.stack || e.message || e).split('\n').slice(0, 3).join(' | ');
    }
    try {
      const layers = (m.getStyle?.()?.layers ?? []).filter((l) => l.source === 'live-vehicles').map((l) => l.id);
      out.liveVehicleLayerIds = layers;
      const geom = layers.filter((id) => !id.includes('numbers'));
      if (geom.length && typeof m.queryRenderedFeatures === 'function') {
        const rr = m.queryRenderedFeatures(undefined, { layers: geom });
        out.renderedFeatures = rr.length;
        out.renderedUnique = new Set(rr.map((f) => f.properties?.id)).size;
      } else { out.renderedFeatures = 0; out.renderedUnique = 0; }
    } catch (e) { out.renderedUnique = `err:${e.message}`; }
    return out;
  }).catch((e) => ({ evaluateError: String(e.stack || e).split('\n').slice(0, 3).join(' | ') }));
}

function writeSummary(meta) {
  const doc = { target: BASE, waitMs: WAIT_MS, fetchedAt: new Date().toISOString(), baseCommit: '50e83a6d6c10c103583a398cc93aa86af5ef8bbc', ...meta, loads };
  writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(doc, null, 1) + '\n');
  const rows = loads.map((l) => {
    const s = l.state || {};
    const firstErr = l.pageerrors?.[0] ? String(l.pageerrors[0].message || l.pageerrors[0]).replace(/\|/g, '/').slice(0, 90) : '';
    return `| ${l.kind} | ${l.theme} ${l.n} | ${l.file} | ${l.pageerrorCount ?? '?'} | ${s.liveVehiclesSourcePresent === true ? 'Y' : s.liveVehiclesSourcePresent === false ? 'N' : '?'} | ${(s.liveStatus ?? '').replace(/\|/g, '/')} | ${s.renderedUnique ?? '?'} | ${s.serializeCount ?? '?'} | ${firstErr} |`;
  });
  const md = [
    '# Issue #416 before-fix probe — summary',
    '',
    `Target: ${BASE} (local npm run dev + dev:live on PORT=${process.env.PORT || 8792} / LIVE_PORT=${process.env.LIVE_PORT || 8793})`,
    `Base commit: 50e83a6d6c10c103583a398cc93aa86af5ef8bbc · Chromium, fresh context per load, 390x844 CSS px, ~${WAIT_MS / 1000}s wait per load`,
    `Theme: context colorScheme + emulateMedia (prodcheck pattern, no ?theme=) · Live URL: ${LIVE_HASH} · Control: /`,
    'Real RTD data + real Live relay; no synthetic positions injected; service workers allowed, fresh context per load so no cache/storage/SW carries between loads.',
    '',
    '| Kind | Theme/load | Screenshot | Pageerrors | live-vehicles source | Live status text | Rendered unique | Source features (serialize) | First pageerror |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    'Full per-load records (stacks, timings, counts, layer ids, SW controller): summary.json · Console/request log: console.txt',
    '',
  ];
  writeFileSync(path.join(OUT, 'summary.md'), md.join('\n'));
  flushConsole();
}

let browser;
try {
  browser = await chromium.launch();
  for (const spec of loads) {
    const label = `${spec.kind}-${spec.theme}-${spec.n}`;
    const url = spec.kind === 'live' ? `${BASE}/${LIVE_HASH}` : `${BASE}/`;
    spec.url = url;
    spec.startedAt = new Date().toISOString();
    const t0 = Date.now();
    let ctx;
    const pageerrors = [];
    try {
      ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: spec.theme,
      });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => {
        const rec = { atMs: Date.now() - t0, message: e.message, stack: e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e) };
        pageerrors.push(rec);
        clog(label, `pageerror: ${rec.message} :: ${rec.stack}`);
      });
      page.on('console', (mm) => {
        if (mm.type() === 'error' || mm.type() === 'warning') clog(label, `console.${mm.type()}: ${mm.text()}`);
      });
      page.on('response', (r) => { if (r.status() >= 400) clog(label, `response ${r.status()} ${r.request().method()} ${r.url()}`); });
      page.on('requestfailed', (r) => clog(label, `requestfailed ${r.method()} ${r.url()} ${r.failure()?.errorText ?? ''}`));
      await page.emulateMedia({ colorScheme: spec.theme });

      clog(label, `goto ${url}`);
      await page.goto(url, { waitUntil: 'commit', timeout: 90000 });

      let sheetsReady = false;
      const readyT0 = Date.now();
      try {
        await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 100 });
        sheetsReady = true;
      } catch { sheetsReady = false; }
      spec.sheetsReady = sheetsReady;
      spec.sheetsReadyWaitMs = Date.now() - readyT0;
      if (sheetsReady) await page.waitForTimeout(2000);

      const elapsed = Date.now() - t0;
      if (elapsed < WAIT_MS) await page.waitForTimeout(WAIT_MS - elapsed);
      spec.waitMsAfterNavStart = Date.now() - t0;

      spec.pageerrorCount = pageerrors.length;
      spec.pageerrors = pageerrors;
      spec.firstPageerror = pageerrors[0] ?? null;
      spec.state = await collectState(page);
      // pageerrors may have arrived during collectState; refresh counts before screenshot record
      spec.pageerrorCount = pageerrors.length;
      spec.firstPageerror = pageerrors[0] ?? null;

      await page.screenshot({ path: path.join(OUT, spec.file) });
      spec.screenshot = spec.file;
      clog(label, `shot ${spec.file} pageerrors=${spec.pageerrorCount} source=${spec.state?.liveVehiclesSourcePresent} status=${JSON.stringify(spec.state?.liveStatus ?? null)} rendered=${spec.state?.renderedUnique}`);
    } catch (e) {
      spec.error = String(e.stack || e).split('\n').slice(0, 4).join(' | ');
      spec.pageerrorCount = pageerrors.length;
      spec.pageerrors = pageerrors;
      spec.firstPageerror = pageerrors[0] ?? null;
      clog(label, `FAILED ${spec.error}`);
      // best-effort screenshot still
      try {
        const pages = ctx ? ctx.pages() : [];
        if (pages.length) {
          if (!spec.state) spec.state = await collectState(pages[0]).catch(() => null);
          await pages[0].screenshot({ path: path.join(OUT, spec.file) }).catch(() => {});
          spec.screenshot = spec.file;
        }
      } catch {}
    } finally {
      spec.finishedAt = new Date().toISOString();
      spec.wallMs = Date.now() - t0;
      if (ctx) await ctx.close().catch(() => {});
      writeSummary({ inProgress: true });
    }
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  writeSummary({ inProgress: false, finishedAt: new Date().toISOString() });
}
console.log(`DONE loads=${loads.length} pageerrorLoads=${loads.filter((l) => (l.pageerrorCount ?? 0) > 0).length}`);
for (const l of loads) console.log(`RESULT ${l.kind} ${l.theme}-${l.n} pageerrors=${l.pageerrorCount} source=${l.state?.liveVehiclesSourcePresent} status=${JSON.stringify(l.state?.liveStatus ?? null)} rendered=${l.state?.renderedUnique} file=${l.file}`);
