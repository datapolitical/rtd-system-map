# #622: Live station names over vehicle bodies

Live drew each vehicle copy above its drawing's station names, so at z12 a route 15
capsule covered "Auraria West Campus". The fix puts each drawing's vehicle copies above
that drawing's lines and below every label. Vehicles keep their reported position and
heading; only paint order changed.

- `before-z12-dark.png` - the real-feed defect from #591 (`qa/591-live-pixels/z12/rider.png`):
  the route 16 capsule sits over "Auraria West Campus".
- `after-z12-{dark,light}.png`, `after-z13-{dark,light}.png` - the real relay at z12 and
  z13 over downtown, both themes, from `qa/screen/live.mjs` on code commit `b1606c7`.
  All four views were clean: 0 findings, 0 errors, 0 names covered past `lost`
  (`after-summary.json`). The pictures were read: names are whole over lines, and the
  route 15 capsule is at its reported place without covering a name.
- `after-go-{dark,light}.png` - Go's z14.5 view in the same run; also clean.
- `plants-summary.json` - the same check at z14 with real vehicles then one planted fault
  at a time. The clean view raised nothing; the vehicle moved 30 px and the missing
  vehicle were caught by `live-vehicle-off` (1.4 px from its mark clean, 28.8 px moved,
  183.6 px missing); the alert moved 30 px was caught by `live-alert-off`.

The current live feed was sparse while this landed, so a stashed-code run at the same
camera produced no overlap; the #591 picture is the usable real-feed before. The
deterministic A/B test in `test/screen-live.test.mjs` pins the paint order: a name over a
body is clean, and a body over a name is `live-dominates`.

Run: `qa/screen/live.mjs` against `http://127.0.0.1:8788`, Chromium 402x654 css px,
dpr 3, real relay feed, 2026-12-14. Full `npm test`: 1663 tests, 1660 pass, 0 fail,
3 skipped.
