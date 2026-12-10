# Classic-era visual recheck — captures only, no code changes

Base: `053b684888e3fcab07597d7c9687a3af14ce516b` (`mac/classic-recheck-cap`).
Built with `npm ci` then `npm run build:data` (real RTD ArcGIS + GTFS, fetched
2026-12-10; build log: 118 routes, 9 rail lines drawn, typical weekday
2026-12-10). Served `public/` via `npm run dev` (PORT 8788) and
`npm run dev:live` (LIVE_PORT 8789); Live never turned on. Page `/` only.

38 PNGs, each read by eye at full size (plus enlarged crops of the same PNGs
for the hub, 483 terminus, airport fork, Civic Center wedge and 120 line).
CSS viewports as named; rendered at deviceScaleFactor 2, so PNGs are 2x the
CSS size (e.g. 402x874 CSS -> 804x1748 PNG). Default 402x874 unless a filename
states another size. `manifest.json` records requested hash, actual
`getZoom()`/centre for every shot; no page errors in any capture.

Recorded facts:

- Default opening (no hash): zoom **10**, centre **-105.001789 / 39.719289**,
  in all of `a-opening-*` and `g7-opening-*`, both themes, all three sizes
  (402x655, 390x844, 402x874).
- Fractional zooms in B are preserved (actual 9, 9.5, 10, 10.5).
- Requested `#17` in D/E clamps to actual zoom **16.6** (map maximum),
  centre as requested. Filenames keep the requested `z17`.

## Verdicts (pixels, both themes unless noted)

