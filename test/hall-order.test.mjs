// Audit F2: a hall's fill/edge drawn over the bus streets sliced every street converging
// on it flat at the wall (P6: "lines that end together"; P2: readable in light and dark).
// The hall must stay under every transit line it could cut.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sheetStyle } from '../public/js/sheets/style.js';

test('hall fill and edge draw under bus and rail lines, in both themes', () => {
  for (const theme of ['light', 'dark']) {
    const ids = sheetStyle(theme).layers.map((l) => l.id);
    const at = (name) => ids.findIndex((id) => id.startsWith(name));
    assert.ok(at('hall-') > -1 && at('hall-edge-') > -1, `${theme}: hall layers present`);
    for (const line of ['bus-rim', 'bus-', 'rail-rim', 'rail-']) {
      assert.ok(at('hall-') < at(line), `${theme}: hall under ${line}`);
      assert.ok(at('hall-edge-') < at(line), `${theme}: hall-edge under ${line}`);
    }
  }
});
