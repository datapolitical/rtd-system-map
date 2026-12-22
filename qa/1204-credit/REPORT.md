# 1204: the credit line is clipped at 320 px and in landscape

The credit line at the bottom of the phone screen (`#credit`, with its
Details button) was taller than its own box at every phone size: the #1164
live check measured scrollHeight 34 against clientHeight 30 at 320x568 and
21 against 17 at 844x390.

## What was measured

`node qa/1204-credit/check.mjs http://127.0.0.1:8790/ qa/1204-credit/<side>`

- Four sizes (320x568, 360x740, 390x844, 844x390) x two themes (light, dark)
  x two languages (English, Spanish through the browser's locale) = 16 cases,
  each a fresh Chromium page at device pixel ratio 2, served by `npm run dev`
  (8790) with the real RTD data on disk.
- For each case it reads `#credit`'s client and scroll width and height, the
  boxes of the credit, the Details button and the bottom row's controls
  (`#steps`, `#locate-wrap`, `#key-toggle`, `#theme-toggle`), and whether the
  credit's box overlaps any of them. It saves a zoomed crop of the credit
  (`<size>-<theme>-<lang>.png`) and every case in `summary.json`.

## Before

All 16 cases failed, by the same 4 px:

| size | client | scroll |
| --- | --- | --- |
| 320x568 | 312x30 | 312x34 |
| 360x740 | 352x30 | 352x34 |
| 390x844 | 382x30 | 382x34 |
| 844x390 | 496x17 (505 in Spanish) | 496x21 (505) |

The words themselves were not cut: at 320x568 the two text lines run y 532 to
545 and 545 to 558, inside the 568 px screen. The 4 px is the Details button's
border box: it keeps 6 px of vertical padding for a thumb, so it is 25 px tall
on a 13 px line, reaching 6 px below the line box; the credit's ground band
had only 2 px of bottom padding under it. The band, not the text, stopped
short of the credit's own content, which is what scrollHeight reports (and why
it read the same at every phone width, and 21 vs 17 in landscape).

## The fix

`public/index.html`, the `#credit` rule:

```css
padding: 2px 6px 6px;  /* was 2px 6px */
margin: 0 0 -4px -6px; /* was margin-left: -6px */
```

The extra 4 px of bottom padding extends the ground band to the Details
button's box, and the -4 px bottom margin puts the band's outer edge back where
it was, so nothing moves: the text lines stay at the same y (532 to 545, 545 to
558 at 320x568), the credit's top edge stays at 530 (2 px under the bottom row),
and the button keeps its 25 px target. Only the band's bottom edge is 4 px
lower.

## After

16/16 cases pass: at 320x568, 360x740 and 390x844 client is 34 and scroll 34;
at 844x390 both are 21. No case overlaps the bottom row's controls, and
`qa/theme.mjs` passes its 11 checks in both themes (it asserts the credit stays
clear of the theme button at 393x760, 852x393 and 1440x900).

## Tests

`test/phone-chrome.test.mjs` gains "the credit ground band covers its Details
button": the band's reach under the line box (padding-bottom plus the pulled
back bottom margin) must be at least the button's vertical padding. On the old
page it fails with "the band reaches 2 px under the line box, the button's box
6 px"; on this page it passes. The existing row-width test at 320 px still
passes (the row is unchanged).

`npm test`: 2371 pass, 0 fail, 5 skipped. (The first run had one failure, the
#587 first-frame bundle check, which compares against `public/vendor`; this
job's install skips the postinstall that refreshes it. `node scripts/vendor.mjs`
refreshed the untracked copy and the check passes, as it did for #1164. It is
not related to this change.)

## Pictures read

The 320x568 before/after crops (English, light), 390x844 Spanish light and
844x390 Spanish dark after crops, and the dark 320/844 crops: text complete in
all, the band now under the whole Details button.

## Limits

- Chromium only, headless, device pixel ratio 2; not a physical phone and not
  WebKit.
- Safe-area insets (notch, home indicator) are 0 in these captures; the rules
  keep their `env(safe-area-inset-*)` terms but the inset arithmetic was not
  measured on a device.
- The four sizes named by the issue; intermediate widths were not captured.
