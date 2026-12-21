// Issue #976: the Key is a disclosure over the whole page, so Escape must close
// it wherever the focus is (the audit pressed it on #network-button and the panel
// stayed open), and the focus goes back to the Key button. main.js cannot be
// imported in a unit test, so the wiring is read from the source, as the other
// main.js checks do.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');

test('Escape closes the Key from anywhere and gives the focus back to its button (#976)', () => {
  assert.match(main, /addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape' && keyOpen\) setKeyOpen\(false\); \}\);/,
    'a page-wide keydown, not one on the panel');
  assert.doesNotMatch(main, /keyPanel\.addEventListener\('keydown'/, 'the panel-only handler was the fault');
  assert.match(main, /function setKeyOpen[\s\S]*?else if \(focus\) keyToggle\.focus\(\{ preventScroll: true \}\);/,
    'closing gives the focus back to #key-toggle');
});
