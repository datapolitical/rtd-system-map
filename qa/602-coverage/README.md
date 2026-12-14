# #602 coverage evidence

Two real Chromium runs of the grid set on this checkout's build, dark theme,
`phone-bars` viewport (402 x 654 CSS px at 3x), budget 30 views per run, seeds
`2026-W51` then `2026-W52` into the same history. The second record reads the
first from the history, so its cells are cumulative.

| drawing | lattice cells | W51 measured | W52 measured | W51+W52 cumulative | never measured after W52 | stations measured (of 77) | plan labels measured | pins measured |
|---|---|---|---|---|---|---|---|---|
| 0 | 27 | 3 | 3 | 4 | 23 | 56 | 8/17 | 13/13 |
| 1 | 75 | 3 | 3 | 5 | 70 | 45 | 34/73 | 0/0 |
| 1.5 | 193 | 3 | 3 | 5 | 188 | 35 | 31/116 | 8/8 |
| 2 | 557 | 3 | 3 | 5 | 552 | 15 | 51/783 | 4/4 |
| 2.5 | 1577 | 3 | 3 | 5 | 1572 | 9 | 26/1599 | 1/1 |
| 3 | 4322 | 0 | 0 | 0 | 4322 | 0 | 0/3380 | 0/0 |
| 3.5 | 10624 | 0 | 0 | 0 | 10624 | 0 | 0/6316 | 0/0 |
| 4 | 20007 | 0 | 0 | 0 | 20007 | 0 | 0/12635 | 0/0 |

The last three drawings show why a record must list an unmeasured drawing too: the
budget of this small demo run (30 views) went to the five smallest drawings, and
their records say so instead of leaving them out.

Across the district each record also reports all 26 pins measured (100%): the
pins are captured at their own cameras, so a pin counts in the pin share even
where its zoom is not one of the lattice's three. The label denominator is the
lettering plan's stops per drawing, so a small run measures a small share of
them (8 of 17 at drawing 0), and the drawn-vs-measured figure inside the views
(about 99%) is in the same record as `labels.drawnShare`.

- `coverage-2026-W51.json`: the first record; every unmeasured cell is "never".
- `coverage-2026-W52.json`: the second record; `cells.cumulative` is the union
  with W51 and `cells.never` is the lattice minus that union. The five
  drawings the budget reached gained 1 (drawing 0) or 2 cells each from the
  rotated seed.
- `*.png`: four rider screenshots from the W52 run (three grid views, one pin
  view), 1206 x 1962 px each.

Reproduce (needs a dev server and the built data):

```
npm run dev   # in another shell, PORT=8788
npm run check:screen -- --url http://127.0.0.1:8788 --set grid --theme dark --budget 30 --seed 2026-W51 --out qa/.scratch/w51 --coverage-history qa/.scratch/hist
npm run check:screen -- --url http://127.0.0.1:8788 --set grid --theme dark --budget 30 --seed 2026-W52 --out qa/.scratch/w52 --coverage-history qa/.scratch/hist
```
