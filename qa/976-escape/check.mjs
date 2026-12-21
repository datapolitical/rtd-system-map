// Issue #976: Escape must close the Key from anywhere (focus on the mode
// control, not only inside the panel) and return focus to the Key button; in
// Go, Escape must fold the search field back to its round button after the
// popup and the text are gone, as leaving the field does.
// Real built RTD data (public/data), 390x844 Chromium, light and dark.
// Run with the dev server up: PORT=8788 node qa/976-escape/check.mjs [before|after]
// `tiles=loose`: wrangler pages dev answers partial requests with the whole file,
// so PMTiles' range reads abort locally; the loose tiles are cut from the same build.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = `http://127.0.0.1:${process.env.PORT ?? 8788}`;
const out = new URL('.', import.meta.url);
const label = process.argv[2] ?? 'before';
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const settled = (page) => page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.isStyleLoaded(), null, { timeout: 90_000 });
const state = (page) => page.evaluate(() => ({
  active: document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName,
  keyHidden: document.querySelector('#key-panel')?.hidden,
  keyExpanded: document.querySelector('#key-toggle')?.getAttribute('aria-expanded'),
  go: document.documentElement.classList.contains('go'),
  goSearch: document.documentElement.classList.contains('go-search'),
  popHidden: document.querySelector('#finder .pop')?.hidden,
  searchValue: document.querySelector('#search')?.value,
}));

for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/?theme=${theme}&tiles=loose#9/39.75/-105`, { waitUntil: 'domcontentloaded' });
  await settled(page);
  await page.waitForTimeout(800);

  // Key: open it from its button, put focus on each kind of stop around the page,
  // and press Escape. Every one must close the panel and give focus back to the
  // Key button.
  const keyCases = [];
  for (const sel of ['#network-button', '#key-toggle', '#theme-toggle', '#search', '#map canvas', '#key-close']) {
    await page.locator('#key-toggle').focus();
    if (await page.locator('#key-panel').isHidden()) await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    await page.locator(sel).focus();
    if (sel === '#search') await page.waitForTimeout(400); // let the search box's own Escape handler load
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const s = await state(page);
    keyCases.push({ check: 'key-escape', from: sel, theme, ...s });
    if (sel === '#network-button') await page.screenshot({ path: new URL(`key-${label}-${theme}.png`, out).pathname });
    if (!s.keyHidden) { await page.locator('#key-close').click(); await page.waitForTimeout(150); }
  }
  results.push(...keyCases);

  // Go: open the folded search, type, Escape once (popup), Escape twice (text).
  await page.locator('#go-button').click();
  await page.waitForTimeout(1500);
  await page.locator('#search').click();
  await page.keyboard.type('a');
  await page.waitForTimeout(1200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  results.push({ check: 'go-search-escape-once', theme, ...(await state(page)) });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const go = await state(page);
  await page.screenshot({ path: new URL(`go-${label}-${theme}.png`, out).pathname });
  results.push({ check: 'go-search-escape-twice', theme, ...go });

  results.push({ check: 'page-errors', theme, errors });
  await ctx.close();
}
await browser.close();
await writeFile(new URL(`results-${label}.json`, out), JSON.stringify({ label, at: new Date().toISOString(), results }, null, 2));
for (const r of results) console.log(JSON.stringify(r));
