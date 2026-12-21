# 1062 - the lower-right placement assertion at 393x760

## What failed

`qa/theme.mjs` passed its theme and meta checks, then failed the lower-right
placement assertion at 393x760 in both themes:

```
assert.ok(b.right <= r.left || b.left >= r.right || b.bottom <= r.top || b.top >= r.bottom)
```

The check reads the boxes of `#theme-toggle` (the 44x44 theme button),
`#steps` (zoom) and `#credit` (the attribution line). The button and the credit
overlapped.

## Measured

393x760, Chromium, light and dark (`manifest.json` in `before/` and `after/`):

| side | element | left, top | size | bottom |
| --- | --- | --- | --- | --- |
| before | theme button | 337, 688 | 44x44 | 732 |
| before | credit | 8, 722 | 385x30 | 752 |
| after | theme button | 337, 676 | 44x44 | 720 |
| after | credit | 8, 722 | 385x30 | 752 |

`#steps` is the same row as the theme button (12, 688 or 676, 132x44).

The credit is a full-width block at the bottom. Since the City of Boulder HOP
credit was added (787242a2), it wraps to two lines at phone widths (30 px tall
from its 8 px bottom), so its top reached 722 while the bottom row ran to 732.
Because the credit comes after the controls in the page, its opaque ground
band and its text were painted over the bottom 10 px of the theme button and
the Key pill: the captures show the moon/sun button cut flat at the bottom.
The box overlap is real, not just a conservative assertion.

## Change

`public/index.html`: at widths up to 520 px (where the credit wraps), the
bottom stack moves up 12 px: the steps, theme button, locate and Key share
`bottom: max(40px, env(safe-area-inset-bottom) + 32px)`, and the Key panel,
locate status/tip, Go strip, Go-mode locate stack and card keep their gaps
above that row. At wider widths nothing moves. The credit keeps its 10 px
font and normal line height.

## Evidence

- `before/` and `after/`, light and dark, at 393x760: a plain capture and a
  2x capture of the bottom 120 px with the assertion's three boxes drawn
  (steps blue, theme button red, credit green).
- Transit is drawn in every capture (the capture script asserts it): 2257
  features in light, 2079 in dark.
- `before/`: `clearOfCredit: false` in both themes. `after/`: every part of
  the assertion true (`buttonSize`, `buttonOnScreen`, `buttonLowerRight`,
  `clearOfSteps`, `clearOfCredit`).
- Additional phone sizes measured with the change (320x568, 360x640,
  375x667, 390x844, 402x874, 430x932, 520x800, 521x800, 852x393, 1440x900):
  no overlap between the credit and the steps, theme button, locate or Key.
  At 320 the credit is still two lines and clears the row.

## Verification

- `node qa/theme.mjs http://127.0.0.1:8788 qa/.scratch/theme-after`: light 11
  theme checks passed, dark 11 theme checks passed (this includes the
  lower-right placement at 393x760, 852x393 and 1440x900).
- `node --test test/phone-chrome.test.mjs test/locate.test.mjs
  test/keepout.test.mjs test/screen-look.test.mjs`: 101 tests, all pass.

## Limits

The captures are Chromium at 393x760 without a notch. Safe-area arithmetic
was checked by hand, not on a device: with a 34 px inset the row bottom is
66 px and the credit top 64 px above the bottom, a 2 px gap. Widths below
320 px were not measured.
