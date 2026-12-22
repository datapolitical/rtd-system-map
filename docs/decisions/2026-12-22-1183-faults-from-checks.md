# 2026-12-22: scripted checks stay out of /faults, and a failed data file is data-failed

Issue #1183. On 2026-12-22 a phone alert said 8 fault reports, the latest
`tile-failed` for `data/departures/index.json` from a scripted browser (390x664,
safari family, light). A check must not page Chris.

## The switch

`qa/lib/faults.mjs` sets `window.__rtdFaultsOff` in an init script, before any
page code runs; `public/js/sheets/faults.js` reads it beside `?faults=off`. A
flag rather than the address, because a check's query string also selects what
it measures. The shared check fixtures and the scripts that open the live or
preview site call it; checks of fault reporting itself keep reporting on,
against the local stub. `test/checks-faults-off.test.mjs` lists the check entry
points and fails when one stops using it.

## The kind

`watchTiles` names a failed fetch by its address: a tile request stays
`tile-failed`; a data file (`/data/...`, the deploy manifest) is
`data-failed`, so the alert says what failed. The report's detail is the
file's last path parts, and the alert text includes it.

The relay side (`live/src/faults.mjs`) accepts `data-failed` and names the
file in the alert; it needs its own deploy, with Chris's OK.
