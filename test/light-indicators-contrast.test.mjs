// Issue #975: light-theme contrast of the mode ring, the Live dots and the
// credit footer. The CSS tokens are read from public/index.html and resolved
// the way a browser paints them: color-mix over transparent is an alpha
// colour, painted over the surface behind it (the card, the pressed button's
// fill, or the map under the credit). Contrast is the WCAG 2.x ratio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function rulesFor(selector) {
  const re = new RegExp(`(?:^|\\n)[ \\t]*${escapeRegExp(selector)}\\s*\\{([^}]*)\\}`, 'g');
  return [...html.matchAll(re)].map((m) => m[1]);
}
function declarations(block) {
  const out = {};
  for (const part of block.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key && value) out[key] = value;
  }
  return out;
}
function rule(selector, theme) {
  const blocks = rulesFor(selector).map(declarations);
  if (theme === 'dark') blocks.push(...rulesFor(`:root[data-theme="dark"] ${selector}`).map(declarations));
  return Object.assign({}, ...blocks);
}

const vars = {};
for (const block of rulesFor('html')) Object.assign(vars, declarations(block));
for (const block of rulesFor(':root')) Object.assign(vars, declarations(block));
const lightVars = { ...vars };
for (const block of rulesFor(':root[data-theme="dark"]')) Object.assign(vars, declarations(block));
const darkVars = { ...vars };
const varsFor = (theme) => (theme === 'dark' ? darkVars : lightVars);

function parseColor(value, theme, where) {
  const vars = varsFor(theme);
  const expand = (s) => s.replace(/var\((--[a-z0-9-]+)\)/gi, (_, name) => {
    assert.ok(name in vars, `${where}: ${name} is not declared in the ${theme} theme`);
    return expand(vars[name]);
  });
  const text = expand(value.trim()).replace(/\s+/g, ' ');
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{6})$/i.exec(text);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  m = /^color-mix\(in srgb, (.+?) ([0-9.]+)%, transparent\)$/i.exec(text);
  if (m) {
    const inner = parseColor(m[1], theme, where);
    const pct = Number(m[2]) / 100;
    assert.ok(pct >= 0 && pct <= 1, `${where}: color-mix percent ${m[2]}`);
    return { ...inner, a: inner.a * pct };
  }
  throw new Error(`${where}: unsupported colour "${value}" (expanded to "${text}")`);
}

const over = (fg, bg) => ({
  r: fg.a * fg.r + (1 - fg.a) * bg.r,
  g: fg.a * fg.g + (1 - fg.a) * bg.g,
  b: fg.a * fg.b + (1 - fg.a) * bg.b,
  a: 1,
});
const luminance = ({ r, g, b }) => {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function surfaces(theme) {
  const card = parseColor(varsFor(theme)['--card'], theme, `${theme} --card`);
  const pressedRule = rule('#mode-control button[aria-pressed="true"]', theme);
  const pressedInk = parseColor(pressedRule.background, theme, `${theme} pressed background`);
  const pressed = over(pressedInk, card);
  const ringRaw = /inset\s+0\s+0\s+0\s+1\.5px\s+(.+)$/.exec(pressedRule['box-shadow'] ?? '');
  assert.ok(ringRaw, `${theme}: the pressed mode button draws an inset ring`);
  const ring = parseColor(ringRaw[1], theme, `${theme} pressed ring`);
  const ground = parseColor(varsFor(theme)['--ground'], theme, `${theme} --ground`);
  const note = parseColor(varsFor(theme)['--note'], theme, `${theme} --note`);
  return { card, pressed, ring, ground, note };
}

for (const theme of ['light', 'dark']) {
  test(`${theme}: pressed mode ring stands 3:1 against the card`, () => {
    const { card, ring } = surfaces(theme);
    const onCard = over(ring, card);
    assert.ok(contrast(onCard, card) >= 3,
      `${theme}: ring ${JSON.stringify(ring)} over the card is ${contrast(onCard, card).toFixed(2)}:1, under 3:1`);
  });

  test(`${theme}: the pressed Live dot and the card's live-departure dots stand 3:1`, () => {
    const { card, pressed } = surfaces(theme);
    const liveDot = parseColor(rule('#live-button[aria-pressed="true"]::before', theme).background, theme, `${theme} Live dot`);
    const onPressed = over(liveDot, pressed);
    const onCard = over(liveDot, card);
    assert.ok(contrast(onPressed, pressed) >= 3,
      `${theme}: Live dot ${JSON.stringify(liveDot)} on the pressed button is ${contrast(onPressed, pressed).toFixed(2)}:1, under 3:1`);
    assert.ok(contrast(onCard, card) >= 3,
      `${theme}: Live dot on the card is ${contrast(onCard, card).toFixed(2)}:1, under 3:1`);
    const cardDot = parseColor(rule('#card .next time.live::before', theme).background, theme, `${theme} card live dot`);
    const onDeparture = over(cardDot, card);
    assert.ok(contrast(onDeparture, card) >= 3,
      `${theme}: live-departure dot ${JSON.stringify(cardDot)} on the card is ${contrast(onDeparture, card).toFixed(2)}:1, under 3:1`);
  });

  test(`${theme}: the credit text meets 4.5:1 over its painted background`, () => {
    const { ground, note } = surfaces(theme);
    const credit = rule('#credit', theme);
    const bg = parseColor(credit.background, theme, `${theme} credit background`);
    if (theme === 'light') {
      assert.equal(bg.a, 1, 'the light credit ground is opaque, so map features cannot show through under the text');
    }
    const ratio = contrast(note, over(bg, ground));
    assert.ok(ratio >= 4.5, `${theme}: credit ${JSON.stringify(note)} on ${JSON.stringify(over(bg, ground))} is ${ratio.toFixed(2)}:1, under 4.5:1`);
  });
}
