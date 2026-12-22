// #929: on a phone the chrome left a narrow map window. The search bar and
// mode control at the top and the controls and credit at the bottom took 268
// of 844 px, because the empty Live status kept a block and the locate/Key
// buttons stood in a second row above the zoom steps and theme button.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const STYLE = html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');

// The declared value of `prop` in the first rule for `sel`, e.g. cssValue('#steps', 'bottom').
// A rule's selector may be a list (#card, #card.list); `sel` must be one item of it, exactly.
function cssValueIn(css, sel, prop) {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1].split(',').some((s) => s.trim() === sel)) continue;
    const value = m[2].match(new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`));
    if (value) return value[1].trim();
  }
  assert.fail(`${sel} ${prop} in the CSS`);
}
const cssValue = (sel, prop) => cssValueIn(STYLE, sel, prop);

// The first @media block whose condition is exactly `query`, e.g. the rules of
// media('(max-width: 350px)').
function media(query) {
  const at = STYLE.indexOf(`@media ${query} {`);
  assert.ok(at >= 0, `@media ${query} in index.html`);
  let depth = 0;
  for (let i = STYLE.indexOf('{', at); i < STYLE.length; i++) {
    if (STYLE[i] === '{') depth++;
    else if (STYLE[i] === '}' && --depth === 0) return STYLE.slice(at, i + 1);
  }
  assert.fail(`@media ${query} is not closed`);
}

// Evaluates the px arithmetic the layout uses (max, calc, env, and var of
// other px values), with the safe-area insets at 0 as in a phone browser.
function px(expr, vars = {}) {
  let s = expr;
  for (const [name, value] of Object.entries(vars)) s = s.replaceAll(`var(${name})`, `${value}px`);
  // A var with a fallback, like var(--card-lift, 0px), when no value is given.
  s = s.replace(/var\(--[a-z-]+,\s*([^)]+)\)/g, '$1');
  s = s.replace(/env\([^)]*\)/g, '0px').replace(/calc\(/g, '(').replace(/\bmax\(/g, 'Math.max(');
  s = s.replace(/([0-9.]+)px/g, '$1');
  assert.match(s, /^[0-9.()+\-*/\s,Math.max]+$/, `only px arithmetic in ${expr}`);
  return Function(`return (${s})`)();
}

test('phone chrome leaves more than 644 of 844 px to the map', () => {
  const H = 844;
  const top = px(cssValue('html', '--top'));
  const under = px(cssValue('html', '--under'), { '--top': top });
  const mode = px(cssValue('#mode-control', 'padding')) * 2 + px(cssValue('#mode-control button', 'min-height'));
  const topChrome = under + mode;
  const row = Math.max(...['#steps', '#locate-wrap', '#key-toggle'].map((sel) => px(cssValue(sel, 'bottom'))));
  const bottomChrome = row + 44;
  assert.ok(topChrome + bottomChrome <= 200,
    `chrome ${topChrome} top + ${bottomChrome} bottom = ${topChrome + bottomChrome} px of ${H}`);
});

test('the empty Live status holds no room on the map', () => {
  assert.match(html, /#live-status:empty\s*\{[^}]*display:\s*none/);
});

test('locate and Key share the zoom steps\' row', () => {
  const row = px(cssValue('#steps', 'bottom'));
  assert.equal(px(cssValue('#locate-wrap', 'bottom')), row);
  assert.equal(px(cssValue('#key-toggle', 'bottom')), row);
  assert.equal(px(cssValue('#key-panel', 'bottom')), row + 52, 'the panel opens above the row');
});

// #1164: small phones and landscape.
test('the Key pill drops its word on the narrowest phones, so the bottom row fits 320', () => {
  // Row widths at 320 from the rules: 12 + steps 3*44 + 8 + locate 44 + 8 + Key + 8 + theme 44 + 12.
  const steps = 3 * px(cssValue('#steps button', 'width'));
  const key = px(cssValue('#key-toggle', 'padding').split(' ').at(-1)) * 2 + 18; // icon 18 px + padding
  const row = 12 + steps + 8 + 44 + 8 + key + 8 + 44 + 12;
  assert.ok(row <= 320, `row ${row} px at 320`);
  const narrow = media('(max-width: 350px)');
  assert.equal(cssValueIn(narrow, '#key-toggle .key-text', 'display'), 'none');
  assert.match(html, /<span class="key-text">Key<\/span>/);
});

test('the Key panel opens clear of the mode control on a phone on its side', () => {
  const short = media('(min-width: 640px) and (max-height: 480px)');
  assert.equal(cssValueIn(short, '#key-panel', 'left'), 'auto');
  assert.match(cssValueIn(short, '#key-panel', 'right'), /safe-area-inset-right/);
});

test('a card stops under the mode control, however tall its content', () => {
  // The base rule (wide screens) and the narrow-phone rule, each with its own bottom and a height
  // where it applies: a card's top must stay 8 px under the mode control (bottom 116).
  for (const [css, bottom, heights] of [[STYLE, 84, [390, 844]], [media('(max-width: 520px)'), 96, [568, 844]]]) {
    const cap = cssValueIn(css, '#card', 'max-height');
    assert.match(cap, /var\(--under\)/, "the card's top follows the mode control");
    for (const h of heights) {
      const top = h - bottom - px(cap.replaceAll('100dvh', `${h}px`), { '--under': 66 });
      assert.ok(top >= 116 + 8, `card top ${top} at height ${h} is under the mode control (bottom 116)`);
    }
  }
});

test('Go lifts the locate controls only for the list it shows', () => {
  // With no list there is nothing to clear; a standing lift pushed the status into the
  // top status stack on a short landscape phone (#1164). go-view.js sets the real height.
  assert.equal(px(cssValue('html.go', '--go-lift')), 0, 'no lift until the list is up');
});

test('Go keeps the locate status above its button', () => {
  const row = px(cssValue('html.go #locate-wrap', 'bottom'), { '--go-lift': 150 });
  const status = px(cssValue('html.go #locate-status', 'bottom'), { '--go-lift': 150 });
  assert.equal(status - row, 52, 'the status sits 52 px above the row, as outside Go');
  const narrow = media('(max-width: 520px)');
  const rowN = px(cssValueIn(narrow, 'html.go #locate-wrap', 'bottom'), { '--go-lift': 150 });
  const statusN = px(cssValueIn(narrow, 'html.go #locate-status', 'bottom'), { '--go-lift': 150 });
  assert.equal(statusN - rowN, 52, 'the same on narrow phones');
});

// #1204: the credit line was taller than its box at 320 px and in landscape
// (scrollHeight 34 vs 30, 21 vs 17): the Details button keeps 6 px of vertical
// padding for a thumb, and its border box reaches below the line box, so the
// credit's ground band stopped short of its own content.
const sides = (value) => {
  const v = value.split(/\s+/);
  const [top, right = top, bottom = top, left = right] = v;
  return { top, right, bottom, left };
};

test('the credit ground band covers its Details button', () => {
  const band = sides(cssValue('#credit', 'padding'));
  // The credit's own rule; a missing margin shorthand is zero (the old rule had only margin-left).
  const creditRule = STYLE.match(/#credit\s*\{([^}]*)\}/)[1];
  const pull = sides(creditRule.match(/(?:^|;)\s*margin:\s*([^;]+)/)?.[1] ?? '0px');
  const button = sides(cssValue('#credit-details', 'padding'));
  // The button's margin box is its line box; its border box reaches padding-bottom below it.
  // The band reaches padding-bottom plus the (negative) bottom margin below the line box.
  const reach = px(band.bottom) - px(pull.bottom);
  assert.ok(reach >= px(button.bottom),
    `the band reaches ${reach} px under the line box, the button's box ${px(button.bottom)} px`);
});

test('the Go line is only for screen readers while the list says it', () => {
  const rule = html.match(/#go-line\.sr\s*\{([^}]*)\}/);
  assert.ok(rule, '#go-line.sr rule in index.html');
  assert.match(rule[1], /width:\s*1px/);
  assert.match(rule[1], /height:\s*1px/);
  assert.match(rule[1], /background:\s*none/);
});
