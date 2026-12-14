import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Importing the module runs its CLI footer (writes the real log next to the
// repo); that is harmless and proves the CLI path works.
import { buildLog, sortNames, isEntryName } from '../scripts/decisions.mjs';

function dirWith(files) {
  const d = mkdtempSync(join(tmpdir(), 'decisions-'));
  for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c);
  return d;
}

test('newest first, archive last', () => {
  const d = dirWith({
    '0000-to-2026-12-14.md': '## Decision log\n\n- 2026-01-01: old.\n',
    '2026-12-10-a.md': '- 2026-12-10: middle.\n',
    '2026-12-14-b.md': '- 2026-12-14: newest.\n',
  });
  const log = buildLog(d);
  assert.ok(log.indexOf('newest.') < log.indexOf('middle.'));
  assert.ok(log.indexOf('middle.') < log.indexOf('old.'));
  assert.match(log, /^## Decision log$/m);
});

test('old content preserved byte-for-byte with only the archive', () => {
  const archive = readFileSync(new URL('../docs/decisions/0000-to-2026-12-14.md', import.meta.url), 'utf8');
  const d = dirWith({ '0000-to-2026-12-14.md': archive });
  assert.equal(buildLog(d), archive.endsWith('\n') ? archive : archive + '\n');
});

test('empty folder yields just the heading', () => {
  assert.equal(buildLog(dirWith({})), '## Decision log\n\n');
  assert.equal(buildLog(join(tmpdir(), 'no-such-decisions-dir')), '## Decision log\n\n');
});

test('file naming', () => {
  assert.ok(isEntryName('2026-12-14-issue-123.md'));
  assert.ok(isEntryName('2026-12-14-mini-decisions-folder.md'));
  assert.ok(isEntryName('0000-to-2026-12-14.md'));
  assert.ok(!isEntryName('notes.md'));
  assert.ok(!isEntryName('2026-12-14.md'));
  assert.ok(!isEntryName('2026-1-4-x.md'));
  assert.deepEqual(sortNames(['2026-12-10-a.md', '0000-x.md', '2026-12-14-b.md']),
    ['2026-12-14-b.md', '2026-12-10-a.md', '0000-x.md']);
});

test('badly named files are ignored, entries keep their wrapping', () => {
  const d = dirWith({
    '2026-12-14-x.md': '- 2026-12-14: one\n  wrapped line.\n',
    'scratch.md': '- should not appear\n',
  });
  const log = buildLog(d);
  assert.match(log, /one\n {2}wrapped line\./);
  assert.doesNotMatch(log, /should not appear/);
});
