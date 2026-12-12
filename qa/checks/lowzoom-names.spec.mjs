// The real-data, pixel regression for the five 2026-12-12 nightly faults (#466).
import { test, expect } from '@playwright/test';
import { openPage, closeSession, captureView } from '../screen/capture.mjs';
import { measureView } from '../screen/measure.mjs';
import { decodePng, litMask } from '../screen/pixels.mjs';
import { readFile } from 'node:fs/promises';
import { CONFIG } from '../screen/config.mjs';

if (process.platform === 'darwin') {
  test.use({ launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } });
}

const views = [
  { id: 'regional', camera: { zoom: 8.9, lat: 39.8, lon: -104.97 }, names: [
    { text: 'B', id: 89 }, { text: 'W', id: 184 }, { text: 'Union Stn', id: 89 },
  ] },
  { id: 'district', camera: { zoom: 8.3738, lat: 39.7775, lon: -105.07284 }, names: [
    { text: 'R', id: 250 }, { text: 'Union Stn', id: 89 }, { text: 'Denver Airport', id: 221 },
  ] },
];

for (const viewport of ['phone', 'phone-bars']) for (const view of views) {
  test(`lowest-zoom names read over bus streets: ${view.id}, ${viewport}`, async ({ browser, baseURL }, testInfo) => {
    const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
    const session = await openPage(browser, { url: baseURL, theme, viewport });
    try {
      const dir = testInfo.outputPath('screen');
      const capture = await captureView(session, { ...view, viewport, theme, set: 'regression' }, dir);
      expect(capture.drawingOnScreen).toBe(0);
      expect(capture.camera.actual.timedOut).toBe(false);
      // The real rail-only raster proves whether a name's halo would erase a
      // line. Feature queries cannot establish that pixel visibility (#466).
      const rails = await decodePng(await readFile(`${dir}/R.png`));
      const railInk = litMask(rails);
      const record = await measureView(dir);
      await testInfo.attach('label-pixels', { body: JSON.stringify(record.labels, null, 2), contentType: 'application/json' });
      await testInfo.attach('rider', { path: `${dir}/rider.png`, contentType: 'image/png' });
      // Pin the nightly target, not every occurrence of a route letter in the viewport.
      for (const { text, id } of view.names) {
        const labels = record.labels.filter((label) => label.id === id && label.text?.replace(/\s+/g, ' ').trim() === text);
        expect(labels.length, `${text} must remain on the map`).toBeGreaterThan(0);
        for (const label of labels) {
          expect(label.stable, `${text}: stable glyph mask`).toBe(true);
          expect(label.px, `${text}: measurable glyphs`).toBeGreaterThanOrEqual(12);
          expect(label.coveredPx, `${text}: no line through its glyphs`).toBeLessThanOrEqual(0.05);
          expect(label.hidden, `${text}: readable with controls visible`).toBeLessThan(0.1);
          if (label.hub) {
            expect(label.mark, `${text}: remains associated with its station mark`).toBeTruthy();
            expect(label.mark.d, `${text}: remains beside its hub`).toBeLessThanOrEqual(CONFIG.far.maxPx * CONFIG.far.hubFactor);
          }
          if (label.cls === 'name') {
            const [x, y, w, h] = label.box, dpr = capture.size.dpr;
            const left = Math.max(0, Math.floor((x - 2) * dpr));
            const top = Math.max(0, Math.floor((y - 2) * dpr));
            const right = Math.min(rails.w, Math.ceil((x + w + 2) * dpr));
            const bottom = Math.min(rails.h, Math.ceil((y + h + 2) * dpr));
            let underName = 0;
            for (let row = top; row < bottom; row++) for (let col = left; col < right; col++) underName += railInk[row * rails.w + col];
            expect(underName, `${text}: its name and halo must leave rail visible`).toBe(0);
          }
        }
      }
      expect(session.errors).toEqual([]);
    } finally {
      await closeSession(session);
    }
  });
}
