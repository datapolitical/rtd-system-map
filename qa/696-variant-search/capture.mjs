// #696 evidence: search results for published variant route codes (228A, FF1) on the real
// built data, phone size (390x844), light and dark, before and after the fix.
//
//   PORT=8788 npm run dev &
//   node qa/696-variant-search/capture.mjs http://127.0.0.1:8788 before
//   node qa/696-variant-search/capture.mjs http://127.0.0.1:8788 after
//
// Pictures land in qa/696-variant-search/<stage>/ next to this script.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const [base, stage = 'after'] = process.argv.slice(2);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), stage);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ browserName: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shoot(page, theme, query, open) {
  const tag = `${query}-${theme}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#search', { state: 'visible' });
    // Let the map settle before typing, so the box answers at once (qa/search.mjs rests alike).
    await page.evaluate(() => new Promise((ok) => {
      const m = window.sheetsMap; const t = setTimeout(ok, 15000); const go = () => { clearTimeout(t); ok(); };
      if (m && m.loaded() && !m.isMoving()) setTimeout(go, 300); else if (m) m.once('idle', go); else go();
    })).catch(() => {});
    await page.click('#search');
    await page.type('#search', query, { delay: 25 });
    let rows = [];
    for (let i = 0; i < 90 && !rows.length; i++) {
      await sleep(500);
      rows = await page.evaluate(() => {
        const empty = document.querySelector('#finder .empty');
        const settled = empty && !empty.hidden && !/Looking/.test(empty.textContent);
        return settled ? ['(nothing matches)'] : [...document.querySelectorAll('#search-list .opt')].map((el) => el.getAttribute('aria-label'));
      }).catch(() => []);
    }
    if (rows.length) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(out, `${tag}.png`) });
      console.log(stage, tag, `rows: ${rows.join(' | ')}`);
      if (open && rows[0] !== '(nothing matches)') {
        await page.click('#search-list .opt >> nth=0');
        await page.waitForTimeout(1500);
        await page.screenshot({ path: path.join(out, `${tag}-open.png`) });
        const card = await page.evaluate(() => {
          const c = document.querySelector('#card');
          return c && !c.hidden ? c.innerText.replace(/\s+/g, ' ').slice(0, 220) : null;
        });
        console.log(stage, `${tag}-open`, 'card:', card);
      }
      return;
    }
    console.log(stage, tag, `attempt ${attempt}: no settled result yet`);
  }
  throw new Error(`${tag}: search never settled`);
}

for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: theme, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.on('pageerror', () => {});
  await shoot(page, theme, '228A', true);
  await shoot(page, theme, 'FF1', true);
  await context.close();
}
await browser.close();
