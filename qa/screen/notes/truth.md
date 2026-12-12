# Truth check: the map's network against RTD's feed

Run: `node qa/screen/truth.mjs` on 2026-12-11 (America/Denver) against the feed RTD published that day
(version `Sep26-37419-23-24-20261203-104401`, valid 20260927 to 20270327) and the copied `public/data`.
Window: the 14 days from today. The map was built from the same feed (same version and sha256).
3 findings: 1 fault, 2 notes.

## What it adds to `auditSheet`

`auditSheet` (qa/evaluation/checks.mjs) compares each drawing with the pre-drawing data
(`stations.geojson`, `routes.geojson`): drawn stations exist and carry the same name and lines,
no duplicate marks, bus stops touch a street of their route. Its own header says it is not
independent of the feed. It would pass a station that the build dropped before drawing, a wrong end
station, or data older than the feed. This check reads the raw feed (`routes`, `trips`, `stop_times`,
`stops`, `calendar`, `calendar_dates`, `feed_info`) and adds: feed dates and freshness, lines running vs
lines drawn, each line's stations and order and ends against the most common trip pattern, what each
drawing drops, and bus routes in the feed vs drawn.

## Per rail line (no findings)

| line | result |
| --- | --- |
| A | 8 stations, ends Union Station and Denver Airport Station, matches |
| B | 4 stations, ends Westminster Station and Union Station, matches |
| C | 12 stations, ends Littleton / Mineral Station and Union Station, matches |
| E | 22 stations, ends Ridgegate Parkway Station and Union Station, matches |
| G | 8 stations, ends Wheat Ridge / Ward Road Station and Union Station, matches |
| N | 7 stations, ends Union Station and Eastlake /124th Ave, matches |
| R | 19 stations, ends Ridgegate Parkway Station and Peoria Station, matches |
| T | 13 stations, ends Lincoln Station and Alameda Station, matches |
| W | 15 stations, ends Jefferson CO Government-Golden Station and Union Station, matches |

Station order matched on every line the check could place (it is position along the map's own track,
so it is weakest where a line is drawn as several separate pieces: a swap planted in line E's
pattern was not seen, in A and W it was). Names: no differences beyond abbreviation.

## Findings

One truth-drawn finding per drawing: a fault when it is the finest drawing or a dropped station is an end of its line, otherwise a note (coarser drawings thin stations, and the check cannot know which thinning is wanted).

| kind | drawing | severity | count | detail |
| --- | --- | --- | --- | --- |
| truth-line | - | fault | 1 | Line D has 70 trip-days in the 14 days (5 trips a day, one direction: Englewood, Oxford-City of Sheridan, Littleton / Downtown, Littleton / Mineral). The map draws no line D. |
| truth-drawn | 0 | note | 11 stations across 6 lines, 0 ends | C: Auraria West Campus Station, Ball Arena / Elitch Gardens Station, Empower Field at Mile High, I-25 / Broadway Station; E: Auraria West Campus Station, Ball Arena / Elitch Gardens Station, University of Denver Station, Lone Tree City Center Station, Empower Field at Mile High, I-25 / Broadway Station; G: Clear Creek / Federal Station; R: Lone Tree City Center Station, Aurora Metro Center Station, Colfax Station; T: University of Denver Station, I-25 / Broadway Station; W: Auraria West Campus Station, Ball Arena / Elitch Gardens Station, Empower Field at Mile High, Knox Station, Sheridan Station |
| truth-drawn | 1 | note | 2 stations across 3 lines, 0 ends | C: Ball Arena / Elitch Gardens Station, Empower Field at Mile High; E: Ball Arena / Elitch Gardens Station, Empower Field at Mile High; W: Ball Arena / Elitch Gardens Station, Empower Field at Mile High |

No truth-feed, truth-station, truth-order or truth-bus findings.

## Looked at once each

- **truth-line D: a real difference.** The feed publishes D with trips every day; the map has no D.
  All four of its stations are on line C's map, so the practical effect is a missing line, not missing places.
  An earlier version of the check also reported every end station and every family of bus routes
  (228, AB, FF, NB, 225, AT); those were mistakes in the check (the map names ends the way riders say them,
  and draws route families under one code) and are fixed. A station-name note for
  "2nd Ave / Abilene" was also the check's ("&" against "/") and is fixed.
- **truth-drawn, drawings 0 and 1: real differences, reported as notes** (neither is the finest drawing and no end station is dropped). Both drawings show the whole track of several lines
  (the track runs to the end) but have no station feature for the stations listed. Drawing 0 is the zoomed-out
  whole-district sheet (decision log, 2026-11-18); dropping stations there may be by design, which this check
  cannot tell. Drawing 1 drops the two stadium stations only. Whether either is wanted is Chris's call;
  the data was not changed.
