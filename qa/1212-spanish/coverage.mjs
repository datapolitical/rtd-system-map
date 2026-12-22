import { readFile, readdir } from 'node:fs/promises';
import { translateString } from '../../public/js/lang.js';
const files = [];
for (const f of await readdir('public/js', { recursive: true })) if (f.endsWith('.js') || f.endsWith('.mjs')) files.push(`public/js/${f}`);
files.push('public/index.html');
const lits = new Set();
for (const f of files) {
  const src = await readFile(f, 'utf8');
  for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\]){2,300})\1/g)) {
    const s = m[2];
    if (!/[A-Za-z]/.test(s) || !/\s/.test(s)) continue;
    if (/^[\w-]+$/.test(s)) continue;
    if (/[<>{}$;=|\\]|https?:|^\/|^\.|\breturn\b|\bfunction\b|\bconst\b|\bimport\b/.test(s)) continue;
    lits.add(s);
  }
}
const html = await readFile('public/index.html', 'utf8');
for (const m of html.matchAll(/>([^<>{}]{2,300})</g)) {
  const s = m[1].replace(/\s+/g, ' ').trim();
  if (/[A-Za-z]/.test(s) && /\s/.test(s)) lits.add(s);
}
for (const m of html.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]{2,300})"/g)) lits.add(m[1]);
const unchanged = [...lits].filter((s) => translateString('es', s) === s).sort();
console.log(JSON.stringify(unchanged, null, 0));
console.error(`${unchanged.length} unchanged of ${lits.size}`);
