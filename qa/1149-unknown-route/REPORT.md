# #1149: a deep link naming a route the map doesn't draw

The address `#14/39.75430/-105.00178/bus/NOPE99` names a route the sheets do not
draw. It must say so, naming the route, instead of opening a blank map with no
message. Found by the deep-link audit ([qa/deep-links/REPORT.md](../deep-links/REPORT.md),
"An id that names nothing"): the card stayed shut and no message named NOPE99.

## What was measured (2026-12-22, this branch)

- Real RTD data on disk, Chromium (Playwright), phone profile 390 x 844 CSS px at
  2x, touch, light and dark, service workers blocked.
- Cold visit of the address above (a fresh page load, the issue's repro):

| Code | Light | Dark | Card |
| --- | --- | --- | --- |
| before (`3ffffa2c5`, the base of the fix) | ❌ `light-before.png` | ❌ `dark-before.png` | shut: no message, nothing names NOPE99 |
| after (this build) | ✅ `light-after.png` | ✅ `dark-after.png` | “Route NOPE99 isn’t on this map · It may have been removed or renamed. Search for what runs there now.” |

The after card keeps the view and drops the unknown route from the address
(`#14/39.75430/-105.00178`), as the in-place case already did.

The same card opens for a rail line (`rail/QQQ`: “QQQ Line isn’t on this map”),
in Live mode, on a Sunday, at zooms 10 and 16, and for lower-case or spaced ids.
The card is drawn in both themes, readable over the map (see the pictures).

## Where the fix lives

The production fix is already on main: `fix(1118)` in #1150
(`unknownCard` in `public/js/sheets/pick.js`, `applyAddressPick` in
`public/js/sheets/main.js`). It was merged under #1118 and did not close this
issue. This branch adds the missing cold-link regression to `qa/sheets.mjs`
(the existing `#138` check only edits the address in place after the map has
loaded) and these before/after captures.

Run it: `npm run dev`, then `node qa/sheets.mjs http://127.0.0.1:8788`.
