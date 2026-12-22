// #1176 captures: a station card and a Live route card, on Christmas Day at noon and on an
// ordinary weekday, in English and Spanish, both themes, phone 390x844.
//
//   node qa/1176-holiday/capture.mjs [--url http://127.0.0.1:8788] [--out qa/1176-holiday/captures]
//
// The address drives both cards: a station opens its card, a picked route opens the route card,
// and ?mode=live turns Live on (public/js/sheets/address.js). The clock is held at noon on each
// date, Denver time. A capture that drew no transit features fails, so a blank frame cannot pass.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = arg('url', `http://127.0.0.1:${process.env.PORT ?? 8788}`).replace(/\/$/, '');
const OUT = path.resolve(arg('out', 'qa/1176-holiday/captures'));
const DATES = [
  { tag: 'dec25', at: new Date('2026-12-25T19:00:00Z'), label: 'Christmas Day, noon' },
  { tag: 'weekday', at: new Date('2026-12-23T19:00:00Z'), label: 'Wednesday, noon' },
];
const THEMES = ['light', 'dark'];
const LANGS = ['en', 'es'];
// Union Station's platforms, and route 99 whose next weekday trip is days out on a holiday.
const VIEWS = [
  { tag: 'station', hash: '#16/39.7536/-105.00067/station/89?mode=live', wait: '#card .departures' },
  { tag: 'live-99', hash: '#14/39.75/-105.0/bus/99?mode=live', wait: '#card.route .line' },
];

const failures = [];
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: chromiumArgs() });
const manifest = [];
try {
  for (const date of DATES) {
    for (const view of VIEWS) {
      for (const lang of LANGS) {
        for (const theme of THEMES) {
          const name = `${date.tag}-${view.tag}-${lang}-${theme}`;
          const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
          const page = await context.newPage();
          const errors = [];
          page.on('pageerror', (e) => errors.push(e.message));
          try {
            await page.clock.install({ time: date.at });
            await page.goto(`${BASE}/?theme=${theme}&lang=${lang}${view.hash}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
            await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
            await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
            await page.waitForSelector(view.wait, { timeout: 120_000 });
            // The card paints "Loading departures…" first; wait for the rows (or the reason none come).
            if (view.tag === 'station') {
              await page.waitForFunction(() => {
                const box = document.querySelector('#card .departures');
                return !!box && (box.querySelector('.next') || [...box.querySelectorAll('.none')].some((p) => !/Loading|Cargando/.test(p.textContent)));
              }, null, { timeout: 120_000 });
            }
            // Live reads its departures tables before it can phrase a route; wait for the wording.
            if (view.tag === 'live-99') {
              await page.waitForFunction(() => /Not running|Every|No funciona|Cada/.test(document.querySelector('#card.route .line')?.textContent ?? ''), null, { timeout: 150_000 });
            }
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
            if (lang === 'es' && facts.lang !== 'es') failures.push(`${name}: page language is ${facts.lang}, not es`);
            const file = path.join(OUT, `${name}.png`);
            await page.screenshot({ path: file });
            manifest.push({ name, date: date.label, view: view.tag, lang, theme, ...facts, file: path.relative(process.cwd(), file), errors: errors.slice(0, 3) });
            console.log(`${name}: transit=${facts.transit} lang=${facts.lang} title="${facts.title}" line="${facts.line}"`);
          } catch (error) {
            failures.push(`${name}: ${error.message.split('\n')[0]}`);
            console.error(`${name}: ${error.message.split('\n')[0]}`);
          } finally {
            await context.close();
          }
        }
      }
    }
  }
  // The holiday-default question: the same view on Christmas Day, weekday drawing vs Sunday drawing.
  for (const time of ['weekday', 'sunday']) {
    const name = `dec25-ask-${time}`;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light', serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
      await page.clock.install({ time: DATES[0].at });
      await page.goto(`${BASE}/?theme=light&lang=en#13/39.7423/-104.9921?time=${time}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
      await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
      await page.waitForTimeout(1500);
      const facts = await page.evaluate(() => {
        const m = window.sheetsMap;
        const transit = m.getStyle().layers.filter((l) => /^(rail|bus|pair|station|stop-letter|letter|group-stop|name|route)-/.test(l.id) && m.getLayer(l.id)).map((l) => l.id);
        let drawn = 0;
        try { drawn = m.queryRenderedFeatures({ layers: transit }).length; } catch { drawn = -1; }
        return { transit: drawn, time: new URLSearchParams(location.hash.split('?')[1] ?? '').get('time') ?? 'weekday' };
      });
      if (!(facts.transit > 0)) failures.push(`${name}: no transit drawn (${JSON.stringify(facts)})`);
      const file = path.join(OUT, `${name}.png`);
      await page.screenshot({ path: file });
      manifest.push({ name, date: DATES[0].label, view: 'drawing', lang: 'en', theme: 'light', ...facts, file: path.relative(process.cwd(), file) });
      console.log(`${name}: transit=${facts.transit} time=${facts.time}`);
    } catch (error) {
      failures.push(`${name}: ${error.message.split('\n')[0]}`);
      console.error(`${name}: ${error.message.split('\n')[0]}`);
    } finally {
      await context.close();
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
