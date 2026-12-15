// Live audit a9cc (2026-12-15) against https://map.chrisfnicholson.com
// (deploy-manifest commit a9ccb7d...). Five frames at 390x844:
// opening light+dark, Union hall z15 light, South Platte River z15 light,
// Parker planned place z10 light.
// Follows qa/live-baseline-1215/capture.mjs: live URL, wait for sheetsReady /
// poster gone / tiles loaded, Chromium via chromiumArgs() with
// browserName:'chromium', stubAnalytics, and the transit>0 gate from
// qa/journeys/harness.mjs / qa/journeys/prototype.mjs (assertTransitDrawn:
// a blank map never counts as a pass). Coordinates: Union hall anchor from
// qa/762-hall-captures/capture.mjs (39.7536,-105.00067), South Platte point
// from qa/live-baseline-1215 (longest segment nearest centre, verified by
// the water-name query below), Parker from qa/331-planned-places/capture.mjs
// (39.518443,-104.761269, planned bottom-left from z8.75).
// No local server is started: the base is the live site, so PORT/LIVE_PORT
// are unused and nothing needs stopping. No dependencies are (re)installed.
// Run: node qa/live-audit-a9cc/capture.mjs
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubAnalytics } from '../lib/analytics.mjs';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { assertTransitDrawn } from '../journeys/prototype.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.LIVE_BASE || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };

const FRAMES = [
  { id: 'opening-light', theme: 'light', hash: '', label: 'opening light (default view)' },
  { id: 'opening-dark', theme: 'dark', hash: '', label: 'opening dark (default view)' },
  { id: 'union-hall-z15-light', theme: 'light', hash: '15/39.7536/-105.00067', label: 'Union hall z15 light', check: 'union' },
  { id: 'south-platte-river-z15-light', theme: 'light', hash: '15/39.76253/-104.99691', label: 'South Platte River z15 light', check: 'river' },
  { id: 'parker-planned-z10-light', theme: 'light', hash: '10/39.518443/-104.761269', label: 'Parker planned place z10 light', check: 'parker' },
];

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel MacOS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36' } });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return r.text();
}

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000 });

async function transitCount(page) {
  return page.evaluate(() => {
    const map = window.sheetsMap;
    if (!map) return 0;
    const ids = map.getStyle().layers.map((l) => l.id)
      .filter((id) => /^(route-|rail-|bus-|transit-|sheet-|line-|stop-)/.test(id) && map.getLayer(id));
    return ids.length ? map.queryRenderedFeatures({ layers: ids }).length : 0;
  }).catch(() => 0);
}

async function waitTransit(page) {
  let n = await transitCount(page);
  for (let waited = 0; n === 0 && waited < 30_000; waited += 1_000) {
    await page.waitForTimeout(1_000);
    n = await transitCount(page);
  }
  return n; // assertTransitDrawn applied by caller so a failure still screenshots + records
}

