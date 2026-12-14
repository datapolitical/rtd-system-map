// #160 z9-12 selection shots via hash (known-good mechanism, used by
// qa/checks route-stops spec): selected rail A and selected bus 0 at z10.5/11.5,
// light+dark. Hashes verified to register the pick before screenshotting.
// Usage: node qa/160-z9-12/capture3.mjs <base> <outdir>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const base = process.argv[2];
const out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false });

async function shot(theme, name, hash, expectRoute) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(`${base}/?theme=${theme}#${hash}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  const info = await page.evaluate(() => {
    const card = document.querySelector('#card');
    return { pick: window.sheetsPick ?? null, title: card?.querySelector('#card-title')?.textContent ?? '', zoom: window.sheetsMap.getZoom() };
  });
  const ok = info.pick && String(info.pick.route) === String(expectRoute);
  console.log(`${name}-${theme}: pick=${JSON.stringify(info.pick)} title=${JSON.stringify(info.title)} z=${info.zoom.toFixed(2)} ${ok ? 'OK' : 'MISMATCH'}`);
  await page.screenshot({ path: path.join(out, `${name}-${theme}.png`) });
  await ctx.close();
}

// A Line centred on 38th/Blake (on the line, near Union) at z10.5 and z11.5.
for (const theme of ['light', 'dark']) {
  await shot(theme, 'hashsel-railA-z10.5', '10.5/39.77058/-104.973901/rail/A', 'A');
  await shot(theme, 'hashsel-railA-z11.5', '11.5/39.77058/-104.973901/rail/A', 'A');
  // Bus 0 Broadway centred mid-corridor (I-25/Broadway area) at z10.5/11.5.
  await shot(theme, 'hashsel-bus0-z10.5', '10.5/39.714/-104.9875/bus/0', '0');
  await shot(theme, 'hashsel-bus0-z11.5', '11.5/39.714/-104.9875/bus/0', '0');
}
// Terminals/halls at z12.1 centred exactly (hash centre only).
for (const theme of ['light', 'dark']) {
  await shot(theme, 'term-civic-z12.1x', '12.1/39.74106/-104.9868', '-');
  await shot(theme, 'term-boulder-z12.1x', '12.1/40.01703/-105.27653', '-');
  await shot(theme, 'term-unionpassingbushall-z12.1x', '12.1/39.7545/-105.0015', '-');
}
await browser.close();
console.log('done3');
