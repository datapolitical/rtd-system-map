import { checkURL } from '../scripts/lib/ports.mjs';
// Regression checks for the sheets' launch and the issues found in its audit.
// node qa/sheets.mjs <base-url> [out-dir]
import { chromium } from '@playwright/test';
import { quietFaults } from './lib/faults.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.argv[2] ?? `${checkURL()}/`;
const OUT = process.argv[3] ?? 'qa/.scratch/sheets';
await mkdir(OUT, { recursive: true });
const results = [];
const browser = await chromium.launch();
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 393, height: 760 }, hasTouch: true, isMobile: true, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage();
    await quietFaults(page);
    const errors = [], warnings = [];
    let visits = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
    const check = async (name, run) => {
      try { const detail = await run(); results.push({ theme, name, ok: true, detail }); console.log(`ok ${theme}: ${name}`); }
      catch (e) { results.push({ theme, name, ok: false, error: e.message }); console.log(`FAIL ${theme}: ${name}: ${e.message}`); }
    };
    const visit = async (hash = '') => {
      await page.goto(`${BASE}?theme=${theme}&qa=${++visits}${hash}`);
      await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    };
    await visit();
    // #951 (docs/decisions/2026-12-21-951-letter-repeats.md) accepts a line with no
    // letter in a phone view where a letter cannot be placed without breaking its
    // rules: a pair of one line's letters must not fit the 380 x 422 exclusion box
    // (SIZES.letterApart), and no view may hold three (390 x 844, SIZES.letterView).
    // So a visible line must be lettered unless every point of its visible rail is
    // blocked by those rules; an unlettered line that could take a letter still fails.
    await check('#145 every rail line in the opening view is lettered, or cannot be', async () => {
      const { rails, letters, forced } = await page.evaluate(async () => {
        const m = window.sheetsMap, c = m.getContainer();
        // The rule's pixels are the opening drawing's own (style.js, SIZES in scripts/lib/sheets.mjs);
        // the page may draw it larger, so scale the boxes from the drawing's zoom (sheet 1 is z10).
        const scale = 2 ** (m.getZoom() - 10);
        const VIEW = { w: 390 * scale, h: 844 * scale }, APART = { w: 380 * scale, h: 422 * scale };
        const plan = await (await fetch('/data/lettering-plan.json')).json();
        const rails = [...new Set(m.queryRenderedFeatures({ layers: ['rail-1'] }).map((f) => f.properties.route))];
        const letters = [...new Set(m.queryRenderedFeatures({ layers: ['letter-1'] }).map((f) => f.properties.route))];
        // Every line letter the plan puts on the opening drawing (sheet 1). Letters
        // outside the view are not queryable, and they are what a view edge misses.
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
        const forced = {};
        for (const route of rails) {
          if (letters.includes(route)) continue;
          const list = planned[route] ?? [], pts = railPoints(route);
          forced[route] = { points: pts.length, blocked: pts.filter((p) => blocked(p, list)).length, planned: list.length };
        }
        return { rails, letters, forced };
      });
      for (const [route, f] of Object.entries(forced)) {
        assert.ok(f.points, `${route} has rail in the view to letter`);
        assert.equal(f.blocked, f.points, `${route} could take a letter at ${f.points - f.blocked} of ${f.points} rail points`);
      }
      return { rails, letters, forced };
    });
    await check('#146 zoom buttons keep the hub on screen', async () => {
      for (let i = 0; i < 3; i++) {
        await page.locator('#in').click(); await page.waitForTimeout(600);
        const visible = await page.evaluate(async () => {
          const { hub } = await (await fetch('/data/sheets.json')).json();
          const p = window.sheetsMap.project(hub), c = window.sheetsMap.getContainer();
          return p.x >= 0 && p.y >= 0 && p.x <= c.clientWidth && p.y <= c.clientHeight;
        });
        assert.ok(visible, `hub visible on sheet ${i + 2}`);
      }
    });
    await check('#144 every drawn bus stop names at least one route', async () => {
      const empty = await page.evaluate(async () => (await (await fetch('/data/sheet-4.geojson')).json()).features.filter((f) => f.properties.kind === 'stop' && !f.properties.routes).map((f) => f.properties.name));
      assert.deepEqual(empty, []); return { unservedStops: empty.length };
    });
    await check('#134 a picked route stays named while panning and Escape clears it', async () => {
      await visit('#14/39.7530/-105.0000/bus/15L');
      await page.waitForFunction(() => window.sheetsPick?.route === '15L' && !document.querySelector('#card').hidden);
      await page.mouse.move(160, 180); await page.mouse.down(); await page.mouse.move(210, 220, { steps: 8 }); await page.mouse.up();
      await page.waitForTimeout(300);
      assert.ok(await page.locator('#card').isVisible());
      assert.ok((await page.locator('#card').textContent()).includes('15L'));
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => window.sheetsPick), null);
      assert.ok(await page.locator('#card').isHidden());
    });
    await check('#138 #1118 an invalid in-place route is dropped from the address and said on a card', async () => {
      await page.evaluate(() => { location.hash = '#14/39.7530/-105.0000/bus/NOPE99'; });
      await page.waitForFunction(() => !window.sheetsPick && !location.hash.includes('NOPE99'));
      await page.waitForFunction(() => !document.querySelector('#card').hidden && /NOPE99/.test(document.querySelector('#card').textContent));
      assert.match(await page.locator('#card-title').textContent(), /NOPE99/);
      assert.match(await page.locator('#card').textContent(), /isn’t on this map/);
    });
    await check('#139 route hints describe highlighting without promising a fitted view', async () => {
      await visit('#14/39.7407/-104.9660');
      const point = await page.evaluate(() => {
        const m = window.sheetsMap, c = m.getContainer();
        for (let y = c.clientHeight / 2 - 90; y < c.clientHeight / 2 + 90; y += 4) for (let x = c.clientWidth / 2 - 80; x < c.clientWidth / 2 + 80; x += 4) {
          if (m.queryRenderedFeatures([x, y], { layers: ['bus-3'] }).some((f) => String(f.properties.routes).split(/,\s*/).includes('15'))) return [x, y];
        }
      });
      assert.ok(point); await page.touchscreen.tap(...point);
      assert.match(await page.locator('#card .hint').textContent(), /highlight/);
      assert.doesNotMatch(await page.locator('#card .hint').textContent(), /whole|way/);
    });
    await check('#137 #198 the stop-group key is on the screen and marks a picked route', async () => {
      await visit('#14/39.7465/-104.9925/bus/15L');
      await page.waitForFunction(() => window.sheetsPick?.route === '15L');
      await page.waitForFunction(() => !document.querySelector('#key').classList.contains('off'));
      const key = await page.evaluate(() => ({ picked: [...document.querySelectorAll('#key .routes span.picked')].map((e) => e.textContent), rows: document.querySelectorAll('#key .row.picked').length }));
      assert.deepEqual(key.picked, ['15L']);
      assert.equal(key.rows, 1);
      await page.screenshot({ path: path.join(OUT, `${theme}-groups.png`) });
    });
    await check('#141 separators are not spoken', async () => {
      await visit('#12/39.7542/-105.0018/rail/W');
      await page.waitForFunction(() => document.querySelector('#card.route'));
      await page.waitForTimeout(250);
      assert.doesNotMatch(await page.locator('#say').textContent(), /·/);
      // Every visual separator is hidden from speech, however many the credit has
      // grown (the count was 2 when the check was written; the HOP credit and the
      // Details button each added one). A raw dot anywhere would be the fault.
      const seps = await page.evaluate(() => [...document.querySelectorAll('.sep')].map((e) => ({ text: e.textContent, hidden: e.getAttribute('aria-hidden') })));
      assert.ok(seps.length, 'the page has visual separators');
      assert.deepEqual(seps.filter((s) => s.hidden !== 'true'), []);
      assert.ok(seps.every((s) => s.text === '·'));
    });
    await check('#142 a tap on a rail letter names the line', async () => {
      await visit('#12/39.7542/-105.0018');
      const p = await page.evaluate(() => {
        const m = window.sheetsMap, c = m.getContainer();
        for (const f of m.queryRenderedFeatures({ layers: ['letter-2'] })) {
          if (f.properties.small) continue;
          const p = m.project(f.geometry.coordinates);
          if (p.x > 20 && p.x < c.clientWidth - 20 && p.y > 20 && p.y < c.clientHeight - 140) return [p.x, p.y];
        }
      });
      assert.ok(p); await page.touchscreen.tap(...p);
      const title = await page.locator('#card-title').textContent();
      assert.match(title, /\S+ Line/); assert.ok(!['Line', 'Lines'].includes(title));
    });
    await check('#147 station names keep their built places while panning', async () => {
      const snapshots = [];
      for (const zoom of [10, 12]) {
        await visit(`#${zoom}/39.71919/-105.00184`);
        const n = [10, 12, 14, 16].indexOf(zoom) + 1;
        const names = () => page.evaluate((sheet) => {
          const m = window.sheetsMap;
          return [...new Map(m.queryRenderedFeatures({ layers: [`name-${sheet}`] }).map((f) => [f.properties.nid, {
            text: f.properties.text, anchor: f.properties.anchor, offset: f.properties.offset, edge: f.properties.edge ?? null,
          }])).entries()];
        }, n);
        const before = new Map(await names());
        await page.evaluate(() => { window.sheetsMap.panBy([100, 0], { duration: 0 }); });
        await page.waitForFunction(() => window.sheetsMap.loaded() && !window.sheetsMap.isMoving());
        const after = new Map(await names());
        const common = [...before.keys()].filter((id) => after.has(id));
        assert.ok(common.length, `zoom ${zoom} has names in the common area`);
        for (const id of common) { assert.deepEqual(after.get(id), before.get(id)); assert.equal(after.get(id).edge, null); }
        snapshots.push({ zoom, compared: common.length });
      }
      return snapshots;
    });
    await check('#140 a landscape card leaves the tapped station visible', async () => {
      await page.setViewportSize({ width: 852, height: 393 });
      await visit('#12/39.7542/-105.0018');
      await page.evaluate(() => { window.sheetsMap.resize(); });
      await page.waitForFunction(() => {
        const m = window.sheetsMap, p = m.project([-105.001838, 39.754193]);
        return !m.isMoving() && p.x > 10 && p.x < innerWidth - 10 && p.y > 10 && p.y < innerHeight - 10 && m.queryRenderedFeatures([[p.x - 9, p.y - 9], [p.x + 9, p.y + 9]], { layers: ['station-2', 'name-2'] }).some((f) => f.properties.name === 'Union Station');
      });
      const p = await page.evaluate(() => { const p = window.sheetsMap.project([-105.001838, 39.754193]); return [p.x, p.y]; });
      const hit = await page.evaluate(([x, y]) => ({ at: document.elementFromPoint(x, y)?.outerHTML.slice(0, 300), card: document.querySelector('#card').hidden, view: [innerWidth, innerHeight] }), p);
      await page.touchscreen.tap(...p);
      try { await page.locator('#card:not([hidden])').waitFor({ timeout: 5000 }); }
      catch (e) { await page.screenshot({ path: path.join(OUT, `${theme}-landscape-failed.png`) }); throw new Error(`${e.message}; ${JSON.stringify({ p, ...hit })}`); }
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => {
        const r = document.querySelector('#card').getBoundingClientRect(), p = window.sheetsMap.project([-105.001838, 39.754193]);
        return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
      }), false);
      await page.screenshot({ path: path.join(OUT, `${theme}-landscape.png`) });
    });
    await check('#148 number-only roads produce no null-name warnings', () => assert.deepEqual(warnings.filter((w) => /street-name|Expected first argument/.test(w)), []));
    await check('#145 every rail line is lettered on a wide opening view', async () => {
      await page.setViewportSize({ width: 1800, height: 1000 });
      await visit();
      const missing = await page.evaluate(() => {
        const m = window.sheetsMap;
        const rails = new Set(m.queryRenderedFeatures({ layers: ['rail-1'] }).map((f) => f.properties.route));
        const letters = new Set(m.queryRenderedFeatures({ layers: ['letter-1'] }).map((f) => f.properties.route));
        return [...rails].filter((r) => !letters.has(r));
      });
      assert.deepEqual(missing, []);
    });
    await check('no page errors', () => assert.deepEqual(errors, []));
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
}
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} checks pass`);
process.exitCode = failed.length ? 1 : 0;
