# The 276 colour-ground baseline faults, triaged

The `colour-ground` part of `qa/screen/baseline-data.json` (made 2026-12-12) was
276 keys. Every one was the same finding: a rail line's letter badge (the disc)
in the light theme, under 3:1 against a ground colour (WCAG 1.4.11; a computed
2.999:1 does not pass). They were badges A, C, G and R at every drawing and
against every ground the style paints: 40 distinct badge/ground pairs, each
repeated at the drawings where the badge and ground are drawn (8 at most, 1 for
a ground that only the finest drawing has). The 276 keys are listed one by one
in `colour-ground-keys-2026-12-12.txt`.

## The judgement

- `qa/screen/notes/steady.md` ("Triage") judged a seeded 12 of the findings one
  by one: 12 of 12 were real. The sentence is a computed ratio, and the 40
  distinct pairs below are the whole population, so the sample is the same
  finding repeated, not 276 different questions.
- The decision they bore on: 2026-11-01 gives a pale rail line a darker
  same-hue casing, and 2026-11-12 cases the pale ones in the light theme. The
  badge had only a ground-coloured halo, so a pale disc sat on a pale ground
  with nothing between them (the style drew no casing on it).

## The disposition: confirmed faults, repaired

All 276 are **confirmed as faults** and the repair is the badge casing, not a
reclassification:

- 2026-12-14 (branch `jobs/682`, PR #576): `public/js/sheets/style.js`
  (`badgeCasing`) derives the disc's rim from the line's own casing
  (`railInk`), so the badge is outlined like its line. The casing colours reach
  3.82:1 against every light ground, so the rim passes wherever the disc does
  not. `qa/screen/notes/colour-ground-badges/README.md` holds the before/after
  captures and summaries.
- The detector measures the badge on its disc **and its rim**
  (`qa/screen/lib/steady-style.mjs`, `qa/screen/detect/colour-ground.mjs`): the
  rim is part of the mark, as a station mark's halo is. This is the ground
  model corrected, not a threshold moved.

## The baseline now

`node qa/screen/data-checks.mjs --update-baseline` (all five families, none
failed) rewrote `qa/screen/baseline-data.json` in the same commit as this note:

- gone: the 276 `colour-ground` keys above (0 of their findings remain);
- new: none;
- the remaining 67 keys are unchanged: 34 `colour-close`, 26
  `shape-direction`, 7 `shape-off`.

The `d06` pin ("rail lines A, C, G, R under 3:1 in the light theme: absent")
still passes: no light-theme `colour-ground` fault is raised at all now, and
badges were never matched by its `^(A|C|G|R)~` target.

## The 40 distinct pairs (ratio, and drawings where the key existed)

| badge | ground | ratio | drawings |
|---|---|---:|---|
| A | buildings `#ebe8e2` | 1.68 | 4 |
| A | hall `#dcd8cf` | 1.45 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| A | land `#f5f3ef` | 1.86 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| A | landmark `#ece4d2` | 1.63 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| A | park `#e7ecdf` | 1.71 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| A | river `#d3e1ec` | 1.54 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| A | street `#e0dcd4` | 1.50 | 0, 1, 1.5, 2 |
| A | street `#e9e6e0` | 1.65 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| A | street `#ebe8e3` | 1.68 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| A | water `#d3e1ec` | 1.54 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | buildings `#ebe8e2` | 1.88 | 4 |
| C | hall `#dcd8cf` | 1.62 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | land `#f5f3ef` | 2.08 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | landmark `#ece4d2` | 1.82 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | park `#e7ecdf` | 1.91 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | river `#d3e1ec` | 1.73 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | street `#e0dcd4` | 1.68 | 0, 1, 1.5, 2 |
| C | street `#e9e6e0` | 1.85 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | street `#ebe8e3` | 1.88 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| C | water `#d3e1ec` | 1.73 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | buildings `#ebe8e2` | 1.52 | 4 |
| G | hall `#dcd8cf` | 1.31 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | land `#f5f3ef` | 1.68 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | landmark `#ece4d2` | 1.47 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | park `#e7ecdf` | 1.54 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | river `#d3e1ec` | 1.39 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | street `#e0dcd4` | 1.36 | 0, 1, 1.5, 2 |
| G | street `#e9e6e0` | 1.49 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | street `#ebe8e3` | 1.52 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| G | water `#d3e1ec` | 1.39 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | buildings `#ebe8e2` | 1.32 | 4 |
| R | hall `#dcd8cf` | 1.14 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | land `#f5f3ef` | 1.46 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | landmark `#ece4d2` | 1.28 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | park `#e7ecdf` | 1.35 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | river `#d3e1ec` | 1.21 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | street `#e0dcd4` | 1.18 | 0, 1, 1.5, 2 |
| R | street `#e9e6e0` | 1.30 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | street `#ebe8e3` | 1.33 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |
| R | water `#d3e1ec` | 1.21 | 0, 1, 1.5, 2, 2.5, 3, 3.5, 4 |

A key is `steady|colour-ground|<drawing>|light|<badge>-<letter>~<ground role>#<hex>`.