| Issue / check | Verdict | Pixel evidence |
|---|---|---|
| A. Opening #114/#115 — rail breaks at Union, hub disc vs ring | FIXED | `a-opening-402x655-dark.png`, `a-opening-402x655-light.png`, `a-opening-390x844-dark.png`, `a-opening-390x844-light.png`, `g7-opening-dark.png`, `g7-opening-light.png`: every rail line touches the white hub mark; no gap outside it. Enlarged crop of `b-union-z10-dark.png` at the same zoom 10 shows the hub is a **hollow oval ring** (thick white ellipse, black slot centre), not a filled disc; lines end at its perimeter. |
| A. Opening — labels covered | FIXED (residual noted) | Union Station name and `A B G N C E W` chips are clear in all opening captures. The city label DENVER is crossed by the south rail bundle/station tick at its D/E (clearest in crops of `b-union-z10-dark.png`, `b-union-z10_5-dark.png`) but remains readable in both themes; "Peor…" at the right edge is viewport truncation, not covering. |
| A. Opening — bus wedge | FIXED | No solid bus wedge at opening in `a-opening-*.png` / `g7-opening-*.png`: downtown bus streets are thin lines and the only marked bus element is the thin dashed mauve FF line with small `FF` tags NW and E. |
| A. Union #13/#14 | FIXED as terminal | `a-union-z13-dark.png`, `a-union-z13-light.png`, `a-union-z14-dark.png`, `a-union-z14-light.png`: NE rail bundle ends at the SE white tick, SW bundle at the NW white tick, grey Union hall bar between them — lines end at the hall ends (platform groups), they do not cross the hall. Pink bus loop curls between the ticks on the north side at z13. |
| B. #115 sweep z9–10.5 Union, hub ring vs filled disc, continuity | FIXED | `b-union-z9-dark.png`, `b-union-z9-light.png`, `b-union-z9_5-dark.png`, `b-union-z9_5-light.png`, `b-union-z10-dark.png`, `b-union-z10-light.png`, `b-union-z10_5-dark.png`, `b-union-z10_5-light.png`: at every zoom all coloured lines touch the hub mark perimeter with no outside gap; enlarged crops of the z9, z9_5, z10 and z10_5 dark shots show a hollow oval **ring** (black slot centre), not a filled disc. No line is drawn through the ring interior. |
| C. #34 — hourly 120 distinguishable from road? | STILL PRESENT | `c34-z13-39.9146_-105.020-dark.png` / `-light.png`: the W 120th Ave line labelled only "120" is the identical thin slate line as the 53, 112 and 31 lines — reads as a road, distinguishable only by its number. `c34-z14-39.9146_-105.020-dark.png` / `-light.png`: the line is brighter/thicker than faint local streets and labelled "W 120th Ave **120**", so it stands out from local roads at z14, but is still a road-like arterial line. `c34-z14-39.7400_-104.9700-dark.png` / `-light.png`: frequent Colfax (15, 15L) is a thick navy line vs thin slate for 17th Ave (20), Downing/Corona (12) etc. — frequent vs slower is clear, hourly vs every-30 is not. |
| D. #100 — route 483 curl / stops short of Lincoln? | STILL PRESENT | `d100-483-z17-39.5448_-104.8698-dark.png` / `-light.png` (actual z16.6): the thin slate 483 line's north tip bends NE and **ends short, west of the Lincoln white capsule, with a clear gap**; no curl at the north end. One stop circle on the line south of the tip; "483" label vertical beside the line. The line's southward run bends sharply west (curl) at the bottom of the frame. |
| E. #101 — short thick stretch in airport bus loop? | FIXED | `e101-airport-z17-39.8479_-104.6735-dark.png` / `-light.png` (actual z16.6): the purple airport bus loop is one uniform thickness along the horizontal run (plane icons and stop circles on it), around the east curve, and at the southern Y-fork (both branches same thickness; only the tiny junction overlap). No short thick segment in either theme. Labelled "104L, 145X, AB, AL" on the southbound leg. |
| F. #6 Civic Center — disk vs terminal-shaped? | UNCLEAR in the F frame; terminal-shaped in G | `f6-civiccenter-z16-39.7540_-104.9860-dark.png` / `-light.png`: centre shows diagonal downtown streets, Broadway and Stout slate lines at the edges, and an unlabelled basemap building parallelogram NW of centre — no disk, and no named terminal shape in frame. The terminal itself is visible in `g7-downtown-z14-39.7500_-104.9900-dark.png` / `-light.png` (bottom centre): "Wade Blank Civic Center" over a dark diagonal **rectangular hall wedge** where bus streets converge at Broadway/Colfax — terminal-shaped, not a disk. |
| F. #6 I-25 / 38th-Fox — dashed wobble/cross near 31st? | FIXED (nothing dashed visible) | `f6-i25-38thfox-z15-39.7760_-105.0040-dark.png` / `-light.png`: the only bus line in frame (Lipan St, "19, 52") is a straight solid vertical slate line crossing horizontal streets at right angles, ending in a clean T at the bottom line. No dashed segment, wobble or X-cross anywhere in frame; no rail/I-25 is in this frame. |
| F. #6 Colorado Mills 17+GS — dashed beside vs on edge? | UNCLEAR | `f6-coloradomills-z15-39.7440_-105.2220-dark.png` / `-light.png`: mall grounds, parking outlines, 19th St and the diagonal US-6 highway (tiny "6") only — **no dashed line and no bus line is drawn anywhere in frame** in either theme, so beside-vs-on-edge cannot be told from these pixels. |
| F. #6 I-25 triangle | FIXED | `f6-i25triangle-z14-39.6800_-104.9400-dark.png` / `-light.png`: T/E rail bundle continuous NW–SE, Colorado Blvd bus street ("40" / "40, 46") crosses it cleanly at the red T disc, Evans Ave ("21") line ends at the T, the horizontal line east of Colorado ends at the rail bundle with a small tick. No dashed wobble or stray cross in the triangle between rail and the I-25 basemap highway. |
| G. #7 — route numbers legible anywhere? DESIGN.md stance | FIXED in pixels; DESIGN text disagrees | Opening (`g7-opening-dark.png`, `g7-opening-light.png`, all `a-opening-*.png`): no numeric bus numbers — only small pink `FF` tags and rail letters. Downtown `g7-downtown-z14-39.7500_-104.9900-dark.png` / `-light.png`: bus numbers are legible and tied to their streets in both themes — "52, FF, RX", "8, 38", "48, ART", "38, 43, ART, RX", "38, 43", "1, 16, RX", "W Colfax Ave 16", a pink `FF` tag, tiny X/Y/Z stop chips on streets, and the key box "15TH & 17TH ST — X 1 15 15L 20 / Y 10 28 32 38 43 44 / Z 0 6 8 9 19 48 52 83L" (top right). Same numbering style at `a-union-z13-*.png`, `a-union-z14-*.png`, `c34-z14-39.7400_-104.9700-*.png`. DESIGN.md ("Numbers", and "What the bus lines say") still says the map "carries no bus route numbers today", that three schemes failed and were pulled 2026-11-06, and that until a scheme passes #7 it carries none. The pixels show numbers at z13–14 regardless of that text. |

Overall #6 roll-up: UNCLEAR — triangle and Fox show no dashed fault, Civic
Center is a terminal-shaped wedge (in the G capture, not the F frame), and
Colorado Mills shows no dashed/bus line at all in frame.
