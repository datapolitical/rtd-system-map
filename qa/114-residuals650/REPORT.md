# #114 still-real LOW items 16, 21(edge), 33(W), 39 + item 12 residual — session 650

Adjudication source: comment 7742136252 on #114 (2026-12-15). Reproduced on current
main (base edbbf0ff's parent chain) with `capture.mjs` here (402x655 + 390x844 openings,
Union z10.25, US-36 z11, Boulder z10, whole-district z8.75; both themes). Before PNGs in
this folder; after PNGs in `after/` (read personally, noted below the table).

Principles (docs/principles.md): "six priorities in order: accuracy, use, frequency,
label ownership, calm, and looking designed"; #2 "It is a pleasure to use, and everything
can be read"; #4 "Every label clearly belongs to one thing. A label that can't be tied to
its line or place at a glance is dropped, not nudged"; #5 "The map is calm, not crowded."

| Item | Fault (before, read myself) | Fix | After (read myself) |
|---|---|---|---|
| 21 edge / 33 W | W line-letter disc half-clipped at the left edge and R disc clipped at the right edge of the 402x655 opening (both themes). | Build drops opening-sheet discs inside the opening-edge band (`dropOpeningEdgeDiscs`, scripts/lib/sheets.mjs): dropped, not nudged (P4). Interior discs unchanged. | After (402x655 dark+light, read personally): no half W disc at the left edge and no clipped R disc at the right; lines enter the edge clean. |
| 16 | FF/US-36 solid pink line with a thin pale dash parallels B/G north of the hub and reads as a fifth rail despite the dash. | Marked dash wider and longer (`MARKED_DASH` 0.24 of rail width, [4,3]): the designed bus-spine treatment now reads at the opening sheet (P2). | After (opening + US-36 z11, read personally): pale dash visibly wider/longer down the pink spine in both themes; the line reads as a bus spine beside B/G, not a fifth rail. |
| 39 | Repeated on-line FF shields along US-36 read as knots/station marks. | Shield spacing doubled on sheets 0–1 (300/320px); closer sheets unchanged (P5 calm). | Partly: at the opening the shields are sparser, but at US-36 z11 (the interpolated 11 drawing) the shield count in frame is much as before — the wider dash (item 16) does the work there. Recorded as mitigated, not cleared. |
| 12 residual 024ec12d1e54 (sheet 0) | Dark-theme N magenta and E purple lift to near-identical lightness (ΔL≈0.016, Δhue≈18° OKLCh) and merge through downtown at full-system zoom. | `railInks`: pairs within 25° hue and 0.04 lightness — the lighter is lifted further, hue kept; light theme untouched (P2). | After (whole-district z8.75 dark, read personally): N renders a brighter magenta-pink, E a deeper purple; separable through downtown and in the SE pack. Light theme unchanged by design. |

Tests: `node --test test/114-residuals.test.mjs` (new, 4 tests) plus sheets,
key-symbols, letter-badges, screen-colour, screen-steady, landmark-grounds — run as
mac-job 1377 (203 pass, exit 0).

Risks: the edge band is computed for the 402px opening phone; on a wider opening the
dropped discs are simply absent there too (neighbouring discs remain). The dash/shield
constants feed the Key swatches from the same values.
