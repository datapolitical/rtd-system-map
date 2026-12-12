// Real-Live captures for markers-ship: Union z16, downtown z13, region z11, light+dark.
// NO synthetic/injected vehicles: does not use qa.drawSnapshot. Waits for the real
// Live relay (dev:live on LIVE_PORT via the Pages dev registry) to feed live-vehicles.
// Modelled on mac-checks/markers-capsule/cap.mjs (iPhone 14 in Chromium, never WebKit, 3x).
// Usage: BASE=http://127.0.0.1:8788 node qa/.scratch/markers-ship/capture-real.mjs
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = 'qa/.scratch/markers-ship';
const BASE = process.env.BASE || 'http://127.0.0.1:8788';
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
const views = {
  'union-z16': [16, 39.7551, -105.0025],
  'downtown-z13': [13, 39.7510, -104.9900],
  'region-z11': [11, 39.7050, -104.9800],
};
const b = await chromium.launch({ browserName: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = [];

for (const theme of ['light', 'dark']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await page.addInitScript(() => { try { localStorage.setItem('live', 'on'); } catch {} });

  for (const [k, [z, la, lo]] of Object.entries(views)) {
    const errBefore = errors.length, cerrBefore = consoleErrors.length;
    await page.goto(`${BASE}/?theme=${theme}#${z}/${la}/${lo}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && window.sheetsMap.isStyleLoaded(), null, { timeout: 90000 });
    await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 8000 })
      .catch(() => page.click('#live-button'));
    // Real relay: wait until the live-vehicles source holds vehicles anywhere, then tiles settle.
    let totalAny = 0;
    try {
      await page.waitForFunction(() => {
        const m = window.sheetsMap;
        if (!m.getSource('live-vehicles')) return false;
        try { return m.querySourceFeatures('live-vehicles').length > 0; } catch { return false; }
      }, null, { timeout: 90000 });
    } catch (e) { console.log(theme, k, 'TIMEOUT waiting real vehicles:', e.message.split('\n')[0]); }
    try { await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 }); } catch {}
    await page.waitForTimeout(2500);

    const info = await page.evaluate(() => {
      const m = window.sheetsMap;
      const bb = m.getBounds();
      let src = [];
      try { src = m.querySourceFeatures('live-vehicles'); } catch {}
      const inView = src.filter((f) => { try { return bb.contains(f.geometry.coordinates); } catch { return false; } });
      const uniq = new Map();
      for (const f of inView) { const id = f.properties?.id ?? JSON.stringify(f.geometry.coordinates); if (!uniq.has(id)) uniq.set(id, f); }
      const byMode = {};
      for (const f of uniq.values()) { const md = f.properties?.mode ?? '?'; byMode[md] = (byMode[md] || 0) + 1; }
      const sample = [...uniq.values()].slice(0, 25).map((f) => ({ id: f.properties?.id, route: f.properties?.route, mode: f.properties?.mode, bearing: f.properties?.bearing, hasPill: !!f.properties?.pill, hasDot: !!f.properties?.dot, hasDotHeading: !!f.properties?.dotHeading, hasTipOff: !!f.properties?.tipOff }));
      // rendered counts per layer prefix (sheet copies share prefixes)
      let rendered = {};
      try {
        const layers = (m.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => id.startsWith('live-'));
        const feats = m.queryRenderedFeatures({ layers });
        const seen = new Set();
        for (const f of feats) {
          const base = (f.layer?.id ?? '?').replace(/-\d+$/, '');
          const key = `${base}|${f.properties?.id ?? ''}`;
          if (seen.has(key)) continue; seen.add(key);
          rendered[base] = (rendered[base] || 0) + 1;
        }
      } catch (e) { rendered = { error: String(e).slice(0, 200) }; }
      const liveBtn = document.querySelector('#live-button');
      return {
        zoom: m.getZoom(), center: m.getCenter().toArray(),
        sourceTotal: src.length, sourceInView: inView.length, uniqueInView: uniq.size, byMode, sample,
        rendered, livePressed: liveBtn?.getAttribute('aria-pressed'),
        liveText: liveBtn?.textContent?.trim()?.replace(/\s+/g, ' '),
        liveStatus: document.querySelector('#live-status')?.textContent?.trim(),
      };
    });
    totalAny = info.sourceTotal;
    const path = `${out}/${k}-${theme}.png`;
    await page.screenshot({ path, scale: 'device' });
    const entry = {
      theme, view: k, path, ...info,
      pageErrorsThisView: errors.slice(errBefore), consoleErrorsThisView: consoleErrors.slice(cerrBefore),
    };
    report.push(entry);
    console.log(theme, k, 'zoom', info.zoom.toFixed(2), 'sourceTotal', info.sourceTotal, 'uniqueInView', info.uniqueInView, JSON.stringify(info.byMode), 'rendered', JSON.stringify(info.rendered), 'live:', info.liveText, '| errors', entry.pageErrorsThisView.length, entry.consoleErrorsThisView.length);
  }
  await ctx.close();
}
await b.close();
writeFileSync(`${out}/capture-report.json`, JSON.stringify(report, null, 1));
console.log('wrote', `${out}/capture-report.json`);
