import { test } from '@playwright/test';

// Temporary diagnostic (not part of the checks). Prints page-error stacks for
// the zoom paths and shows what sits under the Key's close button.
test('debug: pageerror stacks and key hit targets', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.stack || e.message); });
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.isStyleLoaded());
  const settle = async () => {
    await page.waitForTimeout(600);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded());
  };
  for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: 'Zoom in' }).click(); await settle(); }
  await page.evaluate(() => window.sheetsMap.jumpTo({ zoom: 16.4 }));
  await settle();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await settle();
  await page.evaluate(() => window.sheetsMap.jumpTo({ zoom: 9.2 }));
  await settle();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await settle();
  console.log('THEME', theme, 'ERRORS', JSON.stringify(errors, null, 1));

  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  const centre = async (sel) => {
    const b = await page.locator(sel).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  await page.touchscreen.tap(...await centre('#key-toggle'));
  await page.waitForFunction(() => !document.querySelector('#key-panel').hidden);
  const [x, y] = await centre('#key-close');
  const hit = await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el ? (el.id || String(el.className) || el.tagName) : null;
  }, [x, y]);
  console.log('KEY close centre', x, y, 'elementFromPoint', hit);
  await page.evaluate(() => {
    window.__pu = [];
    document.addEventListener('pointerup', (e) => window.__pu.push([e.pointerType, e.target.id, e.clientX, e.clientY]), true);
  });
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(300);
  console.log('KEY pointerups', JSON.stringify(await page.evaluate(() => window.__pu)));
  console.log('KEY panel hidden after tap', await page.evaluate(() => document.querySelector('#key-panel').hidden));
});
