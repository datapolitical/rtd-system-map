# Printable card and slide (#188)

The handout card and the slide named in #188, built from the live map's own
drawing and address. Chris's approval is the one part of the issue's done-when
that is not an agent check.

## What to look at

| File | What it is |
| --- | --- |
| `card-print.png` | The single card, rendered from `public/share/card.pdf` at 200 dpi |
| `card-sheet-print.png` | Two cards on a US Letter sheet, rendered from `public/share/card-sheet.pdf` |
| `slide-print.png` | The 16:9 slide, rendered from `public/share/slide.pdf` |
| `card.png`, `card-sheet.png`, `slide.png` | The same three from the print-media page before the PDF was written |

The files to print or present are in `public/share/`:

- `card.pdf` — 4 × 6 in, one card, 0.22 in margins
- `card-sheet.pdf` — 11 × 8.5 in, two cards with corner crop marks
- `slide.pdf` — 13.333 × 7.5 in, 16:9

The card is deliberately light (less ink); the slide is dark, matching the
link-preview picture. Each has the name, `map.chrisfnicholson.com`, a QR code
with a 4-module quiet zone, and a still of the map at Union Station.

## What was checked here

- The three PDFs are one page each at exactly 4 × 6, 11 × 8.5 and 13.333 × 7.5
  inches; their text comes out whole in the PDF render (no clipped lines).
- The QR code in every PDF page was decoded from the 200 dpi render, not from
  the source matrix: `https://map.chrisfnicholson.com/` in all three.
- The card's QR is 1.12 in square on the 4 × 6 card; the slide's is 1.55 in.
- The map picture and the address come from the built site (`og:url` and
  `sheets.json`'s hub), so a redrawn map or a new address needs no card edit.
- `npm test` covers the QR encoder (version 3-M, finder patterns, quiet zone and
  the capacity limit).

## Waiting on Chris

Approve the look and the 4 × 6 card size, or say what should change. A
business-card-size card was not made because the map picture, a scannable QR
and the address do not fit at 3.5 × 2 in without dropping one of them.

## Rebuild

On a built site (locally, or give it the addresses):

```sh
node scripts/card.mjs https://map.chrisfnicholson.com/ --preview qa/188-card
```

`scripts/poster-build.mjs` runs the same script for every build, so the live
card follows the drawing that goes live with it.
