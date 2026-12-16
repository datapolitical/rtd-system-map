# The bridge-under halo ends at the rail rim, not past it

Audit F4 (line audit, #541): where a bus street passes under rail, a band of
ground showed between the bus ink and the rail ink wider than the rail line
itself. Measured on the pre-fix drawing at Decatur–Federal (Empower framing,
iPhone-14 Chromium at device scale 3, light and dark): 26 device px (8.7 CSS px)
above the W line and 24–25 (8.0–8.3 CSS) below, against a rail ink only
18–19 device px (6 CSS) wide — the gap was wider than the line it separated.

Two things stacked at the crossing. The `bridge-under` halo
(`public/js/sheets/style.js`) ended in a round cap, which ran half the halo's
width (≈ (rail width + 1.6) / 2 ≈ 3.6 CSS px) past the span end along the bus
street, on top of the span's own air. The span air itself
(`scripts/lib/sheets.mjs`, `bridgeCrossings`) was `railW / 2 + gap + 2.5`.

Fix, crossings only: the halo cap becomes butt (`FLAT`), so it ends exactly where
the span ends, and the span air drops from +2.5 to +0.5. The ground between bus
ink and rail ink is then the rail rim's own `gap` plus half a pixel — the rim
alone. The rail rim still separates the tracks and cuts the crossing bus cleanly.

Measured after, the same frames and method: 9 device px (3.0 CSS) above and 8
(2.7 CSS) below, against 8.7 / 8.0 CSS before; the rail ink is unchanged at
18–19 device px. At Union the same ground band visibly tightens around the
multi-line corridor (inspected; a single gap number is not meaningful across
four parallel rail bands).

Principles: P5 "The map is calm, not crowded" — the wide ground band was a mark
the rider does not need; P6 "The map looks designed by a person" — even packs,
lines that end together; P2 readable in light and dark at phone size (the rail
rim still separates the tracks). Nothing a rider acts on changes (P1): the same
crossings, order and lines; only the ground shown at a crossing shrinks.

Evidence: `test/bridge.test.mjs` (the span ends at the rail rim + 0.5 air, and
the under halo's cap is butt); own-build captures `qa/f4-halo/` (Empower/Union,
light and dark, before `db7a0b69` vs after `ec53c8eb`, rebuilt from source —
`sheets.mjs` + `tiles.mjs` + `bundle-first.mjs` over the live build's data, not
the live build's own sheets or bundle) with the gap measured per theme. The
committed first-frame bundle `public/js/sheets/first.js` is rebuilt so the cap
change actually ships (#587).
