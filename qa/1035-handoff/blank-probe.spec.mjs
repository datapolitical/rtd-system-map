// #1035 blank-frame probe: the same isolation and sweep as
// qa/checks/steps.spec.mjs "a continuous zoom sweep keeps a transit drawing
// visible through the handoffs", but it logs the handoff's own state and the
// active/target drawings' loaded tiles on every frame, so a blank frame can be
// explained instead of guessed at. It does not change the page.
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';
import { test, expect } from './sheets-fixture.mjs';

async function hub(page) {
  const { hub: h } = await (await page.request.get('/data/sheets.json')).json();
  return h;
}

test('1035 blank: transit ink and handoff state per sweep frame', async ({ sheetPage }) => {
  test.setTimeout(400_000);
  const { page, theme } = sheetPage;
  const [lon, lat] = await hub(page);
  await sheetPage.goto(`#${DRAWINGS[0].zoom}/${lat}/${lon}`);
  await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 120_000 }).catch(() => {});
  // A mid-range phone is slower than the CI runner. Throttle the CPU to mimic it
  // (the sweep check's blank frames only appear under load).
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // Exactly steps.spec's isolation: only transit lines stay visible.
  await page.evaluate(() => {
    const map = window.sheetsMap;
    for (const { id, type, source } of map.getStyle().layers) {
      const transit = type === 'line' && /^(rail|bus)-/.test(id) && source && !/^ground/.test(String(source));
      if (type !== 'background' && !transit) map.setLayoutProperty(id, 'visibility', 'none');
    }
    map.triggerRepaint();
  });
  await sheetPage.settled();

  const frames = await page.evaluate(async () => {
    const map = window.sheetsMap;
    const canvas = map.getCanvas();
    const copy = document.createElement('canvas');
    copy.width = 96;
    copy.height = Math.max(1, Math.round(96 * canvas.clientHeight / canvas.clientWidth));
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    const hex = map.getPaintProperty('ground', 'background-color');
    const bg = /^#[0-9a-f]{6}$/i.test(String(hex)) ? hex : null;
    const [r, g, b] = bg ? [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16)) : [null, null, null];
    const ink = () => {
      ctx.drawImage(canvas, 0, 0, copy.width, copy.height);
      const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
      if (!bg) {
        const counts = new Map();
        for (let i = 0; i < data.length; i += 4) {
          const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return data.length / 4 - Math.max(...counts.values());
      }
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) > 6) n++;
      }
      return n;
    };
    const line = (m) => {
      if (!m) return 'none';
      let loaded = 0, total = 0;
      for (const tid of m.getIds()) {
        const t = m.getTileByID(tid);
        if (!t || t.holdingForSymbolFade?.()) continue;
        total++; if (t.hasData?.()) loaded++;
      }
      return `${m.used ? 'U' : '-'}${loaded}/${total}`;
    };
    const frames = [];
    const measure = () => {
      if (!map.isZooming()) return;
      const d = window.__handoffDebug?.() ?? {};
      const managers = map.style.tileManagers;
      const at = (id) => id == null ? 'none' : `g${line(managers[`ground-${id}`])} s${line(managers[`sheet-${id}`])} r${line(managers[`routes-${id}`])}`;
      frames.push({
        zoom: +map.getZoom().toFixed(3), moving: map.isMoving(),
        active: d.active ?? null, target: d.target ?? null, best: d.best ?? null,
        needed: d.needed ?? null, atEdge: d.atEdge ?? null, rest: d.rest ?? null, settling: d.settling ?? null,
        activeTiles: at(d.active), targetTiles: at(d.target),
        ink: ink(),
      });
    };
    map.on('render', measure);
    const ended = new Promise((resolve) => map.once('moveend', resolve));
    map.easeTo({ zoom: 16.5, duration: 7000, easing: (t) => t });
    await ended;
    map.off('render', measure);
    return frames;
  });

  console.log(`1035 [${theme}] BLANK_PROBE frames=${frames.length}`);
  for (const f of frames) console.log(`1035 [${theme}] BLANK_FRAME ${JSON.stringify(f)}`);
  const blank = frames.filter((f) => !f.ink);
  console.log(`1035 [${theme}] BLANK_SUMMARY frames=${frames.length} blank=${blank.length} at=${blank.map((f) => `${f.zoom}(active ${f.active}, target ${f.target}, best ${f.best})`).join(' ')}`);
  expect(frames.length).toBeGreaterThan(DRAWINGS.length);
});
