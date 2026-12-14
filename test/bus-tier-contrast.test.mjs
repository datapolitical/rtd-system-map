// Every bus tier's ink stands at least 3:1 against both the ground and a road
// in both themes (#585, old #34): a quieter street's line runs on the road it
// serves, and under 3:1 it read as that road, not as a route. The tier inks
// are the ones drawn from sheet 2 up (busInk at n >= 2), where a quiet street
// is a plain line in its ink over the roads the closer sheets draw; the
// opening sheets' one-pixel hairline for the same step stays nearer the
// ground on purpose (sheets.test.mjs, "the opening sheet draws its quiet
// step fainter") and is not the ink measured here. The express (rose) and
// airport (indigo) streets are drawn as bus streets of their frequency, so
// their steps are measured too. Tier order must survive the raise
// (DESIGN.md, Principle 3): each step still stands at least a quarter again
// above the one below in contrast with the ground, for every family.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PALETTES, BUS_STEP, busInk, expressInk, airportInk } from '../public/js/sheets/style.js';
import { contrast } from '../public/js/color.js';

// Line colours as RTD gives them; the bus hue is worked out from them, as the
// page does from sheets.json, and the rule must hold for the result.
const colors = ['#57C1E9', '#4E9D2D', '#F79239', '#552683', '#F6B221', '#9F26B5', '#C4D600', '#B71318', '#009DAA'];

test('every bus tier meets 3:1 against ground and road in both themes, steps still in order (#585)', () => {
  for (const theme of ['light', 'dark']) {
    const c = PALETTES[theme];
    const families = {
      bus: busInk(theme, 2, colors),
      express: expressInk(theme, 2),
      airport: airportInk(theme, 2, colors),
    };
    for (const [family, ink] of Object.entries(families)) {
      for (const cls of Object.keys(BUS_STEP)) {
        const onGround = contrast(ink[cls], c.ground);
        const onRoad = contrast(ink[cls], c.road);
        assert.ok(onGround >= 3, `${theme} ${family} ${cls} (${ink[cls]}): ${onGround.toFixed(2)}:1 against the ground, under 3:1`);
        assert.ok(onRoad >= 3, `${theme} ${family} ${cls} (${ink[cls]}): ${onRoad.toFixed(2)}:1 against a road, under 3:1`);
      }
      // Quietest to busiest: c60/c30, then c15, then c10 and better.
      const [q, m, t] = [ink.c60, ink.c15, ink.c10].map((x) => contrast(x, c.ground));
      assert.ok(m >= q * 1.25 && t >= m * 1.25,
        `${theme} ${family}: each step stands a quarter again above the one below (${[q, m, t].map((x) => x.toFixed(2))})`);
      const [qr, mr, tr] = [ink.c60, ink.c15, ink.c10].map((x) => contrast(x, c.road));
      assert.ok(qr < mr && mr < tr, `${theme} ${family}: tiers still read in order on a road (${[qr, mr, tr].map((x) => x.toFixed(2))})`);
    }
  }
});
