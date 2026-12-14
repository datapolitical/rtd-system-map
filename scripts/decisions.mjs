// Builds docs/decision-log.md from one file per change in docs/decisions/.
// Each entry file is named YYYY-MM-DD-<issue or branch>.md (the pre-2026-12-15
// log is archived whole in 0000-to-2026-12-14.md). Newest first. The built
// file is git-ignored; nothing may edit it by hand.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const NAME_RE = /^\d{4}-\d{2}-\d{2}-[\w][\w.-]*\.md$/;
const ARCHIVE_RE = /^0000-.*\.md$/;

export function isEntryName(name) {
  return NAME_RE.test(name) || ARCHIVE_RE.test(name);
}

// Sort newest first: the date prefix descending, then name descending so
// same-day files have a stable order. The 0000- archive sorts last.
export function sortNames(names) {
  return [...names].sort((a, b) => (b < a ? -1 : b > a ? 1 : 0));
}

function bodyOf(text) {
  // Drop a leading "## Decision log" heading (present in the archive) and
  // the blank lines after it; the builder writes the heading itself.
  return text.replace(/^## Decision log\r?\n(?:\r?\n)*/, '').replace(/\s+$/, '');
}

export function buildLog(dir) {
  const names = existsSync(dir) ? readdirSync(dir).filter(isEntryName) : [];
  const parts = sortNames(names).map(n => bodyOf(readFileSync(join(dir, n), 'utf8'))).filter(Boolean);
  return `## Decision log\n\n${parts.join('\n')}${parts.length ? '\n' : ''}`;
}

export function warnBadNames(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(n => n.endsWith('.md') && !isEntryName(n));
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'docs', 'decisions');
const out = join(root, 'docs', 'decision-log.md');
const bad = warnBadNames(dir);
for (const n of bad) console.error(`decisions: ignoring badly named file ${n} (want YYYY-MM-DD-<issue-or-branch>.md)`);
writeFileSync(out, buildLog(dir));
console.log(`Built docs/decision-log.md from ${dir}`);
