// The element main.js hands initSearch as `root` must be the search form itself: box.js looks up
// .pop, the listbox, .empty and the status line inside it and listens for `submit` on it. A child
// such as `.bar` holds none of those, and search then throws on first use (review of #296).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const main = read('../public/js/sheets/main.js');
const box = read('../public/js/search/box.js');
const html = read('../public/index.html');

test('initSearch is given the #finder form, which holds everything box.js looks up', () => {
  const name = main.match(/initSearch\(\{ root: (\w+)/)?.[1];
  assert.ok(name, 'main.js calls initSearch with a root');
  const selector = main.match(new RegExp(`const ${name} = document\\.querySelector\\('([^']+)'\\)`))?.[1];
  assert.equal(selector, '#finder', `root is ${selector}`);
  const form = html.match(/<form id="finder"[\s\S]*?<\/form>/)?.[0];
  assert.ok(form, 'index.html has form#finder');
  const wants = [...box.matchAll(/root\.querySelector\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(wants.length >= 6, `box.js looks up ${wants.join(', ')}`);
  const present = {
    input: /<input\b/, '.clear': /class="[^"]*\bclear\b/, '.pop': /class="[^"]*\bpop\b/,
    '[role="listbox"]': /role="listbox"/, '.empty': /class="[^"]*\bempty\b/, '[role="status"]': /role="status"/,
  };
  for (const q of wants) assert.ok(present[q]?.test(form), `form#finder holds ${q}`);
  // .bar is inside the form but holds neither the pop-up nor the status line.
  const bar = form.match(/<div class="bar">[\s\S]*?<\/div>\s*<div class="pop"/)?.[0] ?? '';
  assert.ok(!/class="pop"[^>]*>[\s\S]*class="pop"/.test(bar) && !/role="listbox"/.test(bar));
});
