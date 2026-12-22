// Issue #1199: three bus stop cards, 390x844 Chromium, light and dark, real RTD data.
//   PORT=8788 npm run dev, then: node qa/1199-stop-routes/capture.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.CHECK_URL || `http://127.0.0.1:${process.env.PORT || 8788}`).replace(/\/$/, '');
// A downtown hub stop, a one-route suburban stop, a Boulder stop whose card shows a family.
const TARGETS = [
  { id: '33646', short: 'union-station' },
  { id: '22822', short: 'baseline' },
  { id: '17963', short: 'boulder' },
];

const browser = await chromium.launch({ args: chromiumArgs() });
const seen = [];
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('pageerror:', e.message));
    await page.goto(`${BASE}/?qa=1&theme=${theme}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded(), null, { timeout: 120_000 });
    for (const t of TARGETS) {
      await page.fill('#search', t.id);
      await page.waitForSelector('[role="option"]', { timeout: 30_000 }).catch(() => console.log('WARN no search result', t.id));
      const picks = await page.$$('[role="option"]');
      let opened = false;
      for (const pick of picks) {
        const text = await pick.innerText();
        await pick.click();
        const cardText = await page.evaluate(() => document.querySelector('#card')?.innerText ?? '');
        if (cardText.includes(t.id) || /Next departures/.test(cardText)) { opened = true; break; }
        await page.click('#card .close').catch(() => {});
      }
      if (!opened) console.log('WARN card did not open for', t.id);
      await page.waitForSelector('#card .departures:not([hidden])', { timeout: 30_000 }).catch(() => console.log('WARN departures never showed', t.id));
      await page.waitForTimeout(1200);
      const text = await page.evaluate(() => document.querySelector('#card')?.innerText ?? '');
      seen.push({ id: t.id, theme, text });
      const file = path.join(HERE, `${t.short}-${theme}.png`);
      await page.screenshot({ path: file, scale: 'css' });
      console.log('shot', file, JSON.stringify(text.slice(0, 200)));
      await page.click('#card .close').catch(() => {});
      await page.fill('#search', '');
      await page.waitForTimeout(300);
    }
    await context.close();
  }
} finally {
  await browser.close();
  fs.writeFileSync(path.join(HERE, 'cards.json'), JSON.stringify(seen, null, 1));
}
