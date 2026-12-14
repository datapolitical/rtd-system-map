# #160 zoom 16–16.6 review — report

Base commit 527bbfac (mini's live build data in `public/data/`). Branch
`mac/160-z16plus`. Servers: `npm run dev` on PORT=8792, `npm run dev:live` on
8793 (exact PIDs recorded in `qa/.scratch/160-z16plus/*.pid` during the run;
this folder's `capture.mjs`/`probe*.mjs` reproduce every shot).

Deepest zoom = 16.6 (`SHEETS` last zoom 16 + 0.6, `HIGHEST` in
`public/js/sheets/style.js:92`); handover into this band is drawing 3.5
(zoom 15) → sheet 4 (zoom 16).

## Shots (390×844 @2x, Chromium, real data, Live off)

- `png/` — 29 manifest shots: Union z15.5/15.9/16/16.3/16.6 (light+dark),
  Civic Center, Downtown Boulder, Aurora Metro, Denver Airport, RidgeGate,
  Littleton/Mineral, Wheat Ridge, Westminster, selected rail A and bus 15L.
- `png/probe-*.png` + `probe.json` — rendered-feature probe (Union NW mark,
  Aurora/Civic/Boulder/Airport/Aurora-stack centres).
- `png/probe2-*.png` + `probe2.json` — source-vs-rendered bus-stack probe.
- `png-after/` — tier-3 landmark shots after the gate fix (Elitch Gardens,
  West High School, z16.6 light; read by me, crops inspected).

## Fixed here

Landmark tier 3 gated at zoom 17 > maxZoom 16.6 (81 places unreachable).
`landmarkLayers(c, theme, deepestZoom)` (`public/js/sheets/zoomin.js`, comment
updated), page passes `SHEETS.at(-1).zoom` (`public/js/sheets/main.js`
`mapStyle`); `test/zoomin.test.mjs` updated — fails with the fix stashed
(1 fail), passes with it (5/5), plus `keepout/key-slot/pages/landmark-grounds`
59/59. After-fix captures re-run (29 shots, 0 errors) and tier-3 pixels read.

## Filed (text in ISSUES.md, for the orchestrator)

1. Landmark glyphs struck by ground roads painted over them (all tiers;
   pre-existing tier-1 airport strike + tier-3 strikes after the fix).
2. Sheet-4 bus stacks in source but never rendered at Aurora/Civic/Union 16+.
3. Union Station two-name split (A B G N vs C E W by platform end) — product
   call, not filed as a code bug.
4. Label survival 16.0→16.6 at Boulder/Aurora (overzoom tail), handover-adjacent.

## Limits

Stills only (no motion/tap timing), Live/Go out of scope, gh blocked in this
job so issue #160's body could not be fetched — brief used. No PR/deploy.
