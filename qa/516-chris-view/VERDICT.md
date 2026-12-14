# #516 follow-up at Chris's view — verdict: clean, no code change

Branch base: main `255ee46e` (PR #699, place-served terminal spurs) +
`0cbd135c`. PR #699 was not reopened. No drawing/build code changed;
nothing pushed, deployed, or posted anywhere.

## Chris's view, calibrated

Chris's screenshot (`qa/516-squiggle/chris-2026-12-14-1021.png`, iPhone,
dark, Network) shows 41st / Fox near the top third, 38th / Blake upper
right, Union Station in the middle, Auraria West Campus below-left and
10th / Osage lower-left. Station points projected in the live page at
centre `39.7528/-105.0003` (390x844):

| zoom | 41st/Fox y | 10th/Osage y | 38th/Blake x |
|---|---|---|---|
| 12 | 31.4% | 68.5% | 89.5% (on screen) |
| 12.5 | 23.7% | 76.2% | 105.6% (off screen) |
| 13 | 12.8% | 87.1% | 129% (off screen) |

z12 is the only candidate that keeps 38th / Blake on screen upper-right
with 41st / Fox in the top third, as in the screenshot (whose canvas
height is shortened by iOS Safari chrome, so height fractions are
approximate). **Chosen hash: `#12/39.7528/-105.0003`** in both themes.

## Captures (390x844, Chromium, Network, 0 page errors)

Live site `https://map.chrisfnicholson.com` (its `data/meta.json` built
`2026-12-14T18:42:29Z`), script `capture.mjs`, record `manifest.json`:

- `live-z12-dark.png` — `#12/39.7528/-105.0003` dark (= `live-calib-z12-dark.png`)
- `live-z12-light.png` — `#12/39.7528/-105.0003` light
- `live-calib-z12.5-dark.png` — `#12.5/39.7528/-105.0003` dark (calibration)
- `live-calib-z13-dark.png` — `#13/39.7528/-105.0003` dark (calibration)
- `live-z14-dark.png`, `live-z14-light.png` — `#14/39.7528/-105.0003`

Local verification (branch code, on-disk 2026-12-12 data,
`npm run build:sheets`, served by `npm run dev` on the assigned
`PORT=8788`): `local-z12-dark.png`, `local-z12-light.png`,
`local-z14-dark.png`, `local-z14-light.png` at the same hashes. Local
matches live at every hash. The dev server (PID 43602) was stopped
after capture; port 8788 is free. `dev:live` was not needed (Network
captures only). Poster-build side effects on tracked files
(`public/index.html`, `public/og.png`, `public/icons/*`) were reverted;
`public/data/` is git-ignored build output.

## Designer-by-hand judgment (DESIGN.md, Principle 6 row)

1. **Light-blue knot SE of Union Station — gone.** The Dec-12 screenshot
   shows a jumble of short light-blue ramps and a west-pointing triangle
   spur below the Union Station chips. At z12 in both themes, live and
   local, that area is the clean diagonal downtown grid: even streets,
   no knot, no spur. Pass.
2. **Pink hook over Union Station near the 15, 19 label (z14) — truthful
   ramp, flush ends.** The hook is the concourse ramp curve: the
   FF-family segment from the junction at `[-105.00102, 39.75568]`
   curving west to `[-105.00259, 39.75534]`, which is exactly the Union
   Station bus hall's NW corner, plus route 15's segment from that
   junction to Gate B14 inside the hall. The spur is ~200 m against a
   ~140 m chord (ratio ~1.44, the ordinary L-turn zone the existing
   rules keep: lap straightening needs 3x, the curl-spur cut 1.6x), and
   both ends terminate at the hall — it is not a ramp drawn past its
   place. At Chris's z12 the same street is drawn as a straight diagonal
   into the hall edge; no hook is visible. Cutting it would end the
   FF-family line short of the hall, and straightening it would move
   the line ~80 m off the ramp street: tidiness does not outrank
   accuracy (Principle 1 over 6). Pass, scored 2.
3. **Closed 6, 43 loop at Auraria (z14) — real boarded loop.** Routes 6
   and 43 loop one-way around the Auraria campus block with stops on
   the legs: Larimer St & 12th St on the south leg and 11th St &
   Auraria Pkwy on the west leg. The existing lap rule deliberately
   keeps boarded laps (`scripts/lib/streets.mjs`, #518). The loop
   follows the block's streets and reads as a campus circuit; it is not
   drawn at z12. Pass.

Gates at Chris's view: Accurate — pass (no fact moved, merged or
hidden; no code change). Legible — pass in both themes (station and
place names read clearly at z12 and z14). Smooth — unmeasured in this
job (no interaction or drawing code changed; nothing here runs on pan,
zoom or refresh).

## Tests

`npm test` once, at the end: **1844 tests, 1841 pass, 0 fail,
3 skipped** (40 s). No test was added because no code changed; the
#516 rule and its test are PR #699's (`test/streets-rules.test.mjs`),
already on this base.

Verdict: **clean at Chris's view** — the Dec-12 knot does not appear on
the live Dec-14 build or on a local rebuild of this branch, in either
theme, at `#12/39.7528/-105.0003`.
