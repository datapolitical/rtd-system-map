// Supplementary diagnostic (not the primary #416 protocol): exact prodcheck.mjs capture
// mechanics locally — plain chromium.launch() (no GL args), NO ?theme= (colorScheme +
// emulateMedia only), exact hash URL /#15/39.7536/-105.0000?mode=live, wait sheetsReady+2s,
// then wait up to 20s for rendered vehicles. Purpose: test whether the primary probe's
// ?theme= / swiftshader / 15s-pad choices masked a race that prodcheck saw in production.
// Outputs under supplementary-exact/ in this directory.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'supplementary-exact');
mkdirSync(OUT, { recursive: true });
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8792}`).replace(/\/$/, '');
const HASH = '/#15/39.7536/-105.0000?mode=live';
const loads = [];
for (const theme of ['light', 'dark']) for (let i = 1; i <= 5; i++) loads.push({ theme, n: i, file: `live-exact-${theme}-${String(i).padStart(2, '0')}.png` });
const consoleLines = [];
const clog = (label, text) => { const line = `${new Date().toISOString()} [${label}] ${text}`; consoleLines.push(line); console.log(line); };
const flush = () => writeFileSync(path.join(OUT, 'console.txt'), consoleLines.join('\n') + '\n');

async function waitRenderedVehicles(page, timeoutMs = 20000) {
  const t0 = Date.now();
  let appeared = false;
  try {
    await page.waitForFunction(() => {
      try {
        const m = window.sheetsMap;
        const layers = (m?.getStyle()?.layers ?? []).filter((l) => l.source === 'live-vehicles' && !l.id.includes('numbers')).map((l) => l.id);
        if (!layers.length) return false;
        const rr = m.queryRenderedFeatures(undefined, { layers });
        return new Set(rr.map((f) => f.properties?.id)).size > 0;
      } catch { return false; }
    }, null, { timeout: timeoutMs, polling: 500 });
    appeared = true;
  } catch { appeared = false; }
  return { appeared, waitedMs: Date.now() - t0 };
}

async function collectState(page) {
  return page.evaluate(() => {
    const m = window.sheetsMap;
    const base = {
      url: location.href, datasetTheme: document.documentElement.dataset.theme ?? null,
      liveStatus: document.querySelector('#live-status')?.textContent?.trim() ?? '',
      pressedLive: document.querySelector('#live-button')?.getAttribute('aria-pressed') ?? null,
      sourcePresent: null, serializeCount: null, renderedUnique: null, internal: null,
    };
    try { base.internal = window.sheetsLive?.go?.vehicles?.().length ?? null; } catch (e) { base.internal = `err:${e.message}`; }
    if (!m) return { ...base, sourcePresent: false };
    try { base.sourcePresent = Boolean(m.getSource('live-vehicles')); } catch (e) { base.sourcePresent = `err:${e.message}`; }
    try { base.serializeCount = m.getSource('live-vehicles')?.serialize()?.data?.features?.length ?? null; } catch {}
    try {
      const layers = (m.getStyle?.()?.layers ?? []).filter((l) => l.source === 'live-vehicles' && !l.id.includes('numbers')).map((l) => l.id);
      base.renderedUnique = layers.length ? new Set(m.queryRenderedFeatures(undefined, { layers }).map((f) => f.properties?.id)).size : 0;
    } catch (e) { base.renderedUnique = `err:${e.message}`; }
    return base;
  }).catch((e) => ({ evaluateError: String(e).slice(0, 300) }));
}

const browser = await chromium.launch();
try {
  for (const spec of loads) {
    const label = `exact-live-${spec.theme}-${spec.n}`;
    const url = BASE + HASH;
    spec.url = url; spec.startedAt = new Date().toISOString();
    const t0 = Date.now();
    const pageerrors = [];
    let ctx;
    try {
      ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: spec.theme });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => { const r = { atMs: Date.now() - t0, message: e.message, stack: e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e) }; pageerrors.push(r); clog(label, `pageerror: ${r.message} :: ${r.stack}`); });
      page.on('console', (mm) => { if (mm.type() === 'error' || mm.type() === 'warning') clog(label, `console.${mm.type()}: ${mm.text()}`); });
      page.on('response', (r) => { if (r.status() >= 400) clog(label, `response ${r.status()} ${r.url()}`); });
      page.on('requestfailed', (r) => clog(label, `requestfailed ${r.url()} ${r.failure()?.errorText ?? ''}`));
      await page.emulateMedia({ colorScheme: spec.theme });
      clog(label, `goto ${url}`);
      await page.goto(url, { waitUntil: 'commit', timeout: 90000 });
      await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 100 });
      await page.waitForTimeout(2000);
      spec.vehicleWait = await waitRenderedVehicles(page, 20000);
      await page.waitForTimeout(500);
      spec.pageerrorCount = pageerrors.length; spec.pageerrors = pageerrors; spec.firstPageerror = pageerrors[0] ?? null;
      spec.state = await collectState(page);
      spec.pageerrorCount = pageerrors.length; spec.firstPageerror = pageerrors[0] ?? null;
      await page.screenshot({ path: path.join(OUT, spec.file) });
      spec.screenshot = spec.file;
      clog(label, `shot ${spec.file} pageerrors=${spec.pageerrorCount} source=${spec.state?.sourcePresent} rendered=${spec.state?.renderedUnique} status=${JSON.stringify(spec.state?.liveStatus)}`);
    } catch (e) {
      spec.error = String(e.stack || e).split('\n').slice(0, 4).join(' | ');
      spec.pageerrorCount = pageerrors.length; spec.pageerrors = pageerrors; spec.firstPageerror = pageerrors[0] ?? null;
      clog(label, `FAILED ${spec.error}`);
      try { const pg = ctx?.pages()[0]; if (pg) { spec.state = await collectState(pg).catch(() => null); await pg.screenshot({ path: path.join(OUT, spec.file) }).catch(() => {}); spec.screenshot = spec.file; } } catch {}
    } finally {
      spec.finishedAt = new Date().toISOString(); spec.wallMs = Date.now() - t0;
      if (ctx) await ctx.close().catch(() => {});
      flush();
      writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ target: BASE, hash: HASH, note: 'Exact prodcheck mechanics locally: plain launch, no ?theme=, sheetsReady+2s, up to 20s vehicle wait.', loads }, null, 1) + '\n');
    }
  }
} finally {
  await browser.close().catch(() => {});
  flush();
}
console.log(`DONE exact pageerrorLoads=${loads.filter((l) => (l.pageerrorCount ?? 0) > 0).length}`);
for (const l of loads) console.log(`RESULT exact ${l.theme}-${l.n} pageerrors=${l.pageerrorCount} source=${l.state?.sourcePresent} rendered=${l.state?.renderedUnique} status=${JSON.stringify(l.state?.liveStatus ?? null)} file=${l.file}`);
