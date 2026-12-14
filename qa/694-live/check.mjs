// Live check after PR #698 merge (main 1886216c, deploy run 49357343952).
// Loads https://map.chrisfnicholson.com at 390x844 in WebKit and Chromium:
// first visit, then a return visit in a NEW page of the SAME context, so
// the service worker registered on the first visit controls the return.
// Success per visit: sheetsReady, #poster (sketch + Loading…) gone,
// style+tiles loaded, and a screenshot showing the full map with
// coloured transit lines (checked visually + by pixel stats).
// Run: node qa/694-live/check.mjs
import { chromium, webkit } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubAnalytics } from '../lib/analytics.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const URL_LIVE = 'https://map.chrisfnicholson.com/';
const VIEWPORT = { width: 390, height: 844 };

async function visit(context, engine, label, shot) {
  const page = await context.newPage();
  const errors = [];
  const consoleErrors = [];
  const requestFailures = [];
  page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('requestfailed', (r) => requestFailures.push(`${r.method()} ${r.url()} ${r.failure()?.errorText ?? ''}`));
  await stubAnalytics(page);

  const t0 = Date.now();
  const elapsed = () => Date.now() - t0;
  const rec = { engine, visit: label, url: URL_LIVE, viewport: { ...VIEWPORT, deviceScaleFactor: 2 }, startedAt: new Date(t0).toISOString() };

  try {
    await page.goto(URL_LIVE, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    rec.t_domcontentloaded_ms = elapsed();

    await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 90_000, polling: 100 });
    rec.t_sheetsReady_ms = elapsed();

    // #poster holds both the sketch and the "Loading…" line; reveal() adds
    // .gone then removes it (public/js/sheets/main.js reveal()).
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 90_000, polling: 100 });
    rec.t_posterGone_ms = elapsed();

    await page.waitForFunction(() => {
      const m = window.sheetsMap;
      return m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
    }, null, { timeout: 90_000, polling: 100 });
    rec.t_tilesLoaded_ms = elapsed();

    try {
      await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 30_000, polling: 250 });
      rec.t_sheetsIdle_ms = elapsed();
    } catch { rec.t_sheetsIdle_ms = null; }

    await page.waitForTimeout(1200);

    rec.diagnostics = await page.evaluate(async () => {
      const loading = document.querySelector('#loading');
      const poster = document.querySelector('#poster');
      const m = window.sheetsMap;
      let sw = { supported: 'serviceWorker' in navigator, controller: null, registration: null };
      try {
        sw.controller = navigator.serviceWorker?.controller?.scriptURL ?? null;
        const reg = await navigator.serviceWorker?.getRegistration();
        sw.registration = reg ? { scope: reg.scope, active: reg.active?.state ?? null, waiting: reg.waiting?.state ?? null, installing: reg.installing?.state ?? null } : null;
      } catch {}
      const nav = performance.getEntriesByType('navigation')[0];
      return {
        href: location.href,
        sheetsReady: Boolean(window.sheetsReady),
        sheetsAll: Boolean(window.sheetsAll),
        posterPresent: Boolean(poster),
        posterClasses: poster?.className ?? null,
        loadingPresent: Boolean(loading),
        loadingText: loading?.textContent?.trim() ?? null,
        canvasCount: document.querySelectorAll('#map canvas').length,
        map: m ? { zoom: m.getZoom(), center: (() => { const c = m.getCenter(); return { lat: c.lat, lon: c.lng }; })(), styleLoaded: m.isStyleLoaded(), tilesLoaded: m.areTilesLoaded(), moving: m.isMoving() } : null,
        sw,
        navTiming: nav ? { domContentLoaded: Math.round(nav.domContentLoadedEventEnd), loadEvent: Math.round(nav.loadEventEnd), responseEnd: Math.round(nav.responseEnd) } : null,
        theme: document.documentElement.dataset.theme,
      };
    });

    await page.screenshot({ path: shot });
    rec.t_screenshot_ms = elapsed();
    rec.screenshot = path.basename(shot);
    rec.ok = true;
  } catch (e) {
    rec.ok = false;
    rec.error = String(e?.message ?? e).slice(0, 2000);
    rec.t_failed_ms = elapsed();
    try { await page.screenshot({ path: shot }); rec.screenshot = path.basename(shot); } catch {}
    try {
      rec.diagnostics = await page.evaluate(() => ({
        href: location.href, sheetsReady: Boolean(window.sheetsReady),
        posterPresent: Boolean(document.querySelector('#poster')),
        loadingText: document.querySelector('#loading')?.textContent?.trim() ?? null,
        canvasCount: document.querySelectorAll('#map canvas').length,
      }));
    } catch {}
  }
  rec.pageErrors = errors;
  rec.consoleErrors = consoleErrors;
  rec.requestFailures = requestFailures;

  // On the first visit, give the service worker time to register, activate
  // and save the opening copies (it saves after map idle) so the return
  // visit in the same context is a genuine SW return visit.
  let swWaitMs = null;
  if (label === 'first') {
    const s0 = Date.now();
    try {
      await page.waitForFunction(async () => {
        if (!('serviceWorker' in navigator)) return false;
        const reg = await navigator.serviceWorker.ready;
        return Boolean(reg?.active);
      }, null, { timeout: 20_000, polling: 250 });
      swWaitMs = Date.now() - s0;
    } catch { swWaitMs = null; }
    await page.waitForTimeout(2000);
    try {
      rec.swAfterFirst = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker?.getRegistration();
        return {
          controller: navigator.serviceWorker?.controller?.scriptURL ?? null,
          active: reg?.active?.state ?? null,
        };
      });
    } catch {}
  }
  rec.swWaitMs = swWaitMs;
  await page.close().catch(() => {});
  return rec;
}

async function runEngine(engine) {
  const browser = engine === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const version = browser.version();
  const results = [];
  try {
    const context = await browser.newContext({
      viewport: VIEWPORT, deviceScaleFactor: 2, colorScheme: 'light', serviceWorkers: 'allow',
    });
    try {
      for (const label of ['first', 'return']) {
        const shot = path.join(here, `${engine}-${label}.png`);
        const rec = await visit(context, engine, label, shot);
        rec.browserVersion = version;
        results.push(rec);
        console.log(`${engine} ${label}: ok=${rec.ok} sheetsReady=${rec.t_sheetsReady_ms ?? '-'}ms posterGone=${rec.t_posterGone_ms ?? '-'}ms tiles=${rec.t_tilesLoaded_ms ?? '-'}ms idle=${rec.t_sheetsIdle_ms ?? '-'}ms shot=${rec.t_screenshot_ms ?? '-'}ms swController=${rec.diagnostics?.sw?.controller ?? '-'} errors=${rec.pageErrors.length} consoleErr=${rec.consoleErrors.length} reqFail=${rec.requestFailures.length}`);
        if (rec.error) console.log(`  error: ${rec.error.split('\n')[0]}`);
      }
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return results;
}

const manifest = await (await fetch(`${URL_LIVE}deploy-manifest.json`)).json().catch(() => null);
console.log(`live manifest: ${JSON.stringify(manifest)}`);
await mkdir(here, { recursive: true });
const all = [];
for (const engine of ['webkit', 'chromium']) {
  all.push(...(await runEngine(engine)));
}
await writeFile(path.join(here, 'timings.json'), JSON.stringify({ live: URL_LIVE, manifest, checkedAt: new Date().toISOString(), results: all }, null, 2) + '\n');
console.log(`wrote ${path.join(here, 'timings.json')}`);
