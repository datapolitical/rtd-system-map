#!/usr/bin/env node
// Validate the operations catalogue and coverage matrix, and keep
// qa/operate/COVERAGE.md in step with the committed evidence.
//
//   npm run check:operate            # validate; fail if the page is stale
//   npm run check:operate -- --write # rewrite COVERAGE.md after a change
//
// No browser, no public/data, no network. The page is derived from the
// registry, the pins and plants, the baselines and the command catalog.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildMatrix, loadEvidence, renderCommands, renderMatrix, validate } from './coverage.mjs';

const pages = [
  { name: 'COVERAGE.md', url: new URL('./COVERAGE.md', import.meta.url) },
  { name: 'COMMANDS.md', url: new URL('./COMMANDS.md', import.meta.url) },
];
const args = new Set(process.argv.slice(2));
const write = args.has('--write');

const ev = await loadEvidence();
const matrix = await buildMatrix(ev);
const errors = validate(matrix, ev);
const text = [renderMatrix(matrix), renderCommands()];

if (errors.length) {
  console.error(`The coverage index is inconsistent (${errors.length}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exitCode = 1;
} else {
  for (const [i, page] of pages.entries()) {
    const out = fileURLToPath(page.url);
    if (write) {
      await writeFile(out, text[i]);
      console.log(`Wrote ${out}.`);
    } else {
      let current = null;
      try {
        current = await readFile(out, 'utf8');
      } catch {}
      if (current !== text[i]) {
        console.error(`${page.name} is out of date: run npm run check:operate -- --write`);
        process.exitCode = 1;
      }
    }
  }
}

const { rules, evidence } = matrix;
const count = (s) => rules.filter((r) => r.state === s).length;
console.log(
  [
    `${rules.length} rules`,
    `${rules.filter((r) => r.check).length} checked`,
    `${count('proven-fires')} proven`,
    `${count('proven-quiet-only')} quiet-only`,
    `${count('unproven')} unproven`,
    `${count('no-check-yet')} no-check-yet`,
    `fingerprint ${evidence.fingerprint}`,
  ].join('; '),
);
if (process.exitCode) process.exit(process.exitCode);
