# #161 recheck-b: #114, #115, #80 on the current map

Recheck job for issue #161 ("Close v2: recheck the parked faults"), batch b:
#114, #115, #80. Each issue was read in full (body plus newest comments,
including the 2026-12-10 independent rechecks and #114's 2026-12-13 weekly
screen-check comment). Faults were first found on the Classic map; here each
was checked on the current map on `main`: the `/` page, real RTD data,
390×844 (plus the 402×655 opening the issues name), light and dark, at the
zooms and places each issue names. No map code was changed.

## Verdicts at a glance

| Issue | Verdict | One line |
|---|---|---|
| #115 | **STILL PRESENT** (narrow) | Breaks/black hub gone at every z9–10.5 grid point; opening still lands exactly on the z10 drawing threshold. |
| #114 | **STILL PRESENT** (largely fixed) | Almost all HIGH opening-view faults are gone; residuals are LOW (one MED on 402×655). |
| #80 | **FIXED** | Street-graph rebuild merged (PR #84/#86); all six done-when places draw clean; the two named jogs are RTD geometry, continuous. |

`/zoom/`: **NOT APPLICABLE as a separate page.** It no longer exists in the
build (DESIGN.md header: "The smooth-zoom trial is retired… `/zoom/` is
gone, with no redirect"; no `public/zoom/`, no rule in `public/_redirects`).
A probe visit to `/zoom/` returns 200 via the host fallback and serves the
same `/` map at zoom 10 ([zoom-probe-dark.png](zoom-probe-dark.png), identical
to the plain opening). All checks below are therefore on `/`, which is the
only current map.

## How these pictures were taken

- Checkout branch `jobs/711` at commit `2fc427ca94182360a3f2bbec9d073da96b2c7cee`
  (2026-12-13). Data on disk: `public/data/meta.json` built 2026-12-12
  (GTFS Sep26-37484…20261211, weekday 2026-12-14) — mini's live build copy.
- First capture pass came back blank (ground only, no transit): the copied
  tiles were cut by older code than HEAD's style — the blank-band case
  `scripts/dev.mjs` warns about. Tiles were recut from the data on disk with
  `node scripts/tiles.mjs` (exactly what `npm run dev` does automatically;
  `public/tiles/` is gitignored, nothing tracked changed), and all shots
  were retaken. The blank first pass was discarded.
- Server: `wrangler pages dev public` on port 8788, spawned by
  [capture.mjs](capture.mjs) and stopped by its own process group; no
  `npm ci`/`install`, nothing killed by name or port. Chromium + software GL
  (swiftshader), iPhone-14 profile with browserName chromium, Live off.
- 37 shots, 0 page errors; per-shot measured zoom/centre in
  [manifest.json](manifest.json). **21 PNGs were read personally** at original
  resolution (listed per issue below); the rest are captured and committed
  but were not individually read — verdicts rest on the read shots plus code
  and build-report evidence, and say so where that matters.

Before-evidence: the issue bodies' own numbered fault lists and pictures,
plus the previous recheck's captures at commit `23c0910` (2026-12-10),
copied to [before-dec10/](before-dec10/) (their manifest records opening
zoom 10 on both phone sizes, as today).

---

## #115 — Below zoom 10 the rail lines break at Union Station and the hub mark goes black

**Before.** #114 items 1–4, 13, 14, 49 on Classic: at z9.99, G/B and A stop
short of Union Station with stubs at the ring, W cut near Auraria West, C cut
at I-25/Broadway; the hub is a solid black disc below z10 and half-faded with
ghost lines at z10.11; opening zoom straddles the z10 threshold (9.99 on
402×655 Safari vs 10.11 on 390×844). Done when: at zooms 9–10.5 in 0.25
steps, both themes, every rail line continuous into Union Station and the
hub a ring, at both opening sizes; and the opening zoom not on a threshold.
The 2026-12-10 recheck (commit `23c0910`, pictures in
[before-dec10/](before-dec10/)) found the pixel check PASS at z9/9.5/10/10.5
but the threshold subcheck FAIL: opening zoom measured exactly 10, an active
drawing boundary.

**Now.** All 14 grid points captured (z9, 9.25, 9.5, 9.75, 10, 10.25, 10.5 ×
light/dark, Union Station centred, 390×844). Read personally: z9 dark,
z9.25 light, z9.75 dark, z10 dark, z10.25 dark, z10.5 light. Every read shot
shows all seven rail lines running uninterrupted into the hub mark — a white
elongated tick with a dark centre slot, lines visibly ending at its
perimeter, no outside break, no detached stub, no black disc, no ghosting:

![Union z9 dark](union-z9-dark.png)
![Union z9.75 dark](union-z9_75-dark.png)
![Union z10 dark](union-z10-dark.png)
![Union z10.25 dark](union-z10_25-dark.png)

The z13 close-up keeps the steady order #114 recorded as "checked, not a
fault" ([union-z13-dark.png](union-z13-dark.png): two ticks, commuter pack
and light-rail pack each entering their own tick cleanly; the small pink
transfer squiggle between ticks is cosmetic).

