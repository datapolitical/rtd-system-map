// Issue #885: did the removed poster deep pass actually reach the deepest drawing?
//
//   node qa/885-handoff/deep.mjs
//
// Loads the opening view at the poster's phone size (480x960, dpr 2), records GL links,
// jumps to maxZoom as the old pass did, and reports the active drawing after a poster-style
// "drawn" wait (any transit features) versus a strict wait (the deepest drawing is active).
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const BASE = (process.env.URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '');

const RECORD = () => {
  window.__gl = { links: [] };
  const proto = window.WebGL2RenderingContext?.prototype;
  if (!proto) return;
  const { linkProgram } = proto;
  proto.linkProgram = function (p) { const r = linkProgram.call(this, p); window.__gl.links.push({ at: Math.round(performance.now()), zoom: window.sheetsMap?.getZoom() ?? null }); return r; };
};

const browser = await chromium.launch({ args: chromiumArgs() });
const page = await browser.newPage({ viewport: { width: 480, height: 960 }, deviceScaleFactor: 2, colorScheme: 'light' });
await page.addInitScript(RECORD);
try {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded(), null, { timeout: 180_000 });
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    if (!m || m.isMoving()) return false;
    const shown = m.getStyle().layers.filter((l) => l.source && m.getLayer(l.id) && !m.getLayer(l.id).isHidden(m.getZoom()));
    const sources = [...new Set(shown.map((l) => l.source))];
    if (!sources.every((id) => { const tm = m.style.tileManagers[id]; return !tm || tm.areTilesLoaded(); })) return false;
    const layers = m.getStyle().layers.filter((l) => l.source && l.source.startsWith('sheet-') && m.getLayer(l.id)).map((l) => l.id);
    try { return m.queryRenderedFeatures({ layers }).length > 0; } catch { return false; }
  }, null, { timeout: 120_000, polling: 'raf' });
  await page.waitForTimeout(1500);
  const opening = await page.evaluate(() => ({ zoom: window.sheetsMap.getZoom(), active: window.__handoffDebug?.().active ?? null, links: window.__gl.links.length }));
  await page.evaluate(() => { const m = window.sheetsMap; m.jumpTo({ center: m.getCenter(), zoom: m.getMaxZoom() }); });
  // The old pass's wait: any transit features drawn. Then the strict one: the deepest drawing.
  let loose = null, strict = null;
  try {
    await page.waitForFunction(() => {
      const m = window.sheetsMap; if (!m || m.isMoving()) return false;
      const layers = m.getStyle().layers.filter((l) => l.source && l.source.startsWith('sheet-') && m.getLayer(l.id)).map((l) => l.id);
      try { return m.queryRenderedFeatures({ layers }).length > 0; } catch { return false; }
    }, null, { timeout: 90_000, polling: 'raf' });
    loose = await page.evaluate(() => ({ active: window.__handoffDebug?.().active ?? null, zoom: window.sheetsMap.getZoom(), links: window.__gl.links.length }));
    await page.waitForFunction(() => {
      const m = window.sheetsMap; const id = window.__handoffDebug?.().active;
      if (!m || m.isMoving() || id !== Math.max(...window.sheetsZooms.ids)) return false;
      const layers = m.getStyle().layers.filter((l) => l.source && l.source.startsWith('sheet-') && m.getLayer(l.id)).map((l) => l.id);
      try { return m.queryRenderedFeatures({ layers }).length > 0; } catch { return false; }
    }, null, { timeout: 90_000, polling: 'raf' });
    strict = await page.evaluate(() => ({ active: window.__handoffDebug?.().active ?? null, zoom: window.sheetsMap.getZoom(), links: window.__gl.links.length }));
  } catch (e) {
    strict = { error: String(e).split('\n')[0], active: await page.evaluate(() => window.__handoffDebug?.().active ?? null), zoom: await page.evaluate(() => window.sheetsMap.getZoom()), links: await page.evaluate(() => window.__gl.links.length) };
  }
  console.log(JSON.stringify({ opening, loose, strict, deepest: await page.evaluate(() => Math.max(...window.sheetsZooms.ids)) }, null, 1));
  await page.screenshot({ path: 'qa/885-handoff/deep-480x960.png' });
} finally {
  await browser.close();
}
