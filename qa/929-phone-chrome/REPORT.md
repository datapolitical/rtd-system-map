# #929: phone chrome leaves a narrow map window

From the 2026-12-18 live design scorecard (`qa/scorecard-1218/scorecard.md`),
problem 10 of 10: on a phone the search bar and mode pill at the top, and the
zoom/Key/theme controls plus a two-line credit at the bottom, took over 200 of
844 px. The issue breaks Principle 2 (Phones first); it has no other
done-when.

## What changed

`public/index.html` CSS only:

- `#live-status:empty { display: none; }` - the empty Live status was
  invisible but kept its margin and padding, 24 px tall, under the mode pill.
- `#locate-wrap` and `#key-toggle` moved from a second row above the
  controls into the zoom steps' row (left: steps + locate; right: Key +
  theme). `#key-panel` opens 8 px above that row.
- `#locate-status` sits above the row; in Go, locate returns to the left
  edge above the Go list.

No control was removed, shrunk below its 44 px target, or hidden. Text and
controls keep their places otherwise.

## Measured at 390 x 844 (Chromium, iPhone 14 profile)

| | before | after |
|---|---:|---:|
| Top chrome | 140 px | 116 px |
| Bottom chrome | 128 px | 72 px |
| **Chrome total** | **268 px** | **188 px** |
| Map window | 576 px | 656 px |

The map window grows by 80 px (13.9%). The top is the search bar (12 + 44)
plus the mode pill (10 gap + 50); the bottom is the controls' row
(28 + 44). The two-line credit still reads below the row but no longer sets
the window's edge.

## Captures

Chromium (browserName chromium), iPhone 14 profile, viewport 390 x 844,
device scale 2, light and dark, real RTD data from this checkout served
locally. Before and after use the same cameras and waits; the before page is
`HEAD`'s `index.html` with only its stale build stamp stripped (the page does
the same when the stamp does not match the tiles on disk), so the only
difference is this change.

- `opening-{before,after}-{light,dark}.png`
- `downtown-{before,after}-{light,dark}.png`
- `key-panel-after-light.png` - the panel opens clear of the row.

All nine were read. The bottom row reads left to right as zoom steps,
locate, Key, theme in both themes.

## Tests

`test/phone-chrome.test.mjs` (new) checks the 200 px budget from the shipped
CSS, that the empty Live status holds no room, and that locate and Key share
the steps' row. On `HEAD`'s CSS all three fail; with the change all three
pass. `test/locate.test.mjs`'s rendered-geometry expectations were updated
for the row (the Key legend anchor still clears the locate button, its
off-button protrusion and the status pill).

## Limits

Emulated phone, no physical iPhone. Motion and smoothness were not measured.
The credit stays two lines; shortening it would change attribution, which is
a separate decision.