**Threshold clause: still fails.** Plain visits measured zoom **10.000** on
390×844 and 402×655, light and dark (manifest.json). Code agrees:
`public/js/sheets/style.js:14` sets the opening sheet at zoom 10
(`opens: true`), `public/js/sheets/main.js:105` starts plain visits at
`zooms[OPENING]`, and `drawingAt` (`style.js:24`) switches drawing exactly
at 10. The content flip across 10 is visible in the pictures: below 10
(sheet-0 drawing) only termini and a few names show ("Union Stn", one B
chip); at/above 10 (sheet-1) full station names and the A·B·G·N·C·E·W chips
row appear. Both phone sizes now open on the same side (exactly 10), so the
original 9.99-vs-10.11 divergence is gone — but the opening sits *on* the
boundary, so a hair of zoom-out crosses into the sparser drawing. No
existing test asserts an off-boundary opening (`test/pages.test.mjs:38-60`
uses the opening zoom as-is).

### Verdict: STILL PRESENT (narrow) — priority LOW

- The break/hub faults are fixed on the current map. Credit honestly: the
  Classic-branch fixes named in the issue (`d956c00`, `0a658a0`, `6100019`,
  `3b2a185`) are **not** ancestors of HEAD (verified with
  `git merge-base --is-ancestor`); continuity today comes from the sheets
  rebuild that replaced Classic (`33b8345`, PR #164; DESIGN.md header).
- The threshold clause is unmet, as on 2026-12-10.
- Rider consequence: LOW. No fact is wrong (Principle 1 holds) — lines are
  continuous and correctly named on both sides of 10. The cost is
  smoothness/readability (Principle 2): zooming a fraction out from the
  opening drops station names and hub chips early.
- Check that would catch it: an assertion that the opening zoom lies
  strictly between two DRAWINGS zooms (never equal to one), e.g. in
  `test/pages.test.mjs` beside the existing opening-sheet test, plus the
  cross-zoom corridor check (`npm run check:cross-zoom`) across z10.

### Ready-to-post comment for #115

```text
Recheck on today's current map (/, commit 2fc427c, real RTD data built
2026-12-12; qa/161-recheck-b/REPORT.md with pictures):

Pixel check PASS at every grid point (z9–10.5 in 0.25 steps, both themes,
390x844, captured; read z9/z9.25/z9.75/z10/z10.25/z10.5): all seven rail
lines run uninterrupted into the Union Station tick — no breaks, stubs,
black disc or ghosting at any zoom. This also covers the 9.25/9.75/10.25
points the 2026-12-10 recheck lacked.

Opening-threshold subcheck still FAIL, unchanged since 2026-12-10: plain
visits measure zoom 10.000 on 390x844 and 402x655, light and dark
(public/js/sheets/style.js:14 opens at 10; main.js:105 starts there;
drawingAt switches at 10). Both sizes now agree (the old 9.99 vs 10.11
split is gone), but the opening sits on the boundary: below 10 the sheet-0
drawing shows only termini ("Union Stn", one B chip), at/above 10 full
names + the A·B·G·N·C·E·W chips row.

Verdict: STILL PRESENT (narrow), priority LOW — no fact wrong; the cost is
names/chips dropping a fraction of zoom early when zooming out from the
opening. Suggested guard: assert the opening zoom is never equal to a
DRAWINGS zoom (test/pages.test.mjs), plus check:cross-zoom across z10.
The Classic-branch commits (d956c00 etc.) are not ancestors of today's
main; current continuity comes from the sheets rebuild (PR #164).
```

---

## #114 — The opening view: 52 faults (+ Boulder 53–59)

**Before.** Opening view on Classic, mostly at z9.99 (402×655) and z10.11
(390×844): broken rail at Union (HIGH 1–4), look-alike lines through a black
hub disc with no letter near it (HIGH 12–13), downtown bus wedge (HIGH 17),
N terminus under the search bar (HIGH 19), bus grid reading as property
lines (HIGH 34), threshold-straddling opening zoom (HIGH 49), plus 40 MED/
LOW items and, from the 2026-11-12 comment, Boulder items 53–59. The
2026-12-10 recheck left it "partial / still present": N badge clipped and
Eastlake hidden at 402×655, DENVER crossed, edge-cut names, threshold at 10.
The newest comment (2026-12-13, weekly screen check) adds finding
`024ec12d1e54`: N and E purples look too alike through downtown at
full-system zoom.

**Now.** Plain openings read at 390×844 and 402×655, both themes
([open-390x844-dark.png](open-390x844-dark.png),
[open-390x844-light.png](open-390x844-light.png),
[open-402x655-dark.png](open-402x655-dark.png)), plus the Union z9–10.5 grid
and z13. What is fixed, by pixels:

- Items 1–11 (breaks, stubs, blobs, zigzags): gone. Lines are continuous
  into the hub tick at every grid zoom; the G curve to Pecos Junction, the
  E/T turn at I-25/Broadway, the W exit at Auraria West and the R junction
  at Belleview all draw as smooth continuous joins (see #115 pictures).
- Items 12–18 (hub): at the opening, "Union Station" is clean of linework,
  carries the A·B·G·N·C·E·W chips row directly under the name (no more
  letter-less through-line read at sheet 1), and the hub mark is the hollow
  white tick, not a disc or a fade. No solid downtown bus wedge: Colfax and
  the street grid stay distinct lines south of the tick. Residual: the
  look-alike concern survives at sheet 0 / full-system zoom — the 2026-12-13
  screen finding `024ec12d1e54` (N magenta vs E purple) is not rechecked
  closed here; at the z10 opening the two are separable by brightness,
  position and chips.
- Items 23–33 (marks and letters): station ticks/dots are solid, readable
  in both themes; Pecos Junction's tick spans the B/G pack as designed;
  letters sit clear of ticks (E chip at Southmoor leaves its tick visible;
  A chip is west of Peoria's dot). Light-rail terminus chips (T at the
  south pack, R joining E/T continuously) are present.
- Item 34–39 (bus streets): at downtown zooms the street graph draws as
  connected streets with route numbers on the street (see #80 below), and
  at the opening the frequent steps read heavier than the quiet grid. No
  checkbox square at Federal & Colfax; W no longer appears to turn into
  Colfax.
- Items 42–45, 47–48: station names are plentiful and styled distinctly
  from letterspaced city names; "Littleton / Mineral" wraps cleanly; route
  labels (I-25, I-70, US-6, US-285, Hwy 470) are present as text; framing
  is centred on the hub (not 37%-across, not N-dominated).
- Item 50–52 (colour pairings): C orange vs G gold and E purple vs bus blue
  are separable in both themes at the opening; R lime is not faint.

**Residuals still visible (the reason this is not FIXED):**

1. **Item 19 — MED on 402×655.** The N badge is clipped by the top edge and
   "Eastlake / 124th Ave" does not appear; the N line runs behind the search
   bar. On 390×844 the terminus dot and name are off the top of the viewport
   (Northglenn / 112th Ave is the northernmost name shown). Rider
   consequence: on short phones the N Line's northern terminus is not
   reachable in the opening view; the line simply exits the screen.
2. **Item 40 — LOW.** Names still cut at viewport edges in the openings:
   AURORA → "AURO"/"AURC", Peoria → "Peo"/"Peor", "Thornton Crossroads /",
   "Commerce City / 72nd" off the right edge; "LAKEWOOD" → "KEWOOD" at
   z10.5 light. (Frame truncation, not control occlusion.)
3. **Item 41 — LOW.** Place names crossed by lines: below z10 (sheet 0) both
   DENVER and AURORA are struck through by the W line/Colfax bus street
   ([union-z9-dark.png](union-z9-dark.png),
   [union-z9_25-light.png](union-z9_25-light.png)); at z10.5 light DENVER
   reappears and is crossed by Colfax ([union-z10_5-light.png](union-z10_5-light.png)).
   At the z10 opening DENVER is dropped by the label rules, so the crossing
   is absent exactly at opening zoom. "EDGEWATER" is likewise struck by the
   dashed W line in the openings.
4. **Item 46 — LOW.** Controls still cover line furniture at the edges:
   the T chip is partly under the Key button in the 402×655 opening; the E
   chip is clipped by Key at z10.5 light. The south pack exits under the
   bottom-right buttons in both openings.
5. **Item 49 — LOW, same root as #115.** Opening zoom measured 10.000 on
   both sizes/themes, exactly on the drawing boundary; names/chips appear
   and vanish across it.
6. **Item 22 — LOW.** Lines still run off the opening frame (A and R east,
   E/T south, G west, N north on 390×844). Partly a framing choice;
   Eastlake's absence is item 19 above.
7. **Boulder items 53–59 — LOW–MED, partially fixed.** BOULDER is now named
   but struck through by a bus street in both themes; no Boulder station
   marks (Boulder Junction / Downtown Boulder / Table Mesa) at z10; the FF
   US-36 corridor is a thin maroon dashed line no stronger than a local
   street beside it (item 54/G4 class); the loop south-west of Boulder still
   reads as an enclosure; an east–west street ends bluntly in open country;
   LONGMONT is cut at the right edge ([boulder-z10-dark.png](boulder-z10-dark.png),
   [boulder-z10-light.png](boulder-z10-light.png)). Longmont is not under
   the search bar in this framing, and Broomfield/Westminster are simply
   out of frame at this centre.

### Verdict: STILL PRESENT (largely fixed) — priority LOW overall (item 19 MED on 402×655)

- Rider consequence: nothing a rider acts on is wrong (Principle 1 holds
  throughout — line identities, stations and frequencies read correctly);
  the residuals cost readability and polish (Principles 2–3), worst at
  Boulder frequency hierarchy and the 402×655 N terminus.
- What fixed most of it: the sheets rebuild replacing Classic (PR #164,
  `33b8345`); the bus-step decision (`9e56365`) is an ancestor of HEAD.
  Empirically verified above; no single commit closes this bundle.
- Checks that would catch the residuals: the weekly screen checks
  (`npm run check:screen` — it already found the N/E look-alike,
  `024ec12d1e54`, on 2026-12-13) for colour/identity classes, and
  opening-view pixel checks at 402×655 + 390×844 for control occlusion,
  edge-cut names and crossed place names (fault classes I2/I4/G4 in
  `qa/rules/fault-classes.md`, per the issue). The threshold residual is
  #115's.

### Ready-to-post comment for #114

```text
Recheck on today's current map (/, commit 2fc427c, real RTD data built
2026-12-12; qa/161-recheck-b/REPORT.md with pictures, 21 PNGs read):

Fixed at the opening zooms, both themes/sizes: rail breaks/stubs/blobs
(items 1–11) — lines continuous into the hub tick at z9–10.5; hub disc and
downtown bus wedge (13, 17) gone; "Union Station" clean with A·B·G·N·C·E·W
chips under the name (12, 18, 32); solid readable ticks/dots (23–28);
no checkbox at Federal & Colfax and W no longer reads as turning into
Colfax (36–38); station names plentiful and distinct from city names
(42–43); Littleton / Mineral wraps cleanly (44); highway route labels
present (45); framing centred on the hub (48); C/G and E/bus-ink colours
separable (50–52). At sheet 1 the N/E pair is separable by brightness,
position and chips; the 2026-12-13 screen finding 024ec12d1e54 at
full-system zoom is not closed by this recheck.

Verdict: STILL PRESENT (largely fixed), priority LOW overall. Residuals:
(19, MED on 402x655) N badge clipped at the top edge, Eastlake / 124th Ave
absent — on 390x844 it is off the top of the frame; (40) edge-cut names
(AURORA, Peoria, Thornton Crossroads); (41) DENVER/AURORA crossed by
W/Colfax below z10 and DENVER crossed at z10.5 light (dropped at z10);
(46) T chip partly under Key at 402x655, E chip clipped by Key at z10.5;
(49) opening zoom still exactly 10.000 on both sizes — see #115;
(53–59 Boulder) BOULDER named but crossed, no Boulder station marks at
z10, FF/US-36 no stronger than a local street, SW loop reads as an
enclosure, blunt street end east of Boulder. Nothing a rider acts on is
wrong; residuals are P2/P3 readability. Suggested: weekly screen checks
for identity classes + opening-view pixel checks (402x655 and 390x844)
for occlusion/edge-cut/crossed names; threshold guard as in #115.
```

---

## #80 — Bus streets on one street graph: stage 1, graph and widths

**Before.** The old union-building pipeline stitched shared streets by
proximity and produced breaks. Stage 1 replaced it with one street graph
noded from RTD's own route centrelines. Merged: PR #84 (`1ad1c5a`;
54 findings vs live's 77, 6 new / 12 gone, Chris phone-checked OK) and
PR #86 (`84dcc4f` cleared 4 of the 6: two part-time breaks, two dashed
specks). Left open here: two "steps" the issue itself identified as real
RTD road jogs — route 8 at 39.78741,−104.98642 (z12) and AB/FF at
40.01217,−105.25859 (z14) — plus the amended done-when build report (line
ends within 30 m of their own route's line). The 2026-11-19/12-10 comments
confirm current sheets already draw bus streets from the graph
(`scripts/lib/streets.mjs`); only the parked leftovers needed rechecking.

**Now.**

- Both fix commits are ancestors of HEAD (verified). The build on disk
  reports the graph: `meta.json` `streetGraph` = 24,161 nodes, 25,102
  edges, 37 loose ends, **25 within 30 m of their own route's line**
  (`scripts/build-data.mjs:780,905` logs exactly this) — the amended
  done-when reporting clause is satisfied by the current build.
- Captures at every done-when place show connected streets, clean
  junctions, route numbers riding the streets, no breaks or floating
  fragments:
  downtown z13 ([downtown-z13-dark.png](downtown-z13-dark.png),
  [downtown-z13-light.png](downtown-z13-light.png)),
  Federal & Colfax z13 — the junction is a clean cross, no checkbox square,
  W crossing with Decatur-Federal dot
  ([federal-colfax-z13-dark.png](federal-colfax-z13-dark.png)),
  Civic Center z14 — Wade Blank hall, clean junctions
  ([civiccenter-z14-dark.png](civiccenter-z14-dark.png)),
  I-25/I-70 ramps by 38th & Fox z14 — bus streets (19, 52, 38) continuous
  around the ramps, no line drawn across the interchange
  ([fox38-z14-dark.png](fox38-z14-dark.png)),
  divided road (Federal Blvd at Colfax, same shot) and the
  Lincoln/Broadway couplet z14 — the pair reads as two parallel streets
  with clean junctions ([couplet-z14-dark.png](couplet-z14-dark.png)).
- The two named jogs are continuous lines with a step exactly at the
  junction, matching the issue's own conclusion that they are RTD's
  geometry (route 8 turns along the cross street at I-70;
  [jog8-z12-dark.png](jog8-z12-dark.png); AB/FF paired lines shift at
  Arapahoe Ave, [jogABFF-z14-dark.png](jogABFF-z14-dark.png)). No break is
  drawn at either. They were never claimed as drawing faults; they are what
  RTD's centreline contains, and Principle 1 (draw what is really there)
  says keep them.
- Not rerun in this job: `check:map` (no map code changed; the done-when
  "no new breaks" evidence is PR #86's CI result recorded on the issue,
  plus the clean captures above). Light-theme shots exist for all six
  places; dark read personally, downtown also read in light.

### Verdict: FIXED

Stage 1 landed as specified (PR #84 `1ad1c5a`, PR #86 `84dcc4f`, both
ancestors of today's main), the current build derives every bus street
from the one graph and reports its loose-end count, and every done-when
place draws without breaks on the current map. The two remaining "steps"
are RTD's own geometry, documented on the issue, not defects. Rider
consequence of the jogs: none — the bus really turns there.

### Ready-to-post comment for #80

```text
Recheck on today's current map (/, commit 2fc427c; qa/161-recheck-b/REPORT.md):

The street graph this issue specified is what the current map draws bus
streets from: PR #84 (1ad1c5a) and PR #86 (84dcc4f) are ancestors of main,
and the current build reports streetGraph in meta.json — 24,161 nodes,
25,102 edges, 37 loose ends, 25 within 30 m of their own route's line
(logged by scripts/build-data.mjs:905).

Captures at all six done-when places (downtown, Federal & Colfax,
Civic Center, I-25/I-70 ramps by 38th & Fox, a divided road, the
Lincoln/Broadway couplet) show connected streets with clean junctions and
route numbers on the street — no breaks, no fragments. The two parked
"steps" are continuous lines stepping at the junction: route 8 at I-70
(39.78741,-104.98642) and AB/FF at Arapahoe (40.01217,-105.25859) — RTD's
own centrelines, as recorded here in November, not drawing breaks.

check:map was not rerun for this recheck (no code changed); the no-new-
breaks evidence stands on PR #86's CI result plus these captures.

Verdict: FIXED — ready to close.
```

---

## Method limits (honest scope)

- Captured: 37 shots (openings ×4, Union grid ×14, Union z13 ×2, Boulder
  ×2, #80 places ×12, jogs ×4, `/zoom/` probe ×1), all 200, 0 page errors.
  Read personally: 21 PNGs (openings ×3, Union grid ×6, Union z13 dark,
  Boulder ×2, downtown ×2, Federal & Colfax dark, Civic Center dark,
  38th & Fox dark, couplet dark, both jogs dark, probe). Unread captures
  are committed for whoever wants them; no verdict depends solely on an
  unread shot except the light-theme halves of the z9.5 point and the
  #80 places (same geometry sources as their read dark counterparts).
- Not run: `npm test`, `check:map`, `check:screen` (recheck-only job; no
  code changed). The N/E look-alike at full-system zoom (finding
  `024ec12d1e54`) is therefore reported as still open, neither confirmed
  nor cleared beyond what the opening pictures show.
- The device is Chromium with software GL at CSS viewports 390×844 /
  402×655, not a physical iPhone/Safari; the issues' own captures used the
  same basis and matched the phone on compared items.
