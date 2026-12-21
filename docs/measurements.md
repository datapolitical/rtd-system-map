## Milestones

**In short:** V1, V2 and V3 were design stages on the way to the launched
continuous map; the roadmap now runs Fixes, Next and Later, and a release
follows the maintainer's sign-off.

1. **V1, the layout (done 2026-11-01):** the full data build, with sources
   discovered from the Experience item, frequency tiers, and checks. RTD's
   network on a plain Positron basemap, with bus lines drawn by tier, rail in
   its official colors, stations, Park-n-Rides, stops from zoom 15, FlexRide
   zones, a legend, and tap-for-routes popups. Runs locally with
   `npm start`.
2. **V2, the visual design,** in five steps, using V1 as the canvas. See
   "V1 review" for what each step fixes.
   1. **Correctness and speed.** Station service from GTFS (served,
      returning, none) with a test; unserved stations drawn gray; frequency
      wording that says "midday" and gives first and last trips; "Rush hours
      only" versus "A few trips", with part-time rail drawn beneath; the
      meta-first loading described under "Quality floor"; MapLibre and
      Overpass self-hosted.
      *Done when:* the ten downtown stations draw gray today and a test shows
      a station with trains becomes served; transit appears sooner than V1 on
      the throttled phone test. Measured: 6.7 s on slow 4G against V1's 8.4
      s, and about 1 s on desktop. The 2.5 s first planned is out of reach
      on slow 4G, where the map library alone takes about 2 s to download.
      Step 3's own basemap style drops the 117 KB sprite, which helps
      further. Re-measured 2026-11-05 against the floor as it now reads
      (typical 4G): 1.7 s to rail. Re-measured live on 2026-12-19 (390×844,
      Fast 4G 1.6 Mbps / 150 ms, 4× CPU, headless Chromium on a CI runner
      with software GL): first visit paints the poster at 0.28 s, draws the
      opening sheet at 7.8 s (dark 7.9 s) after 910 KB / 35 requests, and
      the first tap answers at 13.7 s (dark 12.9 s); a return visit draws
      the sheet at 5.0 s (dark 4.8 s) with 0 B network / 35 requests from
      the service worker and answers the first tap at 10.6 s (dark 10.0 s).
      Absolute times are inflated by SwiftShader rendering; see
      `qa/960-load/REPORT.md`.
      Tap latency re-measured 2026-12-20 on the Mac's real GPU (ANGLE Metal,
      Apple M2 Pro, iPhone 14 profile, 4x CPU) for #970: a tap just after load
      waited p90 758 ms (dark 781 ms) before the fix and 320 ms (dark 162 ms)
      after it, and the ~465 ms our-code long task right after the first sheet
      is gone; during load p90 was 220/224 ms before and 144/285 ms after.
      The same 8 views are pixel-identical. See `qa/970-tap-latency/REPORT.md`.
   2. **Build-step geometry and color.** Contrast-adjusted rail colors and
      bullet letter colors; computed shared track with per-line offsets
      (including one-way couplets); bus corridors with combined frequency.
      Done 2026-11-08: bus streets by combined (rider's) frequency,
      `scripts/lib/streets.mjs` (see "Bus routes").
      *Done when:* no line overlaps another on shared track anywhere in the
      network, and every line and bullet meets its contrast target, all
      computed with nothing listed by hand.
   3. **Visual pass.** Our own basemap style, Overpass map glyphs, symbols,
      FlexRide hatch, feathered district edge, the zoom ladder, slimmer
      legend, loading state, and attribution. Compare two directions side by
      side on real screens (whole region, downtown, a suburb; phone and
      desktop) and pick one.
      *Done when:* rail, frequent buses and stations read first in a
      screenshot at every zoom, on phone and desktop.
   4. **Name what you draw** (done 2026-11-01). The labels in "By zoom
      level": rail signs at both ends from the opening zoom, one tag per
      frequent route at the opening zoom, every town and the main anchors,
      station names from 10.5, and tiers that arrive lighter until their tags
      do. The key's title says "Weekdays, 9am to 3pm".
      *Done when:* in the opening screenshot on a phone and on desktop, every
      line drawn has a name or number on screen, and the airport, downtown,
      Boulder, and every end of the rail network are labeled.
      Revisited 2026-11-05: every sign, Union Station and Denver show on
      phones from 360 px wide and on desktop. Frequent routes that share a
      street downtown wait for zoom 10 for their numbers, FreeRide for 11.5
      (see "Bus routes").
   5. **Interaction** (partly done 2026-11-05). Highlight a route, the bottom
      sheet and desktop panel, station panels that lead with trains, the
      Lines list, keyboard access to all of it, and padding so panels never
      cover what they describe. Done so far: the panel (bottom sheet and
      desktop card, replacing popups), route highlight, station, stop,
      Park-n-Ride and FlexRide panels, "Routes here" and shared-street lists.
      Added 2026-11-06: search, the Lines list, and a keyboard path to
      every route, station, Park-n-Ride and stop. Not done: shareable links,
      "From here", and a check with a real screen reader.
      *Done when:* every route and station can be opened by keyboard, and a
      tapped route is unmistakable on a phone.
3. **V3, right now: what the map says matches the moment.** Fix what the
   V2 review found, then finish Live (other times are secondary under
   PMTiles #297, decided 2026-12-13 in #233), in this order. Steps
   1 to 7 are the first screen, each a few hours and independent of the
   schedule work; 8 to 10 are the build; 11 closes the version.
   1. **Station marks hold their theme.** Withdrawn 2026-11-07: pixel
      probes of headless captures at 10.3, 11.2, 12 and 14 in both themes,
      with and without a mid-session switch, found every station image and
      every rendered mark in the right theme. What looked wrong is the
      edge's weight at small sizes, handled in step 2.
   2. **Shared track from 9 to 11** (done 2026-11-07). On shared track,
      one mark per station cluster below 11: stations on the same piece
      closer than a bar's length collapse to the strongest, and a bar is
      turned only where the lines it spans are parallel for its whole
      length, otherwise it is a dot. A hub mark for the place where the
      most lines meet from 9.75. The tick's edge scaled with its size, so
      from 9 to 11 the fill is most of the mark and a dark-mode tick reads
      dark.
      *Done when:* at 10 and 10.5 on a phone, no two station marks overlap
      downtown, the bar at the B and G split is square to both lines, and
      Union Station has a mark.
      Measured on a 390 px phone over the hub in both themes: overlapping
      marks 1, 1 at 10 and 10.5 before, 0, 0 after; marks nearer each other
      than the longer one's length 7 and 5 before, 0 and 0 after. The split
      (Pecos Junction) is a dot; at 41st / Fox, where B and G still run
      together, the tick is square to both. Ticks in dark mode: median
      luminance across the mark 88 before, 48 after, at 10. Still open: at
      11 the Auraria West and Empower Field capsules (300 m apart) touch;
      the collapse covers ticks only, as this step asked.
   3. **Names stay with their marks** (done 2026-11-07). Station names sit
      within a short, fixed distance of their mark at every zoom, the hub's
      name first.
      *Done when:* at 10 to 14, every station name on screen is within that
      distance of its mark, checked headlessly for the downtown stations.
      Measured from MapLibre's placed text boxes at 10, 10.5, 11, 12, 13 and
      14 in both themes: every station name within 24.4 px (under two of
      its ems) of its station, Union Station's at every zoom; before, Union
      Station's was 53 and 71 px out at 10 and 10.5, absent at 11, and
      Decatur-Federal's 27 px at 11.
   4. **Every line named on every screen** (done 2026-11-07: 10 of 20, then
      15, 16, and 20 of 20 in light and in dark). Letters along rail lines at
      least once per phone screen, with one where a line enters the view.
      *Done when:* twenty random phone views at 10 to 12 each show a letter
      for every rail line that crosses them.
   5. **Buses look like buses** (done 2026-11-07). A dark-mode bus tint
      that isn't road white, roads and shields kept under it; bus arrows
      with a ring that reads on a bus line in both themes, numbers from
      14.5; a train off its track drawn fainter.
      *Done when:* at 14 downtown in light, every bus arrow is countable in
      a screenshot, and the Key's bus swatch is the map's line in both
      themes.
      Measured headlessly on a 390 px phone downtown at 14: 20 to 26 bus
      arrows placed in light, each with a 2.5 px ring outside its edge at
      13.5:1 against a frequent line (10.3:1 in dark); before, a 0.75 px
      edge left them as bumps in the line. The Key's bus swatch, the drawn
      frequent paint and a line pixel agree: #1d3044 in light, #a1bdf9 in
      dark (was #dce6ef, the road white). The dark frequent tier against
      land 13.7 before, 9.2 after; against a road 10.0 before, 6.7 after.
      Shields on a bus line in dark at 11, three views: 3 to 5 before, 0
      after. Faint trains, 3 of 46 at one time: an E 209 m past RidgeGate,
      a T at 10th / Osage on another line's track, a B 243 m past
      Westminster. Still open: tail-track layovers within 200 m (RidgeGate,
      Lincoln) are not faded; arrows at one stop overlap, ring on each.
   6. **The Key matches the map.** Key symbols are drawn by the same code
      as the map's marks, at the zoom the Key is opened at, with a Live row
      (train arrow, bus arrow) when Live is on.
      *Done when:* no symbol in the Key is a second drawing of anything.
      (Done 2026-11-07; "The key".) Measured headlessly on an iPhone 14
      profile near Union Station at 8.5, 10, 10.6, 12 and 14 in both themes:
      the station row is "zoom in to see them" at 8.5, `dot-1` and `dot-3`
      at 0.492 (10) and 0.522 (10.6), `station-1` and `station-3` at 0.606
      (12) and 0.762 (14); the hub row (`hub-3`) at 10 and 10.6 only; the
      train arrow from 10 (0.713 to 1.069), the bus arrow at 14 (1.007).
      Each Key image against the same image drawn by the map with the
      layer's own icon-size, over the land: mean difference 0.4 to 7.4 of
      255 per pixel, 91 to 99.5% of pixels within 24, the rest at the
      edges (resampling). The CSS-drawn `.flex` and `.outside` spans and
      their colors are gone, and the Key no longer uses `.station-dot` or
      `.stop-dot` (search results still do). Tier swatches read width,
      color, dash and cap from the bus layers themselves.
   7. **Live says what it shows.** (Done 2026-11-07.) Trains from the letter
      zoom (9.75), which held up on screen; below the bus zoom the map says
      "Trains are on the map. Zoom in for buses." (a status line, not the
      pill); the pill shows age ("just now", "2 min ago"), never a clock;
      the dot's states (fresh, stale, off) are named in the Key's Live row.
      *Done when:* Live on at any zoom shows something live or says why
      not, and nothing on the pill can be read as the time of day.
   8. **Other times: the key's time choices (secondary, under PMTiles #297;
      decided 2026-12-13, #233).** The main map stays at weekday daytime;
      evening, Saturday and Sunday are an opt-in secondary view in the Key
      (#11, done 2026-12-14): the build measures every street at those
      times as it measures weekday midday (combined departures in the
      window, in the tiles), and a chooser under the Key's title picks
      among weekday daytime, weekday evenings, Saturday and Sunday. The
      reader picks the time; it never switches to the current time on its
      own. Measured on the 2026-12-14 build (same GTFS as the weekday map,
      weekday classes unchanged on every matched street): of 4,575 drawn
      streets, 3,979 run weekday evenings, 3,979 Saturdays and 3,629
      Sundays in the window; the frequent step (every 15 min or better)
      counts 1,240 streets at weekday midday, 282 in the evening, 811 on
      Saturday and 378 on Sunday. Captures in `qa/11-other-times/`:
      Sunday at the opening zoom draws a visibly thinner network (3.9% of
      pixels differ from weekday, light); a shared `?time=sunday` link
      opens on Sunday (3.2% at zoom 12); Live from Sunday changed 11.9% of
      pixels and Live off restored the Sunday drawing exactly (0.00%).
      *Done when:* validation task 5 is answerable at the picked time (its
      9pm half is the Weekday evenings view), and the Key never names a
      time other than the one the lines are drawn for (the chooser's
      "Showing …" line, Live's "Live, next 90 minutes" while Live is on).
   9. **Live tiers and hairlines.** From the summary and the feeds, the
      next-90-minute tier per route when Live is on, hairlines for lines not
      running with when they start, holding a tier a few minutes at the
      edges of the day (see "Live window").
       *Done when:* at 9pm on a weekday, Live draws the lines the schedule
       says that night and every idle line says when it starts. Done
       2026-12-14 (#12): the hour rule and the ten-minute hold implemented;
       captures in `qa/12-live-tiers/`.
   10. **Alerts, predictions, vehicle panels.** Marks for alerts whose
       effect is no service, detour, reduced service, significant delay or a
       moved stop, the rest in panels (see "Alert noise"); next departures
       from TripUpdate in stop and station panels, scheduled when Live is
       off or its feeds fail; a vehicle panel with where it's going, its
       next stop and how full it is.
       *Done when:* validation task 6 is answerable, and stopping the relay
       leaves a working map that says it's showing the schedule.
   11. **Close the version.** Shareable links; a real screen reader pass;
       the headless captures from steps 1 to 7 re-run; then milestone 5's
       task test on V3. Publishing (milestone 6) continues beside all of
       this: the failure email, the public repository, offline caching, a
       domain.
       *Done when:* the six tasks are measured by the automated task test
       (see "Validation") and what failed is listed under a V3 review.
   Started 2026-11-07: the relay (a Durable Object, see "Live data"), the
   Live button, and vehicles on the map: trains from zoom 9.75 (at first 11) in their line's
   color with the letter from 12.5, buses from 13 with the number from 16
   (14.5 since step 5), jumping to each reported position; a tap on a vehicle opens its route; Live is
   remembered between visits; stale or missing positions are said so. The
   build learns the realtime route names. Not done: the schedule summary and
   live tiers, the not-running hairlines, the key's time choices (secondary
   under PMTiles #297; the map stays weekday daytime, #233), alerts on
   the map (the relay carries them, the page doesn't draw them yet),
   predictions and vehicle panels.
4. **From here, search, near me, shareable links, Directions.**
5. **Task testing:** the six tasks, run by the automated task test (see
   "Validation"); fix what fails.
6. **Publish** to Cloudflare Pages from a public GitHub repo, with the hourly
   refresh Worker, deploy hook, failure notification, and offline caching set
   up. After this one-time setup, routine RTD changes need no human.
   Started 2026-11-06: the Pages project `rtd-system-map`
   (rtd-system-map.pages.dev) is connected to the GitHub repository and
   builds `main` with `npm run build` on Node 22, output `public`; a deploy
   hook named `daily-refresh` exists; the refresh Worker is written in
   `refresh/` (`check.mjs` with tests, `worker.mjs`, `wrangler.toml`, hourly
   at :23, no page of its own; retired 2026-11-24 for the hourly alert,
   Rule 2). Live since 2026-11-06: the first production
   build succeeded and the site answers at rtd-system-map.pages.dev; the
   Worker is deployed with its `DEPLOY_HOOK` secret and cron. Not yet done:
   the deployment-failure email (Cloudflare dashboard, Notifications),
   offline caching, a domain.
