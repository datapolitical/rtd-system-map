// #929: on a phone the chrome left a narrow map window. The search bar and
// mode control at the top and the controls and credit at the bottom took 268
// of 844 px, because the empty Live status kept a block and the locate/Key
// buttons stood in a second row above the zoom steps and theme button.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

// The declared value of `prop` in the first rule for `sel`, e.g. cssValue('#steps', 'bottom').
function cssValue(sel, prop) {
  const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = html.match(new RegExp(`(?:^|\\n)[ \\t]*${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(rule, `${sel} rule in index.html`);
  const value = rule[1].match(new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`));
  assert.ok(value, `${sel} ${prop} in index.html`);
  return value[1].trim();
}

// Evaluates the px arithmetic the layout uses (max, calc, env, and var of
// other px values), with the safe-area insets at 0 as in a phone browser.
function px(expr, vars = {}) {
  let s = expr;
  for (const [name, value] of Object.entries(vars)) s = s.replaceAll(`var(${name})`, `${value}px`);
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