async function main() {
  await mkdir(here, { recursive: true });
  let manifest = null; let manifestError = null;
  try { manifest = JSON.parse(await fetchText(`${BASE}/deploy-manifest.json`)); }
  catch (e) { manifestError = String(e?.message ?? e); }
  console.log(`manifest: ${JSON.stringify(manifest)}${manifestError ? ' error=' + manifestError : ''}`);

  const browser = await chromium.launch({ args: chromiumArgs() });
  const results = { base: BASE, capturedAt: new Date().toISOString(), manifest, manifestError, captures: [] };
  let anyGateFail = false;
  try {
    for (const frame of FRAMES) {
      const ctx = await browser.newContext({
        viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        browserName: 'chromium', colorScheme: frame.theme, serviceWorkers: 'allow',
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
      await stubAnalytics(page);
      const t0 = Date.now();
      const url = `${BASE}/?theme=${frame.theme}${frame.hash ? '#' + frame.hash : ''}`;
      const file = `${frame.id}.png`;
      let transit = 0; let gatePass = false; let gateError = null;
      let camera = null; let labels = null; let diagnostics = null;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120_000 });
        await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
        await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000, polling: 100 }).catch(() => {});
        await settled(page);
        transit = await waitTransit(page);
        try { assertTransitDrawn(transit); gatePass = true; }
        catch (e) { gateError = String(e?.message ?? e); anyGateFail = true; }
        await page.waitForTimeout(1200);
        camera = await page.evaluate(() => {
          const m = window.sheetsMap; const c = m.getCenter();
          return { zoom: m.getZoom(), center: [c.lng, c.lat], hash: location.hash, theme: document.documentElement.dataset.theme, posterPresent: Boolean(document.querySelector('#poster')) };
        }).catch((e) => ({ error: String(e?.message ?? e) }));
        labels = await page.evaluate((check) => {
          const m = window.sheetsMap;
          const layerIds = m.getStyle().layers.map((l) => l.id);
          const nameLayers = layerIds.filter((id) => /place|station|stop|water|name|label|hall/i.test(id));
          const found = [];
          for (const id of nameLayers) {
            try {
              for (const f of m.queryRenderedFeatures({ layers: [id] })) {
                const p = f.properties ?? {};
                const t = p.name ?? p.text ?? p.label;
                if (t) found.push({ layer: id, text: String(t), side: p.side ?? null, kind: p.kind ?? p.class ?? null, geometryType: f.geometry?.type ?? null, coords: f.geometry?.coordinates ?? null });
              }
            } catch {}
          }
          const uniq = new Map();
          for (const f of found) { const k = `${f.layer}|${f.text}`; if (!uniq.has(k)) uniq.set(k, f); }
          const all = [...uniq.values()];
          const out = { renderedNameFeatureCount: found.length, unique: all.slice(0, 120) };
          if (check === 'union') out.union = all.filter((f) => /union/i.test(f.text));
          if (check === 'river') {
            out.river = all.filter((f) => /south platte/i.test(f.text));
            out.waterDrawn = {};
            for (const l of m.getStyle().layers.filter((x) => x.type === 'symbol' && /^water-(name|lake)/.test(x.id))) {
              const fs = m.queryRenderedFeatures({ layers: [l.id] }).filter((f) => f.properties.name === 'South Platte River');
              if (fs.length) out.waterDrawn[l.id] = fs.length;
            }
          }
          if (check === 'parker') {
            out.parker = all.filter((f) => /parker/i.test(f.text));
            // Per-layer rendered Parker + any planned-layer features at all in view:
            // distinguishes a planned (place-*-planned, side-bearing) placement
            // from the centre-anchored fallback (place-1).
            out.parkerByLayer = {};
            out.plannedRenderedTotal = 0;
            for (const id of layerIds.filter((x) => x.startsWith('place-'))) {
              try {
                const fs = m.queryRenderedFeatures({ layers: [id] });
                if (id.includes('-planned')) out.plannedRenderedTotal += fs.length;
                const hits = fs.filter((f) => /parker/i.test(f.properties?.name ?? ''));
                if (hits.length) out.parkerByLayer[id] = hits.map((f) => ({ props: f.properties, coords: f.geometry?.coordinates ?? null }));
              } catch {}
            }
            out.plannedLayers = layerIds.filter((id) => id.includes('-planned'));
            // Layout of the planned place layers actually present (text-anchor carries the side).
            out.plannedLayout = {};
            for (const id of out.plannedLayers.slice(0, 12)) {
              try { out.plannedLayout[id] = { anchor: m.getLayoutProperty(id, 'text-anchor'), radialOffset: (() => { try { return m.getLayoutProperty(id, 'text-radial-offset'); } catch { return null; } })() }; } catch {}
            }
          }
          return out;
        }, frame.check ?? null).catch((e) => ({ error: String(e?.message ?? e) }));
        diagnostics = await page.evaluate(() => {
          const m = window.sheetsMap;
          return m ? { styleLoaded: m.isStyleLoaded(), tilesLoaded: m.areTilesLoaded(), moving: m.isMoving(), canvasCount: document.querySelectorAll('#map canvas').length } : null;
        }).catch(() => null);
        await page.screenshot({ path: path.join(here, file) });
      } catch (e) {
        // Screenshot whatever state for evidence, then record (never count a gate fail as pass).
        try { await page.screenshot({ path: path.join(here, file) }); } catch {}
        gateError = (gateError ? gateError + '; ' : '') + String(e?.message ?? e).slice(0, 1000);
        anyGateFail = true;
      }
      const rec = { capture: file, frame: frame.id, label: frame.label, theme: frame.theme, requestedHash: frame.hash || '(opening/default)', url: page.url() || url, transitRendered: transit, transitGatePass: gatePass, transitGateError: gateError, camera, labels, diagnostics, ms: Date.now() - t0, errors };
      results.captures.push(rec);
      console.log(`${file}: transit=${transit} gate=${gatePass ? 'PASS' : 'FAIL'} zoom=${camera?.zoom} centre=${camera?.center} ${Date.now() - t0}ms errors=${errors.length}`);
      if (labels && !labels.error) {
        if (labels.union) console.log(`  union labels: ${JSON.stringify(labels.union)}`);
        if (labels.river) console.log(`  river labels: ${JSON.stringify(labels.river)} waterDrawn=${JSON.stringify(labels.waterDrawn)}`);
        if (labels.parker) console.log(`  parker labels: ${JSON.stringify(labels.parker)} plannedLayers=${JSON.stringify(labels.plannedLayers)} plannedLayout=${JSON.stringify(labels.plannedLayout)}`);
      }
      if (gateError) console.log(`  gate/error: ${gateError.split('\n')[0]}`);
      await ctx.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
  await writeFile(path.join(here, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  console.log(`wrote ${path.join(here, 'results.json')}`);
  if (anyGateFail) { console.log('TRANSIT GATE FAILED on at least one frame (see results.json)'); process.exitCode = 1; }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
