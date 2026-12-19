import { test } from '@playwright/test';
import { test as sheetTest } from './sheets-fixture.mjs';

// Temporary diagnostic (not part of the checks): prints page-error stacks for
// the zoom paths and shows what happens to a touch tap on the Key's close.
test('debug: zoom pageerror stacks', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.stack || e.message);
    console.log('PAGEERROR', testInfo.project.name, JSON.stringify(e.stack || e.message));
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('CONSOLE-ERROR', testInfo.project.name, m.text());
  });
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.isStyleLoaded());
  const settle = async () => {
    await page.waitForTimeout(600);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded());
  };
  for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: 'Zoom in' }).click(); await settle(); }
  await page.evaluate(() => { window.sheetsMap.jumpTo({ zoom: 16.4 }); });
  await settle();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await settle();
  await page.evaluate(() => { window.sheetsMap.jumpTo({ zoom: 9.2 }); });
  await settle();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await settle();
  console.log('THEME', theme, 'ERROR-COUNT', errors.length);
});

test('debug: key tap hit test', async ({ page }, testInfo) => {
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  const centre = async (sel) => {
    const b = await page.locator(sel).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  await page.evaluate(() => {
    window.__pu = [];
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {
      document.addEventListener(type, (e) => window.__pu.push([type, e.pointerType ?? '', e.target.id || e.target.tagName, Math.round(e.clientX), Math.round(e.clientY)]), true);
    }
  });
  const t = await centre('#key-toggle');
  console.log('KEY toggle centre', t, 'top', await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, t));
  await page.touchscreen.tap(...t);
  await page.waitForFunction(() => !document.querySelector('#key-panel').hidden);
  const c = await centre('#key-close');
  console.log('KEY close centre', c, 'top', await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, c),
    'box', JSON.stringify(await page.locator('#key-close').boundingBox()));
  await page.touchscreen.tap(...c);
  await page.waitForTimeout(300);
  console.log('KEY events after close tap', JSON.stringify(await page.evaluate(() => window.__pu)));
  console.log('KEY panel hidden after close tap', await page.evaluate(() => document.querySelector('#key-panel').hidden));
  // Does the handler itself work if the event is delivered to the button?
  console.log('KEY dispatch pointerup on close -> hidden', await page.evaluate(([x, y]) => {
    const el = document.querySelector('#key-close');
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y }));
    return document.querySelector('#key-panel').hidden;
  }, c));
});

sheetTest('debug: key tap with dropped clicks, exactly as key.spec', async ({ sheetPage }, testInfo) => {
  const { page } = sheetPage;
  await page.addInitScript(() => {
    addEventListener('click', (e) => {
      if (e.target.id !== 'key-toggle' && e.target.id !== 'key-close') return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  });
  await sheetPage.goto('');
  const step = async (label, sel) => {
    const box = await page.locator(sel).boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id || document.elementFromPoint(x, y)?.tagName, [x, y]);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(50);
    const hidden = await page.evaluate(() => document.querySelector('#key-panel').hidden);
    console.log('EXACT', testInfo.project.name, label, 'tapAt', JSON.stringify(box), 'topBeforeTap', top, 'hiddenAfter', hidden);
    if (label.startsWith('open') && hidden) throw new Error('open tap did not open');
    if (label.startsWith('close') && !hidden) throw new Error('close tap did not close');
  };
  await step('open', '#key-toggle');
  await step('close', '#key-close');
  await step('open2', '#key-toggle');
  await step('close2', '#key-toggle');
});
