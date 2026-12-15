# PR762 owed hall-anchor captures — z15/z16 downtown (job 1295)

Base: `49d8ca6f` (PR762 merge on main). Live check first: live `meta.json`
built 2026-12-15T13:34Z, before the 14:05Z merge, so hall anchors are
**not live** — own-build from main used instead (`npm ci`, `npm run
build:data`, `npm run dev` on 8790, `capture.mjs after`, 390x844 Chromium
software-GL, Live off). Run: GitHub Actions 49558667278 via mac-job 1295.
All 12 PNGs in `shots-after/` were read directly by the reviewer; none blank,
no page errors in either theme.

## Verdict per Principle 4 — "Every label clearly belongs to one thing"

- **Union Station z15 (light+dark):** two "Union Stn" labels, one over the
  NW end of the bus-concourse hall, one immediately east of the A B G N chip
  stack at the SE (rail) end of the same hall. Each sits next to its own
  end's ink; neither crosses a line. A rider can tie each to its end.
- **Union Station z16 (light+dark):** single "Union Station" east of the
  A B G N stack, clear of the rail lines and of "120X, FF, RX" labels.
  Belongs unambiguously to the station at that zoom.
- **Civic Center z15/z16 (light+dark):** "Wade Blank Civic Center" sits
  directly east of the hall footprint at both zooms, tied to the hall it
  names. At z15 the label's halo just touches the N-S line west of it; no
  ink runs through the words. At z16 it is fully clear, and "EV" on the
  hall-mouth line west of the hall does not collide with it.

## Verdict per Principle 5 — "The map is calm, not crowded"

No hall name overlaps a line, route list or street label in any of the
8 downtown shots, light or dark. Dark placements are identical to light
and equally readable. Nothing new crowds the hall mouths: Civic "EV"
retains its place, Union chip stacks untouched, "BUS CONCOURSE" ground
lettering still visible inside the hall at z16.

## Fallback halls unchanged

- **Downtown Boulder z15/z16 light:** name present at both zooms
  (east of hall at z15, west at z16) — pre-existing fallback placement,
  no regression from PR762.
- **Aurora Metro Center z15/z16 light:** station label east of the R
  line at both zooms, unchanged.

No defect found in PR762's hall anchors at z15/z16. No fix PR needed.
Remaining gap (not a PR762 defect): z15 Union shows the name at both
hall ends — judged acceptable under Principle 4 since each label is
anchored to its own end's routes, but noted here for the record.
