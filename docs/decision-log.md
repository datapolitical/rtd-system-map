## Decision log

- 2026-12-14: DESIGN.md split completed (#68, docs only): the Principles section moved verbatim to docs/principles.md and the Milestones measured record (V1–V3, with each step's "Done when" and what was measured) moved verbatim to docs/measurements.md, with pointer stubs left in DESIGN.md so existing references keep resolving. DESIGN.md itself remains the specification, now with the "Launch and versions" release rules and the Fixes / Next / Later roadmap staying in it. The four documents are the principles, the specification, this decision log and the measurements; no production code changed.
- 2026-12-14: Contributor-facing docs now say who they are for (#229 phases 3–5): CLAUDE.md, DESIGN.md and the README name the rules every change follows and mark the status page, review page, agent files and `needs Chris` / `made by:` labels as the maintainer's automation; `docs/refining.md`, `docs/verification.md` and `docs/evaluation.md` lead with the contributor's path and keep the agent requirements below it. DESIGN.md gains a contents list and a one-paragraph summary at the top of each section (the split into `docs/decision-log.md`, `docs/red-team-reviews.md`, `docs/research.md` and `docs/sources.md` stays as it was). A new `docs/architecture.md` shows the build stages and where to change what, `qa/README.md` maps the QA folders, and the Classic and historical npm scripts take a `classic:` prefix so the everyday commands stand out.


- 2026-12-14: #323's remaining acceptance is met: on the continuous map a
  picked line's stops and its stop cards were captured at 390x844 phone and
  1440x900 desktop, light and dark, with real built RTD data. The line stays
  picked and its rings remain readable in every view (stop-ring contrast
  13.1:1 to 18.5:1; the picked line 5.4:1 to 16.3:1 from the PNG pixels), and a
  drawn line tapped first picks its route and shows its stops. No production
  code changed. Evidence: qa/323-route-stops/REPORT.md and its PNGs.
- 2026-12-14: A build in a schedule period's last days takes every kind of day from that period (#357), including a kind with no day left in it, which comes from the eight weeks before the build inside the same period by the same most-common-pattern rule. Before, each kind stopped at the first date sharing no service with its first found, so a build after the period's last Sunday drew the next Sunday's service early: on RTD's real periods in the 2026-12-12 build (services ending 2027-01-02, next starting 2027-01-03), a 2026-12-30 build drew the 2027-01-03 Sunday service and a 2027-01-02 build the whole new weekday. A build on or after a period's start date still takes the new schedule for every kind, and the hourly check alerts on the start date for a build from the old period (verified against the 2026-12-12 build's own meta.json and departures index: due at Denver midnight on 2027-01-03, quiet again after a rebuild on the new schedule). Evidence in qa/357-january-rebuild/.
- 2026-12-14: A quiet airport bus line stands clear of the violet rail line it meets (screen finding cda8d21053ea, E~bus-c60-airport-tier-peak, dark drawings 2 and 2.5): the quiet airport tone was 13.6 CIEDE2000 from the drawn violet rail ink where the two meet, under the colour-close detector's 16, while the plain quiet bus blue was 19.7 clear. The quiet step — a thin plain line, part-time streets included — now takes a hue derived from RTD's rail colours (the bus hue warmed 5° toward the violet hue bounding the widest rail gap, never within 25° of it) and, in the dark, sits 0.02 darker in OKLab L; measured 17.5 after, with every colour-vision view above 6 and the 3:1 ground/road contrast kept. Frequent airport steps keep their indigo hue, band, spine, dash and plane. No line or route is named in the rule; RTD's rail colours move it.
- 2026-12-14: Live vehicle bodies sit above their drawing's lines and under its labels (#622): the v5 capsules had made names yield to vehicles, so at Live z12 a route 15 capsule covered "Auraria West Campus" (real-feed dark capture). Names, route numbers, line letters and badges now paint over a body again, as #418/#422 required, while the body keeps its reported position and heading (Principle 1) and Go keeps its #496 experiment (markers over names). Each drawing gets a vehicle copy limited to its zooms, like a route alert's copy, so the drawing handoff needs no rewriting. The pixel check now compares the screen with labels on and off (A vs B) to tell a name painted over a body from a body painted over a name; the old L-pass test could not tell them apart.
- 2026-12-14: Route numbers are on the map (#7): DESIGN.md's "Numbers" (and the passages that repeated it) now record the current sheets map — each bus street's routes beside it from zoom 12, the street's name leading its list from zoom 14 — instead of saying the map carries no bus numbers; docs only, no drawing change.
- 2026-12-14 (#579): a far end named where its line leaves the whole-district frame stands level with its line, its arrow along it, and is whole or nothing at the screen edge. Set diagonally off the A Line, "Denver Airport" floated past the line's drawn end at zoom 9 from the phone opening centre and clipped to "Denv…" at 9.75. The build now sets a pointing name only level with its line (its own line's ink under its box is no fault; other rail still counts against it), and the page drops a pointing name — arrow and letters with it — when its measured box runs past the screen, as town names already were on that drawing. Station names at their stations, and every other line end, are unchanged.
- 2026-12-14: Bus halls that are real rooms draw from the zoom-12 drawing (#568): DESIGN.md's "By zoom level" table says transit centers from 12.5, but a hall was drawn only where it was at least five pixels wide in its drawing's pixels, so Downtown Boulder (2.3 px at zoom 12, 34 m across) and Wade Blank Civic Center (1.3 px, 19 m) had no mark until zoom 14, and Union Station's hall none at 12.5. From the zoom-12 drawing — the first that serves 12.5 — a hall at least ten metres across (its area over its longest reach) is drawn however narrow it is in pixels; narrower halls still wait for five pixels. The hall's name beside it stays from sheet 3 (zoom 14).
- 2026-12-13: A station's row of line letters never covers its name (#547): centring an ending station's row on the station (#523, #536) put the row across the name's first letters at the opening view, where the name starts just past the bar (Union Station read "on Station"). Where the centred row would touch the name's text, the row keeps the place the name was scored with, under the text; the name does not move (Principle 4). Rows centred clear of their text are unchanged.
- 2026-12-13: The map stays at one time (#233): weekday daytime, the build's 9am–3pm measure, as it is now. Most transit maps work this way; it shows what the system offers, not what is running this minute, and someone looking late at night may be planning the next day and want the full map. Other times (evening, Saturday, Sunday) become a secondary, opt-in feature worked out as part of PMTiles (#297; #11 waits on #297), not now — nothing from the #233 candidates is built under #233. If built later, the reader picks the time; the map never switches to the current time on its own. Resolves the "Span" open question in DESIGN.md. Decided by Chris 2026-12-13.
- 2026-12-13: The Key explains the close view (#492), found by the weekly check's first-timer reading (dark, p05-cc, finding 0a855365be50): no legend on the sheets map said what the solid rail lines, thin bus lines, dashes, station ticks and dots, letter bubbles or lettered-stop squares mean. A Key button above the theme button opens a panel for the drawing on screen — frequency first and largest, then trains, the express shield and airport plane with their pale dashed spine, numbers by a street, a bus hall and lettered stops; stop rings only from sheet 4, part-time dashes only at the overview where they are drawn. Every swatch comes from `style.js`'s constants through `key.js`, never a second drawing. The stop-group box (#198) is unchanged in behaviour; its corner choice now also keeps clear of the Key button and panel. Its place-name avoidance is #431, in parallel.
- 2026-12-13: Stop-group key: route lists are scored by what is drawn, rail letters count with the names (#431 gate 484 fix round 2, Principles 1 and 2 over 5; orchestrator: true information beats calm): the 18px pad round a route list's street run scored Union's clear top-left corner as covering two lists over the top-right really cutting one (and covering the B disc, which counted for nothing), so a list now counts as rendered plus its own tight glyph box from source — centred on its stretch, lifted beside its street as the page sets it, at its letter size — which still catches a list the key's keep-out suppressed under the key, without scoring clear corners; names keep the gate-482 source union, since the #435/keep-out drops make rendered-only impossible there. A rail line's letter (`letter-*`/`letter-chip-*`) counts in the protected tier as rendered: those layers draw over collision, so the keep-out cannot suppress them, and a held chip dropped with its station name is already in that name's measured box. Ranking: names, Live marks and letters, then route lists, then network; no oscillation, as source boxes do not move and a moved key can only shrink a corner's rendered part. Supersedes the route-list-by-its-run part of the gate-482 entry below. Only the key moves.
- 2026-12-13: Chris authorized a Go-only collision experiment for #496 after
  #491. Vehicles keep their true reported positions and headings and jump on
  updates (Principle 1), but no longer reserve space for station/place names.
  This relaxes Principle 4 in Go only to measure the refresh benefit (Principle 2).
  Live and Network stay unchanged. Capture real-data before/after pictures and
  measure the unchanged interaction check; if Go p90 remains above 12 ms,
  prototype a Go custom layer. Draft PR and decision question only; no merge
  or deployment until the experiment is considered.
- 2026-12-13: Stop-group key: names dropped by the key itself still count, and route-number lists steer the key (#431 gate 482 round 2, Principles 1, 2 and 4): a corner's score is the union of what is rendered there and what its source features put there (a station name's measured box, a place/hall/landmark name's estimated box, a route list's own run), ranked names and Live marks, then route lists, then network lines; a settled corner covering any of them is exchanged for the least-covering clear corner, settled once with no oscillation because source geometry does not move when the key does. Only the key moves: names, route lists, alert marks and vehicles are never shifted or hidden for it.
- 2026-12-13: Stop-group key keeps clear of names and Live marks (#431, Principles 1, 2 and 4): a corner's score counts placed place, station, hall and landmark names and Live alert marks (closed-stop Xs included) as actually drawn before any network lines, and a settled corner covering one is exchanged for the least-covering clear corner; if every clear corner covers one, the least-covering is taken and the key stays on screen. Only the key moves: names, alert marks and vehicles are never shifted or hidden for it.
- 2026-12-12: Go draws every vehicle once and does nothing on a pan (#469, "Smooth in use"). Chris: "draw all of the buses, even the ones off screen, and then be able to pan onto screen very easily." One source, one setData per feed update, driven from Live's refresh (one timer); Go's markers from z12.5 and Live's small marks below it are layer zoom ranges, not code on `move`; entering Go is one camera move. Also: the rider's dot is always the top two layers (#467); the "Coming toward you" list is hidden behind one switch (#468); lettered stops step back in Go's quiet map (#470). Approved by Chris 2026-12-12 (all five issues).
- 2026-12-12: Buses keep moving while the map is panned or zoomed. Chris: "I think the buses should move while you're panning, if that's possible, to do well." Feed updates land mid-gesture, and vehicles on or near the screen glide to each newly reported position over about a second, never ahead of RTD's report. This replaces the 2026-12-09 line "vehicles jump to each new position", which recorded no reason, and resolves DESIGN.md saying both "jump" and "glide". For reference, the departures map Chris uses doesn't glide: its buses jump at each poll, every few seconds, and those polls keep landing during a pan. The glide must hold "Smooth in use" (no per-frame redraw of every vehicle, as Classic did); if it can't, vehicles jump. Work in #469, measured by #471.
- 2026-12-12: Vehicles jump to each newly reported position; no glide, tween or easing, in Live, Go or anywhere. Chris: "Now remember, we didn't want these things to artificially slide. I want them to jump based on the updated data, I think artificial movement gives an improper indication of what's actually happening in reality." This replaces the glide part of the 2026-12-12 "Buses keep moving" entry below (commit `7be08e3e5`, which read a glide into "I think the buses should move while you're panning") and restores the 2026-12-09 rule, now with its reason: made-up movement misrepresents where the vehicle really is (Principle 1). Unchanged from that entry: feed updates land mid-gesture during a pan or zoom, and off-screen vehicles are drawn. "Smooth in use" means the map responds smoothly to the rider's fingers, not animated vehicles.
- 2026-12-12: How the map feels to use comes second only to accuracy. Chris: "UX is the most important thing other than it being informationally accurate. When I say that the design needs to look great, I am also talking about the user experience more broadly." Principle 2 now covers being a pleasure to use (every pan, zoom and tap answers at once, nothing pops in after a pan) as well as readability. The Quality floor gains "Smooth in use" with budgets, and the review card gains a Smooth gate. Why: Go felt slow on his phone (#469), and nothing had looked for it. The card was judged from still captures, Go's done-when was picking a look from pictures (#400), and the scripts in `qa/perf` time only the first load and are not checks. The check that measures it is #471.
- 2026-12-12: Vehicle-marker v5 candidate: tighter even capsule side padding
  with the same type and height. Chris clarified that dark-mode clutter was
  the zoomed-out bus-dot field, not the close-up capsules. At z10–12 the
  separate white bus pointer becomes a short attached heading nose; below
  z10 the body remains round. Dark bus dots retain their full service-colour
  fill but use a thinner muted rim and no shadow. An unknown heading keeps
  its body without a nose. Every vehicle keeps its reported centre and
  heading (1); type and dot visibility are retained (2); joined silhouettes
  reduce grit (5, 6). Closed-stop Xs and route-alert ! badges are unchanged
  and explained on the choice sheets; #447 tracks shrinking those. Both
  v5 theme choices remain pending, with real-data Mac checks required.
- 2026-12-11: The bimodal load time and the late sheet-1 tile of #417 were headless Chromium's software GL, not the site (no site code changed). On a branch preview the tiles are in by about 25-240 ms; a ~1 s main-thread block starts at about 480 ms (SwiftShader drawing the first sheet), and `load` fires inside it (fast, ~0.5 s) or after it (slow, ~1.4 s), so the tile message looked late. With the Mac's GPU (Metal) there is no block over 70 ms and `load` is steady: first ~450-470 ms, return ~290-310 ms. The measuring scripts now use the GPU by default on a Mac (`qa/perf/browser-args.mjs`). Serves Principle 2 (readable and quick on a phone) by making measurements truthful.
- 2026-12-11: Stop-group key fully on screen (#423, Principle 2): the key kept its natural width wherever it stood (`width: max-content`, capped by the screen), and its corner placement is clamped inside the map, so measuring it at the right edge no longer measures the squeezed width and pushes it off the edge. Vehicle markers untouched; the key still picks a free corner covering the least of the network.
- 2026-12-11: Go's opening zoom race fixed (issue #419, from #405). Go opened
  at about zoom 10 instead of 14.5 because the re-centre made when the list
  first padded the map replaced the zoom ease with a centre-only one, and
  framing measured against the half-way zoom. The re-centre now carries the
  target zoom and framing waits for the opening ease to land.
- 2026-12-11: Go shows every vehicle in view, each at its true place (#413).
  Chris: "why wouldn't we show all of them that are visible?" and "the whole
  point is showing the buses where they are, not to show incorrect
  information." The vehicles that matter to the rider keep the full marker,
  with no cap; every other vehicle in view gets the same marker style, smaller
  and fainter, with no pointer. Every marker is drawn at its vehicle's
  reported position and heading, always: Go no longer moves, spreads or hides
  a marker to avoid an overlap (the declutter from #405 is gone). Markers may
  overlap, main ones drawn over secondary ones. Only text beside a marker may
  ever move or drop. A test pins drawn coordinates to the reported ones.
  Zoomed out to the metro (below zoom 12.5) the other vehicles show as Live's
  own small marks, still at their true places, because a pill each was an
  unreadable carpet in the Mac captures.
- 2026-12-11: DESIGN.md split (docs only): moved verbatim, with pointers left in DESIGN.md, the decision log to docs/decision-log.md, the V1/V2 red-team reviews to docs/red-team-reviews.md, Sources to docs/sources.md and "Why: the research behind these choices" to docs/research.md, so DESIGN.md stays short enough for agents to absorb its priorities. Principles stays first and unchanged; no other wording changed.
- 2026-12-11: Go, names after leaving it (#400): a name that a Go marker
  pushed to the other side of its station stays there after Go is left, until
  the map is moved enough to place it afresh (the map library keeps a name
  where it last was while that place is free). Chris chose to merge as is,
  over blinking every name off and on when leaving Go, or letting markers sit
  on names. Lines, stops, vehicles and controls come back exactly.
- 2026-12-11: Go made calm (#400), picked by Chris from real-data pictures
  after "easy to read at a glance ... not too crowded" and "time and distance
  somewhere else on the screen": one list at the bottom instead of the top
  line, chips and stop cards (the same buses were listed three times); a quiet
  map; markers with nothing beside them, and his note "Your markers are not as
  compact as the ones from the other departures map. I think we can do a lot
  better", so they are about two thirds the size; the search as "a little mini
  version with just a magnifying glass in a circle" at the top right that
  "expand[s] when you tap it". Network and Live are unchanged.
- 2026-12-11: Around me now (#400), picked by Chris from pictures: look A,
  "Around you (map first)"; switch S1, a segmented control at the top; and, for
  the camera, his note: "Instead, let's add a third option up top and call it
  Go, and that's what you use when you're trying to catch a bus. And change
  Now to Live." So the modes are Network | Live | Go (Live is today's Live
  under its name; Go is look A for catching a bus). Go entering centres on the
  rider once and never fights a pan; its predictions come from RTD where the
  feed has them and say "est." otherwise; the share link holds the mode and
  never the rider's position. Later the same day, on how the vehicles look in
  Go: "No, I want them to look like the way they do in the other map where the
  vehicles numbers are inside. Like I want it to be a special color and all of
  that, not just black thing with a highlight." So approaching vehicles are
  coloured pills with the number inside and a heading tip. Chris then chose
  from pictures how Go's time labels sit, answering "other" with a screenshot
  of another live map (kept in the references folder, not this repo): no
  time or distance labels beside the vehicles on the map (the chips carry
  the times); vehicles are solid pills with the number inside and a white,
  dark-edged pointer on the side they are heading; colour by service; pills
  may overlap a little rather than hide (so no "+N" merging). Pills and
  pointers draw above map names, which yield. See "2. Live:
  what's running now".

- 2026-12-10: Tile building omits consecutive equal integer vertices from
  bus, rail and picked route paths (#193). MapLibre already skips those before
  drawing lines; removing them before protobuf encoding saves download and
  parsing work. The measured duplicate-only saving was tiny (sheet 4: 188 raw
  bytes), so solid rail paths also omit interior vertices exactly on the
  segment between their neighbors. Bends, reversals, precision, properties
  and separate label paths stay unchanged; bus collinear points are retained
  for dash and symbol placement. Rail collision reservations and bus symbols
  need pixel verification. The existing area-based tiles and separate picked
  route tiles remain the main remedy for the original whole-sheet payload.

- 2026-12-09: Live 2a (#369) draws the next 90 minutes: per-route tiers from
  the departures tables and the feed's calendar (no schedule summary build
  was added; one series per pattern stands for its trips), bus streets at
  their strongest running route's width, idle lines as faint hairlines whose
  panel says when they start again, rail hairlines without their letter.
  Turning Live off restores the captured paint and filters exactly. A
  `setStoppedAll` hook (`public/js/live-now.js`) lets the alerts worker draw
  a stopped line as not running; alerts themselves are not implemented here.

- 2026-12-09: Mac verification of Live 1 found missing bus numbers at 14.5,
  two visible Union Station train arrows without letters, a retained snapshot
  after opt-out, warnings over the stop-group key, and lost first-activation
  focus. Vehicle numbers now have a fractional layer gate; train letters stay
  on their arrows; opting out clears positions; status changes reposition
  the key and retain words through fading; lazy initialization keeps the
  button enabled. Theme styles retain the Live source rather than removing
  and recreating it. The priorities are identifiable vehicles, honest
  freshness and readable controls; the same rules apply everywhere.

- 2026-12-09: Live 1 (#324) puts the always-available pill below search and
  keeps last-known positions when the feed goes stale, with the age on the
  pill, a dim, still dot, and a persistent warning. Correctness and a calm map
  take priority: never suggest an old position is moving now, never let a
  zoom hint conceal a feed failure, and keep usual schedule widths until
  Live 2 implements the 90-minute redraw. This follows the progressive zoom
  detail and single-map approach described above for TransLink and TriMet;
  no new network facts are set by hand.

- 2026-12-09: The hourly check (Rule 2) now also alerts when a schedule the
  feed already carried takes effect, so the map is rebuilt on the change date
  even though the feed bytes are unchanged (issue #357). It reads the live
  site's departures index (`/data/departures/index.json`), the calendar the map
  was built from, and reports the earliest service period that starts after the
  build's sampled day once that day arrives. Nothing about the change date is
  hardcoded: the dates come from the feed's own `calendar.txt`. The alert is a
  normal rebuild alert, sent once; after a rebuild on the new schedule the
  check is quiet again.
- 2026-12-09: A station name is judged as its whole label, text plus the row of
  line letters under it (the letters on nearness: directly over another
  station's bar they read as its own; levelling the whole taller box pushed
  good places away at closer zooms), and a name level with another station's bar while not
  level with its own costs as much on the whole-district sheet as sitting on
  that other station (#225). Judging the text alone let Union Station's name
  sit low enough to line up with 10th & Osage, and its W letter above
  Decatur-Federal, so each read as the other station's.

- 2026-12-08: The map's typical weekday, Saturday and Sunday come from the
  schedule in effect at build time. RTD's 2026-12-03 feed carried the
  2027-01-03 schedule early; it held most of the next eight weeks, so the
  "most common pattern" rule drew January's weekdays beside December's
  Saturday (route ART lost its weekday service on the map). Each kind of day
  now stops looking at the first date that shares no service with the first one
  found. A rebuild is needed on or after a schedule's start date to show it.

- 2026-12-06: Bus strokes are not moved off a route's own RTD guide in two more
  cases (issue #310). A strip's side that carries a single route along its guide
  is no longer merged away when any other side leaves the guide by more than
  2.5 px, since the route would be drawn round all of them (route 483 at
  Chambers/Pheasant Run, route 11 at Monaco/Leetsdale). And a corner that has
  moved out of snap reach, to where a street's route does not go, no longer bends
  that street through itself (route 135 at Chambers/Quincy). Both apply wherever
  the pattern occurs, on every drawing: on the 2026-12-06 widest drawing they
  keep 51 more strokes than before (832 to 883, about 6% more line length). The
  older place-specific rules still act first. Real-map captures
  at phone size (light theme, whole district and zooms 9.9 and 10.6) showed no
  visible clutter.

- 2026-12-05: Picking a line shows all its stops, and tapping the nearest stop
  opens that line's next departures without clearing its highlight (#323).
  Physical stop IDs and service membership come from built data; bus-stop
  positions use the closest drawing's mark for that ID where present, and
  their built point otherwise. Rail stops use the built stations. Ordinary
  drawings merge nearby rings and omit hall stops; selection keeps them all
  separate so a card cannot borrow a neighbouring stop's service. A lazy layer carries them
  across drawing boundaries, with a 44 px hit area and smaller visible rings.
  The continuous front page also answers `/zoom/` on main. Stop cards opened
  without a line show all service; three departure rows appear initially, with
  one expansion button for additional departures and lines. Route chips in
  those rows remain tappable, replacing the duplicate chip row; expanding
  keeps access to routes without an upcoming departure. Minutes retain their live mark,
  scheduled times retain their clock form, and the shorter key says which is
  which. The selected ring follows the visible mark after zoom handoffs and
  theme changes; a physical stop merged in the ordinary drawing gets its own
  centred dot inside the ring. This also addresses the live-card feedback from November 27.
- 2026-12-05: Where a picked rail line's name moves to its own platform bar
  (Union Station), the name stays written out unless the full form would land
  on another name or station; covering faded bus streets is no reason to
  shorten it. The other bar keeps its line letters, without a second name, so
  neither bar goes unlabelled (#328).
- 2026-12-04: Tapping a line to show all its stops, so a rider can pick one
  and see its next arrivals, is definitely wanted, and is the first thing to
  build after the continuous-zoom deploy (#323). Today's sheets ring a picked
  bus route's stops only on sheet 4 and its stop cards already show next
  departures; the zoomable map highlights the route end to end
  (`public/js/zoom/main.js`, `setPick`) but draws no stops. Moving buses and
  trains is split out of #251 into its own issue (#324), second after launch:
  #251 keeps route tracing, and its "Done when" is divided between the two.
  Live tiers (redrawing lines by what runs in the next 90 minutes, #12) is off
  the roadmap: possibly useful, not planned. #12 stays open with no milestone.

- 2026-12-04: Southmoor keeps its honest line widths (issue #308; Chris's
  choice). Chris then raised that zoom 13 does not draw the turn into the
  station, so the bright line ends beside it and the routes look to drive
  past. General rule, from RTD's stations, stops and streets and not a patch
  for one place: routes that turn into a station are drawn reaching it on
  each drawing that marks the station, without widening or brightening
  anything (see the rule under the sheets' bus streets).

- 2026-12-04: Bus lines carry no end mark (issue #309). Chris: "Those circle
  dots at the end of a line don't really make sense from a map perspective, and
  we really shouldn't be using them", and "Fix all three first" before the
  continuous-zoom deploy. The ring is removed from every drawing; lines are
  still led to their last stop. The trip-endpoint check that only decided
  which rings to keep (issue #310) is removed with it, including
  `busTripEnds` in `meta.json`; the cross-zoom scan's terminal comparison
  stays for older drawings and finds nothing on new ones. This replaces the
  ring in the 2026-11-13 entry below; the rest of that entry stands.

- 2026-12-04: An old link to a route since drawn as separate lines (`/bus/83`)
  opens a card offering each of them, rather than nothing (#306). Offered as a
  choice, not both highlighted: the map's pick is one route.

- 2026-12-04: Chris decided that RTD's one route 83 is two lines, 83L and
  83D, each with its own identity, labels and pick, before the continuous-zoom
  deploy (#306). The general rule: a family is drawn apart where two or more
  members each leave the others' way by more than 500 m and run all day. On
  the feed of that day only 83 does. In 225 (225D), 228 (228A), AB (AB1), AT
  (AT) and NB (NB1) only one member does, in FF none; they stay one line.
  Whether one such member should be enough is open, and Chris's to decide.
  Chris picked two solid lines over a dashed 83D: each branch at its own
  every-30 width, thinner than the shared every-15 trunk, labelled where it
  runs alone. No new line style.


- 2026-12-04: Three general rules from the phone-size check of the carried
  names (#159). A one-row route list that a tile's edge cuts into pieces each
  too short for its figures is never set by the page, so it slides along its
  own line to a legible stretch within one tile. Where a list in a carried
  name's way has no spot to slide to in one row, it may stack its routes in two
  rows on its own line, under the same limits; no route leaves it. A cut list,
  and a list in a carried name's way with no other spot in either form, may
  come within half the list spacing of another list of the same routes. And where
  bus streets are named, a stretch of a named street that a phone screen
  (390 px of the drawing) could lie along and show no whole name is named,
  in free room only: nothing moves or gives way for these names, the base
  map's place names included.

- 2026-12-04: A bus route list may move along its own line so a street name
  carried from the wider drawing keeps its place across a zoom handover (#159;
  Chris's decision). This replaces "a list is never moved off its place for a
  name". Names that need no move are set first. A list moves only where it is
  the one thing holding a name's stretch, and only to a spot on its own line
  that stays legible: within half its list spacing of where it was, showing
  the same routes, on one tile, clear of stop rings, lettered squares, station
  names, line letters, rail, other lists and other names, no nearer another
  list of the same routes, and, where it leads with its street's name, still
  in one block under that name without costing any name already settled. If
  every list in the way cannot move so, none does: the earlier priority stands
  and the lettering plan records why the name gave way. No list is ever
  dropped, and nothing is listed per street.

- 2026-12-05: The lettering plan no longer lets any route list that overlaps
  a street name's old place count as its successor; the list must head with
  that name. Where the drawing itself gave a name up, `check:plan` records and
  lists it as a loss with the drawing's reason instead of a handover. Nothing
  drawn changes.

- 2026-12-04: Chris accepted the route 11 fix at Monaco/Leetsdale on the
  widest drawing (issue #310), after real-map before/after screenshots: the
  short-leg junction rule also applies where neither end shares onward service
  and a leg is up to a pixel over the slim width. Route 11 stays on
  Mississippi and route 65 is one line on Monaco. Accepted exception: four
  source samples (routes 10, 3, 3L, PD) move from just under to just past the
  two-pixel coverage tolerance, at most 2.16 pixels; the route 10 one was
  covered only by a stretch drawn on Quebec. This supersedes the "not applied"
  half of the entry below.

- 2026-12-04: On the widest drawing route 135's branch is kept at a junction
  with short legs and held against the wider strips round it (issue #310). The
  matching case for route 11, where neither end shares onward service, is not
  applied: it clears the contradiction but moves four source samples just past
  the two-pixel coverage tolerance.

- 2026-12-04: A route's own branch is also kept where a chain of other
  routes' streets would otherwise take it over (issue #310, route 483 at
  Chambers/Pheasant Run), with a sub-pixel adjustment of the neighboring line
  so that no covered source point is lost.

- 2026-11-28: Selected bus paths are bounded to their own RTD source guide
  after simplification; an unsupported path falls back to source geometry
  (issue #310). Frozen selected-corridor examples exercise the build at every
  drawing scale. Browser appearance and motion review remain explicit.

- 2026-11-28: Zoomed-out bus drawings may omit detail but must not make
  claims contradicted by closer drawings and the underlying service data.
  Check corridor, connection, endpoint, shared street, junction, branch,
  loop and route-label claims, with tolerance at the coarse zoom and explicit
  uncertainty when the evidence cannot settle a claim.

- 2026-11-28: A station's capsule crosses its lines instead of reaching
  their centres: each end runs half a line's pitch past the outermost line
  that stops there, which clears that line's rail by half a gap and leaves
  the next slot's line untouched, so at a three-line station the capsule
  reads as serving all three, not the middle one alone (Dry Creek's read
  as E only, #206). Where a line passes within that reach without
  stopping, the end is drawn half a gap short of its rail instead, and
  never so short it fails to cross its own lines; one line, or two meeting
  back to back, keep their round mark. Marks still need room, so a few
  stations a few pixels apart swap which one is marked on the two widest
  sheets.

- 2026-11-27: Landmark grounds are tinted and ordinary building outlines are
  dropped (#243). What counts as a landmark ground is a rule over OSM's tags,
  not a list of places: OpenMapTiles `landuse` `hospital`/`university`/
  `college`/`stadium`, and `aeroway` `aerodrome` (the airport). A building
  stays only when its `render_height` is 24 m or more, OpenMapTiles' reading
  of `height`/`building:levels`, so towers and other tall reference points
  stay while ordinary outlines go. The tint is a pale warm wash close to the
  land's lightness, so transit lines keep their 3:1 contrast over it. Schools,
  kindergartens, libraries, theme parks and zoos are not tinted yet — left as
  an open question.

- 2026-11-17: Chris requested a light/dark toggle in the lower-right corner
  of the sheets. Use a 44 px sun/moon button aligned with the zoom controls,
  clear of the credit and safe areas. Save a manual choice, apply it before
  paint, and keep the map's view and route selection through a theme change.

- 2026-11-17: Chris clarified that panning at a given zoom must leave the
  drawing static. This supersedes #147's earlier screen-fit alternatives:
  station names keep their built positions and are cropped at the screen
  edge. Remove viewport-driven name flips and suppression, and use a fixed
  centre anchor for place names. The first-load picture must match the
  current drawing fingerprint before it is shown; refreshing an old picture
  alone cannot prevent a later data rebuild from bringing the jump back.

- 2026-11-17: A rail line left without a letter may use the configured
  minimum air around a station bar instead of the preferred extra air
  (#145). Measure that minimum from the whole bar. The fresh deployment
  had no T letter: its clearest point was 20.6 px from a station, just under
  the preferred 21 px, while the configured minimum is 15 px. The fallback
  keeps the line identified without touching station marks or other discs.

- 2026-11-16: Launch cleanup combines the signoff drawing and the keyboard
  list / first-visit offline fixes in one candidate. A picked route keeps
  its name while the map is dragged, Escape clears it, and an invalid route
  in an updated address is dropped. Route hints promise highlighting.
  Stop-group tables keep their full ink while a route is picked, with the
  matching row emphasized. Rail cards name the line; visual separators are
  left out of speech. A tapped place is moved clear of its card, including
  in landscape. Zoom buttons from the opening view keep the hub in view.
  Station names use measured font widths and can use a build-approved
  alternative that fits inside the screen and clears other names and
  controls. A short rail line sharing all its track still gets its letter;
  a bus stop with no served bus route is omitted. Branch smoothing holds
  shared junctions so the picked route stays connected. The directory is
  saved on the first visit, and a network request stalled for 2.5 seconds
  falls back to a saved copy while its refresh continues. These changes
  address the audited launch and sheets-polish faults; phone signoff and
  a real screen reader pass remain release requirements.
- 2026-11-16: Capture scripts preserve the map's `main` landmark and fail
  if it is hidden, so loading and sharing images contain the drawing after
  the accessibility changes. Recall fixtures freeze their original planting
  exclusions: adding a fault seen on a newer build must not move an older
  fixture's planted faults or change what its baseline compares.

- 2026-11-01: Objective set: frequency map answering "what can I take from
  here, and how often?" Live vehicles are a bonus layer.
- 2026-11-01: Fully public and independent: RTD ArcGIS + GTFS + GTFS-realtime,
  hosted on Cloudflare Pages, code on GitHub. No trip planning.
- 2026-11-01: Frequency comes from RTD's GTFS, going slightly beyond RTD's map
  data, because it is the most useful thing a map can show.
- 2026-11-01: Zero maintenance. Sources are discovered from RTD's Experience
  item, nothing about the network is hardcoded, an hourly Cloudflare check
  rebuilds when RTD changes anything, and a failed check keeps the last good
  version live.
- 2026-11-01: Build a light V1 first (real geography and data, plain
  styling), then do the visual design as V2 with V1 as the canvas.
- 2026-11-01: Route matching handles families (FF for FF1 to FF5) and
  FlexRide codes, found from RTD's own data. The first build run without this
  matched only 83% of routes; its check stopped the build, as designed.
- 2026-11-01: Phones open on the rail network (the stations' extent); wider
  screens open on the whole district.
- 2026-11-01: V1 red-teamed (see "V1 review"). V2 is "trains in color, buses
  in ink": a blue bus palette made the light-blue A Line read as a bus, and
  only rail needs color to be told apart.
- 2026-11-01: Official rail colors keep their hue but are darkened at build
  time to reach 3:1 against the map, and bullet letters are white or ink by
  contrast. Five of ten official colors fail 3:1 today.
- 2026-11-01: Station service comes from GTFS, not RTD's station layer, which
  still lists ten downtown stations with no trains. Unserved stations draw
  gray and return to normal on their own when the feed has trains there.
- 2026-11-01: "Rush hours only" requires trips both before 9am and between 3
  and 8pm; other routes with no midday trips are "A few trips". The D Line
  becomes "A few trips". Part-time rail is drawn beneath full-service rail.
- 2026-11-01: Every frequency shown says it is a midday figure and gives the
  first and last trip.
- 2026-11-01: The feed's D Line trips (five a day, one way, on C Line track)
  are positioning trains, not a line. A rail line that runs one way only and
  stops only where other lines stop is not drawn or listed. This replaces
  drawing the D as "A few trips".
- 2026-11-01: Bus corridors are drawn by combined frequency, computed from
  shared GTFS stops.
- 2026-11-01: Loading is meta-first: the map starts after a few KB, layers are
  added when the style parses, GeoJSON parses in the worker, and bus stops
  load at stop zoom. MapLibre and Overpass are self-hosted. On a throttled
  phone, V1 showed transit at 8.4 s and this shows it at 6.7 s. Preloading
  the route data alongside the library made it slower, so the page doesn't.
- 2026-11-01: MapLibre, not Leaflet: vector basemap styling, `line-offset` for
  shared track, label collision, and WebGL performance outweigh its size.
- 2026-11-01: The map is the interface: no single assumed question ("nearest
  stop") and no fixed views; tapping anything explains it. Phones first.
  Sense of place is a goal alongside looks: clear street names, highway
  shields, neighborhoods, landmarks and relief, on a quiet basemap.
- 2026-11-01: Rail keeps its official colors as fills, with a darker
  same-hue outline for contrast, replacing darkened fills (which turned G and
  C the same brown).
- 2026-11-01: Highway shields are shown after all (reversing "no highway
  shields"): they're how people orient, and the shield shape keeps them
  distinct from bus route tags.
- 2026-11-01: No title or tagline on the map. The key is a small button
  that opens on demand ("weekday middays" lives in the key, over the bus
  tiers). No zoom buttons on touch screens. Controls are solid white, in the
  site's own style.
- 2026-11-01: Points of interest from the project's own database are planned
  for V3, appearing at neighborhood zoom.
- 2026-11-01: MapLibre 6 (ES modules), not 4: current, patched for the
  attribution XSS, with newer line and label rendering. A few hundred KB more
  is acceptable for a map that should look its best.
- 2026-11-01: Surveyed six agencies' and Google's online maps (see "Why").
  Ours drew lines a zoom or two before naming them, so the opening view named
  no line, station, or airport. New rule: name what you draw, and draw
  lighter what can't be named yet. Labels move earlier (see "By zoom level").
- 2026-11-01: The full network is the default view, because people looking
  up a transit map expect to see all of it. A Live button turns it into right
  now: next-90-minute frequency, idle lines as hairlines that say when they
  start, vehicles, predictions, and alerts. This replaces "live vehicles are
  a bonus layer". Making Live the default was considered and reversed: at
  9pm it shows 5 frequent lines of 117, which reads as a broken map to
  someone who came to see the network.
- 2026-11-01: The full map is labeled as weekdays 9am to 3pm. Weekday
  evening, Saturday, Sunday, and a picked time live in the key, not as more
  buttons, and every time can be shared by link.
- 2026-11-01: First visit opens on the whole network; returning visitors open
  where they left off; the map never centers on your location by itself
  (that would assume the question is "what's near me").
- 2026-11-01: No trip planner, but place, stop, and "From here" panels link
  to directions in Google Maps (Apple Maps on Apple devices).
- 2026-11-01: The map, data, and schedule work offline after the first
  visit. Spanish is planned for later.
- 2026-11-01: Map labels in Overpass, from glyphs the build generates from
  the same font package as the interface, replacing Noto Sans.
- 2026-11-01: Rail is drawn from GTFS shapes, with RTD's map geometry as the
  fallback. RTD's map draws some lines twice with tail track and spurs, which
  made line ends look wrong (the E at RidgeGate). The build keeps each line's
  track once, cuts tail track at the end stations, drops short kinks, and
  moves stations onto their track.
- 2026-11-01: Shared track is ordered by place, and a smaller place inherits
  the order of a bigger one its lines run on into, so lines no longer cross
  where one joins or leaves (E and R crossed at Lincoln).
- 2026-11-01: Stations are capsules laid across the track, as wide as the
  lines they serve, replacing circles that covered side-by-side lines.
- 2026-11-01: Bus numbers are knocked out of their lines until zoom 14, with
  outlined tags only from there. Filled navy tags from the opening view read
  as highway shields, covered streets, and outweighed the buses they named
  (user review).
- 2026-11-01: Line-end signs name where trains say they're going (the GTFS
  headsign without the line's name) rather than the station's full name, so
  every sign fits on a phone ("Jeffco", not "Jefferson CO
  Government-Golden"). Phones open on the stations and the signs together.
- 2026-11-05: Line-end signs are arranged together, clear of each other at
  every scale from the smallest phone in, replacing one sign at a time at a
  single scale, which let signs meet at other scales and hid Lincoln and the
  Union Station sign. Wheat Ridge Ward faces west because no arrangement
  clears otherwise, so phones open at about zoom 8.4.
- 2026-11-05: City names come after signs and step beside their point when a
  sign covers it, so Denver shows with the Union Station sign. Route numbers
  come last, placed in order so the ones left out share a street.
- 2026-11-05: Wider screens frame rail and buses every 30 minutes or better,
  not every route, so the network fills the screen.
- 2026-11-05: The speed floor is typical 4G, under 2 seconds; slow 4G is a
  stretch.
- 2026-11-05: Route families: a route RTD's map draws on its own is never
  another's family member. The outside review's rule that a variant left
  unjoined fails the build is reversed: it flagged routes RTD draws on their
  own, and a build that stops over a name breaks the zero-maintenance rule.
- 2026-11-05: A bus ending within 400 m of a station goes to that station
  (was 300 m), so the 15 and 20 go to Colfax Station, not "Billings", now
  that route ends come from the trips.
- 2026-11-05: Phones narrower than 360 px are not a target. A 320 px screen
  would need about zoom 7.1 to show every sign whole, where signs meet, so
  the westmost sign is cut by the edge there instead.

- 2026-11-05: Bus frequency is measured per stretch of a route, not once per
  route. The build cuts each drawn line into 50 m cells, matches them to GTFS
  shapes, measures the weekday 9am to 3pm gap in each direction at the middle
  of each stretch's longest run, and the worse direction sets the tier. Runs
  under 600 m (300 m at a free end) merge into a neighbor. The Flatiron
  Flyer family was drawn as every 15 min all the way to Aurora, where few
  trips run, and routes 83, 225, 228, AB, AT and NB had the same error. 31 of
  108 bus routes are split; `directory.json` keeps one entry per route.
- 2026-11-05: When trips bunch, headway uses the average gap instead of the
  median if the average is more than 1.5 times the median. In the November
  2026 feed, bunched pairs ran at 4 times or more and ordinary drift stayed
  under 1.4. Route 8's Broadway stretch went from every 7 min to every 30.
- 2026-11-05: Streets shared by several routes get one label naming them
  ("30 · 31"), from `busnames.geojson`, loaded lazily. This is naming only:
  lines are still drawn per route, and combined frequency stays an open
  question.
- 2026-11-05: Stops carry `lines` (the drawn routes that stop there) and a
  `heading`, because popups listed routes that pass but do not stop, with no
  direction. `meta.json` gains `window`, `rail[].ends` and `counts.busnames`,
  and `tiers` counts routes with a stretch in each tier. FlexRide `url` is
  null for every zone; the page links RTD's general FlexRide page.
- 2026-11-05: Basemap: Interstate and US highway shields fade out at 14.5–15
  and 13–13.5, and US routes get their own notched shape, so "40" on Colfax
  doesn't read as a bus tag. State highway numbers are not drawn. City names
  fade out 12.5–13.5 and towns 13.5–14.5. From about zoom 14 street names sit
  beside the street, not on it. Water names skip intermittent water.
- 2026-11-05: Bus looks: every 31 min or more is one look and one key row
  (`#78848F`), because the 30-minute, hourly and less-than-hourly looks could
  not be told apart, and the key's swatches were in the wrong order.
- 2026-11-05: The key's button shows a new icon, the word "Key" and the time
  shown; the open key has "Buses", "Trains" and "On the map" sections, with
  rows only for what the data has. Rail letters repeat about every 90 px on
  phones and are placed before station names. Stations are ticks below zoom
  10.25 and capsules from 11; a closed station's ring and name both show from
  13.
- 2026-11-05: The map is north-up and flat, with rotation and tilt off (also
  stripped from the link), because a rotated map had no way back. It can't be
  panned far outside RTD's area, a locate that lands outside leaves the map
  where it was and says so, and a "Show the whole network" button joins the
  map controls.
- 2026-11-05: Short screens (under 500 px tall) open framed like phones, with
  10 px side margins on phones. Known limit: on a tall phone the network
  still fills only about a third of the height, because the line-end signs
  set the opening zoom.
- 2026-11-05: One panel replaces popups: a bottom sheet on phones (peek 120
  px, half, full; opens fit to content up to half) and a 380 px card on the
  left on desktop. A tag or rail letter opens its line; a shared-street label
  opens a short list; a tap on lines opens "Routes here"; a stop, station
  (trains first), Park-n-Ride or FlexRide zone opens its own panel; a tap on
  nothing closes. A Park-n-Ride within 300 m of a station opens the station.
- 2026-11-05: Route panels put the midday figure and "weekdays, 9am to 3pm"
  together and the first and last trip on a separate line, and say "here"
  and "No weekday service here; runs Saturday and Sunday" where stretches
  differ. Choosing a route draws it over a white casing and fades the rest to
  about 20%.
- 2026-11-05: Loading order: `directory.json` after the first draw,
  `busnames` from zoom 10.8, stops from zoom 14.
- 2026-11-06: Search and the Lines list are built. Search is the top row on
  phones and desktop, with a "Lines" button at its right end; the key moves
  to the row under it. Search covers routes, stations, Park-n-Rides, transit
  centers and stops, not addresses or landmarks. The review found nothing
  could be found by name or opened by keyboard.
- 2026-11-06: The separator in map labels is the bullet "•", not the middle
  dot, because Overpass's middle dot has no width and "30 · 31" drew as
  "30 ·31". Page text uses a drawn dot.
- 2026-11-06: A highlighted bus route keeps each stretch's own tier color
  and dash, so the lighter parts still read as less frequent.
- 2026-11-06: Dark mode follows the system setting, with no toggle and
  nothing stored. One palette (`palette.js` and CSS custom properties)
  holds both themes, and a change re-colors in place. Bus tiers keep their
  order (13.7, 7.9 and 3.9:1 on dark land). Rail colors under 4:1 on dark
  land are lifted by rule (E, N and T today). This closes the "Dark mode"
  open question.
- 2026-11-06: A panel's title takes focus when it opens but shows no focus
  ring, because the ring covered the line under it. Everything reachable by
  Tab keeps its ring.
- 2026-11-06: Where two stretches of a route meet, a stop or tap there
  shows the busier stretch's frequency, because all of its buses pass that
  spot. Stop 17731 showed route 83 as every 30 min when it is every 15.
- 2026-11-06: In search, a station or Park-n-Ride whose whole name was
  typed leads the list. "Union Station" used to open the C Line first.
- 2026-11-06: A phone held sideways frames the network beside the search
  bar and key. Under them, Boulder was cut off.
- 2026-11-06: Shared-street labels name at most three routes when they would
  run past 16 characters, never end in "+1", and repeat half as often when
  long. Downtown Broadway read "0 • 0L • 83 • 10 +7" three times on one
  phone screen; 41 labels ended in "+1"; the longest was 26 characters, now
  17.
- 2026-11-06: Every button and link gets `tabindex="0"`, because Safari's
  Tab key skipped Lines, the map's buttons and every row in a panel. Checked
  in Playwright's WebKit and Firefox builds: the Tab order now matches
  Chrome's. The search box's focus ring and the results list's height have
  fallbacks for browsers without `:has` and `dvh`.
- 2026-11-06: Tall phones open centred on the full-strength network (rail
  and buses every 30 minutes or better), not on rail alone: the stations'
  width still sets the zoom, the frame grows north and south as far as the
  height allows, and the bottom margin clears the buttons. Before, the
  bottom third of a tall phone opened on empty map.
- 2026-11-06: Every stretch was recounted from the raw GTFS, independently
  of the build's code. Every "every N min" matched. One bug turned up: where
  a shape passes a place twice, the build kept only the closer pass, and on
  the airport approach that was the empty run back out past the last stop,
  so the AB, AT and AL were drawn "a few trips a day" for 1 to 2 km where
  their full service runs. Each trip pattern now takes its closest pass that
  is in service. 170 stretches became 165; no other route changed.
- 2026-11-06: Phones open zoomed in, not on the whole network (reverses
  2026-11-01 and the phone framing of 2026-11-05). The whole network on a
  phone was a strip of signs and station marks too small to read. Phones now
  open on the middle 60% of weekday service, derived by the build
  (`meta.bounds.core`; today central Denver and west Aurora, about zoom 10),
  with a labelled "Whole network" button one tap away. Wider screens still
  open on the whole network.
- 2026-11-06: If the browser already allows location, the map opens on you
  at zoom 13.5 (reverses "never centers on your location", 2026-11-01). The
  page still never asks on load, a shared link still wins, and someone
  outside RTD's area or already using the map is left where they are.
- 2026-11-06: An overview below zoom 9: lines, a letter at each rail line's
  end, and city names. Station ticks, the names on line-end signs, bus
  numbers and FlexRide zones start at 9; station names and letters along the
  lines at 9.75 (was 10.5), so every phone's opening view has them.
- 2026-11-06: No sign at Union Station (reverses the ink hub sign of
  2026-11-05). It named a station, not a line, over the busiest part of the
  map; the station is named like any other.
- 2026-11-06: City names are small letter-spaced capitals that give way to
  rail, stations and station names from zoom 9 and sit beside their point
  (replaces "City names come after signs", 2026-11-05). In the overview
  they stay on their point.
- 2026-11-06: Light-theme neighborhood, minor road, shield, water and park
  labels darkened to 4.5:1 (closes the open question).
- 2026-11-06: "Every mark earns its place" becomes a design principle,
  after a review of the phone's opening view on a real phone found labels
  placed where there was room, not where they were needed. Until zoom 11:
  only stations where six or more routes meet are named (was: any station
  with room, which named the N line's quiet end and left downtown bare);
  towns, FlexRide zones, Interstate spurs and US highway shields are not
  drawn; rail letters repeat every 110 px on phones, not 90. Towns are set
  in small capitals like cities. "Whole network" hides while the whole
  network is on screen.
- 2026-11-06: Line-end signs are the line's letter alone at every zoom
  (reverses "Line-end signs name where trains say they're going",
  2026-11-01, and the names from zoom 9 in the overview entry above). Chris
  asked for letters only; it was first applied only below zoom 9, which was
  wrong. A destination on the map repeated the key and covered the map to
  do it. End stations are named by the same rule as every other station.
- 2026-11-06: Rail letters repeat every 90 px on phones narrower than
  375 px, and stay at 110 px on the rest. With the smaller signs, 110 left
  the C line with no letter in a 360 px phone's opening view.
- 2026-11-06: "No name covers a line" becomes a design principle (Chris:
  labels "should try to avoid covering lines at all costs. Even if that
  means putting them a little off-centre"). Every drawn line holds names
  off; a name moves up to 3.4 em to a clear spot or isn't drawn. Lighter
  bus lines count from zoom 11.5. Station names may cross a lighter bus
  line, nothing else may. Street names sit beside the street at every zoom.
  City names follow the same rule at every zoom (ends "in the overview they
  stay on their point", same day). Cost, accepted for now: DENVER and AURORA
  are missing from some far-out views, Union Station is unnamed until about
  zoom 12, and most main streets are named from about 13.5.
- 2026-11-06: Line-end letters only below zoom 9.75 (was: to zoom 13). Chris:
  with letters on the line close by, the ones at the ends "look
  duplicative".
- 2026-11-06: Shared track redone after Chris's screenshot of B, G, N and A
  north of Union Station ("They don't line up"). Lines ease between slots
  instead of stepping (closes the "smooth taper" gap); sharing carries
  across lines 20 m apart in a chain; each pair of lines keeps its sides
  through every place it runs through in a row (replaces "bigger places are
  ordered first"); out-and-back stretches and sideways hops in RTD's paths
  are dropped. B and G swapped sides at Union Station so they no longer
  cross at Pecos Junction.
- 2026-11-06: Reading right comes before matching the survey: the build may
  nudge a line a little, by rule, where exact geometry looks wrong (Chris,
  on the four lines ending raggedly at Union Station). First use: lines
  that end side by side are carried on to end level.
- 2026-11-06: New objective: the map looks designed, and is as accurate as
  it can be while looking that way (Chris: "we want this to look intentional
  and clean, like it was designed by a person"). Where exact geometry and a
  clean drawing disagree, the clean drawing wins, within reason and by rule.
  Applied to rail: lines sharing track are drawn as one pack on the middle
  of their tracks and swing in and out of it over 300 m; every line is
  rounded over 60 m either side, so corners in RTD's paths are curves.
- 2026-11-06: The build places rail letters (replaces the spacing by screen
  width, 110 and 90 px, of earlier entries). Lines on shared track
  take turns by rule, not by which letter the map happened to draw; every
  line has a letter at every zoom; letters keep clear of stations and each
  other; and each letter sits on its own line rather than the middle of the
  track.
- 2026-11-06: Routes go by their timetable names, not RTD's map codes
  (Chris: "BOND it's not the name of the route, it's the bound"). A map
  route that is one GTFS route takes its `route_short_name`: BOND is shown
  as Bound, FMR as MetroRide, FREE as FreeRide, LD as LD1. Families keep the
  map's code. The map's code still works in search. With it, a service's
  name at the start of every sign of a route is dropped from where it goes,
  so the FreeRide goes to "Civic Center", not "MallRide Civic Center" (see
  "Route panel wording"). Not changed: RTD's other sign abbreviations ("US36
  & Bfld", "Gnprk/Lookout"); see "Open questions".
- 2026-11-06: Publishing begun (milestone 6): Pages project connected to
  the repository with the build on Cloudflare, so a build whose checks fail
  leaves the live site as it was; the refresh is the Cloudflare Worker in
  `refresh/`, as Rule 2 says (a scheduled GitHub Action was written first
  and dropped: GitHub stops them in a quiet public repository). The Worker
  treats a source it can't read as unchanged, so an RTD outage never
  triggers a rebuild that would fail on the same outage.
- 2026-11-06: Live. First production build succeeded; the refresh Worker is
  deployed (cron `23 * * * *`, `DEPLOY_HOOK` secret set). From here, RTD's
  data changes reach the site within about an hour with no one involved.
- 2026-11-06: Bus numbers from zoom 13 are rows of pills, one per route,
  filled in the tier's color, instead of one outlined box of numbers with a
  count ("0 • 15 • 15L +13"). Chris's phone screenshot of downtown at night:
  the boxes' outlines were the color of the streets, the dots between
  numbers looked like stops, the same three numbers sat in three boxes
  within four blocks, and nobody can act on "+13". One pill per route is how
  bus maps number their lines. The count became a "+" pill, so stretches
  with the same row merge; rows with a "+" leave at 15, where stops take
  over. The panels' bus bullets are the same pill, so the map and the lists
  match.
- 2026-11-06: All bus route numbers taken off the map, at every zoom, the
  same evening. Chris, on the pill rows: they can be read, but it isn't
  intuitive what the information is telling you, and that isn't good map
  design; start from a map with no labels at all and add only what is
  absolutely necessary and makes sense. The three tries and what each got
  wrong are under "Bus routes", "Numbers", with the rule for adding one
  back. Rail letters, station names and street names stay for now; they are
  the next things to question. The shared-street reader is still built and
  tested, not drawn. The panels' bus bullets keep the pill look.
- 2026-11-06: Station names at the metro zooms (9.75 to 11) go to the ends
  of the rail lines, Union Station first, not to the stations where six or
  more routes meet. Chris: "the station labels don't make sense"; the
  screenshot named Decatur-Federal, Alameda, I-25 / Broadway, Englewood and
  Olde Town Arvada and not Union Station or any line's end. Union Station's
  name gets further anchor offsets of its own, since nothing nearer was ever
  clear (see "Reading the map", "Station names go to the ends of the
  lines").
- 2026-11-06: The labeling rules grounded in the cartographic and transit-map
  literature (new section, "Where the labeling rules come from"), at Chris's
  ask: "there have to be best practices that should inform what these rules
  should be." Two rules changed as a result, and the second principle was
  reworded from "name what you draw" to "name what can be read as named",
  which is what the week's failures had in common. Rail letters go from
  every 200 px on a lone line (every 100 px shared among lines on shared
  track) to one just past each fork and about once per line per screen,
  700 px, evenly, between, after Imhof on repeating line labels: the phone
  views had three C's, T's or E's each. The fork letter was added the same
  hour: with letters only at the middles of lines, the phone's opening view
  lost the W's, R's and A's (their middles are off its edge) and the
  downtown view lost five of nine, since all nine radiate from one station
  and their middles are miles out.
  Station names stay within about two ems of their mark, corners first
  (Imhof, Brewer), or aren't drawn; the hub's name alone may go further.
  Judged on the four fixed phone views before and after.
- 2026-11-07: The Live relay is a Durable Object that pushes, not a Pages
  Function that is polled. The pull relay planned in V1 would have cost a
  function invocation for every poll by every viewer (about 240 an hour each)
  against a free allowance of 100,000 a day, and a hundred people with Live
  on for an evening would have used most of it. One object polls RTD every
  15 seconds while anyone is connected, stops when nobody is, and pushes
  each change to every page over a hibernating WebSocket, so the cost is one
  request per connection plus a fixed four a minute. Modelled on the
  nextride departures board's relay, with no home server and no key: the
  object fetches RTD's public feeds itself. The realtime route names (101E,
  103W, 83L) are learned at build time from the trips both feeds name, not
  listed, keeping Rule 1. Each vehicle is a rounded arrow turned to its
  heading, a train in its line's color with its letter upright over it, a bus
  in ink; distinct from the letter bullets that sit on the lines.
- 2026-11-07: V3 is "right now": the V2 review's fixes first (station marks
  in both themes, shared-track stations and names from 9 to 11, a letter on
  every screen, buses that read as buses, a Key drawn by the map's code, a
  Live pill that says what it shows), then other times, live tiers, alerts
  and predictions, then the five-person test. Ordered so the first screen
  is right before the schedule work, which is larger and separable.
- 2026-11-07: Rail letters are placed 380 px apart (at the middle of each
  zoom's range) instead of 700. A set is shown for a whole zoom because a
  filter sees the zoom as a whole number, so 700 meant 990 px at the far end
  and lines crossing a phone with no letter; 380 is 270 to 540 px.
- 2026-11-07: The V2 review's "wrong theme" station marks did not
  reproduce: pixel probes of headless captures at 10.3, 11.2, 12 and 14 in
  both themes, with and without a mid-session switch, found every station
  image and every rendered mark in the right theme. The look comes from the
  tick's 1.6 px light edge on a 6 to 8 px mark drawn below full size, which
  is most of the mark. No code changed; roadmap step 1 is withdrawn and the
  edge's weight moves into step 2.
- 2026-11-07: Live trains draw from zoom 9.75 (was 11), the letter zoom.
  Checked on a phone in both themes at 9.75, 10.3 and 11 with Live on: about
  31, 19 and 13 trains in view, small arrows in the line's color that sit on
  the lines without covering the rail letters or station ticks, so nothing
  failed and the lower zoom stays. Train letters stay at 12.5; at these
  sizes they would cover the line's own letter bullets. Buses stay at 13.
- 2026-11-07: The Live pill shows the age of the positions ("Live, just
  now", "Live, 2 min ago"), never a clock time, and is redrawn every few
  seconds. "Just now" is under 30 s, about the feed's own update interval.
  Past the stale limit the age stays and the dot dims. The time it showed
  read as the time of day, not as how current the data was.
- 2026-11-07: When Live is on and trains or buses are out of view for the
  zoom, a status line says so once ("Zoom in to see the trains." below 9.75;
  "Trains are on the map. Zoom in for buses." to 13), on turning Live on and
  when the zoom settles across a threshold, not on every zoom tick. It
  clears itself, and never replaces a loading or failure line. The pill is
  not used for this, so it keeps one job, saying how fresh the data is.
- 2026-11-07: On shared track every line gets a letter before any gets a
  second (a place for each line, if they fit), and each line's first letter
  on a stretch is drawn first (`rank`, the layer's symbol-sort-key). The
  browser check showed that was not enough: in downtown, letters of two
  lines 22 px apart at the near end of a zoom collided and the map drew
  one, and a line's second and third letters took room from another's
  first. Letters now keep 28 px clear at the near end of their zoom, and a
  line with a letter within 110 px counts as named there. Measured with
  `check.cjs` on twenty seeded phone views at zoom 10 to 12: 10 of 20 at
  700 px, 15 at 380, 16 of 20 now. The four that fail: two with a line's
  stub of 60 to 130 px at the screen's edge (B, G, N; W), and two (C and W,
  290 to 310 px of C on screen) where the nearest letters sit 95 to 105 px
  off screen: a set is shown across a whole zoom, so spacing runs 270 to 540
  px and cannot be both under 300 and over a third of a screen. Step 4
  stays open.
- 2026-11-07: Station marks from 9 to 11 are decided by the build from the
  drawn track (`scripts/lib/stationmarks.mjs`, "Stations", "From far out").
  A tick spans its lines only where they stay the same distance apart for
  its own length either way, otherwise it is a dot (Pecos Junction, where B
  and G part, was a crooked bar), turned to the stretch's direction rather
  than the point's. A station nearer a stronger one along the track than the
  longer mark plus 4 px waits for the zoom where it is clear, in quarter
  zooms; only for one all its lines stop at, and never at a line's end. The
  hub, found as the place where the most lines meet, has a ring from 9.75.
  Edges are drawn for the size marks are seen at (1.1 px tick, 1.5 capsule
  before scaling), so dark-mode ticks read dark. On a phone over the hub at
  10 and 10.5, marks nearer than a mark's length went from 7 and 5 pairs to
  none, overlapping ones from 1 to 0.
- 2026-11-07: Station names sit with their nearest corner at most 1.4 ems
  across and down from the station (was 1.8, and up to 6.2 for the hub),
  so under two ems. The hub's name keeps that distance at every zoom and is
  placed before every other station name and before the frequent buses'
  keep-out, so it stays off rail and may cross a bus line; until now it
  found room only a quarter of a phone's width away. Measured headlessly
  over the hub at 10 to 14: every name within 24.4 px of its station, Union
  Station's within 19 to 24 px at every zoom (was 53 and 71 at 10 and 10.5).
- 2026-11-07: Edge letters: a runtime layer (`public/js/edgeletters.js`,
  `rail-edge-letters`) puts a letter on each rail line on screen that has
  none, 18 px in from where it enters, 28 px from other letters, once after
  each move. Build-time letters can't know the screen, and sets that switch
  only at whole zooms left 4 of 20 phone views with a line unnamed (edge
  stubs, and 300 px stretches between two letters). Twenty random phone views
  at zoom 10 to 12 now show a letter for every rail line that crosses them,
  20 of 20 in light and 20 of 20 in dark. Roadmap step 4 is done.

- 2026-11-07: Buses in dark mode are a periwinkle (OKLCH hue 265; frequent
  #a1bdf9, every 30 #7c92c1, slow #667493), not near-white, which read as
  streets: 9.2, 5.6 and 3.7 against land, 6.7, 4.1 and 2.7 against a road.
  The Key's bus swatch is set from the palette, so it is the map's line in
  both themes. A bus arrow is ink with a 2.5 px casing ring outside its
  edge (13.5:1 against a frequent line in light, 10.3:1 in dark), and
  20 to 26 are countable at 14 downtown. Bus numbers from 14.5 (was 16),
  optional, so a number never hides an arrow. Highway shields give way to
  every drawn bus line below the thin-line zoom, so none sit on a bus line
  (3 to 5 per screen at 11 before). A train more than 200 m from its own
  line's track is drawn at 45% (`public/js/track.js`); trains in service
  measured within 120 m, the Union Station yard 226 to 310. Roadmap step 5
  is done.
- 2026-11-07: The Key draws nothing of its own (roadmap step 6). Every mark
  is the map's image (`addSymbol`) at its layer's icon-size for the map's
  zoom, or its layer's paint (circles, FlexRide, the district wash, bus
  tiers), worked out from the layer definitions by `public/js/evaluate.js`.
  The station row follows the zoom (none below 9, tick or dot to 10.625,
  capsules after), the hub row shows while its ring does, and a Live
  section (train and bus arrows, the pill dot's fresh, stale and off) shows
  while Live is on. Redrawn on open, zoom, theme and Live. Below the
  vehicles' zooms the Live rows say "zoom in to see them" rather than a
  zoom number, which riders never see.
- 2026-11-07: The page's code is split by concern: startup (`main.js`),
  layers (`network.js`), drawn symbols (`symbols.js`) and the key
  (`legend.js`), so agents and people each edit one concern in one file. The
  sizes the build also needs are in one module (`sizes.js`) that both
  import; before, `stationmarks.mjs` and `basemap.js` copied them by hand.
- 2026-11-07: The "Done when" measurements of milestone 3 are kept as
  Playwright Test specs in `qa/checks/` (`npm run check`), light and dark,
  rather than as scripts in a scratch folder, so each step can be re-measured
  after any change. They run against a dev server already up and never start
  one: a server started from the config hid a server that had died mid-run.
  `npm run dev` gives wrangler a 4 GB heap, since it leaks under the checks'
  traffic and died twice at about 1.4 GB.
- 2026-11-07: The checks name Chromium as their browser. Playwright's iPhone
  14 profile defaults to WebKit, so they had been running there, where the
  software-GL flags do nothing. WebKit's GPU process reached 8.4 GB in 90
  seconds, and the 16 GB Mac ran out of memory and restarted.
- 2026-11-08: The checks run on GitHub as a nightly and on every branch
  preview, and the visual baselines are the runner's: six `-linux.png`
  captures taken on GitHub's own runner are committed, a platform with no
  baseline writes one from its run, says so in the job summary and passes
  (a red run that only said "no baseline yet" opened #32), and a Checks
  (baselines) workflow re-captures and commits them on request. A view is
  read at the map's own rest, not after a quiet spell: the page places the
  edge letters on idle, and after a teleport MapLibre can draw a dozen
  frames on a slow renderer without ever going idle, so the check forces a
  frame and waits for the letters to stop arriving (a quiet spell, or one
  idle, read the view mid-work and reported a line with no letter on a map
  that was about to draw one, #31).

- 2026-11-08: A design review rubric ("Design review rubric"): ten rows,
  each one of this document's principles, scored 0 to 3 from fixed phone
  views in both themes, before and after; Accurate and Legible must be 3,
  nothing below 2, a change is better only if no row drops and one rises,
  and the scorer is never whoever did the work. Chris asked
  for it after the bus bundling prototype was called a success for being
  countable when it did not yet look good.

- 2026-11-08: An independent `design-reviewer` agent does the second
  scoring: read-only, its own Chromium captures, blind to the builder's
  report. Chris asked whether a special-purpose reviewer should audit the
  work.
- 2026-11-08: The rubric also scores Roberts' five criteria (simplicity,
  coherence, balance, harmony, topographicity), 0 to 3 each and reported as
  their own total, because liking a map and using it well are uncorrelated
  (Roberts, 2014); score usefulness and looks separately. The reviewer agent
  and the cards in `scorecards.md` follow.

- 2026-11-08: No wash outside RTD's district: the basemap is the same
  everywhere inside the map's rectangular pan bounds. The wash hid towns,
  roads and terrain past the boundary and gave the map a ragged edge; Chris:
  "there's no reason to limit it to the RTD service area and it looks weird."
  The page no longer loads the boundary layer.
- 2026-11-08: Buses are drawn as streets by combined frequency, one line
  per street, its width the rider's rate of every route on it, replacing
  per-route lines and the trunk idea. Chris: "the trunks are not gonna
  work... show the frequency of the section of road and just have it scale
  up, so it's a single line but very thick", and on showing how many routes
  share a street: "up to a certain point, you can draw a very thin dividing
  line inside the line or something, or just make it doubly thick or
  something, but like you can indicate the fact that there are multiple
  lines without having to have like visibly separate lines and then maybe
  we use something special on the places where there's just like too many
  lines to have a divider or something." Hence `scripts/lib/streets.mjs`,
  six width classes (`public/js/frequency.js`), hairline strands inside a
  shared street from 13.5 where each strand has 2.6 px, and a core line on
  streets with more than six routes. The rate is evenness-adjusted (the
  expected wait of a rider arriving at random, not a count of buses), the
  continuous form of the `feat/v2-finish` corridor prototype's interleaving
  test; raw counts were rejected because a bunched pair would be drawn
  twice as frequent as it is to a rider. Rail keeps the lead by hue, casing
  and draw order; the busiest streets are allowed to be wider than rail
  close in, since they carry more buses than a 15-minute line carries
  trains (open whether to cap them). Part-time routes keep their own dashed
  and dotted lines and add no width.

- 2026-11-08: "Whole network" moves to the bottom row, left of Locate me,
  and folds from words to its icon after five seconds. Chris: "let's move
  that to the bottom row to the left of the arrow rather than above it. and
  let's have it start out with the label and then shrink after like five
  seconds down to the icon."
- 2026-11-07: No native iOS app. A native build needs a Mac, 99 USD a year and
  App Review for every change, and it trades away the shareable links the
  secondary audience needs. WebKit already draws the whole network in 1.6 to
  2.3 seconds at phone size, so the engine is not the problem: the gap on a
  phone is interaction and Live, which V3 is closing, not the packaging.
- 2026-11-07: On a phone the site is an installed web app (see "Installed on a
  phone"): manifest, icons, theme color per theme, and the service worker
  milestone 6 still owes. Installed rather than bookmarked, because Safari
  deletes a site's storage after seven days without a visit while a Home
  Screen web app's storage survives, and that is what makes the offline map
  dependable.
- 2026-11-07: The browser's tells are removed (bounce, pull-to-refresh, tap
  flash, long-press callout, double-tap delay, zoom on focus), but page zoom
  stays, because `user-scalable=no` would take the quality floor's WCAG AA
  with it.
- 2026-11-07: Back and the edge swipe close what's open, pushing the state
  "Shareable links" defines, so a shared link and the back gesture are one
  mechanism rather than two. It lands with V3 step 11's shareable links, and
  the page takes the hash over from MapLibre's `hash` option, which only ever
  replaced history entries and so never filled the back stack.
- 2026-11-07: The screen stays awake while Live is on and the tab is visible;
  the locate dot gets a heading cone where the device reports one, as an
  enhancement; the visual viewport holds the panel above the search keyboard.
- 2026-11-07: Push notifications deferred, not ruled out. They work on
  installed web apps from iOS 16.4 with badging and without an Apple Developer
  membership, and the Live relay is somewhere to send them from, but they need
  stored per-user subscriptions and a privacy policy, and they rest on the
  unsettled "Alert noise" question.
- 2026-11-07: No haptics. Safari has no vibration API, and the switch trick
  that produced one is a hack that newer iOS reportedly closed.
- 2026-11-08: The README and "Frequency and schedules" say how the map's
  frequency measure differs from RTD's 2016 service standards and DRCOG's
  high-frequency stops, for RTD staff reading the code. The measure itself
  is unchanged.
- 2026-11-08: Three open questions settled (see "Open questions"). Frequent
  does not require all-day service; span shows by switching times. Live
  lines hold a new tier for about 10 minutes before changing at the edges of
  the day. Alert marks only for alerts in effect now with a serious effect,
  one mark per event, after a week's review of the feed.
- 2026-11-08: This file is also published as the repository's wiki, one page
  per "## " section with a grouped contents page, regenerated on every change
  on main (`scripts/wiki.mjs`, `.github/workflows/wiki.yml`). This file stays
  the only source; the wiki is never edited by hand.
- 2026-11-08: Unattended work talks only through GitHub issue labels and
  comments: a GitHub Actions worker (`.github/workflows/agent.yml`) does
  the building, fixing and finding, and a home evaluator checks finished
  work and writes the worker's next instructions. Either side can stop or
  restart without the other noticing; the satellite overlay
  (`qa/sat/render.py`) is how builders check their own work first.
- 2026-11-08: The evaluator posts from the same GitHub account as the human,
  so its comments carry the hidden mark `<!-- agent -->`. Without it the
  worker read the evaluator's own pass note as the human's go-ahead and
  would have started the issue again.
- 2026-11-08: Work is credited to who made it (free model, DeepSeek or
  Claude) in the commit author, a "Made by" line on every comment, and a
  `made by:` label on the issue, so it is clear which models did which work.
- 2026-11-08: The worker runs DeepSeek V4.1 Flash only, and only when there
  is a reason to: instructions waiting, a human's answer, or a review once
  the map on main has changed. Its first four runs, on the free models,
  produced nothing: the models ended their turns early and the workflow
  took that as success. Now a job is done only when the agent writes
  `daily-summary.txt` (until then it is told to carry on), and the
  workflow sets the labels after each run from what really happened on
  GitHub, so a finished or stuck issue is never picked again by itself.
- 2026-11-08: The free models are no longer used; DeepSeek V4.1 Flash does
  all the building, on GitHub and on the home machine, and Claude still
  evaluates. On most jobs they were given they ended their turns within
  minutes, wrote a plan instead of the change, or left edits uncommitted,
  while DeepSeek finished its jobs and asked for evaluation.
- 2026-11-08: The checks get a model of the map in plain Node
  (`qa/drawn/`): the page's own style, data, glyphs and symbols worked out as
  line, mark and label geometry at any zoom and either theme, tile by tile,
  with the basemap from the tiles the style names. Nothing in it restates a
  width, colour, offset or font, so a styling change flows through; a drift
  test in the browser keeps the two from parting (`drawn.spec.mjs`). It
  exists because the screenshot checks only see zoom 9 to 14 of a phone
  screen, and the next steps' checks need to see everywhere.
- 2026-11-10: The checks are scored, not just run (`qa/recall/`). Every fault
  a person finds is pinned on the build it was seen on (`finds.json`), and
  faults are planted in a frozen build's data on purpose; `npm run
  check:recall` reports how many of each the checks catch, and fails when a
  change catches fewer. A report with few findings no longer counts as a good
  map on its own: the checks had been tuned until the report came out clean
  while most of the faults in #42 were still on the map.
- 2026-11-10: A break in a line is judged as a rider sees it (#43,
  `qa/drawn/routes.mjs`): each route is followed across every piece that
  carries it, and a break is a line end with nothing drawn over it whose
  route carries on just ahead across empty land. The old check compared
  pieces inside one feature only, so it never saw a bus line, which is many
  street features, break where one street meets the next.
- 2026-11-10: A branch fails its map check when it adds a fault main
  doesn't have (#45): every preview runs `npm run check:map` on itself and on
  main's live site with the same checks, and the commit status `checks/map`
  says what it adds and removes. An agent asks for a phone check only when
  that passes or each new fault is answered in the issue.
- 2026-11-10: Six principles, in priority order, at the top of this file
  ("Principles"): nothing a rider acts on is wrong; everything can be read;
  how often service comes is obvious; every label belongs to one thing; calm;
  looks designed. Chris accepted the order after a review found the
  principles spread over four sections with nothing to say which wins, so
  each conflict (a city's name against a line, a clean drawing against the
  survey) had been settled on its own.
- 2026-11-10: The map must show which bus route is which without a tap, at
  the appropriate zoom (reverses "buses carry no number" of 2026-11-06 as a
  principle; the bar it set stays). Chris chose this over "weight says how
  often, a tap says which": the Nov 8 bus cards had marked main down because
  a rider can't say where a bus goes, a question this file had never
  claimed. No number is drawn yet. The scheme and its zoom are #7, and until
  one ties every number to one line or one street the map carries none.
- 2026-11-10: Facts are never set by hand, but a visual fix for one named
  place may be, in a file the build reads, tied to RTD's own ids and a
  fingerprint of the geometry so it drops out when RTD changes the place
  (narrows "always a rule in the build, never a hand edit of one spot" of
  2026-11-06). Chris chose it because a general algorithm was being written
  for single places: only Union Station has platform groups. Not built
  (#64).
- 2026-11-10: The rubric's Accurate and Legible are gates that pass or fail,
  by the measured checks where they exist, and Roberts' five criteria are no
  longer a second total: simplicity, balance and harmony join Drawn on
  purpose, Calm and Gorgeous, and coherence and topographicity are rows. Ten
  judged rows, out of 30. Chris agreed after two reviewers scored the same
  main 24 and 21 and round two's accuracy 2 and 0, and because "poster
  quality" means nothing for accuracy. The Nov 8 cards keep their old form.
- 2026-11-10: No panel of people. The six validation tasks are run by an
  automated task test (not built, #66), and Chris reviews the map himself
  when he chooses. Replaces the five-person test of milestone 5 and V3 step
  11.
- 2026-11-10: Frequency stays a weekday 9am to 3pm measure (#35). A reviewer
  found the 120 drawn hourly though it comes about every 30 minutes in rush
  hours; ten routes are hourly at midday and about every 30 in rush hours,
  and four go from every 30 to every 15 or better. The lines keep the
  midday measure the key names, and the route panel gains weekday morning
  and afternoon rush-hour rows in RTD's own periods, 6 to 9am and 3 to 6pm
  (#22). A longer measuring day (6am to 7pm) was not adopted: the 120 would
  still draw hourly, and the 8, 88 and 92 would drop from every 30 to
  hourly. A time-of-day choice is looked at again once streets are drawn as
  one line. Chris left the choice to the review; it took the research's
  recommendation.
- 2026-11-10: Bus streets are built on one street graph from RTD's own
  lines (#80). RTD's routes share their streets' centrelines, so the build
  joins the lines where they meet instead of finding shared streets by
  proximity (35 m, 25 degrees), moving each to the middle of its routes and
  stitching the pieces back together. On the union-building batch that
  stitching broke bus lines in 346 places at z14 to z17 (#77); drawn from
  the graph, a break can only come from RTD's lines, and the few there are
  joined. Built in stages from main: the graph and widths with divided
  roads as two lines (#80), divided roads as one line (#81), then the
  batch's readable-geometry rules as graph operations (#82).
- 2026-11-11: Bus terminals are RTD's bus-station facilities (class `BUS`
  or `STN`), drawn as their halls from OpenStreetMap, with the lines that
  board inside ending at the hall's edge, as round four drew them, now on
  the street graph (#82). Round four found terminals from where streets
  dangled, which counted breaks in the lines (#78); RTD's own class for its
  bus stations names them instead. A divided road is one line out to z16
  and its two carriageways from there in (#81, Chris's choice), and ramp
  circles, small loops and terminal loops are drawn as the turn the bus
  makes or a short end to the place it serves, on the graph (#82).
- 2026-11-08: A station whose lines stop at platforms too far apart for one
  mark gets a mark at each platform group, joined to the station's own mark by
  a thin line (see "Platform groups"). The groups come from the GTFS child
  stops, clustered by distance and by shared lines, so nothing knows a station
  or a line, and the rule covers any station RTD splits this way, not the one
  place it happens today. It replaces the known limit where Union Station's
  four commuter lines ended with no mark, 273 m from the station's point.
- 2026-11-08: A rail station draws its real shape from OpenStreetMap at build
  time: its platforms, the canopy over them and its station building, matched
  by tag and by the station's own platform stops, never by name (see "The
  station's real shape"). Lines run along the platform they stop at to the
  platform's real end, and a station with a station building takes the
  platform group nearest it as its point, so Union Station's one name and
  ring stand on the train hall and the historic building, not at the
  light-rail tip RTD's single point falls on. A platform group's mark now
  stands on the track at the platform's stops, where riders board, because a
  line no longer ends there. The station building is drawn as the bus halls
  are, a faint fill with no outline. (Ported onto the street-graph bus work
  from the union-building batch, #83; that batch's bus terminal text is not
  carried over.)
- 2026-11-08: Round four, Union Station. A train runs the whole platform it
  stops at, so a line ends at the platform's far end from the side it came in
  on, and the lines of a terminal end together in one row with the station's
  mark drawn across it, not fanned out at whichever end RTD's own route ends
  happen to fall on (see "The station's real shape"). This is the rail half
  of that round; its bus-hall changes are not ported, since the street graph
  draws the halls and the lines that end at them.
- 2026-11-11: "The rail line breaks at I-25 and Broadway" (a screenshot at
  zoom 11). A line that leaves a pack eases to its own track over all the
  room it has, up to 1.5 km, not within the 300 m it takes the other lines
  to be 250 m away ("Shared track", step 8). And the two marks at Union
  Station were still 12 degrees apart on the live map: once the lines were
  cut at their marks they ended on the walk's line instead of crossing it,
  and the mark was not turned; a track that ends within 2 m of the walk's
  line now counts as crossing it.
- 2026-11-11: Chris's review of the stations the evening they went out.
  The light rail had no mark at its end at Union Station at zoom 13: a
  platform group its lines end at is now marked from zoom 11 without waiting
  to clear the station's own mark, by a filter on a whole zoom. The two
  marks at Union Station are parallel, both along the walk. The gap between
  T and E at Lincoln was wider than between E and R: lines sharing track are
  put on one path and written to 0.1 m ("Shared track", step 9). Where a
  line of a pack ends, the others take their places under its end mark
  instead of easing afterwards (step 8). A line runs on parallel to its
  platform, and ends under a hall's roof where there is one (the airport);
  hall roofs are drawn like station buildings.
- 2026-11-11: Stations, after looking at each terminus at a phone's size
  (#83). A station a line ends at is marked at the line's end, and the line
  runs straight along its platform to it; this replaces the cut at the stops
  of 2026-11-10 below wherever the mark can stand at the end. Where a hall
  lies between a station's platform groups, their marks stand in line with
  it and the walk between them runs along it (Union Station), because a walk
  at an angle across the hall is not how anyone would draw it; there the
  lines are cut at the marks, and the platforms and roofs past the marks are
  not drawn. The walk is a row of dots, not a hairline. Lines on tracks more
  than 20 m apart are separate groups, so A has a mark at Peoria. A stop only
  trains call at is not drawn as a bus stop. The hub's name stays off lines
  from zoom 15. Lines ease between slots in thirty-seconds of a width.
- 2026-11-12: The symbols' canvases are created with `willReadFrequently`
  (#105). Profiled in headless Chromium, reading each symbol back off a GPU
  canvas (`getImageData` for the map, `toDataURL` for the key) took 3 to
  4.5 s and 1.3 s of the page's opening main-thread work; with the option,
  about none. At the "Quality floor" profile (170 ms, 9 Mbps, 4x CPU) the
  main thread was blocked 2.2 to 2.5 s during load instead of 4.8 to 5.8 s.
  Drawing the symbols at build time into a sprite sheet was the other way;
  it was not needed once the cost turned out to be the read, not the
  drawing. The symbols look the same in both themes; only edge pixels'
  anti-aliasing differs.
- 2026-11-10: A rail line ends at the mark of the station it ends at, not
  past it. Running each line along its platform to the platform's far end
  while the mark stays at the stops, where riders board, left lines running
  on past the station they end at: on the map-fixes branch's build that was
  41 to 53 px at zoom 16 at Union Station's light rail (C, E, W), 51 at
  Golden, 47 at Lincoln and 64 at the airport, and 16 overshoots in the route
  check (#74, #75). The line is now cut where its
  end station's mark, or its platform group's mark, crosses it (see "The
  station's real shape").
- 2026-11-08: Round three on the sketch evaluation. A place whose name is a
  served station's label (the Union Station neighbourhood) is no longer named
  by the basemap: the served stations' labels are read from stations.geojson
  when the page loads and passed to the place layer, so the station has the
  one name it deserves (see "Basemap"). On an approach where branches bunch at
  one place, a line's letter shows once: the third-of-a-screen guard gains a
  200 m floor in metres, and a place is only added for a full spacing of extra
  track, which had rounded a half-over into a second letter on Union
  Station's platform-short tails (see "Rail bullets"). The hub's name is now
  placed before rail's keep-out as well as the buses', because at a station
  the lines end there: every point beside the mark is on a track, and a
  haloed name on its own station's tracks reads where no name at all does
  not.
- 2026-11-12: Links to the map get a preview: Open Graph and Twitter tags
  titled "RTD system map", with a picture of central Denver made from the
  live site by `scripts/og-image.mjs` (see "Link preview"). The picture is a
  committed file, so it shows the map as it was when made; the route letters
  are hidden because they stack at Union Station at that size (#114).
- 2026-11-12: The browser tab says "RTD system map", as the link preview
  does (was "Denver transit map (unofficial)"). The key's first line still
  says the map is unofficial.
- 2026-11-12: Four sheets (#117). Alongside the continuous map, the same data
  is drawn as four finished phone maps at zooms 10, 12, 14 and 16, served at
  `/sheets/`. Each sheet shows every route. The build places lines, station
  marks, letters and names for each sheet's scale; the page holds only
  colours and widths. Reason: the continuous map kept gaining per-zoom special
  cases and was never finished at any one zoom. Continuous zoom comes back
  later as drawing between sheets.
- 2026-11-12: Sheets are drawn, not traced (#117). Station bars are squared
  and the platforms of one terminal made parallel, ending lines curve into
  their bar, divided roads and streets too close to tell apart are one
  midline, short breaks in bus streets are bridged, and a bus line's weight
  holds for a few blocks. Stops show only on sheet 4, and sheet 3 names only
  main streets. Reason: Chris's phone review found each view had things that
  were true to the ground and not beautiful; he asked for small fudges of
  place and shape where they make the drawing clean.
- 2026-11-12: Sheets draw bus stations' halls, and four more "drawn, not
  traced" rules (#117). A hall wide enough to see on a sheet is a quiet room
  that its buses' streets end on, square to the wall. A turnaround whose data
  stops short of the street it leaves from is closed. Two ways round a strip
  too thin to see into are one street. Along one street only blocks well
  apart carry the route list, and a long list is three routes and a count.
  A short stretch takes the weight of the busier street it runs into. Where
  a rail line joins or leaves a pack, the others slide over about three times
  as far as before. Reason: at Union Station and Civic Center bus streets
  ended in mid-air where buses go indoors, turnarounds read as scraps, the
  same long list repeated block after block downtown, and lines beside one
  that ended jogged at its last station.
- 2026-11-12: Sheets give bus streets real corners, and halls are squared
  rooms. Streets are cut and joined wherever they meet before rings, strips
  and stubs are judged; a stub is measured from its loose end to the first
  corner where streets part; a slim turnaround loop is one street; two
  streets tied by short links are one; a gathered turnaround never bends a
  street running through it; a hall is the squared room over its outline
  and no street is drawn inside one unless it crosses straight above.
  Reason: stray spurs, the Decatur-Federal tangle, teardrop loops, ladder
  cells and the torn outline of Civic Center's hall all came from streets
  that touched without a shared corner, or from a surveyed shape drawn
  true. The stub rule's old bound (half a percent of route length) is no
  longer claimed; it was measured for single pieces.
- 2026-11-12: Sheets set route numbers beside their street, not on it.
  Reason: in the dark theme especially, the street showed through the
  gaps between figures, so "0, 6, 10" read as "0-6-10".
- 2026-11-12: Sheets' halls are a shade off the buildings in both themes.
  Reason: in the dark theme a hall was the same tone as the blocks round
  it, and in the light theme nearly so; only its edge showed.
- 2026-11-12: Sheets draw a street straight across a cross street it met at
  two corners a little apart. Reason: the two corners drew as a step in
  the street with a break in its weight where the quieter link showed
  between them.
- 2026-11-12: Sheets keep one weight along a street where nothing else
  meets it. Reason: pieces weighed apart left a short dark tick on the end
  of a pale street at the downtown hub on sheet 1.
- 2026-11-12: Sheets pair a slim loop's two sides by nearness. Reason: long
  out-and-back loops whose way back ran a little longer were left as a
  doubled line two pixels apart (on sheets 3 and 4).
- 2026-11-12: Sheets draw the quietest bus streets brighter in the dark and a
  shade darker in the light, each class still well above the one below.
  Reason: on dark ground the hairline streets with a bus an hour faded out.
- 2026-11-12: Sheets draw a street straight where it strays only a pixel or
  two from a straight line. Reason: Colfax kept two gentle bends either side
  of Lincoln on sheet 3, left by the divided road's middle found block by block.
- 2026-11-12: Sheets cut a street that runs through a hall at both walls.
  Reason: a quiet street across Union Station's hall read as a notch in the
  room; streets crossing a hall had been left whole.
- 2026-11-12: Sheets lead a street's loose end on to a rail station a short
  walk ahead. Reason: the routes that turn round at Peoria ended in the open
  south of the station on sheet 4; their loop is drawn as one street out to
  its far end, after the rules that join loose ends to other streets run,
  and those rules only look for streets, never stations.
- 2026-11-12: Sheets set a street's numbers on the side with room, and only on
  blocks long enough for them. Reason: south of downtown on sheet 2 the
  numbers of one half of a one-way pair sat on the other half, and a
  number on the short rung between them overran both.
- 2026-11-12: Sheets end a line at its last station's bar, whatever tail
  track runs on past it. Reason: on sheet 4 three light rail lines ran about
  100 px past Union Station's bar to a ragged cut; a line counted as ending
  only when its track stopped within three pitches of the station, which at
  zoom 16 is a few yards.
- 2026-11-12: Sheets set lines that end at one bar from either side beside
  each other along it. Reason: on sheet 1 light rail and commuter rail met
  head to head at Union Station's bar, so E read as running on into N.
- 2026-11-12: Sheets draw lines that end back to back at one bar on a fat bar
  with a divider down it, in place of two bars joined by a link. Reason:
  Chris asked for Union Station on sheet 1 to be one marker, slightly fat,
  with a divider through it, and found the angled link on sheet 2 confusing
  and not beautiful.
- 2026-11-12: Sheets round a street's turns and smooth its curves. Reason:
  the FreeRide loop beside Union Station's light rail on sheet 4 turned in
  sharp angles where its pieces met and was faceted between them; Chris
  said it did not look hand drawn.
- 2026-11-12: Sheets draw a turnaround's bow in one sweep. Reason: rounding
  corners left the FreeRide loop by Union Station with a bulge and a pinch
  from the route data; Chris saw a bend that made no sense.
- 2026-11-12: Sheets don't lead a street that ends at a bus station's hall
  on to a rail station. Reason: route 15's few trips out of Union Station's
  hall were drawn back across to the light rail bar, a line that isn't
  there, beside the FreeRide loop on sheet 4.
- 2026-11-12: Sheets say which trains end where, and what a hall is. Where
  two or more lines end together at a bar, the station's name carries their
  letters in a row; a station's bar far from its first is named too; a long
  hall is lettered "Bus concourse" (underground) or "Bus station" down its
  length; a place that shares a station's name is not lettered by the ground
  map; the closest sheet lists up to seven routes on a street before "+N";
  street names sit beside their street on the closest sheet, where the bus
  street's own marks had kept them off. Reason: Chris's red-team of Union
  Station on sheet 4: no line letters in view, no name at the light rail
  end, the hall read as a road, no street names, routes hidden behind "+N".
- 2026-11-12: Sheets end rail at a hall's wall, set corners beside a wall on
  it, keep a street no lighter than a street whose routes it all carries, and
  leave out a stop ring half under a rail line. Reason: on sheet 4 at Union
  Station the commuter lines ended inside the bus hall, the FreeRide loop
  stopped five pixels short of it, a street carrying eleven routes was drawn
  lighter than one of the two that fed it, the same "15, 19" was heavy on
  one side of the hall and faint on the other, and a sliver of a stop ring
  showed from under the light rail.
- 2026-11-12: Sheets label a street across runs where no run of one list
  holds it, listing every route on the lettered stretch. Reason: Chris saw
  15th and 17th downtown unlabelled on sheet 3. Their lists change by a
  route or two at almost every cross street, so no run of one list was
  long enough for its sixteen or so routes. One row is preferred to two
  stacked: a stack turned with the street claims a square around itself
  on the page, and pushed the FreeRide and nearby labels off.
- 2026-11-12: Sheets list every route on a street's label, or leave the
  stretch unlabelled: no "+N". Reason: Chris, "it's absurd to have that on a
  map". This replaces the three-routes-and-a-count rule and the seven-route
  limit on sheet 4 from earlier the same day. Labels became their own
  features along a run of blocks with one list, and the sheets' tiles are
  drawn one zoom out with a wide margin so a label's stretch is whole in
  the tile that places it.
- 2026-11-12: Sheets put stop rings on their streets, keep a turnaround's
  bow clear of rail, start a line's lead-in from its station, draw halls
  over street ends, and give route lists one order. Reason: Chris's
  red-team of Union Station on sheet 4: rings floated beside or between
  streets; the FreeRide bow ran against the light rail and its bar; the
  light rail wiggled just before its bar, because the lead-in was measured
  from the tail track's end; streets ended in round blobs across the hall's
  wall; one loop read "FreeRide, 15" and "15, FreeRide". A tapped stop or
  street on the sheets also showed "undefined": the tap now reads what the
  sheet holds.
- 2026-11-12: Sheets: bus street weights follow the buses. Chris: "the
  street grid lines in downtown don't make sense in terms of how thick they
  are and where". Three rules handed a weight from one street to another
  whatever routes each carried: an hourly street north of Colfax and
  Broadway was drawn at the heaviest weight, and one short heavy piece of
  route 28 made hundreds of pixels of it heavy. On sheet 2, streets drawn
  heavier than their own measured service fell from 3,143 px to 270 px; on
  sheet 4 from 223,931 px to 990 px.
- 2026-11-12: Sheets: a scroll goes to the next sheet. Chris: "scrolling
  just bounces you back out ... unless you scroll wheel in quite a lot".
  The page judged a zoom against the sheet shown and needed a third of the
  way; and MapLibre does not mark a single wheel notch as the reader's, so
  one notch left the map between sheets. Checked in Chromium with real
  wheel notches and pinches.
- 2026-11-12: Sheets: two rows of route numbers where one does not fit
  (Chris: "you can stack routes into two rows above a street").
- 2026-11-12: Sheets: a line does not end at a station while another of its
  stations lies beyond, and a name is never nearer another station's bar
  than its own. On sheet 1 the E line was said to end at Lone Tree City
  Center, and "RidgeGate Parkway" and "Lone Tree City Center" each sat
  beside the other's bar (Chris: "this looks ugly and inaccurate").
- 2026-11-12: Sheets: bars at the last stations of a line sit on their
  lines, and a crowded last station is named beyond the line's end. Chris,
  of the south end of E and R on sheet 1 after the fix above: "this still
  looks ugly". The curve into RidgeGate reached fourteen pitches back, 70 px
  on sheet 1, through Sky Ridge and Lone Tree City Center, and pulled the
  lines up to 6 px off those stations' bars; and the large two-row
  "RidgeGate Parkway" stood beside the small names of the stations before.
- 2026-11-12: Sheets: a bend smaller than a line is wide is drawn straight.
  Chris, of the south end of E and R on sheet 1: "So how do we fix it?" The
  track there swings 10 px side to side within 17 px, which the rounding over
  three line widths left as a 6 px kink between Sky Ridge and Lone Tree City
  Center. The track is now also rounded over nine line widths each way, and
  that straighter course is the one drawn wherever it stays within 0.7 of a
  line's width of the first; no line moves further than that on any sheet.
  The slide where a line ends at Lincoln, about 1 px, no longer shows on the
  straight line and is unchanged. Names step out from a bar in smaller steps
  (1, 1.4, 1.8, 2.8) so one beside a leaning line stays close.
- 2026-11-12: Sheets: where a line at the side of a pack ends, the others
  carry straight on. Chris, of E and R past Lincoln: "just have the E and R
  continue. Don't have it bend inward to cover the T line. Just have the T
  line stop". The data steps E and R half a place over where T ends, to
  centre them on the track; the sheet slid them across over 26 px each side,
  which read as the pack bending in over the line that had stopped. The
  sheet now tells that step from a slide (the data slides in thirty-seconds
  of a place), and where another line's track ends within a walk of it and
  every line stepping there moves the same way, each keeps the place it had.
  The main map is unchanged.
- 2026-11-12: Sheets: a name does not line up with another station's bar.
  On sheet 1 "Arapahoe at Village Center" stood up and to the right of its
  bar, level with Orchard's, and read as Orchard's name; it was nearer its
  own bar, so the nearness rule let it by. A name off on the diagonal, level
  with neither its own bar nor in line with it, now gives way when another
  bar within twice the distance is. Six names moved on sheets 1 and 2
  (I-25 / Broadway on sheet 2 came in from far off to beside its bar) and
  Arvada Ridge is left off sheet 1.
- 2026-11-12: A branch preview named after a page opens on that page.
  Reason: the `sheets` preview's root opened the main map, and Chris was
  sent there for the sheets.
- 2026-11-12: Only a page of the preview's own name moves its root, and
  the checks open each build's own address. Reason: the site has no 404
  page, so Cloudflare answers every path with the main map and "the page
  exists" was true of any name: each build's own address
  (`<hash>.rtd-system-map.pages.dev`) was sent to `/<hash>/`, a broken copy
  of the main map. And the checks opened the `sheets` alias, were sent to
  the sheets, and timed out waiting for the main map (the first finished run
  on the branch, on 1688fd1). The page must now differ from the main map,
  and `qa/checks/preview.mjs` reads the build's own address from
  Cloudflare's summary.
- 2026-11-12: The four sheets are the front page and the map they replace
  is the Classic map at `/classic/`. Reason: Chris: "I want to migrate the
  current main and rename it and make this the main"; asked which, he chose
  the sheets as the front page and "Classic map at /classic/". The preview
  redirect (`functions/index.js`) is gone, since every preview's root is now
  the sheets. The classic map's scripts ask for their files from where the
  scripts are, because MapLibre writes the address relative to the page and a
  `<base>` tag would have sent it to the root. The checks still read the
  classic map and find it on each site, so they also run on builds from
  before the move.
- 2026-11-12: The sheets' credit line no longer links to the Classic map.
  Reason: Chris: "Remove the classic map from the credit line". The classic
  map stays at `/classic/`, reached by its address.
- 2026-11-12: The row of letters under a station's name lists each side's
  lines by letter. Reason: Chris: "The order of the lines should be ABGNCEW
  when you list them at Union Station like that". The row read G B N A W C E,
  the order the lines lie across the bar, which reads as no order at all.
- 2026-11-12: Sheets ring only stops a bus street serves: not a bus
  station's gates, nor stops only trains call at. Reason: Union Station's
  bus gates and rail tracks were scattered as rings over its hall and round
  its bars on sheet 4.
- 2026-11-12: Sheets keep route numbers off bus stops. Reason: a stop's ring
  takes no part in placing lettering, so numbers landed on stops on sheet 4.
- 2026-11-12: Sheets draw bus streets in three steps, the busiest as wide
  as rail and below every rail line's contrast, with dim rail colours lifted
  in the dark and pale ones cased in the light (#117, review items 1 to 3;
  #114). Reason: in the dark the busiest streets were nearly white and the
  downtown grid outshone the purple and red lines; five classes at 0.9 to
  3.1 px in close greys read as gridlines, not steps; in the light lime,
  gold and sky blue faded into the cream. Sheet 4's stop rings grow to stay
  wider than the busiest street. The dark street grid is left as it was: at
  1.09:1 against the ground it is well under the quietest bus step (2.27:1).
- 2026-11-12: The opening sheet steps its bus streets more steeply (1.9, the
  quiet step a 1 px hairline in a fainter grey), and in the dark the busiest
  bus grey drops from OKLab L 0.63 to 0.60 and dim rail lifts keep their
  chroma (#117). Reason: at 1.41 px the quiet step made the opening view's
  outer grid read like chart gridlines; and no red bright enough to clear
  the old floor (6.1:1) is still red, so T lifted to salmon #fe6156 and E
  and N to lavender and orchid. Now T is #fb4b43, E #a673e3, N #d84af3, all
  over a 5.4:1 floor.
- 2026-11-12: The sheets page loads only the sheet it opens on first, and
  asks for the opening view's files from its HTML (#125). Reason: on slow 4G
  the page was blank for about 9 s, waiting on sheets that don't show at the
  opening zoom.
- 2026-11-12: While the sheets page loads it shows a picture of its opening
  view with "Loading…" over it, then fades to the map (#125). Reason: Chris:
  "have a loading thing show up in front of it, so it shows the map as a
  static, and then it says loading…and then it goes to the actual thing".
- 2026-11-12: Sheets place town and neighbourhood names by rank, before
  route numbers and over bus streets (#117). Reason: placed last, behind the
  marks that keep lettering off bus streets, they lost every busy area:
  sheet 1 named Thornton and Niwot but not Denver, Aurora, Lakewood or
  Boulder, sheet 2 named no town at all, and sheet 3 named "Quality Hill
  Historic District" instead of Capitol Hill.
- 2026-11-12: The front page's link preview is sheet 2 in the dark theme,
  framed so every station name on the lines is whole. Reason: Chris asked
  for "whichever one you think is the most captivating"; against the dark
  ground the coloured lines are what the eye goes to, and the stadiums and
  station names make it recognisably Denver. Sheet 3 at Union Station, the
  first try at more detail, was mostly grey bus streets.
- 2026-11-12: Sheets name bus streets from their stops' names, beside the
  street after its route numbers, and shorten the ground map's street
  names (#117). Reason: the ground map's names were kept off bus streets,
  so sheet 3 named West 14th Avenue and Pine Street but not Colfax or
  Broadway; set on a bus street's centreline they cut its line and read
  muddy, and set ahead of the route lists they took 8 of 18 downtown.
- 2026-11-12: On the sheets a street with a bus every 10 minutes is a band
  at least 7 pixels wide, wider than rail on sheets 1 to 3, and the middle
  step sits evenly between it and the quiet step (#117). Reason: Chris
  asked why the Flatiron Flyer was "so insubstantial" and for the very
  frequent lines to be more significant; at rail's width in a grey kept
  under rail's contrast the frequent streets read as no more than the
  grid. The pieces of the Flatiron Flyer still drawn as a hairline (to
  Anschutz along I-70 and I-225, and through downtown to Civic Center) are
  its peak-only legs, 4 to 17 trips a weekday with none at midday, so they
  stay quiet.
- 2026-11-13: The busiest bus step is back to rail's width, never wider,
  and the two frequent steps read by a lit core down their middle instead
  (#117). Reason: Chris found the 7 px band too heavy downtown, where
  every street is frequent, and asked for a better way than width. A core
  adds contrast without width, so Colfax and US 36 stand out on the
  opening sheet while downtown weighs about what it did before the band.
- 2026-11-13: Bus lines end on a mark: the ring of the stop their route
  ends at, or, for a short spur near none of its stops, not drawn (#117).
  Reason: Chris found line ends around US 36 and Interlocken that "don't
  make any sense": AB and 228 stopped short of the US 36 & Flatiron
  station, AB with a hook. Ends in the open went from 25 to 2 on sheet 1
  and from 27 to 1 on sheet 2. The three left (the airport, Evergreen and
  Parker) are where RTD's route data stops 400 m to 1 km short of the
  stop, too far to lead on to by rule.
- 2026-11-12: Sheet 4 names its bus streets: a name leads its street's
  route list where the block holds both, and a name of its own slides along
  its street to a stretch between stops and within one of the page's tiles
  (#117). Reason: on sheet 4 a stop's ring every half block keeps lettering
  off the street, so almost no name was set (none at Colfax and Broadway).
  Over eight sheet-4 views names went from 7 to 17 and over three sheet-3
  views from 6 to 14, with no route list lost. Colfax between Broadway and
  Lincoln still has no room: two stops and its list fill the block.
- 2026-11-13: Where RTD letters a street's stops (15th and 17th downtown),
  the sheets give the routes in one table by letter, tied to the streets by
  a bracket, and on sheet 4 each lettered stop shows its letter (#126).
  Reason: the long row of every route on those streets was hard to read
  and misleading, since any one stop serves one group. Chris approved the
  table after a mock.
- 2026-11-13: The table's bracket crosses its streets mid-block, at least
  8 px off any street it doesn't cross, or where it has the most room if no
  block gives that; and sheet 3 shows each lettered stop's letter in a
  square on its street (#126). Reason: on sheet 3 the bracket ran about
  3 px beside a cross street and read as a doubled street; and Chris asked
  for the letters along 15th and 17th so the streets read X Y Z block by
  block, matching the table. With the letters in the blocks, the bracket
  has about 5 px at its best place on sheet 3, and a version without it
  went to Chris to choose between.
- 2026-11-13: Bracket removed: the table has no bracket or leader on any
  sheet, and stays where it was (#126). Reason: with each stop's letter on
  its street, the matching squares tie the table to the streets, and the
  bracket was too faint to see on a phone.

- 2026-11-13: Work is no longer credited by model: the `made_by` script,
  its `gh` wrapper and the instruction to run it are gone. Reason: Chris
  no longer uses DeepSeek here (the Agent workflow is switched off), and the
  step made every commit and comment ask for permission.
- 2026-11-13: Launch is v1.0, set by a "Launch (v1.0)" milestone: the four
  sheets signed off, route highlight on the sheets, and #14. V3's remaining
  steps (other times, Live tiers, alerts) move after launch. Releases are
  tags on `main` after Chris's sign-off. Reason: the V3 milestone no longer
  matched the work after the four-sheets decision, and nothing said what
  launch meant.
- 2026-11-13: A street's class is read from its wait rounded to whole
  minutes, not its exact buses per hour. Reason: Chris saw route 83 west of
  University drawn every 16 to 30 between stretches drawn every 15. Its wait
  came out at 15 minutes and a few seconds (stop times filled in between
  RTD's timepoints), so the line said every 30 while the panel said 15.
- 2026-11-13: The roadmap after launch is v1.1 (sheets polish), v2 (one
  zoomable map built from the sheets, carrying the classic map's
  features), v2.x (other times and Live), then Later. The classic map is
  paused until the sheets launch. Reason: Chris: the classic map waits
  "until we get the sheets version working", and the goal is to make the
  sheets infinitely zoomable and merge in the classic map's features.
- 2026-11-13: Sheets: lines that share track are set beside one rounded
  track (#128). Chris, of sheet 2: "the alignment for the C line at I-25 and
  Broadway looks wrong". Each line's track was rounded on its own over up to
  nine line widths, so past a fork its rounding leaned its own way early: C
  pulled away from T and E between Alameda and I-25 / Broadway, 1.1 to 2.6
  pitches from T where the data has them on one track. Where the data has
  lines on one track, each now takes the mean of their rounded tracks, and
  past the shared track a line eases back to its own over at least eight
  line widths (slowly at both ends, so a straight line shows no corner). On
  sheets 2 to 4, C, T and E stay a pitch apart (0.94 to 1.03) to the fork;
  the other forks (Union Station, the B/G split, W at Decatur, Nine Mile)
  also leave the pack at the fork, moving lines by at most 10 px on sheet 4.
- 2026-11-13: Sheets: the tiles of every sheet around the view load while
  the map rests. Chris: the first zoom to each sheet flashed black, and later
  ones were fine. MapLibre makes a sheet's tiles only once the zoom reaches
  it, so the first step drew bare ground until they came: 120 to 190 ms on a
  desktop, 300 to 460 ms at the "Quality floor" phone profile. The page now
  loads them ahead (MapLibre has no public way to, so it uses its tile
  managers) and keeps room for them in a larger tile cache. Measured on the
  live data, every first step in and out drew with no blank frame on both.
- 2026-11-14: Sheets: tap a route to highlight it, the rest faded (#118). A
  picked bus route is drawn in one ink and weight end to end, not each
  street's grey, so it reads as one line; fading mixes colours toward the
  ground instead of using opacity, so overlaps leave no knots.
- 2026-11-14: Sheets: the address is the share link, no share button (#14,
  Chris). It holds the sheet, centre and picked route, rewritten in place as
  the view settles; old and malformed addresses open the opening view.
- 2026-11-14: Sheets work offline after one visit (#14): a service worker,
  network-first for the page's own files so a deploy is never held back,
  cache-first for basemap tiles (versioned addresses), registered after the
  first draw so the first load is no slower.
- 2026-11-14: OpenStreetMap is named as a data source (#69): the basemap
  and the stations' shapes. Its shapes join the count checks, which now
  compare with the published site's counts on a fresh checkout (before, a
  Cloudflare build had nothing to compare with and skipped them), and a hall
  kept from the last build keeps its roof. OSM down falls back; OSM
  answering with less than 70% of last time, or nothing, fails the build.
- 2026-11-14: Screen reader pass on the sheets page (#14): named controls,
  "Sheet N of 4", "Route 15" buttons, "Stop A" letters, a live region for
  the card, steps and picks, a close button on the card, and AA tokens for
  the card's quieter text (`--note`) and route rings (`--rim`).
- 2026-11-14: Sheets: a street folded into a nearby one adds its routes
  only along the stretch where the two run together, not along the whole
  kept street (#136). Before, a block of two streets side by side put
  routes on kilometres of street they never use (route 1 on Colfax from
  Federal to downtown).
- 2026-11-14: Sheets offline after one visit, for real (#133). The map's
  drawing worker starts before the service worker exists, so on a first
  visit its fetches (every sheet's drawing, the basemap tiles) never reached
  the cache and the page opened offline only after a second visit. The page
  now names them to the service worker: all four sheets, and the basemap
  tiles of every sheet around each view it rests at during that first visit.
- 2026-11-14: Sheets: "List what's in view" for a keyboard or a screen
  reader (#135). The cards could only be opened by tapping the map, which a
  screen reader can't aim. A button next after the map lists the stations,
  stops, lines and routes drawn on screen; it shows only with the keyboard's
  focus, so the map gains no visible control.
- 2026-11-15: Sheets: no bright tick into faint streets (#117, Chris's phone
  check: a stub east of US 36 at I-25 on sheet 1). A run of bus street
  shorter than 14 px from a corner, leaving a street at least as wide, that
  ends at a fork where every street going on is drawn at most half its
  width, takes the widest of those streets' weight. Judged by the page's
  widths, so it acts where the quiet step is a hairline (sheet 1: 11
  places) and almost nowhere else (sheet 3: 1, a stub into a transit
  centre's loop; sheets 2 and 4: none).
- 2026-11-15: Sheets: the busiest streets a size up (#117, Chris: "Colfax
  should be thicker"). A bus every 5 minutes or better (classes `c5`, `c3`)
  is drawn 1.3 times rail's width on sheets 1 to 3, core included; a bus
  every 10 minutes stays at rail's width. Taken from the build's classes,
  so it is whichever streets RTD runs that often. Downtown stays open:
  those classes are about an eighth of its bus ink on sheet 3.
- 2026-11-15: Sheets: bus streets in blue, frequent ones as a tint (#117,
  Chris picked "Tint firmer" of eight options). The greys and lit core give
  way to one blue in the hue the rail colours leave free; a frequent street
  is a pale band with a spine of its step's ink. Teal was dropped: it sat
  10° from the W line. Rail's inks are unchanged.
- 2026-11-15: Sheets: the Flatiron Flyer in rose (#117, Chris picked "Rose"
  over silver and none). First drawn as a cased line a step below rail with
  station dots; Chris: it "looks too much like a rail line, and not like
  the 15". Now drawn as any bus street of its frequency with only the hue
  changed. Which routes are rose follows RTD's route category (the one RTD
  files the FF under); RTD's regional routes stay regular buses ("the
  flyer can stay a separate color"). Silver was dropped: near the white of
  station marks in the dark.
- 2026-11-15: FF drawn as an express in rose, not called BRT (Chris, 2026-11-15).
- 2026-11-15: Express and airport marks (#117). Chris picked a dashed
  centre plus shields for the FF over a shadow and chevrons (chevrons read
  as stop marks at phone size), then a lozenge shield over a diamond and a
  hexagon. Airport buses (RTD's SkyRide category) get their own colour, the
  dashed centre and a plane; Chris picked indigo over jade. Slate was
  dropped (looked like any street), amber can't fit between the C and G
  lines, and light blue is the A Line's. The indigo was lifted a little
  lighter after the pick so it tells from the E Line in the light theme.
- 2026-11-15: Sheets: a street folded into one beside it adds its routes
  only along the stretch they share (#117). Before, the kept street took
  them along its whole length, so a route a block beside a long street was
  drawn all down it (Chris: the AT east of County Line). Every sheet's bus
  pieces checked against each route's own GTFS shape: 655 piece-routes off
  their shape before, 3 after: on sheet 1 the 24 near Civic Center, where
  a thin strip of two streets is drawn as one at that scale, and on sheet 4
  the 59's end loop, drawn off its own shape (a shape fault, not a route on
  the wrong street).
- 2026-11-15: Sheets: a turnaround's sweep is drawn only where it stays
  within a street's width of the street, and a side of a thin strip that is
  not drawn hands its routes only to the sides drawn beside it (#117).
  Reason: on sheet 4 the 59's end loop round blocks was swapped for one
  curve about 450 m inside it (and loops of the PD, 73, 3 and 15 were bent
  the same way on sheets 3 and 4); on sheet 1 the 24's short crossing of
  the strip between Colfax and 14th handed it to the whole strip, so it was
  drawn to Civic Center. Pieces carrying a route off its line (RTD's route
  layer, which the sheets are drawn from; first written here as its GTFS
  shape, which agrees with it to a metre): 3 to 0 on all four sheets.
- 2026-11-15: Route accuracy is checked from data, every sheet, against
  both of RTD's sources (`npm run check:accuracy`, "Route accuracy" under
  Bus routes), and what the sheets may leave off or draw simpler is written
  down there (#117). Fixes: a ring too small to draw leads the streets that
  met it round to its point (the 169L and AT stopped 1 km short on Peña
  Boulevard on sheet 2); an end a hair off a street just short of its corner
  is led to the corner (the 169L dropped by 61st and Peña on sheet 3); a
  turnaround loop carries only the routes that go round it (the 42, 88 and
  105 were drawn 80 m round the 28's loop on sheet 3); a strip's ladder
  rails are never more than a slim width apart; a street is cut wherever its routes change,
  however short the run, not merged into its neighbours'. Reason: Chris asked that accuracy be settled from
  GTFS and RTD's published lines, not by eye. What the check couldn't
  explain: 84 pieces and stretches to 0 (most were the simplifications now
  written down; the rest came from these causes).

- 2026-11-15: No route is drawn on a street it doesn't take, and no
  route's end of 250 m or more is left off, on any sheet (#117). Two ways
  round a strip are one street only where the way not drawn lies within the
  street drawn; a short end, a terminal loop and a ring gathered to a point
  are left off only while under 250 m too; ends a hair apart in a row weld
  to one corner (the nearest), and a street drawn out and back keeps its
  tip where another street meets it. Reason: Chris's bar is a map that is
  accurate: on sheet 1 the 72 and the 28 were drawn up to 670 m off, on the
  FF's and the 20's streets, and on sheet 2 the 65's end toward Thomas
  Jefferson High School was left off for 590 m. `check:accuracy` holds
  both: 0 on all four sheets.
- 2026-11-15: Sheets: a picked route reads as one clean line, framed whole,
  with a two-line card (#117). The picked bus line is the route's own
  composed line (joined, gaps closed, stubs and a close second street
  dropped, smoothed, round ends) instead of its street pieces drawn again; a
  name it runs under keeps a tight halo and drops its letter row while it is
  picked, not a knockout; a pick link frames the whole route above the card
  where it fits on the link's sheet; and a station name the screen's edge or the
  page's own controls would cut is hidden whole. Reason: Chris, from the 28
  picked on sheet 1: "this isn't how this should look, right?" (a tangle at
  Union Station, stair steps, gaps, a knockout reading as a gap, an arrow
  end, a card saying "Route / Bus / 28" over a quarter of the screen, the
  route not framed, names cut at the edges).
- 2026-11-15: Sheets: a picked bus route has no station name on it, and a
  link with a pick opens that route's card (#117). A name a route runs under
  has a second place off it, shown while that route is picked; with none,
  its halo knocks the route out under the name. Reason: Chris, from a review
  link with the 28 picked: "The Union Station label sits on top of route
  28", and the route lit up with no card saying which route it was until he
  tapped it.
- 2026-11-18: The whole district as sheet 0, at zoom 8, one step out from
  the sheet the page opens on (#152). Stepping out frames the whole network;
  it names only the hub and each line's far end, and only towns in RTD's
  district. Reason: Chris asked for a full system view one more zoom-out
  level on mobile. A first draft zoomed out about the reader's place, cut
  names off at the screen's edge, set the hub's name on Westminster's, and
  lettered Greeley and Windsor; on 2026-11-18 he chose framing and left the
  naming and the towns to Claude.
- 2026-11-18: Sheet 0 drawn at zoom 8.75 and framed on the rail network,
  resting as close as fits it on each screen, up to just short of sheet 1's
  band; a name's letters are held to it in pixels there. Reason: on his
  phone Chris found zoom 8 "a little too zoomed out", and asked what the
  view looks like at its best size on a phone and on a desktop. Of one zoom
  for every screen, or a zoom that fits each screen, he chose the second.
  He then asked that it be properly centred: it had been centred in the
  screen above the sheet buttons, which sit only in a corner on a desktop,
  so the network stood high; it is centred on the whole screen now.
- 2026-11-18: Sheet 0 framed on the frequent bus network side to side and
  the rail within it top to bottom, 32 px clear at the sides; the airport's
  name set where the A line leaves the frame, pointing to it. Reason: Chris
  sent his own phone view, panned and pinched to about zoom 8.94 with
  Boulder to Parker across and the A line running off the east side, and
  said: "I think it needs to be this, but with a fix to the label, so that
  you can see that it's Denver airport off to the side". Framed on the rail,
  a 402 px phone rested at 8.94 too but centred on the airport; the new
  frame rests a 402 px phone at 8.94 on his view.
- 2026-11-18: The airport's name moved up to where the A line goes off a
  phone's screen, on one row, with a drawn arrow turned toward the airport
  in place of "›". Reason: Chris, on the first version: "the Denver airport
  label is in the wrong place on that map. It's way too low, and the arrow
  isn't pointing to the right place"; "Maybe it literally says Denver
  airport with an arrow". It had been set where the line crosses the
  frame's side, below the bend where the line turns north to the airport.
- 2026-11-18: A tap on a line or street with one route picks it at once and
  shows the route's small card, not the full card with its one route as a
  button to tap. Reason: Chris, on a tap on the T line: "the box that comes
  up showing the line is huge compared to what it needs to be, and it only
  has one line, so obviously that one is the one that should be selected
  automatically".
- 2026-11-18: Other lines' letters are hidden, not faded, while a route is
  picked, on the sheets and the classic map (#153). Reason: a faded E disc on
  the shared track sat on the picked T line, so it didn't read as one
  unbroken line.
- 2026-11-18: The roadmap after launch redrawn around the zoomable map. v2
  ends when the map zooms smoothly, and its milestone holds only the steps
  to that, in order (#129, #154 to #161). The classic map's features move
  to v2.x, now "Classic features, other times and Live". Faults written
  against the classic map's drawing move to a new milestone, "Parked:
  recheck on the zoomable map", and are rechecked before v2 is signed off.
  Reason: Chris asked for the issues to be sorted into the roadmap to v2
  and the rest. The v2 milestone mixed the path to the zoomable map with
  faults in a drawing it replaces, and the smooth zoom can ship before the
  classic features come over.
- 2026-11-21: Separate the active map versions for handoff. Preserve Classic on
  `classic-archive` at `811135f`, remove its page, startup and CSS from the deployed
  site, and move its remaining renderer dependencies and browser checks into
  `qa/classic/` for historical regressions. Old Classic links redirect to the
  current map. `main` owns the sheets, `zoom-prototype-154` owns the smooth-zoom
  experiment, and current/shared fixes flow from main into the trial. Standard
  browser and nightly health checks now exercise the sheets. Reason: Chris
  asked to make the version separation concrete while both active tracks continue.

- 2026-11-21: Routine visual and interaction QA belongs to the implementation
  agent. It inspects captures, fixes defects, proves regression checks on bad
  examples and recommends technical choices from evidence. Replace blanket
  user inspection of every sheet or zoom band with that verification. User
  requests are limited to prepared device-only checks, unresolved product
  tradeoffs and brief formal-release approval. Quality requirements and honest
  reporting of real-device evidence gaps remain. Isolated engineering can
  continue under parity checks while those requests are pending. Reason: Chris
  asked the agent to take on fixing and evaluation rather than defaulting to
  extensive manual review. The workflow is in `docs/verification.md`.

- 2026-11-21: Make evaluation version-specific and evidence-backed. Current-sheet
  whole-feature audits and fingerprinted captures are distinct from historical
  Classic recall. Report detector blind spots, triage heuristic findings, and
  keep unmeasured criteria explicit. Fixes require rider priority and comparable
  before/after evidence; preserve score minimums and agent-owned routine QA.
  See docs/evaluation.md and the dated scorecard.
- 2026-11-23: The whole district's frame takes in the bus streets between its
  sides top to bottom, keeps 44 px at the sides, may rest as far out as 8.5,
  and leaves off a town's name that would run off the screen. Reason: on the
  v1.0 launch check Chris said "On my phone, Longmont is cut off, and I have
  to scroll a little bit". In Safari his map is about 402 by 655 px; Longmont
  lay north of the frame, and Boulder's and Parker's names ran off the sides.
- 2026-11-23: Each stop letter of a table in its own colour, by row, on the
  streets, the stops, the table and the card. Reason: Chris, on the
  neighbourhood sheet: "Let's make the XYZ stops different colors or something
  so that they're easy to distinguish because the letters are small. The
  alternative is to make the XYZ letters bigger." Bigger squares don't fit:
  on sheet 3 they stand about 22 px apart along the street.
- 2026-11-23: A stop each way either side of a crossing is one ring at the
  crossing. Reason: Chris, on the street sheet: "The pair of free ride stops
  aren't helpful. Those should just be a single stop at the intersection."
  The rule comes from RTD's stop names, so it applies wherever a route has a
  stop each way within 50 m at one crossing (686 rings fewer on sheet 4).
- 2026-11-23: The loading pictures are taken in the build that deploys
  them, not from the live site afterwards. Reason: after each change the
  live page showed "Loading…" on plain ground until a GitHub job had taken
  new pictures and Cloudflare had built again, and for up to a day after a
  new basemap tile build. Chris: "Why don't we just rebuild it when we push
  the change?" The refresh Worker now also rebuilds on a new tile build.
- 2026-11-23: The pair rule above is for free routes only, the ones RTD names
  free (the FreeRide and the MetroRide). Reason: shown the same
  rule on route 65 at Monaco & Mansfield, Chris picked "FreeRide only".

- 2026-11-24: Stops snap to their line from up to 100 m, stops no trip calls
  at are dropped, and the hub's name carries the letter of a line whose far
  end is too near to name (#168). Reason: the evaluation found 22 stops off
  their lines on the street sheet (station bays and set-back stops the drawn
  street passes, and six Ward Rd stops for a 52 that no longer runs there)
  and no B letter on the whole district.
- 2026-11-24: The street graph is tidied after each merge pass, and a line
  whose last stop is behind its end ends level with the stop (#102). A sheet
  names a street one way, the ground map's name for a street our labels
  name on screen is hidden, and a bus station that isn't a rail station's is
  named beside its hall from sheet 3 (#174). Reason: the v1.0 check found a
  spike and a hook at Eastlake / 124th, "Colfax" beside "Colfax Ave", the
  same street named twice, and Civic Center's hall with no name. The line
  is cut level with the stop only where it ran on 40 m or less; farther is
  the bus's way round to turn, drawn to its tip (the 323 on Olympia Ave).
  Stops the same way round that land ring on ring keep a ring each (the
  120L's Gate B had become part of Gate A's ring). The picked route's own
  street names stay on the screen while it is picked.
- 2026-11-24: The map is built on our machine and committed; Cloudflare only
  publishes (Rule 2). The hourly check sends a phone alert instead of
  rebuilding, and `npm run build` on Cloudflare checks that the committed
  data was made by the code going live. Reason: Chris: "I don't actually want
  it to check RTD data and rebuild, because there's probably things we're
  gonna need to tweak when there's new map data." RTD's schedules change
  three times a year, so building those by hand costs little, and each
  Cloudflare build no longer takes about 12 minutes. This replaces the
  2026-11-01 entry's automatic rebuild and the refresh Worker.
- 2026-11-24: The site has a favicon, a Home Screen icon and a manifest
  (#177), and the build retakes the link preview. The icon is a square of the
  real map at Union Station, exactly as drawn. Reason: Chris turned down an
  icon drawn for the purpose ("There is no station that looks like your fake
  example!") and then the same map with its streets and names hidden ("You
  hide too much and it's a meaningless image"), and picked the middle of three
  real squares.
- 2026-11-24: On sheet 2 a small box stands for the 15th & 17th table: its
  title, its letters and "Tap", tied to downtown by a hairline; a tap opens
  the full table (#170). It may lie over quiet bus streets, since no place
  clear of them is near enough. Reason: Chris asked for "a downtown table or
  some kind of box that represents downtown" on the city sheet, where the
  table didn't fit, and picked the small box from three mocks.
- 2026-11-24: A turnaround whose own path runs against rail is drawn as a
  sweep clear of it, even where the sweep strays further from the street
  than the rule for smoothing allows (#97). Reason: Chris, of Union Station:
  the light rail "overlaps the bus routes in a way that a hand drawn map
  wouldn't". The 15 and FreeRide loop's own path ran against the E Line and
  its stop ring sat on it; the street was right, the rail drawn wider.
- 2026-11-25: Map work follows one written method (docs/refining.md) and
  keeps a work log as it happens, shown under its step on the roadmap;
  docs/upkeep.md says how the map is kept working. A weekly round
  (qa/round/) sweeps the map and proposes fixes on the review page, and only
  what Chris picks is fixed. Reason: Chris: "this type of process is what we want to have going
  on regularly to refine the map", and once it is finished "it should be
  clear how we're doing what we're doing to keep it working".
- 2026-11-25: The live page shows a timing readout when its address has
  ?timing (public/js/timing.js, loaded only then): when the files arrived,
  the tiles were ready and the opening view was drawn. Reason: a visit took
  about six seconds on Chris's phone, while the test copy opened in under a
  second there; only the live address on his phone can show the difference.
- 2026-11-25: The opening does less on the phone's main thread (PageSpeed
  Insights' mobile score, which counts each long task the page makes the
  phone wait through): the farther sheets, the warmed tiles and the offline
  copy start at the reader's first touch or 5 seconds after the opening
  (the two neighbouring sheets still load at once, so an early step finds
  its drawing);
  the warmed tiles are the neighbouring sheets' only; layers share GL
  programs (17 to 10, the drawing unchanged to the pixel); MapLibre's
  stylesheet no longer blocks the first paint; and the stop tables' plates
  are drawn on CPU canvases, which the sheets page had missed (#105).
- 2026-11-25: Sheets: no step before the next sheet is ready. Chris: an
  early step still flashed bare ground, so the map should not zoom until it
  can, and say it is loading. A tap or double tap waits with a "Loading…"
  line and then steps; a pinch or a scroll stops at the sheet's edge with
  the same line and steps on once the tiles are in; 8 seconds at most. The
  farther sheets now wait until a step either way is ready, so they never
  hold one up. Chris: the wait made a step slower than before; the tiles a
  step needs now load from the opening, not the first touch.
- 2026-11-25: The 15th & 17th table is a key on the screen, not a plate or
  a small box on the map (#198, replacing the box of 2026-11-24 and the
  plate placed on open ground): it shows in a free corner whenever a
  lettered stop is in view, and fades out and in, moving corner if need be,
  as the map moves. Reason: the weekly round found the table hard to read
  at Union Station, and Chris: "it should always be on screen when it is
  supposed to be on screen, and so we can move it to different locations on
  the page that we have and fade it in and out once you scroll around".
- 2026-11-25: The pick check counts a stub only beside the rest of a
  route's line. A route drawn whole as one part shorter than a stub is
  listed as small, for information. Reason: the only two stubs it found
  were the FreeRide and the MetroRide on the whole-district sheet, each
  drawn whole as one 8 px dash, with nothing for it to be left over from.
  Chris said go.
- 2026-11-25: The opening view's glyphs are fetched by the page's head and
  handed to the map, not preloaded, and the punctuation glyph files hold
  only what a label can use (about 10 KB sent to about 2 KB each). Reason:
  on Chris's iPhone the opening view was ready within 70 ms of the glyphs
  arriving in each of four runs, and they arrived last: the timing readout
  showed seven glyph and font requests where Chrome makes four, which reads
  as Safari fetching the preloaded files again when the map asked. The drawing is
  unchanged to the pixel (5 zooms, both themes).
- 2026-11-25: The sheets are cut into vector tiles when the site is
  published, not sent whole for the phone to cut, and the basemap's tiles
  are the site's own (`basemap/`, from OpenFreeMap's planet file, trimmed to
  what the style draws), not fetched from OpenFreeMap's tile server.
  Offline, the page keeps the tiles of places looked at instead of every
  sheet's whole drawing. Reason: on Chris's iPhone the opening waited on
  the phone parsing and cutting the opening sheet and on a second
  connection for the ground, and every sheet's whole file was downloaded
  in the background (sheet 4's 4.85 MB). Chris: "Don't we also want to
  serve the base map ourselves?" and "Yes, let's do that."
- 2026-11-25: The map starts with the opening sheet's layers only and adds
  the other sheets' layers once it is first ready, and the opening sets its
  sheet without a move. Reason: the timing readout's map-worker rows on
  Chris's iPhone showed each worker reading the whole style, two-thirds of
  it for sheets not in view (37 to 158 ms a worker), and the opening's
  380 ms move to the zoom the map was already at kept MapLibre from calling
  the map ready until it ended (a reload ready at 785 ms, drawn by 664).
  The drawing is unchanged to the pixel at 18 views in both themes, and a
  step through every sheet gives the same layers in the same order.
  Chris said go.
- 2026-11-25: Sheets: a tap during a step's wait adds a step (#210). Each
  tap on + or − counts from the sheet the map is going to, not the one
  shown, clamped at the first and last sheets; − during a wait for + ends
  it. The map goes one sheet at a time, each step waiting for its sheet.
  The + and − keys go the same way instead of through MapLibre's own
  keyboard zoom. Reason: three taps on + during a wait gave one step, since
  each asked for the same next sheet. The checks wait while a step is held.
- 2026-11-25: Sheets: + and − step when the finger lifts (#210), and the
  click a browser makes of that tap is not counted again; a click with no
  touch before it (a mouse, a key, a screen reader) steps as before.
  Reason: on Chris's iPhone quick taps were lost; Safari makes no click of
  a tap within about 300 ms of the last one.
- 2026-11-26: The page head builds the map's drawing programs in a worker
  (OffscreenCanvas, KHR_parallel_shader_compile) while the map downloads,
  from the programs recorded from the map when the pictures are taken
  (public/data/programs.json, kept in the offline copy; the publish check fails if they are from
  another drawing or MapLibre). The head also asks at once for color.js and
  often.js. Reason: on iPhone 17 Pros in AWS Device Farm that had never
  opened the map, MapLibre building its ten programs at its first draw
  blocked the page about 600 ms (Chris's own phone keeps them, so his runs
  never showed it); with the worker, the time from the code arriving to a
  live map fell from 864 and 941 ms to 586 to 655 ms in four runs, and
  reloads are unchanged. Waiting on each program in the worker held up the
  map's own first GL call and saved nothing, so the worker never waits on
  them. Chris: find "what is causing it to be slower than it needs to be".
- 2026-11-26: Steps keep making the other sheets' tiles ahead (main.js warm(),
  which reaches into MapLibre's tile managers), and now go at once if a
  MapLibre update takes away what it uses (canWarm). Reason: asked whether it
  is worth what it costs a future maintainer, Chris had it measured. In 24
  first visits on mini (headless, emulated 9 Mbps phone connection,
  alternating), a step 3 s after the map appeared showed 0 blank frames and
  finished in 0.79 s with it, against 11 to 15 of about 20 frames blank and
  1.02 s without. A tap the moment the map appears waits about 1 s and
  finishes later (1.75 s against 0.98 s), but with no blank frames. With the
  internals renamed and no check, the step waited the whole 8 s cap before
  going; test/maplibre-internals.test.mjs now fails when an update renames
  them. Chris: "Do the second one" (measure it before deciding).
- 2026-11-26: MapLibre 6.15.0 -> 6.19.0. The version stays pinned exactly, so
  a rebuild never changes it on its own; it moves only by a change like this
  one, checked before and after. Reason: it had not moved since the map was
  built, four releases behind, and 6.16 fixes two iPhone faults that hit the
  map from the Home Screen (it stopped loading after iOS shut down its
  workers; it shrank to one pixel on return from the background). Checked: on
  mini 18 views and 7 steps identical to 6.15 to the pixel; on the Mac in
  WebKit (Safari 26's engine) at iPhone size, 20 views in light and dark
  identical, opening and steps as fast, no new errors. Chris: "Update, with
  the Mac check".
- 2026-11-27: The Overpass font is swap-display, not block. Reason: on
  Chris's iPhone at about 0.65 Mbit/s (the page's ?timing readout), the font
  came in at 8.3 s with everything else, and the block-display "Loading…"
  line kept the screen empty until 8.4 s. Holding the map's downloads until
  the loading picture is in (#222, branch first-paint) showed the picture
  much sooner on slow links but drew the map 0.3 s later on typical 4G; it
  waits until real load times (Cloudflare Web Analytics) say how many
  visits are on slow connections. Chris agreed: land the font change alone.
- 2026-11-27: The built map (`public/data/`, `public/poster/`) is no longer
  committed; `npm run deploy` uploads `public/` to Cloudflare Pages from mini
  after the publish check, and a merge publishes nothing. Reason: the built
  files were most of what each pull request changed, and Cloudflare's build
  only re-checked what mini had already built.
- 2026-12-10: The build no longer writes the loading pictures in
  `public/poster/` (the page stopped asking for them in #249); the poster step
  still records the opening view, fingerprints, early tiles and programs.
  Reason: dead output uploaded and kept on disk for nothing (#250).
- 2026-11-27: Live, the route panel and route tracing, stop and station
  panels with next departures and alerts, and search come to today's sheets
  first, in a new milestone, v1.3 (#162, #13, #22, #238), built so the
  zoomable map reuses them. Other times and Live tiers stay in v2.x until
  #233 settles how they fit the zoomable map's drawings, since each drawing
  holds one time's frequency classes and route lists. The v2 plan (#129) is
  rewritten from the zoom trial, the consistency proposal and Chris's
  answers of 2026-11-26. In order: the other-times decision (#233); the
  groundwork, one lettering plan the build writes and the page draws
  (#234); base-map names placed by our build (#235); streets that only
  split and sizes as zoom rules (#155, with #81 moved out of Parked); what
  carries between zooms (#156); then hand fixes that hold across zooms
  (#64), landmark tints (#243), our own ground (#241) and area and river
  lettering (#242), which Chris put next after the lettering; then
  drawings at every whole zoom (#157), zooms 8.75 to 12 (#236), tiles
  (#237), the page, checks, review and close. The zoom-14 sheet's express
  braid is fixed on today's map first (#240; Chris, 2026-11-27). Reason:
  since Classic left the site on 2026-11-21 the live map has no Live,
  search or other times, and a tap gives a short card with no departures
  ("What people can do", items 2 to 5); most of these sit on top of the
  drawing rather than in it; and the plan of 2026-11-18 no longer
  described the work the trial found. Chris: yes to both.
- 2026-11-27: The project is moving to the zoomable map, so today's sheets
  get only what carries over to it easily: search (#238), the route panel
  with its frequency rows (#162, #22) and next departures and alert panels
  (#13). Route tracing and Live vehicles wait for the zoomable map (#251,
  in v2.x): tracing draws from the sheets' own route-line layers (#193) and
  Live vehicles depend on how v2 serves its drawings (#237), so either
  would be built twice. Each v1.3 piece is its own module under
  `public/js/` that never reads sheet state (no sheet numbers, no sheet
  layers, no step code); moving the map to a result or a card is one small
  function, the only part v2 replaces. This narrows the v1.3 entry above of
  the same day. Chris, about 15:30 MST.
- 2026-11-27: Search on today's sheets (#238). The box is the top row, as
  "Layout" has it, so the loading line and the keyboard's "List what's in
  view" button moved under it, and a picked route from a link is framed
  below it. A place search finds is ringed on the map: a tap marks its own
  place with the finger, a search result has none. The "Lines" button is
  not part of this; the keyboard's list of what is in view stays.
- 2026-11-27: The route panel on today's sheets (#162) with weekday
  rush-hour and evening rows (#22). The panel is folded under the picked
  route's two-line card, so the card still covers as little of the map as
  it did; "Times through the week" opens it. #22 was not blocked on #11:
  the rows need two more measures per route, in windows DESIGN.md already
  set, and #11 is the Key's time chooser. One-way rush service says "one
  direction": the less-frequent-direction rule alone gave an express no
  rush-hour figure at all.
- 2026-11-27: The section "Four sheets" is now "Five sheets" (#229, phase 2).
  The map has had five since sheet 0 joined (#152); entries above keep
  their wording. Text that described the removed classic map's link
  picture and tab title now says old classic links redirect.
- 2026-11-27: The smooth-zoom trial's branch is `zoom-154-merge` (PR #224),
  not `zoom-prototype-154`. On 2026-11-23 the trial's history was rewritten
  without the tailnet addresses in its fix register, under the new name, and
  the old branch left GitHub. Every commit of the old branch has a twin
  there with the same change, so no work was lost.
- 2026-11-27: Next departures on today's sheets (#13), scheduled first.
  The build publishes every stop's timetable in small files and the page
  works out "next" for today's real calendar, so nothing is rebuilt daily
  and a holiday shows its own timetable. Scheduled times are clock times;
  minutes are kept for live predictions, which are not built: RTD's
  TripUpdate feed reaches the page only through the Live relay, and Live
  waits for the zoomable map (#251). Alerts in panels are not built
  either: the relay asks RTD for alerts only while someone has Live on.
- 2026-11-27: While the map loads, the page shows RTD's rail lines with
  pulses flowing out from the hub along them, in their own colours and
  where the map will draw them, and
  the "Loading…" line, all drawn in the page itself; not a picture of the
  opening view (#222). This replaces the picture of 2026-11-12 and the
  download order tried on the first-paint branch (#226). Reason: the
  picture was 90 to 102 KB of the about 680 KB a phone fetched before the
  map drew, and on a normal connection it gave nothing but cost the map's
  downloads that share of the line. Chris: "show something immediately,
  with no extra download", then, on the measurements, "we shouldn't use
  the picture anymore", and he picked the rail sketch from four looks
  (review of 2026-11-27: the sketch, trains on grey tracks, line bullets, a
  small mark) because he wanted "something visually interesting". On the
  first version, which drew the lines in once: "it just sort of sits there
  when what it should probably do is either pulse or something like it
  should branch out and repeat that until it loads".
  Measured locally with the pulses (Chromium at iPhone 14 size, 4x CPU,
  light and dark, three runs each): 583 KB before the map, was 689 KB (677
  in dark); the map drawn at 3.35 s on typical 4G (was 3.51 s), 5.79 s on
  slow 4G (was 6.50 s) and about 11 s at 0.65 Mbit/s (was 12.1 s), the
  same with no throttling (2.85 s, was 2.90 s); the lines on screen from
  first paint (0.4 s on slow 4G), where the picture showed at 3.1 s on
  slow 4G and 6.5 s at 0.65 Mbit/s.
- 2026-11-27: The loading sketch's lines finish in one short ink reveal and
  hold their colour with the steady loading label while the map starts (#261).
  On an iPhone 8, the repeating pulses stalled during MapLibre startup and the
  opacity-breathing trial still had visible stalls. The drawing now resolves
  before the constructor, and the map takes over at the same position.
- 2026-11-27: The build writes one lettering plan (#234, the groundwork in
  #129) for station names, station letters, line letters and route lists.
  The plan holds each label's wording, ink box, angle, size, the drawings it
  shows on, and its parent when a label takes over from another. One `Room`
  record holds the room each label takes, and two checks read the plan: no
  two labels overlap on a drawing, and zooming in only adds (a label stays
  within 2 px and is no shorter, unless the plan records why). Placing from
  the plan and the page drawing it need the zoom branch's model (#156,
  #158), so the sheets' own placement is unchanged: the build output's
  drawings are byte-identical, and the plan reports the 110 overlapping
  pairs and 3,074 unrecorded changes those placements leave. The plan is
  2,594 KB raw and 252 KB gzipped for 7,829 labels on 9,797 placements.
- 2026-11-27: The lettering plan carries our own labels between drawings
  (#156). It now includes bus-street names and both forms of hall lettering as
  well as station names, station letters, line letters and route lists. Old
  labels claim their previous ground before new labels of the same rank;
  higher ranks still place first, a label absent from the fresh drawing is
  retained while its ink fits, and nearby detailed route lists take over from
  a merged list through an explicit parent link. A move or disappearance names
  the labels it collided with. `check:plan` now fails on any overlap or
  unrecorded change and reports every neighbouring pair. On the built sheets:
  9,707 labels on 13,195 placements, 3,500 KB raw; zero overlaps and six
  labels that go with no successor (reported as faults), against 125 and 3,181
  with fresh placement. The five
  sheet GeoJSON files are unchanged; the page still has to draw the plan
  (#158), and arbitrary whole-zoom drawings need #155.
- 2026-11-28: Carried route lists and street names no longer end merely because
  their old and fresh places are blocked (#156, #271). They try the nearest clear
  place along their own alignment, within one label length (48 px minimum), and
  record the collision and move. Six real-data regressions pin the former drops;
  the carried plan now has no overlaps, unexplained changes or successorless
  drops. The page still has to draw the plan (#158).
- 2026-11-27: Live predictions on stop and station cards (#13; Chris, about
  20:10 MST, with the relay change). An open card asks, since the sheets
  have no Live button. The relay sends a page only its own stops, and asks
  RTD for trip updates only while a card is open. Predictions are matched
  to the timetable by trip, so the build keeps each departure's trip id in
  files only live pages read; matching by route and nearest time was
  rejected because a wrong match shows a rider a wrong bus. Nothing stale
  is shown as live, and the card always says which kind of time it shows.
  The relay deploys before the page, and the page works with the old relay
  (scheduled times).

- 2026-11-27: Sizes are functions of zoom between the five sheets and the
  "which sheet" switches are the zooms at which the thing comes in (#155),
  so main's build draws any zoom from 8.75 to 16. Sheet 3 draws the joined
  street graph, making a divided road one line out to zoom 16 (#81, #240):
  at 41st / Fox the I-25 express braid is gone, and sheet 3's doubled bus
  ink falls from 276.4 to 183.4 km. The street merge distance is held in
  ground metres so streets only split as the map zooms in. The page still
  keeps its own copies of five sizes until the lettering plan (#234) gives
  it the build's tables.
- 2026-11-27: Replace the loading sketch with an update message when the
  current map bundle fails to start on older iOS (#275). On an iPhone 7 with
  iOS 15.8.4, MapLibre's class static blocks stopped the page before the map
  could start. The page decides what to say from the failure itself — a parse
  error means the browser is too old to run the map, anything else asks to
  reload — not from the user-agent version, so the message is honest for any
  browser, not only iOS. A Safari 15-targeted build still needs device
  verification.
- 2026-11-28: The whole-district fit leaves room for the search bar as well as the sheet buttons, and
  centres the frame in the band between them (public/js/sheets/fit.js; #285, #211). Before, only the
  buttons were counted, so on a short phone (iPhone SE) the north end ran under the search bar. The
  fit is width-bound on taller phones, so their zoom does not change. Phones still open on sheet 1
  (zoom 10), which shows ~0.6 degrees of latitude and cannot hold the district (~0.75 high, ~0.9 wide);
  opening on the whole-district sheet instead is Chris's call and needs the loading picture rebuilt.
- 2026-11-28: Chris decided (#285): the opening view (sheet 1, zoom 10) and the loading sketch stay;
  zooming out once to sheet 0 shows the whole district. The frame now also holds every served stop
  inside its east-west span (`withServedStops`, from the built stops layer), so Longmont's and the
  south end's outermost stops are in it. The page, qa/wholecheck.mjs and the wide-zoom report take
  their clearances (44 px sides, 16 px above and below) and the room between the search bar and the
  sheet buttons from fit.js. #211: the page's 44 px was right (a town's name centred on its point
  needs it; the check's 32 px and MapLibre fit ignored the search bar), so the check follows the page.

- 2026-11-28: The production page uses continuous zoom through the tiled
  drawings (#158). The camera, share links and controls keep fractional
  zooms. The rail spines carry track slots so rail spacing can follow the
  camera between drawing boundaries.

- 2026-11-28: Stage continuous drawings before their nominal boundary and
  keep the previous drawing visible until the incoming tiles cover the
  viewport (#304). Cold, throttled pinches and eases at Alameda and
  Boulder exposed frames with transit, streets and labels all absent when
  the zoom alone chose the drawing.

- 2026-11-28: A picked bus still highlights its streets when its composed
  line fails to draw (#288). The settled sheet already has those street
  pieces and their route lists, so it can show the pick while the separate
  route geometry is unavailable.

- 2026-12-05: The smooth-zoom trial is retired (Chris: yes). Main is the one
  continuous map; `/zoom/` and `/zoom` redirect to `/` like `/classic/`, and
  checks no longer need a separate `/zoom/` pass. The `zoom-154-merge` branch
  is no longer a working branch. `preview-map` points at main again, and its
  Range-request purpose is unchanged.
- 2026-12-05: `/zoom/` and `/zoom` now have no redirect at all (Chris: no
  legacy users need one); the line above is superseded.

- 2026-12-06: Preserve joins between nearby bus-street ends that bounded
  endpoint welding pulls onto distant corners. Short links removed as tiny
  rings left the Flatiron Flyer with a gap on the whole-district drawing.
  Record the original adjacency for identical routes and frequency; restore
  it after loop/strip cleanup, meeting the final ends and staying on each
  route's source corridor. Restoring it earlier made the cleanup reshape
  neighboring routes. A synthetic regression covers zooms 8.75 and 10.

- 2026-12-06: The post-launch roadmap now has three open milestones, Fixes,
  Next and Later (Chris approved). v1.2 becomes Fixes; v2.x becomes Next;
  the empty v2, v1.3 and Parked containers retire. Next is moving vehicles
  (#324) and the remaining alerts/vehicle panels (#13), then route tracing
  (#251), then other-times design (#233) and implementation (#11). Joint
  lettering, ground upgrades, sharing and broader QA work wait in Later;
  #12 stays explicitly off the roadmap. The verified Southmoor fix #308
  closes on #318's merged fix and scoped Mac check. The old launch plan
  #129 closes as superseded by the live continuous map, with its original
  acceptance explicitly incomplete. All ten Parked rechecks, #159/#160/#161,
  #323's remaining evidence and #286/#288's phone checks stay open; no
  acceptance requirement is waived and no release tag is authorized. Reason:
  the continuous map launched December 5 and line stops/arrivals shipped
  December 6, so the work lists should describe what remains on that map.

- 2026-12-08: Where an airport bus shares a street with the express, draw
  them side by side, replacing "the street stays rose" (Chris adopted it,
  ask set ff-ab). Folding one coloured service inside another hid the bus
  to the airport for the whole shared run; ink buses sharing a street stay
  one line. Checked on the maps themselves for that question:
  [TriMet Frequent Service](https://www.tri-met.org/maps/pdf/frequentservice.pdf)
  (FX2 keeps its own line beside MAX),
  [Metro Transit METRO, Dec 2025](https://www.metrotransit.org/media/ns4igy1k/metro_diagrammap.pdf)
  (C and D, Gold and B, run parallel) and
  [Halifax, effective 2026-11-30](https://www.halifax.ca/sites/default/files/documents/transportation/halifax-transit/halifax-transit-system-map-effective-nov-30-2026.pdf)
  (plain routes bundle, Regional Express keeps its own style). RTD's own
  Rail and Flatiron Flyer map (May 2022) drew FF as its own line.

- 2026-12-09: Live shows every vehicle at every zoom: small heading dots
  growing into today's pins with no jump at zoom 12 (bus numbers from 12,
  train letters from 9.75); tapping Live never moves the camera; vehicles
  jump to each new position. A line-fade multiplier (default 1) is built
  for Chris to judge from review captures before it is set.
- 2026-12-10: Chris saw the first fade review and found the zoomed-out dots read
  as dirt and the pins heavy, with numbers on station and place names; its
  pictures also used invented vehicle positions. Dots now have their own
  crisper image with a long heading tip; the pin is lighter; each number picks
  the side of its pin clear of map labels (`live-numbers.js`). Review pictures
  use real vehicle positions recorded from the relay, never scattered ones.
- 2026-12-09: The express is drawn over rail from zoom 12 (#348): under rail it
  was hidden for about 250 m into Union Station and never met the mark. Ink
  buses stay under rail. Below zoom 12 it stays under rail (a knot across
  the rail fan in the trial); revisit if the zoom 10 to 11 overview needs it.
- 2026-12-10: At the overview (sheets 0 and 1) a frequent bus street is one solid
  line in its saturated ink, not the pale wash band with a spine: the band read
  as a highway ribbon (#350), and the airport buses' indigo was washed out with
  it (#349). The band and spine return from sheet 2, unchanged. A street only
  part-time routes run on keeps its `tier` from the build to the page and is
  drawn dashed (rush hours) or dotted (a few trips) in the mid bus ink at every
  zoom, instead of as a solid quiet hairline that read as a road (#349).

- 2026-12-10: Live 2b review fixes (PR #370, with cleanups to Live 2a, PR #371).
  A NO_SERVICE alert stops a whole line only if it names the line by itself
  and is in effect; trip-, stop- and direction-level alerts draw their mark
  and nothing more. Route marks' icons always draw at every zoom (all-yield
  hid every one at z10), tag text yields to names; the mark sits halfway
  along the line's longest branch. Popup styling is scoped to the Live alert
  popup; links are https only; elevator needs the headline. Live 2a's
  globals (`__rtdLiveStopAll`, `__rtdLiveNow`) are gone: `live-phrases.js`
  carries the route phrases to the card.

- 2026-12-10: First-visit tile requests (#194): share opening preload bytes
  across tile sources without transferring away the saved buffer; stage
  neighbouring drawings only during camera movement or an unfinished handoff.
  The whole-district drawing still prepares its first local lettering fallback
  before a fast cold zoom; it is required coverage, not a speculative next view.
  The offline tile handoff uses HTTP-cache-only reads so registration cannot
  download the same tile again. Opening glyph, tile and shader preparation stays.
- 2026-12-10: Street level (#387), picked by Chris from photographed options on
  real data: bold street names (option B), a direction mark on each stop (an
  arrow, A) and RTD's landmarks by name (A). He asked to try a chevron across
  the line against the arrow; photographed at zoom 15 to 17 in both themes, the
  chevron read as a corner hook and not as a direction, so the arrow stays. Reason: a departures map beats ours at street
  level on street names, stop direction and something to orient by; the line
  labels stay as they were. Landmarks are read from RTD at build time, not
  listed in code.

- #416 (2026-12-12): Live opened from a link/reload (`?mode=live`) failed to draw any
  vehicle. Principle served: 1 (a rider who reloads or shares a Live link sees the buses).
  Cause: the opening sheets install a frame after the map's `load` event from a freshly
  built style; when Live was still preparing, that style already carried Live's layers
  (via `styleParts`) but the live style had none of Live's sources, so MapLibre threw at
  `addLayer` (`_updateLayer` getSource) and on every frame after (`getRenderableIds`,
  'setting used'), leaving no source or layers at all. Fix: `styleParts` offers nothing
  until Live's source is installed (its own install adds source and layers once the style
  loads, so nothing is lost and nothing enters the first-draw path), and the sheet
  installer never adds a layer whose source is not in the live style. Live off is
  unchanged: no Live layers or sources are touched on the Network path.
- #420 (2026-12-12): Go opened cold (`?mode=go`, location granted) showed its list but no
  vehicle pills until a search tap. The same #416 fix covers it: on the merged base
  (acc6ccc3, incl. #413), 6 cold Go loads (3 light + 3 dark, Union Station, geolocation
  granted pre-navigation, no tap, 20 s) drew 8-11 pills per load by pixel count with the
  Go list populated and 0 pageerrors (Mac job 279; I read the light/dark PNGs — pills
  match the list rows). Caveat: the local cold path is faster than a phone's, so the
  >15 s phone timing itself is not reproduced; the stuck sourceless-layer path that held
  Live (and with it Go's pills) is removed by construction. Origin note: a fresh
  `?mode=go` link does not auto-start the locate watch (#386), so Go reads from the map
  centre — unchanged by this fix. (Fixes #420)

## 2026-12-11: return visit must be served from saved copies (#417)

Job 268 showed the return visit slower than the first (map ready 1411 ms against 708 ms). The
worker was registered, but only after the reader settled (idle + 5 s or a touch), and what the
visit fetched was saved then too. A visit that ended sooner left no saved page, so its return
went to the network. Registration now happens at the first drawn sheet, in idle time, and the
saving starts at map idle (js/sheets/main.js). Serves principle 2's speed floor on phones
without changing anything drawn. The map's `load` event itself is bimodal (about 0.5 s or
together with idle, about 1.4 s) on first and return visits alike on the Mac's Chromium; that is
not yet explained and stays open on #417.
- 2026-12-11: Names and badges stay readable over vehicles (#418, #422). A vehicle's
  mark is always at its reported place and heading (Principle 1; never moved
  or hidden). Trains too (#426): the fanning of stacked trains
  (spreadTrains, #366) is removed; trains overlap and only a letter may drop (the renderer drops a letter that meets a name or another letter; the pin stays). Only text yields: a bus's route number is laid behind the
  map's names and takes the renderer's own collision, so it drops before it
  covers a station or place name, a line badge or another number (Principles 4,
  2); the pin stays. Go's pills and pointers now sit behind each drawing's names
  and badges (they were above, which covered "Union Station" and the A/B/G/N/C
  badges), and still always draw. Alert marks and numbers now also keep off a
  line badge's disc (a circle layer the placement never asked about). Supersedes
  Go's "names yield to markers" of 2026-12-11 earlier that day.
- #434 (2026-12-12): cold Go loads at Union intermittently drew no vehicles (same
  sourceless-layer signature as #416/#420; main measured 3/20, Mac job 290). On this PR's
  merged base, 20 cold Go loads (10 light + 10 dark, geolocation granted pre-navigation,
  no tap, ~20 s) drew pills every time with 0 pageerrors (Mac job 293; I read two PNGs —
  pills match the Go list). Caveat: 0/20 vs 3/20 is not statistically decisive alone
  (upper bound ~15%); the signature absence plus the by-construction removal of the
  sourceless-layer path is the evidence. (Fixes #434)
- #424 gate rerun (2026-12-12): the wide-band re-install in main.js can miss when live.js
  finishes loading after addOtherSheets ran, leaving narrow-band copies whose text loses
  placement on a cold link (train letters, alert tags). install() now re-runs itself once at
  the next idle, when every sheet is in — same stack as starting Live from the button.
  (Refs #416)
- #424 gate Q4, third attempt (2026-12-12): Mac job 311 showed widening bands does not fix
  cold text placement (pass = per-drawing bands, fail = all-wide; identical style dumps).
  Copies derived before every sheet was in, via mixed insertion paths, lose train letters
  and alert tags at z10 permanently. install() now defers per-drawing copies until
  window.sheetsAll (main.js, first idle after addOtherSheets), so a cold load derives them
  in one pass against the full style — the button path's stack. Sources and over-layers
  still install at once. (Refs #416)
- #305 (2026-12-13): The continuous map reports its own faults. `faults.js`
  watches for a transit gap (#304's rule), failed/slow tiles, JS errors and
  stalls, at most one report per kind per page load, off with `?faults=off`.
  Reports carry no personal data (rounded centre, browser family, build
  commit); the LiveRoom collector (`live/src/faults.mjs`) validates,
  dedupes, rate-limits, keeps 14 days, and Puses a new kind or a burst at
  most hourly. Serves Principle 1; draws nothing (Principle 5).
- 2026-12-05: A station name keeps the side it had on the wider drawing while it
  still fits there (#156). `names()` is handed each name's anchor from the
  previous drawing and prefers it if the box is clear of other names, rail and
  marks, drawn bus streets, the frame, and its station's strays; only then does
  it choose afresh. The bus streets are tested for as long as the drawing is on
  screen, not only at its own zoom: a name keeps its pixels about its station
  while the streets spread from it, and names clear at a drawing's own zoom had
  a street run into them before the next. Keeping a side may only help: the kept
  layout is held against the one made with nothing to follow, and a side is
  given up wherever it would cost that layout a name, put a name on a bus street
  it was clear of at any of those zooms, move a name for a bus pick it stood
  still for, or take a name from beside one of a station's bars. Letting names
  keep sides over bus streets had left only 10 first-side changes across the
  drawings, but put station names on streets and moved far more of them under a
  bus pick; with that ruled out, about 90 of the 179 changes remain (measured on
  RTD's data of 2026-11-28). A platform name shown under a rail pick (#328)
  takes its side only from such a name on the wider drawing, and the ordinary
  name only from an ordinary one. The fade for a name that does move is the
  page's job and is not drawn yet.
- 2026-12-13: A station name that keeps its side from the wider drawing (#156)
  stands within `nameBarNear` px of its bar and across no drawn line or bus
  street from it, at a station of one bar as at several (#511, from the
  PR #329 check at Yale, Florida, Dry Creek and Lamar). A kept side is also
  given up wherever the plain place stood beside the bar and the kept one
  stands `nameBarSlack` px farther off, at one-bar stations too. Names that
  could be kept only far out, or across the PD street, came off their bars
  there; they now take the plain place.
- 2026-12-13 (#518): laps (≥3× the straight way, ends ≤300 m, reach ≤500 m,
  a frequent stretch on them) and terminal spurs (≤300 m, ≥1.6× curl,
  serving a place) are tidied in `simplifyLoops` under the same boarded/
  place protection as ramps and loops; DESIGN.md "Ramps" amended.
- 2026-12-13: Vehicle pills are one size for every vehicle in Live and Go (#535, Chris): size tiers (Go 13/11/10px by list position, Live rail 13px vs bus 12px) carried no meaning a rider could read. In Go, the vehicles RTD predicts will stop at the stop the rider is at carry a gold ring instead of the usual ring; gold only when one stop is clearly the rider's (riderStop in go.js), never when two stops are nearly as near, and never for estimated or rest vehicles (Principle 1). Live has no gold ring.
- 2026-12-14: A route list whose run is within the spacing reach of a neighbour's
  label is homeless (#321): it may still be set grown along its street, only where
  its glyph stretch carries every route it names, clears neighbouring lists'
  glyphs and station-name ink. Spaced labels are all placed first; homeless ones
  are tagged and the page lets them stand over padding alone (their own layer,
  after the station names), while every other list keeps off. At zoom 12 on
  RTD's data this gains 15 lists and loses none (the Nine Mile
  133/135/139/483/AT list; by pixels 14 draw, one bent glyph the page does not
  set); across all drawings +33 route lists and -3 street names in the lettering
  plan, still with no overlapping pairs.
- 2026-12-13: `npm run dev` recuts the tiles before serving when the folders on
  disk no longer match `drawingTileZooms` and the built drawings are present to
  cut from (`staleTiles` in scripts/lib/tile-zooms.mjs, scripts/dev.mjs). The
  style advertising a zoom the tiles were cut short of (sheet-2 at maxzoom 12
  over a z11-only cut) blanked z11.8–12.9 on local servers while the live site,
  rebuilt at deploy, was fine; the SPA fallback answers missing `.pbf` requests
  with index HTML at 200, so nothing 404s. Publish-check already refused such a
  deploy; dev now refuses to serve the blank band silently either.
- 2026-12-13 (#548): a browser with no WebGL no longer gets "Reload the page",
  which cannot give it a graphics context. MapLibre's WebGL creation failure
  (its `GPUInitializationError`), or a failed webgl2 probe after any other
  startup failure, now says the map needs WebGL (graphics acceleration), to
  turn on hardware acceleration, update or change browser, and links to RTD's
  own schedules on RTD's site (the host the build already reads RTD's feed
  from). A context lost mid-session keeps the reload advice: MapLibre tries
  to restore it, and the advice shows in `#map-error` until it does. The
  choice still follows the failure itself (`public/js/sheets/startup.js`),
  never the user agent.
- 2026-12-13 (#549): in search's short list, groups are ordered by how well the typing
  fits -- whole name or exact route number first, then a match by word-start, then a weak
  match -- and within a tier a station or route is placed by its match alone, before the
  rail and frequency tiebreaks. A station typed by part of its name ("unio", "peor")
  therefore leads the lines and buses matched no better, instead of sitting after them;
  a route matched better (route 15 for "15", "Broadway" for "broadway") still leads.
  DESIGN.md "Search" amended.
- 2026-12-14 (#586): a street led to a station mark from past the bar's end
  (its nearest point on the bar is the bar's own tip, as the 483's road west
  of Lincoln's capsule) now ends inside the bar, half a pitch in at the outer
  line the bar crosses, instead of at the tip (`toStations` in
  scripts/lib/sheets.mjs). At the tip the drawn line stopped short of the
  capsule from the closing zooms of a drawing's band on, as the geometry
  overzooms past where the capsule icon is drawn. Interior hits and one-line
  marks are unchanged; on RTD's data at zoom 16 three bus streets change
  (the 483 at Lincoln, the Peoria corridor, route 19 at Pecos Junction), each
  end moving about 5 m along its bar, and no other drawn end changes.
  DESIGN.md amended ("led on to the mark").
- 2026-12-14 (#585): the quiet (hourly and less) bus tier's ink is raised to at
  least 3:1 against both the land and a road in both themes (before: light
  2.41:1 against the land and 2.14:1 against a road, dark 2.81:1 and 2.65:1,
  so route 120 at #13/39.9146/-105.020 read as its road, old #34). In the
  light the quiet step darkens (OKLCh lightness 0.70 to 0.59) and the middle
  step with it (0.56 to 0.53) so each step still stands at least a quarter
  again above the one below; in the dark the quiet step lightens (0.48 to
  0.53). Widths are unchanged, so the tier order still reads at a glance
  (Principle 3) and the quiet step does not dominate. The express rose and
  airport indigo steps, drawn the same way, meet the floor too.
  `test/bus-tier-contrast.test.mjs` asserts every tier against land and road
  in both themes. The opening sheets' one-pixel hairline for the quiet step
  stays nearer the land, as before. DESIGN.md "Dark mode" figures amended.
- 2026-12-14 (#602): the screen sweep's budget (350 views per theme) is allocated by stated priority: every pin at its own camera first, then the pre-check's worst cells (the no-browser `plan.mjs`, restored: each label stop's box against the sheet's line strokes at its zoom), then station and terminal/rail-end cells, then a seeded sample of the rest. The seeded sample keeps half of what the priorities leave, because with every view a station cell a rotating seed would measure the same places forever. Every run writes a coverage record per drawing and theme (seed, cells, stations, labels and pins measured, cells never yet measured), and earlier records merge by union, so cumulative coverage across seeds is computable from the records; the summary prints measured-vs-drawn denominators per kind and makes no whole-network claim from the sample.
- 2026-12-14 (#586): the pass-under halo is no longer drawn where a
  bus/rail span runs to the street's own end. Leading the street inside the
  station bar (above) put the end in the right place, but the #519 `under`
  halo — a ground-colour line over the bus at each crossing — still erased
  the last approach, so the drawn line stopped short of the mark. A span
  that reaches either end of its street is now marked `terminal`
  (`bridgeCrossings` in scripts/lib/sheets.mjs) and the default
  `bridge-under` layer skips it; the street still reads under the rail, and
  the station's mark covers the crossing. The over/tick reference mockups
  still draw terminal spans, since there the street is over the rail on to
  the mark. On sheet 4, 19 of 119 spans are terminal (each a line ending at
  a station on the rail; Peoria's was short too). At Lincoln the drawn gap
  to the E mark fell from 14.5 to 2.2 CSS px at z16.6 (z16 4.9 to 2.2; z15
  unchanged) in both themes. DESIGN.md "A bus line ends plainly" amended;
  `test/bridge.test.mjs` holds the rule.
- 2026-12-14 (#596): airport planes are built as point marks, one per
  continuous airport-route stretch, instead of line-placed symbols spaced
  every 160-320 px. MapLibre restarted line placement on every segmented
  feature piece, so DIA and Downtown Boulder showed a plane per piece and
  crowded stops and bends (11 at DIA z14). The build samples along each
  path and places the mark on the longest clear straight run (between
  bends), stop-clear where possible, preferring a hub where two SkyRide
  routes' stops meet (DIA); a drawn stretch always keeps a mark, falling
  back to its least-bad point rather than vanishing at low zooms. Nearby
  stretches can share one mark. The page rotates the point along the line.
  DESIGN.md "Airport buses" amended.
- 2026-12-14 (#186): Cloudflare Web Analytics counts visits to the map, as
  Chris decided on 2026-11-25. It was already on for the Pages project:
  Cloudflare injects its beacon into every deployment (`Cloudflare Pages
  Analytics`, previews included), so the map's pages carry no analytics code
  and no page changed. On the live site the beacon asked for
  `beacon.min.js` (200) and its report to
  `cloudflareinsights.com/cdn-cgi/rum` answered 204, with no console errors;
  the counts and load times are read in the Cloudflare dashboard's Web
  Analytics for `rtd-system-map`. `qa/lib/analytics.mjs` keeps check runs out
  of the count (DESIGN.md "Architecture"; docs/upkeep.md, "Visits").
