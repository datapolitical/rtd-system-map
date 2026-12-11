# Around-me "Now" prototype pictures — visual check (issue #400)

Every PNG below was opened and read pixel-by-pixel (not via queryRenderedFeatures).
One line per picture answers: names near the rider readable? rider's bus unmistakable?
other ETA tags readable/not piled? alerts visible + labelled "Example (not real)"?
anything clipped? anything cluttered?

- look-a-colfax-light.png — PASS: Wade Blank/CIVIC CENTER/W Colfax Ave all readable; route 10 ring+pill ("10 · 3 min · 0.6 mi est.") unmistakable; 15L/RX/FreeRide pills staggered and readable; detour dashes + closed-stop X labelled Example; nothing clipped except card chips "+N" by design.
- look-a-colfax-dark.png — PASS: same readings in dark; pills/marker high-contrast; names readable; nothing clipped or piled.
- look-a-boulder-light.png — PASS: Broadway label readable along the line; FF ring+pill ("FF · 4 min · 0.8 mi est.") unmistakable at frame edge; GS/225 pills readable bottom-right; detour/closed chips separated and labelled; card names in full.
- look-a-boulder-dark.png — PASS: same readings in dark; FF ring visible top-left; chips clear of each other; nothing clipped.
- look-b-colfax-light.png — PASS: Wade Blank readable (building shape is the map's own); rider row (10, 3 min est.) highlighted first; 15L trace+pill visible, other traces run off-frame (pills omitted there, see notes); detour chip + X labelled Example, clear of names.
- look-b-colfax-dark.png — PASS: same readings in dark; traces and faded rest read well; sheet rows legible; nothing clipped.
- look-b-boulder-light.png — PASS with note: rider dot + "⚠ 2 alerts nearby" chip over empty ground east of Broadway; traces visible (blue overlay on faded lines) but ALL approaching vehicles are beyond the z15.5 frame NW, so no map ETA pills show — sheet carries the countdowns (see notes).
- look-b-boulder-dark.png — PASS with same note: traces/dot/chips readable in dark; no pills in frame because vehicles are off-frame NW.
- look-c-colfax-light.png — PASS: Wade Blank readable; big "10 to Decatur Station, 3 min est. · 0.6 mi away" unmistakable; also-coming line legible; detour dashes + X by the rider; nothing clipped.
- look-c-colfax-dark.png — PASS: same readings in dark; marker ring + dashed approach clear; sheet legible.
- look-c-boulder-light.png — PASS: FF ring top-left clear of the 204/208/225 labels (readable around it); big countdown legible; detour dashes + "!" mark + closed X labelled in sheet; rotated Broadway route label readable.
- look-c-boulder-dark.png — PASS: same readings in dark; count chip sits on empty ground; nothing clipped or cluttered.
- switch-light.png — PASS: S1 segmented (Now selected), S2 renamed Live button in place, S3 pill all readable at Colfax; each Network inset top-right labelled "Network" in its off state; rider dot visible in all three; permission note strip along the bottom; "Grant St" lower label lightly touched by the corner caption chip (frame edge, ~800 m from rider).
- switch-dark.png — PASS: same three states readable in dark; insets legible; nothing clipped (S3 inset pill wraps to two lines inside its box).
- camera-light.png — PASS with note: Before (z10, centre 5 km NE) shows the page's own busy overview (train pins/bus dots — that is the real z10 Live drawing, names Westminster/Peoria/Union Station still readable); K1 After identical + "You: 3.1 mi southwest" chip low-left of the blue dot; K2/K3 After rider-centred z15, K3 note chip visible; Before/After chips legible.
- camera-dark.png — PASS with same note: Before busy as the real page draws it; K1 chip readable; K2/K3 afters clean, Wade Blank readable; captions legible.

## Data facts (script-computed, selection.json)

- Recording: qa/fade-review/recorded/VehiclePosition-2026-10-13T1650-MDT.pb — 583 rows, 580 vehicles drawn through the page's filter/path; feed time 2026-10-13T22:50:14Z = 16:50 MDT.
- Timetable: the feed on disk (Sep26, 20260927–20270327, America/Denver) DOES cover 2026-10-13 (Tuesday), so no nearest-weekday substitution was needed; strip/rows use clockIn(2026-10-13 16:50) = 20261013, 1010 min, via public/js/panel/departures.js (upcoming/clockIn/servicesOn) over public/data/departures/. Captions still say "4:50 pm weekday" as specified.
- Places found by name at run time: Colfax = first stop named "Colfax & Broadway" in route-stops.geojson file order → 12850 "Colfax & Broadway Civic Center Station" (Westbound); Boulder = Broadway/Boulder-prefixed stop within 3 km of the first "Boulder Junction" stop with the most serving lines (tie: nearest anchor) → 12433 "Broadway & Euclid Ave" (Southeast-bound). Rider points are 40 m NE of each stop, drawn with locate.js's own locateData/locateLayers.
- Rider's bus (serving route, upstream along the route shape, smallest along-route distance ≥80 m, heading confirmed by bearing or trip headsign, travelling the stop's way): Colfax → route 10, vehicle 6673 (trip to Decatur Station), 974 m along-route, 3 min / 0.6 mi at 12 mph. Boulder → route FF (raw FF1), vehicle 3704 (next stop 12433), 1367 m, 4 min / 0.8 mi.
- Others ≤10 min (any route, best per route): Colfax 15L/9303 1 min, RX/3662 1 min, FreeRide/1684 2 min (FreeRide's pill is off-frame NW in A; RX/15L tagged). Boulder GS/3628 4 min, 225/6261 9 min, FF/3637 9 min.
- Recorded vehicles in view (approx. z15 phone box, Node count): Colfax 36, Boulder 18, of 580 drawn overall. All other vehicles are faded to ~35% in A/C; in B only trace vehicles stay full and route lines fade to 0.15.
- Example alerts (labelled "Example (not real)" in every picture): dashed amber detour segment on the rider bus's route + amber "!" mark, and the nearest other stop (Colfax 12849 across Broadway; Boulder 12432 across Broadway) marked closed with a red X. The page's own live-relay alert marks are hidden in these shots so no unlabelled real alert can be mistaken for an example.

## Design deviations / honesty notes

- Look label: no 30 px top bar (it would cover the search box/map top); the look name is in the sheet header and the footer caption chip reads "Simulated location · recorded vehicles 4:50 pm weekday · prototype" on every picture.
- Look A framing is fitBounds(rider + rider's bus + others within 1.5 km, maxZoom 15) rather than a strict rider-centred jumpTo z15 — at Boulder the FF bus is 1.37 km along-route NW and a strict centre puts it off-frame; zoom stays ≤15 and the rider stays prominent.
- Look B pills: vehicles outside the z15.5 frame get no pill (their trace line runs off-frame); at Boulder that is all of them, so B-Boulder's map shows traces without pills and the sheet carries the ETAs. Trace colour for buses is one blue (bus routes carry no per-route colour in the data; rail would use its GTFS colour).
- Strip cards show the first 4 route chips + "+N" (Boulder stops serve 7 routes; Colfax rider stop 7) so full stop names + next two timetable times fit the peek sheet; names themselves are always in full.
- Colfax B/C have no separate map count chip (the sheet's alert chip/row carries it) because at that intersection any such chip covered the Civic Center/Wade Blank names; Boulder B/C do show "⚠ 2 alerts nearby" on empty ground.
- Camera "You: 3.1 mi southwest" is computed from the actual 5 km NE offset centre (the brief's "2.1 mi" was illustrative); K2/K3 After views are pixel-identical except K3's note chip, as specified.
- Switch S2's button keeps the page's live-age text behaviour underneath (renamed label only); insets are mini replicas of each control in its Network state, not separate screenshots.
- Known minor imperfections left as-is: A-Colfax "12th Ave" street text is partly under the rider-bus ring (the name remains readable either side); camera Before panels are as busy as the real page's z10 Live drawing; B tab labels shorten names (full names are in the header/strip).
