// #997: theme-color in both themes and the link-preview picture.
//   node qa/997-share/capture.mjs <before|after> [site]
// Saves the two phone captures, the theme-color tags the page carries, and what a
// preview bot (no JavaScript) is served. Real data: public/data on disk.
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';
import { writeFile } from 'node:fs/promises';

const label = process.argv[2] ?? 'before';
const site = process.argv[3] ?? process.env.SITE ?? 'http://127.0.0.1:8790/';
const out = new URL('./', import.meta.url);
const read = (page) => page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  manual: document.documentElement.dataset.themeManual,
  ground: getComputedStyle(document.documentElement).getPropertyValue('--ground').trim(),
  tags: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => ({ content: m.content, media: m.getAttribute('media') })),
}));
const browser = await chromium.launch({ args: chromiumArgs() });
const seen = [];
try {
  for (const scheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(site, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded(), null, { timeout: 60_000 });
    await page.evaluate(() => new Promise((ok) => { const map = window.sheetsMap; map.once('idle', ok); map.triggerRepaint(); }));
    const row = await read(page);
    seen.push({ scheme, ...row });
    await page.screenshot({ path: new URL(`${label}-${scheme}.png`, out).pathname });
    await context.close();
  }
} finally {
  await browser.close();
}
const html = await (await fetch(site, { headers: { 'user-agent': 'facebookexternalhit/1.1 (+https://developers.facebook.com/docs/sharing/webmasters)' } })).text();
const tags = (pattern) => [...html.matchAll(pattern)].map((m) => m[0]);
const bot = {
  userAgent: 'facebookexternalhit/1.1',
  themeColor: tags(/<meta name="theme-color"[^>]*>/g),
  ogImage: tags(/<meta property="og:image"[^>]*>/g),
};
await writeFile(new URL(`${label}.json`, out), `${JSON.stringify({ label, site, captured: new Date().toISOString(), themes: seen, bot }, null, 2)}\n`);
console.log(JSON.stringify({ themes: seen, bot }, null, 2));
