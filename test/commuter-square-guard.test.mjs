// Guard for the commuter-rail letter badge (#507): on every drawing, every commuter
// letter -- the big disc on the line and the small chip held beside a station name --
// must carry the square mark, and every light-rail letter must not. The square is read
// by the style from `square` (public/js/sheets/style.js, letter-square/letter-disc), so a
// dropped property or a changed `railKind === 'commuter'` branch would quietly turn
// commuter badges back into circles. DESIGN.md Principle 1 (accurate first) and
// Principle 4 (a label carries what it names): a rider must tell commuter from light
// rail by the badge's shape alone. Principle 6 (zero maintenance): the rule is derived
// from RTD's railKind, never a named route, colour or letter, so this test names none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHEETS, toPx, toLonLat, drawSheet } from '../scripts/lib/sheets.mjs';

const line = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const point = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
const all = (features) => ({ type: 'FeatureCollection', features });

// One commuter and one light-rail line share a hub, and each has a far end of its own,
// so every drawing sets both kinds of letter for both families: big discs along the
// lines, and small chips held to the hub's name. The route letters and colours are
// arbitrary -- the rule under test is the railKind, not any particular route.
function data() {
  const sheet = SHEETS.find((s) => s.id === 2);
  const origin = toPx([-105, 39.75], sheet.zoom);
  const at = (x, y) => toLonLat([origin[0] + x, origin[1] + y], sheet.zoom);
  return {
    routes: all([
      line({ mode: 'rail', route: 'A', color: '#57C1E9', slot: 0, railKind: 'commuter' }, [at(0, 0), at(600, 0)]),
      line({ mode: 'rail', route: 'C', color: '#009879', slot: 0.5, railKind: 'light' }, [at(0, 0), at(600, 150)]),
    ]),
    stations: all([
      point({ id: 1, name: 'Union Station', served: true, hub: true, lines: 'A C' }, at(0, 0)),
      point({ id: 2, name: 'East End', served: true, lines: 'A', end: true }, at(600, 0)),
      point({ id: 3, name: 'South End', served: true, lines: 'C', end: true }, at(600, 150)),
    ]),
    streets: all([]),
    terminals: null,
  };
}

test('every commuter letter is a square and every light-rail letter is not, on every drawing', () => {
  let big = 0, chip = 0;
  for (const sheet of [...SHEETS, 11, 13, 15]) {
    const where = typeof sheet === 'number' ? `zoom ${sheet}` : `sheet ${sheet.id} (z${sheet.zoom})`;
    const letters = drawSheet(data(), sheet).features.filter((f) => f.properties.kind === 'letter');
    assert.ok(letters.length > 0, `${where}: line letters are drawn`);
    for (const { properties: p } of letters) {
      if (p.route === 'A') {
        assert.equal(p.railKind, 'commuter', `${where}: the commuter letter ${p.route} keeps its family`);
        assert.equal(p.square, true, `${where}: the commuter letter ${p.route} is marked square`);
        if (p.small) chip++; else big++;
      } else {
        assert.equal(p.route, 'C', `${where}: only the two test lines letter`);
        assert.equal(p.railKind, 'light', `${where}: the light-rail letter keeps its family`);
        assert.equal(p.square, false, `${where}: the light-rail letter is not marked square`);
      }
    }
  }
  // Both emission paths must have run: the big disc on the line, and the small held chip.
  assert.ok(big > 0, 'a big commuter disc was drawn');
  assert.ok(chip > 0, 'a small held commuter chip was drawn');
});

// The SDF mask for a letter badge is built by discImage in main.js, which cannot be
// imported (it runs a browser map at load). Read the function's own source and run it,
// so a change to its square branch is measured, never a copy of it.
function fromMain(name) {
  const src = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  const m = new RegExp(`function ${name}\\(`).exec(src);
  assert.ok(m, `${name} stays in public/js/sheets/main.js`);
  let depth = 0;
  for (let i = src.indexOf('{', m.index); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(m.index, i + 1);
  }
  assert.fail(`${name} is not a complete function`);
}

const discImage = new Function(`return (${fromMain('discImage')})`)();
// A pixel's alpha at an offset from the mask's middle, in image pixels (the edge is at 192).
const alphaAt = (img, dx, dy) => {
  const c = img.width / 2;
  return img.data[(Math.round(c + dy - 0.5) * img.width + Math.round(c + dx - 0.5)) * 4 + 3];
};
const inside = (img, dx, dy) => alphaAt(img, dx, dy) >= 192;
const filled = (img) => { let n = 0; for (let i = 3; i < img.data.length; i += 4) if (img.data[i] >= 192) n++; return n; };

test('the letter-square SDF is a rounded square, not a circle', () => {
  for (const radius of [2, 3, 4]) {
    const r = radius * 2;
    const square = discImage(`letter-square-${radius}`);
    const disc = discImage(`letter-disc-${radius}`);
    assert.ok(square && disc, `both masks exist at radius ${radius}`);
    // Same extent straight out from the middle: the square is not simply bigger.
    assert.equal(alphaAt(square, r, 0), alphaAt(disc, r, 0), `radius ${radius}: the axes meet the same edge`);
    assert.equal(alphaAt(square, 0, r), alphaAt(disc, 0, r), `radius ${radius}: the axes meet the same edge`);
    // On the corner diagonal the square still fills where the circle has ended: the
    // measured difference that makes it a square, and that fails if the branch is lost.
    assert.ok(inside(square, 0.8 * r, 0.8 * r), `radius ${radius}: the square fills the corner diagonal`);
    assert.ok(!inside(disc, 0.8 * r, 0.8 * r), `radius ${radius}: the circle does not`);
    // Its corner is rounded away, not sharp: the very corner is well outside the edge.
    assert.ok(alphaAt(square, r, r) <= 175, `radius ${radius}: the square's corner is cut (${alphaAt(square, r, r)})`);
    // Symmetric across both axes.
    for (const [dx, dy] of [[0.8 * r, 0.8 * r], [0.3 * r, 0.7 * r], [0.45 * r, 0.15 * r]]) {
      const a = alphaAt(square, dx, dy);
      assert.equal(alphaAt(square, -dx, dy), a, `radius ${radius}: symmetric across x`);
      assert.equal(alphaAt(square, dx, -dy), a, `radius ${radius}: symmetric across y`);
    }
    // A square covers clearly more ground than the circle of the same radius.
    assert.ok(filled(square) > filled(disc) * 1.1, `radius ${radius}: ${filled(square)} square px > ${filled(disc)} disc px`);
  }
  assert.equal(discImage('letter-disc'), null, 'a badge id without a radius is not a mask');
});
