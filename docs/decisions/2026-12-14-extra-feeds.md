# Extra feeds drawn beside RTD's: the HOP first (#353, #347)

Decided by Chris, 2026-12-14: "Just show the hop for now. But build the
parser so that we can include the others."

## What was decided

- The map now draws one non-RTD service: the City of Boulder's HOP
  (HOPCW + HOPCCW as one HOP line), from Via Mobility Services' Passio
  GTFS. It is marked honestly as the City's service, operated by Via,
  in its card, the Key and the footer credit — never as RTD's.
- A general extra-feed parser (`scripts/lib/extra-feeds.mjs`) feeds any
  added GTFS through the same pipeline as RTD's: per-feed representative
  days, frequency tiers, part-time handling, street drawing, stops,
  directory/cards/search, and departure tables (with the feed's stop and
  service ids prefixed by its key). The CU Boulder feed can be added as
  one more config entry later, with no new code paths; it is not added now.

## How the HOP is selected

One documented include setting per feed, in the single config in
`scripts/lib/extra-feeds.mjs`: routes whose short name starts with the
feed's prefix (`HOP`), grouped into a line by stripping the direction
suffix. A frequency-tier rule was considered and not used: the two HOP
directions are one loop measured together, other Via routes can also be
frequent, and a tier gate could silently drop or add a named service as
headways drift — the opposite of Principle 1. The prefix selects by the
name riders know; everything else about the line (trips, stops, shapes,
frequency, tiers) still comes from the feed itself each build.

## Licence

The feed states no licence (`feed_info.txt` has no `feed_license`, and
neither the City nor Via publishes terms). This is recorded in
`docs/hop-source.md` as an open item, with who to ask. Chris decided to
show the HOP now; the licence question does not block the drawing but
stays open until the City/Via answer.

## Drawing

Both directions go through the existing stretch and street machinery, so
the lane-offset shapes merge onto the street centreline as one loop —
no doubled lines (the #347 mockup's artifact), with the Boulder
Junction streets drawn as the feed's shape runs them.
