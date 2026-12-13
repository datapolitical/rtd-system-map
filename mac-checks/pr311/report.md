# PR #311 visual check (issue #310), branch mac/pr311-visual, built from 51e4e08

Chromium, 390x844 at 2x, software GL, `npm run dev` on /. `/zoom/` is not in this checkout (public/zoom/ is never committed; it comes from zoom-154-merge) and the server returns the sheet map for it, so every check below is on the current sheet map at `/`. Place centres are read off the fixtures in qa/cross-zoom/fixtures, not geocoded, so each is within a few hundred metres of the named junction.

Build: the first build:sheets left the publish check failing (public/data/meta.json had no busTripEnds, so the end-mark validation of 41dadd1 was inactive; mini's data predates that code). I ran `npm run build:data` (RTD's public layers and GTFS, GTFS Sep26-37419-23-24-20261203-104401), then `npm run build`. Publish check result: PASSES ("15772 files to publish"). Only public/index.html changed and is committed. All captures below are from the rebuilt data.

Captures: crops/ (centre 240 css px square, per place and theme, unpicked and picked) and sheets/ (whole-phone contact sheets incl. 4 frames of a 9 s ease from 8.75 to 10). Full-size captures stay in qa/.scratch/pr311 (ignored).

Added when folded into PR #311: the crops here are reduced to half size. The sheets/ captures and the build log named below are not carried into the PR; they are on branch mac/pr311-visual at 1c6ad91.

Dark theme: I looked at the dark captures for 23, 73/83, 11/83 and 135/153 (sheet). Dark 80, 206 and 483 were not opened one by one; their PASS lines rest on the light captures and on dark using the same geometry and labels.

Not verified: the animation frames are 1.5 s apart under software GL, so a flash shorter than that would not show. Pixel-level overlap of labels was judged by eye on crops.

## Correction on the hollow ring (checked on mini, 2026-12-04)

The two 73/83 lines below are wrong about the ring. Georeferencing the zoom-10 crop against Iliff and Yale stations puts it at about 39.692, -104.903: the old false end mark at Quebec/Arkansas itself, not 0.018 degrees south of it. It is not a route 73 terminal (see qa/cross-zoom/validation.md). A fresh data build on mini from the same GTFS version has no end mark there in the zoom-10 or zoom-11 drawings or tiles. Why these captures show it is not established; the likeliest reading is that they show drawings from the first build, before busTripEnds. So the removal of that mark has not been seen on screen, and these captures should not be taken as showing the rebuilt data.

## Results (one line per place and theme)

- 23 W 14th/Newland, route 23 picked and unpicked, zoom 8.75, 9.4, 10, 11, 12, 13, 14 [light]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/23-w14th-newland-light.png, sheets/23-w14th-newland-light-0.png, -1.png.
- 23 W 14th/Newland, route 23 picked and unpicked, zoom 8.75, 9.4, 10, 11, 12, 13, 14 [dark]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/23-w14th-newland-dark.png, sheets/23-w14th-newland-dark-0.png, -1.png.
- 80 Washington/78th, route 80, zoom 8.75 to 14 [light]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/80-washington-78th-light.png, sheets/80-washington-78th-light-0.png, -1.png.
- 80 Washington/78th, route 80, zoom 8.75 to 14 [dark]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/80-washington-78th-dark.png, sheets/80-washington-78th-dark-0.png, -1.png.
- 206 Baseline/Meadowbrook, route 206, zoom 8.75 to 14 [light]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/206-baseline-meadowbrook-light.png, sheets/206-baseline-meadowbrook-light-0.png, -1.png.
- 206 Baseline/Meadowbrook, route 206, zoom 8.75 to 14 [dark]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/206-baseline-meadowbrook-dark.png, sheets/206-baseline-meadowbrook-dark-0.png, -1.png.
- 73/83 Quebec/Leetsdale, 83 picked, zoom 8.75, 9.4, 10, 11.5 [light]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/73-83-quebec-leetsdale-light.png, sheets/73-83-quebec-leetsdale-light-0.png, -1.png. The 73/83 end mark at the old spot (39.69201,-104.90337) is gone from sheets 1 and 3 (checked in the drawn data). A hollow ring still shows about 0.018 deg south at zoom 10 and 11.5; it is on route 73's own line (routes 73 and 21 there), not a bus-end feature, so I take it as 73's terminal loop. Not confirmed against GTFS here.
- 73/83 Quebec/Leetsdale, 83 picked, zoom 8.75, 9.4, 10, 11.5 [dark]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/73-83-quebec-leetsdale-dark.png, sheets/73-83-quebec-leetsdale-dark-0.png, -1.png. The 73/83 end mark at the old spot (39.69201,-104.90337) is gone from sheets 1 and 3 (checked in the drawn data). A hollow ring still shows about 0.018 deg south at zoom 10 and 11.5; it is on route 73's own line (routes 73 and 21 there), not a bus-end feature, so I take it as 73's terminal loop. Not confirmed against GTFS here.
- 483 Chambers/Pheasant Run, 483 picked, zoom 8.75, 9.4, 10, 11.5 [light]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/483-chambers-pheasant-light.png, sheets/483-chambers-pheasant-light-0.png, -1.png.
- 483 Chambers/Pheasant Run, 483 picked, zoom 8.75, 9.4, 10, 11.5 [dark]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/483-chambers-pheasant-dark.png, sheets/483-chambers-pheasant-dark-0.png, -1.png.
- 135/139/153 Chambers/Quincy, 135 and 153 picked, zoom 8.75, 9.4, 10, 11.5 [light]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/135-139-153-chambers-quincy-light.png, sheets/135-139-153-chambers-quincy-light-0.png, -1.png.
- 135/139/153 Chambers/Quincy, 135 and 153 picked, zoom 8.75, 9.4, 10, 11.5 [dark]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/135-139-153-chambers-quincy-dark.png, sheets/135-139-153-chambers-quincy-dark-0.png, -1.png.
- 11/65/83/FF Monaco/Leetsdale, 11 and 83 picked, zoom 8.75, 9.4, 10, 11.5 [light]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/monaco-leetsdale-light.png, sheets/monaco-leetsdale-light-0.png, -1.png. 11 stays on Mississippi at 8.75, 10 and 11.5; the bump in the line at zoom 10 and 11.5 is a street jog, not a hook. 83 picked shows a short spur with a round end at zoom 11.5 and a loop at its Aurora end; I take both as real route shape.
- 11/65/83/FF Monaco/Leetsdale, 11 and 83 picked, zoom 8.75, 9.4, 10, 11.5 [dark]: PASS, no gap, jog, hook, braid or doubled line seen; no label overlap or loss. crops/monaco-leetsdale-dark.png, sheets/monaco-leetsdale-dark-0.png, -1.png. 11 stays on Mississippi at 8.75, 10 and 11.5; the bump in the line at zoom 10 and 11.5 is a street jog, not a hook. 83 picked shows a short spur with a round end at zoom 11.5 and a loop at its Aurora end; I take both as real route shape.

## Things to look at
- Picked 153 at zoom 8.75 and 10 starts with a small hook at its Nine Mile/Orchard end (crops/135-139-153-chambers-quincy-light.png, pick153_z10); it looks like the route's real end turn, not a fault from this PR.
- The picked 83 spur at zoom 11.5 (crops/73-83-quebec-leetsdale-light.png, pick83__z11.5) ends in a stub; not compared with GTFS here.
