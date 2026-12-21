# 2026-12-21: the 12 not-baselined groups of nightly 2478 adjudicated

Nightly screen check 2026-12-21 (mac-job 2478, result branch
`mac/screen-nightly-20261221b` at 97c6bf274, run on b61d1d1ab) reported 35
groups, 23 baselined and 12 not. This record says what each of the 12 is.

## What "baselined" means in the pack

`nightly.json` marks a group `baselined` when one of its instances is in
`qa/screen/baseline-data.json` (the no-browser faults on main's data). It
does not read the findings store, which lives outside the repository
(`~/rtd-screen/findings.json`); the store is applied afterwards by
`qa/screen/nightly-after.sh` through `findings-list.mjs`. So a group that
was quieted months ago still appears as `"baselined": false` in the raw pack:
that is the pack's own vocabulary, not a re-opened fault.

Run on this pack with the store:

    node qa/screen/findings-list.mjs --input nightly.json --store findings.json --dry-run
    -> 1 new, 6 gone, 5 standing

and the one new group is route 131. In particular f0a096915878 did not come
back: its id (`hashOf('kind|rule|target')`) has not changed and the store
entry is still `quiet`. Nothing needs fixing in the store or the nightly for
it; the only place it reappears is the raw pack list.

## The groups

| id | kind / target | outcome |
|---|---|---|
| 200c78e6c2ed | name-missing, Wheat Ridge / Ward Road (d0) | already quiet |
| 59325ab275c9 | name-missing, Littleton / Mineral (d0) | already quiet |
| 43020daf8dc4 | name-missing, Empower Field (#86, d2) | tracked by #1082 |
| 5ab2a1f26277 | name-missing, Ball Arena (#87, d2) | tracked by #1082 |
| f9ddbaafb404 | shape-direction 39.78819,-104.94291 (d1) | already quiet (#1003) |
| f0a096915878 | shape-direction 39.85569,-104.98689 (d3.5) | already quiet (see above) |
| 9e4139634c94 | shape-direction 39.87303,-104.97971 (d0) | already quiet |
| 9da7c764ec3f | shape-direction 39.93029,-105.13481 (d1) | already quiet (#1003) |
| ab0832a98ffe | shape-direction 39.93665,-105.12690 (d1.5) | tracked by #1003 |
| 6e29025e2c18 | shape-direction 39.98614,-105.23728 (d0) | already quiet |
| dab3b78dbddd | shape-direction 40.01555,-105.31971 (d0) | already quiet |
| b461cac2d6d0 | truth-bus, route 131 | quieted 2026-12-21, #437 |

## Route 131: the January service change, not a dropped route

RTD's GTFS of 2026-12-11 (the current feed) has route 131 (East Iliff /
Seven Hills) only under the service ids `SA_3883`, `SU_3883` and `WK_3883`.
Their `calendar.txt` rows start on 2027-01-03; there are no 131 trips before
that date. The build draws service inside a 7-day window (`WINDOW_DAYS = 7`,
`scripts/lib/stations.mjs`), while the truth check counts 14 days
(`feed.dates.length` in `qa/screen/truth.mjs`). On 2026-12-21 the check's
window reaches 2027-01-04, so it sees trips the drawing is not yet meant to
carry. This is a window mismatch, not a drop in the drawing pipeline: on
2026-12-27 the build's own window reaches 2027-01-03 and the route is drawn.
#437 is the issue for the January service change and its rebuild. The group
is quieted with this reason. The detector and its threshold are unchanged.

## ab0832a98ffe: still #1003's

A drawn-vs-truth pair picture was made from public/data and the feed
(`sheet-1.5`, 480 px panels, box centred on 39.93665,-105.12690). The drawn
bus diagonal follows the same diagonal as RTD's own route lines on the
truth side; the truth side also shows the route's loop around a block that
the drawing leaves out. That is the false off-street loop #1003 is
investigating (its comment says a snap increase fixes it but breaks seven
unrelated street-graph tests). Not quieted; #1003 owns the fix.

## The drawing-0 names (Ward, Mineral)

At sheet 0 the lettering plan names seven stations, including 222 (Ward) and
64 (Mineral), with a placement about 9 km from the mark (the whole-district
drawing spreads names out; the line letters are held to the name). The
shipped `sheet-0.geojson` also carries their `station`/`shape: name`
features, so plan and data agree that they should be named; the page's
`name` layer has no sheet-0 filter.

The nightly crop for Mineral shows the name cut off at the crop's left edge,
which matches the 2026-12-15 live capture that found it named in both themes:
a crop artifact, and the quiet reason stands. Ward's crop shows no name in
frame; its quiet reason says the detector now trusts the plan where it
covers the drawing, but the plan does name it, so that reason does not
explain why it fired. It stays quiet, and Ward's is the one to re-check on
the Mac with a fresh capture.

A related latent bug, not fixed here: real label records from
`qa/screen/inpage.mjs` carry the station id in `props.id`, not at the top
level, but `name-missing` reads `l.id`. So id matching never fires in a real
run and a name is only credited when it is within `nearPx` of the mark. That
is why a name deliberately placed far from its mark at sheet 0 can read as
missing. Fixing it is a detector change and needs a Mac run, so it is
recorded here rather than made blind.
