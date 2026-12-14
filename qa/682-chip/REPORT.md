#682: Wheat Ridge/Ward Road G chip over "Jefferson CO" at the rested whole-district zoom

Before (both themes, #8.3738/39.7775/-105.07284, 390x844 Chromium): the orange G chip
centred on Wheat Ridge/Ward Road covers the final O of "Jefferson CO" — it reads
"Jefferson C[G]". Sheet-0 diagnostic on the pre-fix build: Jefferson text right edge
+32.8px from its station, G disc left edge +36.74px at build zoom (4px clear); at the
rested scale 0.770 the ground offset shrinks to +32.3px, so the disc (r5.2, fixed px)
lands ~5.7px onto the O.

Fix (`scripts/lib/sheets.mjs`, `placeNames`): predict each far end's held chip discs
(centred on its station, or its pointing place) and cost any candidate whose swept
(lowestScale) text box meets another mark's disc at swept scale — centre expanded
from its station by 1/lowestScale, radius r/lowestScale. The chip and station never
move; the name moves (1000 per meeting disc plus cover depth) or drops.

After (same camera, both themes): Jefferson CO's name moves below its own station,
fully readable; the G chip stays on Wheat Ridge/Ward Road and its name is unchanged
in place on the line. Still clear at zoom 8.15 (after-issuelow-*).

Held-out place (Lincoln/RidgeGate Parkway, z8.6 and z8.15, both themes): names and
T/E/R chips unchanged and clear of each other's glyphs before and after.

Test: `test/sheets.test.mjs` "on the whole district a name moves or drops where a
neighbouring end chip sweeps onto it (#682)" — fails before (swept assertion), passes
after. Full `npm test`: 1792 tests, 1788 pass, 1 fail, 3 skipped. The one failure
(lettering-plan "W 53rd Ave" carry, a real-data test) also fails with this fix
reverted on the same rebuilt data, so it is pre-existing here, not from this change.

Pictures are 390x844 CSS px at deviceScaleFactor 2, real RTD data rebuilt from
`public/data` (sheet-0 redrawn; tiles recut).
