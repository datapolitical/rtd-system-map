// Issue #974: keyboard focus in the sheets page. Every focusable control draws a
// themed ring at least 3:1 inside its container; the two scrolling regions are
// named, focusable regions (not unnamed auto Tab stops); and the load-details
// dialog keeps Tab inside itself. These pin the rules and wiring so a later
// layout change cannot quietly restore a clipped UA outline or the footer trap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../public/index.html');
const loadlog = read('../public/js/loadlog.js');

const rule = (css, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `rule for ${selector}`);
  return m[1];
};

test('the search results popup is a named, focusable scroll region with a themed inset ring', () => {
  assert.match(html, /<div class="pop" role="region" aria-label="Search results" tabindex="0" hidden>/);
  const pop = rule(html, '#finder .pop');
  assert.match(pop, /overflow-y:\s*auto/);
  assert.match(pop, /max-height:/);
  const focus = rule(html, '#finder .pop:focus-visible');
  assert.match(focus, /outline:\s*2px solid var\(--ink\)/);
  assert.match(focus, /outline-offset:\s*-\d+px/, 'the ring sits inside the scrolling box, so the box cannot clip it');
});

test('the alerts scroll box is named and focusable, and its ring stays inside the card', () => {
  const focus = rule(html, '#card .card-alerts ul:focus-visible');
  assert.match(focus, /outline:\s*2px solid var\(--ink\)/);
  assert.match(focus, /outline-offset:\s*-\d+px/);
  const ul = rule(html, '#card .card-alerts ul');
  assert.match(ul, /overflow-y:\s*auto/);
  assert.match(ul, /max-height:/);
});

test('route and departure chip focus rings draw inside the chip with contrast against its fill', () => {
  for (const sel of ['#card .routes button:focus-visible', '#card .next button.chip:focus-visible']) {
    const focus = rule(html, sel);
    assert.match(focus, /outline:\s*2px solid currentColor/, `${sel} uses the chip's readable ink`);
    assert.match(focus, /outline-offset:\s*-\d+px/, `${sel} stays inside the overflow container`);
  }
  // The hit targets are unchanged by the focus fix.
  const routesButton = rule(html, '#card .routes button');
  assert.match(routesButton, /min-width:\s*36px/);
  assert.match(routesButton, /height:\s*32px/);
  assert.match(routesButton, /padding:\s*0 10px/);
  const nextChip = rule(html, '#card .next button.chip');
  assert.match(nextChip, /min-width:\s*32px/);
  assert.match(nextChip, /height:\s*28px/);
  const nextRail = rule(html, '#card .next button.chip.rail');
  assert.match(nextRail, /min-width:\s*28px/);
  assert.match(nextRail, /width:\s*28px/);
});

test('the map canvas, credit links and Details button use themed rings kept inside the viewport', () => {
  const canvas = rule(html, '#map .maplibregl-canvas:focus-visible');
  assert.match(canvas, /outline:\s*2px solid var\(--ink\)/);
  assert.match(canvas, /outline-offset:\s*-\d+px/);
  const credit = rule(html, '#credit a:focus-visible, #credit-details:focus-visible');
  assert.match(credit, /outline:\s*2px solid var\(--ink\)/);
  assert.match(credit, /outline-offset:\s*1px/);
  const details = rule(html, '#credit-details');
  assert.match(details, /text-decoration:\s*underline/);
  assert.match(details, /padding:\s*6px 4px/);
});

test('the credit footer is text with a single Details button trigger, not a keyboard widget', () => {
  assert.doesNotMatch(loadlog, /credit\.tabIndex\s*=\s*0/);
  assert.doesNotMatch(loadlog, /aria-keyshortcuts/);
  assert.doesNotMatch(loadlog, /aria-description/);
  assert.doesNotMatch(loadlog, /credit\.addEventListener\(['"]keydown['"]/);
  assert.match(loadlog, /btn\.id\s*=\s*['"]credit-details['"]/);
  assert.match(loadlog, /btn\.addEventListener\(['"]click['"],\s*\(\)\s*=>\s*openDetails\(btn\)\)/);
  assert.match(loadlog, /longPress\(credit,\s*\(\)\s*=>\s*openDetails\(btn\)\)/);
  assert.match(html, /<footer id="credit">[^]*?<\/footer>/);
  assert.doesNotMatch(html.match(/<footer id="credit">[^]*?<\/footer>/)[0], /tabindex/);
});

test('the load-details log has a themed inset ring and the dialog traps Tab inside itself', async () => {
  assert.match(loadlog, /#load-details pre:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--ink, #161c28\)[^}]*outline-offset:\s*-\d+px/);
  assert.match(loadlog, /dlg\.addEventListener\(['"]keydown['"]/);
  assert.match(loadlog, /e\.key\s*!==\s*['"]Tab['"]/);
  assert.match(loadlog, /wrapTabIndex/);
  const { wrapTabIndex } = await import('../public/js/loadlog.js');
  assert.equal(typeof wrapTabIndex, 'function');
  assert.equal(wrapTabIndex(3, 4, false), 0, 'Tab from the last stop wraps to the first');
  assert.equal(wrapTabIndex(0, 4, true), 3, 'Shift+Tab from the first stop wraps to the last');
  assert.equal(wrapTabIndex(1, 4, false), 2);
  assert.equal(wrapTabIndex(2, 4, true), 1);
  assert.equal(wrapTabIndex(-1, 4, false), 0, 'focus outside the dialog enters at the first stop');
  assert.equal(wrapTabIndex(-1, 4, true), 3);
  assert.equal(wrapTabIndex(0, 0, false), -1);
});
