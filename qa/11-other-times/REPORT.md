# #11 Other times in the Key — evidence

Real rebuilt RTD data (same GTFS sha256 as the previous build), Chromium
390x844, light and dark. Captures read by the implementer; visibility
judged by pixels, with numeric diffs between captures.

- `before-weekday-z10-light/dark.png` — weekday daytime control at the
  opening zoom: the full network, part-time dashes far out.
- `after-sunday-key-light.png` — the Key at Sunday: "Showing Sunday,
  9am to 3pm" under the title, Sunday pressed in the chooser, frequency
  rows unchanged in meaning.
- `after-sunday-z10-light.png` / `-dark.png` — the Sunday drawing: most
  streets fall to faint hairlines, the network that runs Sunday stays.
  3.90% of pixels differ from the weekday light capture.
- `after-saturday-z12-light.png` vs `weekday-z12-light.png` — downtown at
  zoom 12: Saturday differs on 2.34% of pixels (most downtown service
  runs Saturdays too; weekday-only streets thin out).
- `after-evening-z12-dark.png` — weekday evenings in the dark theme.
- `link-sunday-z12-light.png` — opened cold from
  `#12/39.73920/-104.99030?time=sunday`: opens on Sunday (3.23% of pixels
  differ from the weekday capture at the same view).

Live interplay (scripted probe, same session): from the Sunday link,
Live on changed 11.93% of pixels, sleeps the chooser and reads "Live,
next 90 minutes"; Live off restored the Sunday drawing with 0.00%
difference and the chooser awake, Sunday still pressed, `?time=sunday`
still in the address.

Build counts (2026-12-14 build, docs/measurements.md step 8): 4,575
drawn streets; running in the window: evenings 3,979, Saturday 3,979,
Sunday 3,629; frequent (every 15 min or better): weekday 1,240,
evening 282, Saturday 811, Sunday 378. Weekday classes and waits are
identical to the previous build on every street matched by geometry
(23 streets cut differently where a stretch now splits by its other-time
headways; class counts move by at most 5 streets).
