import { test } from '@playwright/test';
import { test as sheetTest } from './sheets-fixture.mjs';

// Temporary diagnostic: repeat the two flaky sequences and log the evidence.

sheetTest('debug key repeated', async ({ sheetPage }, testInfo) => {
  const { page } = sheetPage;
  await page.addInitScript(() => {
    addEventListener('click', (e) => {
      if (e.target.id !== 'key-toggle' && e.target.id !== 'key-close') return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  });
  await sheetPage.goto('');
  const centre = async (sel) => {
    const b = await page.locator(sel).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2, JSON.stringify(b)];
  };
  for (let i = 0; i < 8; i++) {
    let [x, y, box] = await centre('#key-toggle');
    await page.touchscreen.tap(x, y);
    await page.waitForFunction(() => !document.querySelector('#key-panel').hidden);
    [x, y, box] = await centre('#key-close');
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id || document.elementFromPoint(x, y)?.tagName, [x, y]);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(50);
    const hidden = await page.evaluate(() => document.querySelector('#key-panel').hidden);
    const after = await page.locator('#key-close').boundingBox().catch(() => null);
    console.log('KEY-REP', testInfo.project.name, i, 'box', box, 'top', top, 'hidden', hidden, 'after', JSON.stringify(after));
    if (!hidden) await page.evaluate(() => { document.querySelector('#key-panel').hidden = true; });
  }
});

test('debug rapid taps stacks', async ({ page }, testInfo) => {
  page.on('pageerror', (e) => console.log('PAGEERR', testInfo.project.name, '\n', e.stack));
  await page.addInitScript(() => {
    let taps = 0;
    addEventListener('click', (e) => {
      if (e.target.id !== 'in' || ++taps !== 2) return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  });
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.isStyleLoaded());
  for (let i = 0; i < 6; i++) {
    const b = await page.locator('#in').boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(800);
    await page.waitForFunction(() => !window.sheetsMap.isMoving());
    console.log('RAPID', testInfo.project.name, i, 'zoom', await page.evaluate(() => window.sheetsMap.getZoom()));
  }
});
