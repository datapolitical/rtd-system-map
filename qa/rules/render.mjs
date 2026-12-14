// The table block of qa/rules/rules.md, from qa/rules/registry.mjs.
//
//   node qa/rules/render.mjs          print the block
//   node qa/rules/render.mjs --write  rewrite rules.md's block in place
//   node qa/rules/render.mjs --check  exit 1 if rules.md is out of date (test/rules-registry.test.mjs does this)
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { renderRules } from './registry.mjs';

export const BEGIN = '<!-- rules:begin (generated from registry.mjs; node qa/rules/render.mjs --write rewrites it) -->';
export const END = '<!-- rules:end -->';

/** The text between the marker lines in rules.md, trimmed, or null when they are missing or out of order. */
export function blockIn(md) {
  const begin = md.indexOf(BEGIN), end = md.indexOf(END);
  if (begin < 0 || end < begin) return null;
  return md.slice(begin + BEGIN.length, end).trim();
}

/** The whole file with its block replaced by the registry's rendering. */
export function syncText(md, rules = renderRules()) {
  const begin = md.indexOf(BEGIN), end = md.indexOf(END);
  if (begin < 0 || end < begin) throw new Error('rules.md has no rules:begin/rules:end block');
  return md.slice(0, begin) + BEGIN + '\n' + rules.trim() + '\n' + md.slice(end);
}

const FILE = new URL('./rules.md', import.meta.url);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const md = await readFile(FILE, 'utf8');
  const next = syncText(md);
  if (process.argv.includes('--write')) { await writeFile(FILE, next); console.log('rules.md: block rewritten'); }
  else if (process.argv.includes('--check')) {
    if (next !== md) { console.error('rules.md is out of date: run node qa/rules/render.mjs --write'); process.exitCode = 1; }
    else console.log('rules.md is up to date');
  } else process.stdout.write(renderRules());
}
