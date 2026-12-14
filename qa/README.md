# QA checks

The browser checks are Playwright suites (`npm run check`); this folder also
holds the no-browser, data-level checks. Each script's header says what it
reads, what it reports, and how it exits.

## Frequency: do the drawn weights match GTFS headways? (#590)

```sh
npm run check:frequency                 # the check
npm run check:frequency -- --plant      # recall proof (below)
node qa/frequency.mjs --data DIR --gtfs ZIP
```

`qa/frequency.mjs` re-measures the GTFS feed with the build's own passes
(`routeFrequency`/`tierOf`, `busStretches`, `buildStreets`, `classOf` — the
rules are imported, never copied) at the build's representative dates
(`meta.json`), and compares the result with what the built data carries, in
four levels: whole-route `route_tier`/`route_wk` (exact), each bus stretch's
`tier`, each street's class/`n`/`tier`, and each sheet bus line's class/tier
(including `bus-pair` side lines). It exits 1 on any mismatch, and 2 when the
feed on disk is not the feed the build used (rebuild first).

Tolerances, stated in the script header: a class one step out is not a fault
(measured departures merged at a street's middle, and `bph` written rounded,
both move a borderline street one class); two or more classes out is. The
drawing's own licences are not judged: streets and sheet pieces too short
for re-measured run boundaries to land on them (counted as skipped), pieces
shorter than the drawing's blip taking a neighbour's class, and sheet pieces
whose class/tier any overlapping street at the same place explains (folded,
cut or gathered pieces).

Recall (`--plant`, needs the live build in `public/data`): the clean build
must pass, then three faults are planted in copies of it — a frequent route's
stretch drawn hourly, an hourly street drawn frequent on a sheet, a
part-time street drawn all-day on a sheet (targets picked on the finest
sheet by length and class, never by route number) — and each must be caught.
Unit tests on a synthetic feed are in `test/frequency-check.test.mjs`.

Other no-browser checks here: `qa/accuracy.mjs` (`check:accuracy`, geometry
against RTD's lines and GTFS shapes), `qa/departures.mjs data` (departure
tables recounted from raw `stop_times`), `qa/screen/data-checks.mjs`
(`check:screen:data`, the five data families), and `qa/recall/` (detector
recall against known and planted faults, see its README).
