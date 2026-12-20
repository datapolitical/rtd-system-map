import { test } from '@playwright/test';
import { openPage, closeSession, captureView } from '../screen/capture.mjs';

const views = [
  { id: 'regional', camera: { zoom: 8.9, lat: 39.8, lon: -104.97 } },
  { id: 'district', camera: { zoom: 8.3738, lat: 39.7775, lon: -105.07284 } },
];
const snapshot = () => {
  const m = window.sheetsMap;
  const c = m.getCenter();
  const pick = ['ground-0', 'sheet-0', 'routes-0', 'ground-1', 'sheet-1', 'routes-1'];
  const managers = {};
  for (const id of pick) {
    const tm = m.style.tileManagers[id];
    if (!tm) continue;
    const tiles = tm.getIds().map((tid) => tm.getTileByID(tid));
    managers[id] = { used: tm.used, loaded: tm.loaded(), updated: tm._updated, srcLoaded: tm._sourceLoaded, n: tiles.length, st: Object.fromEntries([...new Set(tiles.map((t) => t.state))].map((s) => [s, tiles.filter((t) => t.state === s).length])) };
  }
  const used = Object.entries(m.style.tileManagers).filter(([, tm]) => tm.used).map(([id]) => id);
  const names = {};
  for (const layer of m.getStyle().layers) {
    if (!/^name-\d/.test(layer.id)) continue;
    const d = layer.id.split('-')[1];
    try { names[d] = (names[d] || 0) + m.queryRenderedFeatures({ layers: [layer.id] }).length; } catch { /* not rendered yet */ }
  }
  return { zoom: m.getZoom(), center: [c.lng, c.lat], moving: m.isMoving(), styleLoaded: m.isStyleLoaded(), tilesLoaded: m.areTilesLoaded(), loaded: m.loaded(), drawDirty: m._styleDirty, srcDirty: m._sourcesDirty, handoff: window.__handoffDebug?.(), activeLayer: window.sheetsZooms.ids.find((id) => m.getLayer(`name-${id}`)?.minzoom < 24), used, managers, names };
};
for (const view of views) {
  test(`diag ${view.id}`, async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(240000);
    const t0 = Date.now();
    const lap = (m, extra) => console.log(`[diag ${view.id}] +${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`, extra === undefined ? '' : JSON.stringify(extra));
    const session = await openPage(browser, { url: baseURL, theme: 'light', viewport: 'phone' });
    lap('openPage done', { home: session.home });
    try {
      const { page } = session;
      await page.evaluate(() => {
        const m = window.sheetsMap;
        window.__ev = [];
        for (const name of ['movestart', 'moveend', 'idle', 'styledata', 'sourcedata', 'error']) m.on(name, (e) => {
          window.__ev.push({ t: Math.round(performance.now()), name, ...(e.error ? { error: String(e.error.message ?? e.error) } : {}), ...(e.sourceId ? { sourceId: e.sourceId } : {}) });
        });
      });
      const t1 = Date.now();
      await page.evaluate(({ zoom, lat, lon }) => { location.hash = `#${zoom}/${lat}/${lon}`; }, view.camera);
      let settled = false;
      for (let i = 0; i < 140; i++) {
        await page.waitForTimeout(500);
        const st = await page.evaluate(snapshot);
        const done = Math.abs(st.zoom - view.camera.zoom) < 0.01 && st.styleLoaded && st.tilesLoaded && st.loaded && !st.moving;
        if (i % 2 === 0 || done || i === 139) console.log(`[diag ${view.id}] poll ${i} +${((Date.now() - t1) / 1000).toFixed(1)}s`, JSON.stringify(st));
        if (done) { settled = true; lap('settled', st); break; }
      }
      if (!settled) lap('never settled');
      try {
        const cap = await captureView(session, { ...view, viewport: 'phone', theme: 'light', set: 'regression' }, testInfo.outputPath('screen'));
        lap('captureView done', { seconds: cap.seconds, timedOut: cap.camera.actual.timedOut, actual: cap.camera.actual, drawingOnScreen: cap.drawingOnScreen });
      } catch (e) {
        lap('captureView threw', { message: String(e).slice(0, 600) });
      }
      lap('events after capture', await page.evaluate(() => window.__ev.slice(-15)));
    } finally {
      const t3 = Date.now();
      const result = await Promise.race([
        closeSession(session).then(() => 'closed', (e) => `error: ${e.message}`),
        new Promise((ok) => setTimeout(() => ok('timeout-after-30s'), 30000)),
      ]);
      lap('closeSession result', { result, closeSeconds: (Date.now() - t3) / 1000 });
    }
  });
}
