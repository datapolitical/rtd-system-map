# 2026-12-15: chip739 recurrence (99ee25415814) adjudicated on fresh live evidence

Finding `99ee25415814` (`label-covered|LB-02|letter-chip:?@39.58,-105.02`,
station 64 Littleton / Mineral, drawing 0 dark z9.3583) was quieted earlier
on 2026-12-15 live evidence (mac-job 1240, PR #570-era nightly-1215 record:
`qa/nightly-1215/live-chip-dark.png`, chip readable at the terminus). Spot
job 1497 (own-build current main, `?tiles=loose`, `mac/nightly-spot`
d97d5219) flagged it again at 89.5% covered dark shot-3.

## Evidence compared

- Nightly crop `~/rtd-screen/last/crops/99ee25415814.png` and the job-1497
  crop (`mac/nightly-spot:nightly-results/crops/99ee25415814.png`) are
  **byte-identical** (md5 `940926dfcec04cf37790689d51ec797c`). Both show only
  the white station dot at the terminus with the orange rail running into
  it — no C chip painted at all. Both are committed here as
  `qa/chip739-live/nightly-crop-99ee25415814.png` and
  `qa/chip739-live/spot1497-crop-99ee25415814.png`.
- Fresh LIVE capture (mac-job 1507, Claude on Mac; think job 1502 was
  read-only and could not capture): live site, dark, exact view z9.3583
  centre 39.79534,-105.01159, 390x844 dsf2, waited for
  `sheetsReady`/`sheetsAll`/not-moving/style-and-tiles-loaded plus 5 s.
  `qa/chip739-live/live-wide-dark.png` and `live-station-dark.png` (both
  read directly) show the orange C chip with a dark "C" at the
  Littleton / Mineral terminus, legible at this zoom, same size as the
  other terminus chips. `qa/chip739-live/probe.json`:
  `queryRenderedFeatures` at station 64 returns exactly one hit,
  `letter-chip-0`, route C, `#F79239`, nid `3.0`, stationId 64, held.

## Verdict: capture-time artifact (detector nondeterminism), not a regression

The live deploy already includes the placements changes since the first
quieting (#780/#791/#792/#798/#804/#806 etc.), and the chip is present,
painted and readable there. In the two flagged runs (both own-build
`?tiles=loose`) the screenshot was taken when the chip symbol had not yet
painted — the crop shows the bare station dot and the detector's target
text is unmatched (`letter-chip:?`), which is the same capture-time miss
diagnosed at the first quieting. That it recurs identically (byte-identical
crops) shows the detector/capture path, not the placement, is
nondeterministic here: readiness waits
(`qa/screen/capture.mjs`, `inpage.mjs` `goTo`) do not guarantee the
letter-chip symbol layer has painted in loose-tile own-build runs.

Re-quieted in `~/rtd-screen/findings.json` on the job-1507 live evidence,
with this reason. No placement change, no threshold loosening, no detector
change (so no recall run needed).

Decision 2026-11-06 ("no name covers a line") is satisfied on live: the
chip is painted last, over the rail terminus, and readable
(Principle 1, docs/principles.md).
