import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PALETTES } from '../public/js/sheets/style.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('theme-color is a light/dark media pair in the themes\' own grounds', async () => {
  const html = await read('public/index.html');
  const tags = [...html.matchAll(/<meta name="theme-color" content="(#[0-9a-f]{6})" media="\(prefers-color-scheme: (light|dark)\)">/g)]
    .map((m) => ({ content: m[1], media: m[2] }));
  assert.deepEqual(tags, [
    { content: PALETTES.light.ground, media: 'light' },
    { content: PALETTES.dark.ground, media: 'dark' },
  ]);
});

test('the page\'s ground tokens are the palettes\' grounds', async () => {
  const html = await read('public/index.html');
  const rules = {
    light: /:root \{ color-scheme: light; --ground: (#[0-9a-f]{6});/,
    dark: /:root\[data-theme="dark"\] \{ color-scheme: dark; --ground: (#[0-9a-f]{6});/,
  };
  for (const theme of ['light', 'dark']) assert.equal(html.match(rules[theme])?.[1], PALETTES[theme].ground, theme);
});

test('the sharing doc names the picture the page serves', async () => {
  const doc = await read('docs/sharing.md');
  const html = await read('public/index.html');
  assert.match(html, /property="og:image" content="https:\/\/[^"?]*og\.png/);
  assert.match(doc, /`public\/og\.png`/);
  assert.match(doc, /`docs\/social-preview\.png` is a separate designed card/);
});
