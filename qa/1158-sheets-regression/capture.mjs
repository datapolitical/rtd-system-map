// Capture the two #1158 checks' evidence on one build: the opening sheet (light
// and dark) and the credit row, and measure why an unlettered rail line is
// unlettered. Usage: node qa/1158-sheets-regression/capture.mjs <base-url> <out-dir>
//
// The "before" run serves a checkout of 6ebd2984 (the commit that closed #141 and
// #145) with this build's data and tiles; the "after" run serves the current
// branch. The opening view moved from z10 to z10.25 in 56223860 (#115) and the
// line-letter spacing changed in 0578371c (#951), so the old page shows W and R
// discs at the view edges while the current one does not.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.argv[2];
const OUT = process.argv[3];
if (!BASE || !OUT) {
  console.error('usage: node qa/1158-sheets-regression/capture.mjs <base-url> <out-dir>');
  process.exit(2);
}
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const summary = {};
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 393, height: 760 }, hasTouch: true, isMobile: true, colorScheme: theme, deviceScaleFactor: 2, serviceWorkers: 'block' });
    const page = await context.newPage();
    const ready = () => page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    await page.goto(`${BASE}?theme=${theme}&qa=1158`);
    await ready();
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.screenshot({ path: path.join(OUT, `opening-${theme}.png`) });
    summary[theme] = await page.evaluate(async () => {
      const m = window.sheetsMap, c = m.getContainer();
      const scale = 2 ** (m.getZoom() - 10); // sheet 1 draws at z10; the boxes are drawing px
      const VIEW = { w: 390 * scale, h: 844 * scale }, APART = { w: 380 * scale, h: 422 * scale };
      const plan = await (await fetch('/data/lettering-plan.json')).json();
      const rails = [...new Set(m.queryRenderedFeatures({ layers: ['rail-1'] }).map((f) => f.properties.route))];
      const rendered = m.queryRenderedFeatures({ layers: ['letter-1'] });
      const letters = [...new Set(rendered.map((f) => f.properties.route))];
      const planned = {};
      for (const l of plan.labels) {
        if (l.kind !== 'line-letter') continue;
        for (const s of l.stops ?? []) if (s.sheet === 1 && s.at) (planned[l.text] ??= []).push(m.project(s.at));
      }
      const railPoints = (route) => {
        const pts = [];
        for (const f of m.queryRenderedFeatures({ layers: ['rail-1'] })) {
          if (f.properties.route !== route) continue;
          const g = f.geometry;
          for (const part of g.type === 'LineString' ? [g.coordinates] : g.coordinates) {
            const p = part.map((xy) => m.project(xy));
            for (let i = 1; i < p.length; i++) {
              const [a, b] = [p[i - 1], p[i]], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10));
              for (let k = 0; k <= n; k++) {
                const q = { x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n };
                if (q.x >= 0 && q.y >= 0 && q.x <= c.clientWidth && q.y <= c.clientHeight) pts.push(q);
              }
            }
          }
        }
        return pts;
      };
      const blocked = (p, list) => {
        if (list.some((q) => Math.abs(p.x - q.x) <= APART.w && Math.abs(p.y - q.y) <= APART.h)) return true;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const xs = [p.x, list[i].x, list[j].x], ys = [p.y, list[i].y, list[j].y];
          if (Math.max(...xs) - Math.min(...xs) <= VIEW.w && Math.max(...ys) - Math.min(...ys) <= VIEW.h) return true;
        }
        return false;
      };
      const found = {};
      for (const route of rails) {
        const pts = railPoints(route), list = planned[route] ?? [];
        found[route] = {
          lettered: letters.includes(route),
          railPoints: pts.length,
          blockedByRule: pts.filter((p) => blocked(p, list)).length,
          // Control: if this line's letters were lost, how many points could take one?
          freeIfLettersLost: pts.filter((p) => !blocked(p, [])).length,
        };
      }
      return { zoom: m.getZoom(), rails, letters, lines: found };
    });
    await page.goto(`${BASE}?theme=${theme}&qa=1158#12/39.7542/-105.0018/rail/W`);
    await ready();
    await page.waitForFunction(() => document.querySelector('#card.route'));
    await page.waitForTimeout(250);
    const credit = page.locator('#credit');
    await credit.screenshot({ path: path.join(OUT, `credit-${theme}.png`) });
    summary[theme].credit = await page.evaluate(() => ({
      say: document.querySelector('#say')?.textContent,
      seps: [...document.querySelectorAll('.sep')].map((e) => ({ text: e.textContent, hidden: e.getAttribute('aria-hidden') })),
    }));
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(path.join(OUT, 'measurements.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 1));
