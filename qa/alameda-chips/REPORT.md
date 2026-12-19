# Alameda line-letter chips: visual check

**Question.** A probe after #924 (`qa/924-end-signs/probe.mjs`, job 1988)
reported Alameda at z10 dark with 7 line-letter chips A B G N C E W all at
one screen point (minPair=0), i.e. possibly drawn on top of each other: are
they stacked and unreadable, or a readable row and the probe just reports one
anchor for all of them?

**Answer: not stacked anywhere.** The seven chips A B G N C E W are Union
Station's rail lines, drawn as a readable horizontal row. The probe's
`minPair=0` is an artifact: the rendered `px` property is a *string*
(`"16.1,15"`), so `q.x + px[0]` concatenates a character and every chip rounds
to the same point. Alameda itself has no chip group at all at these zooms: its
letters sit separately on their lines.

Checked on the live site `https://map.chrisfnicholson.com` (the canonical
redirect of `rtd-system-map.pages.dev`), deploy commit `5f0407edf`, Chromium
390x844, `?theme=light|dark`, deviceScaleFactor 4 so each crop is a true 4x
view of a 240x120 CSS-px window around the station. Stations and their
positions come from the checked site's own `stations.geojson`.

## Yes/no per station (z10, both themes)

| Station | Stacked? | Picture |
| --- | --- | --- |
| Alameda Station | **No** | ![Alameda z10 light](crops/Alameda-Station-z10-light.png) ![Alameda z10 dark](crops/Alameda-Station-z10-dark.png) |
| Union Station Transit Center | **No** | ![Union z10 light](crops/Union-Station-Transit-Center-z10-light.png) ![Union z10 dark](crops/Union-Station-Transit-Center-z10-dark.png) |
| I-25 / Broadway Station | **No** | ![I-25 z10 light](crops/I-25-Broadway-Station-z10-light.png) ![I-25 z10 dark](crops/I-25-Broadway-Station-z10-dark.png) |
| Belleview Station | **No** | ![Belleview z10 light](crops/Belleview-Station-z10-light.png) ![Belleview z10 dark](crops/Belleview-Station-z10-dark.png) |
| Dry Creek Station | **No** | ![Dry Creek z10 light](crops/Dry-Creek-Station-z10-light.png) ![Dry Creek z10 dark](crops/Dry-Creek-Station-z10-dark.png) |

Alameda at the other zooms, also not stacked (each letter on its own line;
no chip group at the station): `crops/Alameda-Station-z9_5-{light,dark}.png`,
`crops/Alameda-Station-z10_5-{light,dark}.png`,
`crops/Alameda-Station-z11-{light,dark}.png`.

What each picture shows:

- **Alameda**: individual line letters on their lines (E above the station at
  z10.5, C and E apart at z11, T on the R line); nothing is drawn on anything
  else. At z9.5 no station chip is drawn at Alameda at all.
- **Union Station**: the 7 rail chips A B G N C E W in one row under the name,
  evenly spaced 18.7 px apart (their `px` runs 16.1, 34.8, 53.5, 72.2, 90.9,
  109.6, 128.3), every letter legible in both themes.
- **I-25 / Broadway, Belleview, Dry Creek**: E and T (Dry Creek: E and R)
  chips on their own lines, separate.

## Why the probe reported 7 chips at one point

`chips.json` records, for each capture, what MapLibre returns for the chips
and the probe-style screen point (station point + `px` when `held`):

1. **`px` is a string, not a pair.** The seven Union Station chips have
   `held: true`, `point: [193.4, 420.7]` and `px: "16.1,15"` ... `"128.3,15"`.
   The probe does `q.x + px[0]`, i.e. `193.4 + "1"` -> `"193.41"`, which rounds
   to 193.4 for every chip; all seven collapse to `[193.4, 420.7]` and
   `minPair` is 0. The map itself draws them at their distinct offsets (the
   crop's discs sit at the 18.7 px step).
2. **The 7 routes are Union Station's, not Alameda's.** Each chip carries
   `stationId: 89` (Union Station Transit Center) and `nid: "0.0"`. `nid` is
   a per-sheet name index, not a station id: in the live build's own
   `sheet-*.geojson`, nid `1.0` is shared by Lincoln, Alameda and Union
   Station, for example, so the probe's nid grouping can attribute one
   station's chips to another.
3. At the probe's exact view today (`crops/probe-centre-z10-{light,dark}.png`)
   the station-name features are not in the `letter*` layers the probe scans,
   so its nid lookup returns `undefined` and the grouping degenerates: every
   station gets the same loose-letter list (minPair 32), and only Union
   Station has held chips at all.

## Where the chips are placed (reference, not a defect)

The build lays a station's chips out in a row: `step`, `spread` and `signRow`
in `scripts/lib/sheets.mjs:6027-6032`, the chips emitted with `px`/`em` at
`scripts/lib/sheets.mjs:6063`. The page draws them as the `letter-chip`
symbol layer with `icon-offset: ['get','px']` at
`public/js/sheets/style.js:1225-1230`.

## Evidence

- `crops/*.png`: 18 4x crops (Alameda z9.5/10/10.5/11 and the other four
  stations at z10, light and dark, plus the probe-centre view).
- `chips.json`: per capture the camera, transit feature count, and for each
  station the chip properties (route, held, px, em, nid, stationId) with the
  probe-style screen point, minPair by nid and by stationId.
- `capture.mjs`: the capture script (`node qa/alameda-chips/capture.mjs
  [--base URL]`; deletes a crop to redo it).
