# A family chip's name grades as the same service as its variant subname (#333)

- 2026-12-15 (#333): In a `route-list` answer, a name and a variant subname
  under it are the same service when the shorter name is a *coherent* prefix
  of the longer: every GTFS route whose short name starts with it has one
  `route_long_name`. The map draws a family as one line under the part its
  members' names share -- FF for FF1 to FF5 (DESIGN.md, "Routes are matched
  between ArcGIS and GTFS") -- so the rider can only answer FF, while the
  answer key reads GTFS route names (FF1). Neither side is renamed in the
  task: `tasks.mjs` attaches `coherentRoutePrefixes(feed.routes)` to R1 and
  R2's expected answer, and `gradeAnswer` treats a family name and each of
  its variants as matching. A prefix shared by different services is never
  coherent, so 0 still does not stand for 0B, nor 15 for 15L. The other
  option, exploding FF1 into FF1..FF5, was rejected: the map draws one line,
  and only FF1 met the Sunday/noon threshold, so exploding would claim
  variants that do not run at that frequency and would still mark the
  rider's FF wrong for a naming difference.

  Principles 1-2 (docs/principles.md): "Nothing a rider acts on is wrong:
  which line, which station, how often, where it goes" and "It is a pleasure
  to use, and everything can be read." The rider's chip is the line they act
  on and can read; FF1 is a timetable subname they cannot see on the map.

  Evidence: the Run 6 feed (`/tmp/r2/google_transit.zip`, sha256
  `f10f761ad8f7a073a6820f6e61b344221c62c181257f9f084c62d2489bcdfab3`, the
  `feedSha256` in `qa/journeys/run-6-r1/results.json` and `run-6-r2/`)
  re-grades the saved answers without a browser. Unit tests in
  `test/journeys.test.mjs` pin FF1/FF2/FF5 as the FF family and 0/0B/0L and
  15/15L as distinct services.

  Known limit: two routes that share a long name but are drawn as separate
  lines (83D and 83L) still read as one family prefix ("83") from GTFS
  alone; the map's `drawn` exception lives in build output the key may not
  read. No map chip is "83", so a rider cannot answer it, but a future
  driver change could expose it. If that matters, the fix is a feed-only
  signal for separate lines, not reading `directory.json`.
