# #966: search at street intersections

`node qa/966-search/check.mjs` runs the five intersections from #962's evidence against the
built data. The script named in the issue, `qa/962-search/check.mjs`, was not in the repo and
its result branch (`mac/962-search-run`) no longer exists, so this reproduces the same five
queries from the issue's text.

## Before

| query | first result |
| --- | --- |
| 17th and Broadway | 16th and Broadway |
| 13th and Broadway | 16th and Broadway |
| Colorado and 17th | Colorado Avenue and 18th Street |
| Broadway and Alameda | (nothing) |
| Colfax and Broadway | (nothing) |

## After

```
ok   17th and Broadway -> 17th Ave & Broadway (Stop 10277 · Eastbound)
ok   13th and Broadway -> Broadway & W 13th Ave (Stop 12427 · Southbound)
ok   Colorado and 17th -> Colorado Blvd & 17th Ave (Stop 13053 · Northbound)
ok   Broadway and Alameda -> S Broadway & W Alameda Ave (Stop 12464 · Southbound)
ok   Colfax and Broadway -> Broadway & W Colfax Ave (Stop 17731 · Southbound)
```

## What changed

- `public/js/search/find.js`: a query with `&` or `and` is read as an intersection
  (`crossingOf`). A stop matches when both streets are in its name, in either order, with
  St/Ave/Blvd and directions optional (`atCrossing`). A number matches only itself, so 17th is
  never 16th. When no stop is at the corner, the nearest stops to where the two streets come
  closest are offered, each said to be "Nearest to ..." (`nearestStops`), never shown as the
  corner.
- `public/js/search/box.js`: an empty intersection says "No stop at ...".
- `test/search-find.test.mjs`: the corner cases, the either-order and optional-suffix forms,
  the never-a-different-street rule, and the nearest answer.

`npm test`: 2094 tests, 2094 pass, 0 fail.
