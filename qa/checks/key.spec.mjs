// The Key button (#517): a tap on an iPhone may make no click, so the toggle and
// its close button must answer the finger lifting, as the zoom steps already do
// (steps.spec.mjs). Dropping every click the tap makes is Safari's fault
// simulated: without the pointerup path the panel never opens (or closes).
import { test, expect } from './sheets-fixture.mjs';

const centre = async (page, selector) => {
  const b = await page.locator(selector).boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};

test('Key opens and closes on touch taps even if Safari drops their clicks', async ({ sheetPage }, testInfo) => {
  const { page } = sheetPage;
  await page.addInitScript(() => {
    addEventListener('click', (e) => {
      if (e.target.id !== 'key-toggle' && e.target.id !== 'key-close') return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  });
  await sheetPage.goto('');
  const panel = page.locator('#key-panel');
  const toggle = page.locator('#key-toggle');
  await expect(panel).toBeHidden();
  await page.touchscreen.tap(...await centre(page, '#key-toggle'));
  await expect(panel).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // The panel's own close button, tapped the same way.
  const info = () => page.evaluate(() => ({ h: Math.round(document.querySelector('#key-panel').getBoundingClientRect().height), body: document.querySelector('#key-body').innerHTML.length, rows: document.querySelectorAll('#key-body .key-row').length, fonts: document.fonts.status, times: document.querySelectorAll('#key-times button').length }));
  const at0 = await info();
  const box1 = await page.locator('#key-close').boundingBox();
  const top1 = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id || document.elementFromPoint(x, y)?.tagName, [box1.x + box1.width / 2, box1.y + box1.height / 2]);
  await page.touchscreen.tap(...await centre(page, '#key-close'));
  const box2 = await page.locator('#key-close').boundingBox().catch(() => null);
  console.log('KEYS', testInfo.project.name, 'box1', JSON.stringify(box1), 'top1', top1, 'box2', JSON.stringify(box2), 'hidden', await panel.isHidden(), 'at0', JSON.stringify(at0), 'at1', JSON.stringify(await info()));
  await expect(panel).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // Toggle again, on and back off, clicks still dropped.
  await page.touchscreen.tap(...await centre(page, '#key-toggle'));
  await expect(panel).toBeVisible();
  await page.touchscreen.tap(...await centre(page, '#key-toggle'));
  await expect(panel).toBeHidden();
});

test('Key still answers a mouse click and Enter, once each', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await sheetPage.goto('');
  const panel = page.locator('#key-panel');
  const toggle = page.locator('#key-toggle');
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(panel).toBeVisible();
  await toggle.click();
  await expect(panel).toBeHidden();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});
