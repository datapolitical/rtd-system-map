// #1204: the credit line must not be clipped.
//
// phone-chrome.test.mjs checks the bottom row still fits; this checks the
// rendered credit itself: at each of the four sizes, in both themes and in
// English and Spanish, the credit's content must fit its own box
// (scrollHeight <= clientHeight and scrollWidth <= clientWidth), and its
// ground band must stay clear of the bottom row's controls. It saves a
// zoomed crop of the credit for every case so the pictures can be read.
//
// Usage: node qa/1204-credit/check.mjs <base-url> <out-dir>
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const url = process.argv[2] ?? 'http://127.0.0.1:8790/';
const out = process.argv[3] ?? 'qa/.scratch/1204-credit';
mkdirSync(out, { recursive: true });

const SIZES = [[320, 568], [360, 740], [390, 844], [844, 390]];
const THEMES = ['light', 'dark'];
const LOCALES = [['en', 'en-US'], ['es', 'es-ES']];
const ROW = ['#steps', '#locate-wrap', '#key-toggle', '#theme-toggle'];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const results = [];
for (const [width, height] of SIZES) {
  for (const theme of THEMES) {
    for (const [lang, locale] of LOCALES) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: theme, locale });
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#credit-details', { timeout: 30000 });
      await page.waitForTimeout(800);
      const m = await page.evaluate((rowSelectors) => {
        const box = (el) => {
          const r = el.getBoundingClientRect();
          return { left: +r.left.toFixed(1), top: +r.top.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), width: +r.width.toFixed(1), height: +r.height.toFixed(1) };
        };
        const credit = document.getElementById('credit');
        const details = document.getElementById('credit-details');
        const row = rowSelectors.map((s) => document.querySelector(s)).filter((el) => el && !el.hidden).map((el) => ({ sel: `#${el.id}`, ...box(el) }));
        const c = box(credit);
        const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        return {
          client: { width: credit.clientWidth, height: credit.clientHeight },
          scroll: { width: credit.scrollWidth, height: credit.scrollHeight },
          credit: c,
          details: details ? box(details) : null,
          rowOverlaps: row.filter((r) => overlap(c, r)).map((r) => r.sel),
          text: credit.textContent,
          lang: document.documentElement.lang,
        };
      }, ROW);
      const name = `${width}x${height}-${theme}-${lang}`;
      const clipped = m.scroll.height > m.client.height || m.scroll.width > m.client.width;
      const pass = !clipped && m.rowOverlaps.length === 0;
      results.push({ name, pass, clipped, ...m });
      const cropTop = Math.max(0, m.credit.top - 12);
      await page.screenshot({ path: path.join(out, `${name}.png`), clip: { x: 0, y: cropTop, width, height: Math.min(height - cropTop, m.credit.height + 24) } });
      console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}: client ${m.client.width}x${m.client.height}, scroll ${m.scroll.width}x${m.scroll.height}` +
        `${clipped ? ' CLIPPED' : ''}${m.rowOverlaps.length ? ` overlaps ${m.rowOverlaps.join(',')}` : ''} lang=${m.lang}`);
      await page.close();
    }
  }
}
await browser.close();
writeFileSync(path.join(out, 'summary.json'), JSON.stringify(results, null, 1));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} pass`);
if (failed.length) {
  console.log(`failed: ${failed.map((f) => `${f.name} (scroll ${f.scroll.width}x${f.scroll.height} > client ${f.client.width}x${f.client.height})`).join(', ')}`);
  process.exit(1);
}
