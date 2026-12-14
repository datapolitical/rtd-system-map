# Issue #323: a picked line's stops and next arrivals

Verified 2026-12-14 on branch `jobs/879`, checkout `e5ffb6b`, with the
`public/{data,poster,tiles,vendor}` copied from mini's current live build.
No production code was changed. The remaining acceptance from the issue's
2026-12-06 comment was desktop coverage and explicit evidence that the line
stays highlighted with its stops readable.

## Run

`node qa/323-route-stops/capture.mjs` against `PORT=8788`, Chromium software
rendering, real built RTD data. The script derives its bus route (the build's
bus route with the most selectable stops) and rail route (likewise) from
`public/data/route-stops.geojson`; nothing about RTD's network is written in
the script. Sixteen captures: bus and rail, light and dark, 390x844 phone and
1440x900 desktop, before and after tapping a stop. Two more rows tap a drawn
bus line first, at desktop size in both themes, then choose its route and a
stop.

## Result

| line | view | theme | stops drawn | stop-ring contrast | picked-line contrast | stop card |
|---|---|---|---|---|---|---|
| bus 3 | phone 390x844 | light | 8 | 13.08:1 | 14.01:1 | Alameda Ave & S Downing St, next 3 |
| bus 3 | desktop 1440x900 | light | 36 | 13.08:1 | 14.01:1 | Alameda Ave & S Downing St, next 3 |
| bus 3 | phone 390x844 | dark | 8 | 13.86:1 | 16.32:1 | Alameda Ave & S Downing St, next 3 |
| bus 3 | desktop 1440x900 | dark | 36 | 13.86:1 | 16.32:1 | Alameda Ave & S Downing St, next 3 |
| rail E | phone 390x844 | light | 3 | 15.53:1 | 9.52:1 | 10th / Osage Station, next E |
| rail E | desktop 1440x900 | light | 3 | 15.53:1 | 9.52:1 | 10th / Osage Station, next E |
| rail E | phone 390x844 | dark | 3 | 18.48:1 | 5.44:1 | 10th / Osage Station, next E |
| rail E | desktop 1440x900 | dark | 3 | 18.48:1 | 5.44:1 | 10th / Osage Station, next E |
| tap line, bus 3 | desktop 1440x900 | light | 32 | 13.08:1 | - | Alameda Ave & S Downing St, next 3 |
| tap line, bus 3 | desktop 1440x900 | dark | 32 | 13.86:1 | - | Alameda Ave & S Downing St, next 3 |

Contrasts are measured from the PNG pixels at the selected stop and on the
picked line, not from rendered-feature queries. Each card names the picked
route, its destination and its scheduled departures; the pick stays
`{mode, route}` through the stop tap. The line is drawn whole and the rings
sit on it in both themes at both sizes. On the tap-line rows the first tap
picks route 3 from the Alameda street line, draws its stops, and a stop tap
opens the same next-arrivals card.

## Pictures

- `bus-{phone,desktop}-{light,dark}-line.png` / `-stop.png`
- `rail-{phone,desktop}-{light,dark}-line.png` / `-stop.png`
- `line-tap-desktop-{light,dark}-stop.png`

Read at phone and desktop size: `bus-phone-light-line.png`,
`bus-phone-light-stop.png`, `bus-desktop-dark-stop.png`,
`rail-phone-dark-stop.png`, `rail-desktop-light-stop.png`,
`line-tap-desktop-light-stop.png`.

## Checks

- `PORT=8788 npx playwright test -c qa/playwright.config.mjs checks/route-stops.spec.mjs`
  — 8 passed (bus and rail route-to-stop-to-arrivals, a drawn bus line tap, and
  the departures-chip keyboard focus, in phone light and dark).
- `npm test` — 1731 passed, 0 failed. The first run failed two PMTiles tests
  only because the ignored `public/vendor/pmtiles.mjs` was absent in this
  checkout; `node scripts/vendor.mjs` rebuilt the ignored vendor folder and the
  same full run then passed.

## Limitations

This is browser emulation, not a physical phone. The prior Mac jobs (49 and
53) already recorded tapping a line, a stop, and its next arrivals on bus 73
and rail A/E at 390x844 in Chromium and WebKit; this run supplies the missing
desktop viewport and pixel-level highlight/readability evidence. Scheduled
times are used because this run has Live off; the live path is #13's card,
unchanged here.
