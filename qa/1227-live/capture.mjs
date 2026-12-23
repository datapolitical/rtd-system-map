// #1227 live captures: the E Line on Christmas Day at 13:00 and at 23:30 (end of service),
// and bus route 15L at 23:30, in both themes, phone 390x844.
//
//   node qa/1227-live/capture.mjs --url https://map.chrisfnicholson.com [--expect-commit SHA]
//
// Christmas Day 2026 is a Sunday (calendar_dates adds SU, removes FR/WK), so the E Line
// card must read its full-day Union Station series ("Every 15 min now"), not the early
// short-turn stop that used to make it say "Not running now, starts tomorrow at 4:00am".
// At 23:30 the card must say "Last trip ..." rather than an "Every ..." headway.
// The clock is held in Denver time (MST, UTC-7 in December). A capture that drew no
// transit features fails, so a blank frame cannot pass.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = arg('url', 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const OUT = path.resolve(arg('out', 'qa/1227-live/captures'));
const EXPECT_COMMIT = arg('expect-commit', process.env.EXPECT_COMMIT ?? '');
const THEMES = ['light', 'dark'];
const VIEWS = [
  {
    tag: 'eline-1300',
    at: new Date('2026-12-25T20:00:00Z'),
    label: 'Christmas Day, 13:00 MST',
    hash: '#14/39.75/-105.0/rail/E?mode=live',
    expect: (line) => /Every \d+ min now/.test(line) && !/Not running|Last trip/.test(line),
    why: 'E Line holiday midday should say "Every N min now"',
  },
  {
    tag: 'eline-2330',
    at: new Date('2026-12-26T06:30:00Z'),
    label: 'Christmas Day, 23:30 MST',
    hash: '#14/39.75/-105.0/rail/E?mode=live',
    expect: (line) => /Last trip \d+:\d+\s?[ap]m/.test(line) && !/Every|Not running/.test(line),
    why: 'E Line end of service should say "Last trip ..."',
  },
  {
    tag: 'bus15L-2330',
    at: new Date('2026-12-26T06:30:00Z'),
    label: 'Christmas Day, 23:30 MST',
    hash: '#14/39.75/-105.0/bus/15L?mode=live',
    expect: (line) => /Last trip \d+:\d+\s?[ap]m/.test(line) && !/Every|Not running/.test(line),
    why: 'route 15L end of service should say "Last trip ..."',
  },
];

const failures = [];
const manifest = { base: BASE, expectCommit: EXPECT_COMMIT, deploy: null, captures: [] };
try {
  const res = await fetch(`${BASE}/deploy-manifest.json`, { cache: 'no-store' });
  if (res.ok) manifest.deploy = await res.json();
  if (EXPECT_COMMIT && manifest.deploy?.commit !== EXPECT_COMMIT) {
    failures.push(`live deploy-manifest commit is ${manifest.deploy?.commit}, expected ${EXPECT_COMMIT}`);
  }
} catch (error) {
  failures.push(`could not read deploy-manifest.json: ${error.message.split('\n')[0]}`);
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: chromiumArgs() });
try {
  for (const view of VIEWS) {
    for (const theme of THEMES) {
      const name = `${view.tag}-${theme}`;
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await page.clock.install({ time: view.at });
        await page.goto(`${BASE}/?theme=${theme}&lang=en${view.hash}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
        await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
        await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
        await page.waitForSelector('#card.route .line', { timeout: 120_000 });
        // Live reads its departures tables before it can phrase a route; wait for the wording.
        await page.waitForFunction(() => /Not running|Every|Last trip|No more/.test(document.querySelector('#card.route .line')?.textContent ?? ''), null, { timeout: 150_000 });
        await page.waitForTimeout(1500);
        const facts = await page.evaluate(() => {
          const m = window.sheetsMap;
          const transit = m.getStyle().layers.filter((l) => /^(rail|bus|pair|station|stop-letter|letter|group-stop|name|route)-/.test(l.id) && m.getLayer(l.id)).map((l) => l.id);
          let drawn = 0;
          try { drawn = m.queryRenderedFeatures({ layers: transit }).length; } catch { drawn = -1; }
          return {
            transit: drawn,
            title: document.querySelector('#card-title')?.textContent ?? '',
            line: document.querySelector('#card.route .line')?.textContent ?? '',
            lang: document.documentElement.lang,
          };
        });
        if (!(facts.transit > 0)) failures.push(`${name}: no transit drawn (${JSON.stringify(facts)})`);
        if (!view.expect(facts.line)) failures.push(`${name}: ${view.why}; got "${facts.line}"`);
        const file = path.join(OUT, `${name}.png`);
        await page.screenshot({ path: file });
        manifest.captures.push({ name, date: view.label, view: view.tag, theme, ...facts, file: path.relative(process.cwd(), file), errors: errors.slice(0, 3) });
        console.log(`${name}: transit=${facts.transit} title="${facts.title}" line="${facts.line}"`);
      } catch (error) {
        failures.push(`${name}: ${error.message.split('\n')[0]}`);
        console.error(`${name}: ${error.message.split('\n')[0]}`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
if (failures.length) {
  console.error(`${failures.length} failure${failures.length === 1 ? '' : 's'}:`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`captures in ${path.relative(process.cwd(), OUT)}/`);
