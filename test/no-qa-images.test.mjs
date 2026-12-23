import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

// Captures stay out of Git (CLAUDE.md, "Captures stay out of Git"). They made
// qa/ about 1.2 GiB of a 1.24 GiB tree. A picture under qa/ is attached to the
// review or the pull request instead; the scripts, JSON and notes that made it
// are what get committed. The one exception is qa/classic/, whose Playwright
// toHaveScreenshot baselines (qa/classic/checks/visual.spec.mjs) are the
// expected picture the check compares against.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const IMAGE = /\.(png|jpe?g|webp)$/i;
const EXCEPTIONS = ['qa/classic/'];

export const strayImages = (files) =>
  files.filter((f) => f.startsWith('qa/') && IMAGE.test(f) && !EXCEPTIONS.some((e) => f.startsWith(e)));

const tracked = () =>
  execFileSync('git', ['ls-files', '-z', '--', 'qa'], { cwd: root, maxBuffer: 64 * 1024 * 1024 })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);

test('the rule finds a capture and spares the classic baselines', () => {
  assert.deepEqual(strayImages(['qa/1213-route-lines/after/a.PNG', 'qa/x/b.webp', 'qa/classic/checks/visual.spec.mjs-snapshots/c.png', 'qa/x/notes.md', 'public/icon.png']),
    ['qa/1213-route-lines/after/a.PNG', 'qa/x/b.webp']);
});

test('no capture under qa/ is tracked outside qa/classic/', () => {
  const stray = strayImages(tracked());
  assert.equal(stray.length, 0, `Captures stay out of Git; attach them to the review instead (CLAUDE.md). Tracked: ${stray.slice(0, 10).join(', ')}${stray.length > 10 ? ` and ${stray.length - 10} more` : ''}`);
});
