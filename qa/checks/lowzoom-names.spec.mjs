// The real-data, pixel regression for the five 2026-12-12 nightly faults (#466).
import { test, expect } from '@playwright/test';
import { openPage, closeSession, captureView } from '../screen/capture.mjs';
import { measureView, railTextOcclusion } from '../screen/measure.mjs';
import { decodePng } from '../screen/pixels.mjs';
import { readFile } from 'node:fs/promises';
import { CONFIG } from '../screen/config.mjs';
import { railInk } from '../../public/js/sheets/style.js';
import { repaint } from '../screen/inpage.mjs';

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

const cases = ['phone', 'phone-bars'].flatMap((viewport) => views.map((view) => ({ viewport, view })));
cases.push({ viewport: 'phone', view: { ...views[0], names: [{ text: 'Union Stn', id: 89 }], selectedRoute: { mode: 'bus', route: '12' } } });
for (const { viewport, view } of cases) {
  test(`lowest-zoom names read over bus streets: ${view.id}, ${viewport}${view.selectedRoute ? ', bus 12 selected' : ''}`, async ({ browser, baseURL }, testInfo) => {
    const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
    const session = await openPage(browser, { url: baseURL, theme, viewport });
    try {
      const dir = testInfo.outputPath('screen');
      const capture = await captureView(session, { ...view, viewport, theme, set: 'regression' }, dir);
      expect(capture.drawingOnScreen).toBe(0);
      expect(capture.camera.actual.timedOut).toBe(false);
      // Compare real rail cores with and without text. A rectangle touching an
      // antialiased edge does not by itself mean the rail became invisible.
      let obscured;
      if (!view.selectedRoute) {
        const [painted, noText, rails] = await Promise.all(['A', 'T', 'R'].map(async (pass) => decodePng(await readFile(`${dir}/${pass}.png`))));
        const inks = Object.fromEntries(capture.lines.filter((line) => /^rail-\d/.test(line.layer) && line.color && line.route != null)
          .map((line) => [String(line.route), railInk(theme, line.color).line]));
        obscured = railTextOcclusion(painted, noText, rails, capture.routeColours, inks);
        expect(obscured.routes.some((route) => route.visible > 0), 'rail cores must be measured, not absent').toBe(true);
        await testInfo.attach('rail-core-visibility', { body: JSON.stringify(obscured.routes, null, 2), contentType: 'application/json' });
        console.log('DIAG-OCCLUDED', view.id, viewport, theme, JSON.stringify(obscured.routes.filter((r) => r.obscured)));
        const diagRecord = await measureView(dir);
        for (const label of diagRecord.labels) {
          const [x, y, w, h] = label.box, dpr = capture.size.dpr;
          const left = Math.max(0, Math.floor((x - 2) * dpr));
          const top = Math.max(0, Math.floor((y - 2) * dpr));
          const right = Math.min(obscured.w, Math.ceil((x + w + 2) * dpr));
          const bottom = Math.min(obscured.h, Math.ceil((y + h + 2) * dpr));
          let underName = 0;
          for (let row = top; row < bottom; row++) for (let col = left; col < right; col++) underName += obscured.mask[row * obscured.w + col];
          if (underName) console.log('DIAG-COVER', view.id, viewport, theme, label.cls, JSON.stringify(label.text), underName);
        }
        expect(obscured.routes.reduce((sum, route) => sum + route.obscured, 0), 'every name and halo must leave rail cores visible').toBe(0);
      } else {
        expect(await session.page.evaluate(() => window.sheetsMap.getGlobalState().bus)).toBe(view.selectedRoute.route);
      }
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
          if (label.cls === 'name' && obscured) {
            const [x, y, w, h] = label.box, dpr = capture.size.dpr;
            const left = Math.max(0, Math.floor((x - 2) * dpr));
            const top = Math.max(0, Math.floor((y - 2) * dpr));
            const right = Math.min(obscured.w, Math.ceil((x + w + 2) * dpr));
            const bottom = Math.min(obscured.h, Math.ceil((y + h + 2) * dpr));
            let underName = 0;
            for (let row = top; row < bottom; row++) for (let col = left; col < right; col++) underName += obscured.mask[row * obscured.w + col];
            expect(underName, `${text}: its name and halo must leave rail cores visible`).toBe(0);
          }
        }
      }
      if (view.selectedRoute) {
        // Diagnostic paint controls only: real stops stay at their positions.
        // Include the halo, whose few lost pixels can evade an ink-only fraction.
        const original = await session.page.evaluate(() => {
          const m = window.sheetsMap;
          return { fill: m.getPaintProperty('route-stops', 'circle-opacity'), stroke: m.getPaintProperty('route-stops', 'circle-stroke-opacity'), text: m.getPaintProperty('name-0', 'text-opacity') };
        });
        try {
          const withStops = await decodePng(await session.page.screenshot({ path: `${dir}/selected-name-stops.png` }));
          await session.page.evaluate(() => {
            const m = window.sheetsMap;
            m.setPaintProperty('route-stops', 'circle-opacity', 0);
            m.setPaintProperty('route-stops', 'circle-stroke-opacity', 0);
          });
          await session.page.evaluate(repaint);
          const clear = await decodePng(await session.page.screenshot({ path: `${dir}/selected-name-clear.png` }));
          await session.page.evaluate(() => { window.sheetsMap.setPaintProperty('name-0', 'text-opacity', 0); });
          await session.page.evaluate(repaint);
          const noName = await decodePng(await session.page.screenshot({ path: `${dir}/selected-name-off.png` }));
          const differs = (a, b, i) => [0, 1, 2].some((c) => Math.abs(a.data[i * 4 + c] - b.data[i * 4 + c]) > 30);
          const selectedNames = record.labels.filter((l) => l.cls === 'name' && l.id === 89 && l.text?.replace(/\s+/g, ' ').trim() === 'Union Stn');
          expect(selectedNames.length, 'selected name halo control must measure a real label').toBeGreaterThan(0);
          for (const label of selectedNames) {
            const [x, y, w, h] = label.box, dpr = capture.size.dpr;
            let namePixels = 0, covered = 0;
            for (let row = Math.max(0, Math.floor((y - 2) * dpr)); row < Math.min(clear.h, Math.ceil((y + h + 2) * dpr)); row++) {
              for (let col = Math.max(0, Math.floor((x - 2) * dpr)); col < Math.min(clear.w, Math.ceil((x + w + 2) * dpr)); col++) {
                const i = row * clear.w + col;
                if (differs(clear, noName, i)) { namePixels++; if (differs(withStops, clear, i)) covered++; }
              }
            }
            expect(namePixels, 'selected name and halo must have a nonempty pixel mask').toBeGreaterThanOrEqual(12);
            expect(covered, 'true stop symbols must not cover the selected name or its halo').toBe(0);
          }
        } finally {
          await session.page.evaluate((was) => {
            const m = window.sheetsMap;
            m.setPaintProperty('route-stops', 'circle-opacity', was.fill ?? null);
            m.setPaintProperty('route-stops', 'circle-stroke-opacity', was.stroke ?? null);
            m.setPaintProperty('name-0', 'text-opacity', was.text ?? null);
          }, original);
        }
      }
      expect(session.errors).toEqual([]);
    } finally {
      await closeSession(session);
    }
  });
}
