# 2026-12-22: a route typed by its name ranks by its name, not its number (#1167)

The #1163 search coverage audit (`qa/search-coverage/REPORT.md`) was 620/621:
typing `Broadway` listed Places (`Broadway Marketplace`, `Broadway & Dartmouth`)
and the `I-25 / Broadway` station above the routes named Broadway.

## What was wrong

A route's searchable words were its number, aliases, published variants,
mode words and its name, all in one list (`words` in
`public/js/search/find.js`). Matching scored against that whole line, so a
route whose name is exactly `Broadway` scored no better than a place that
merely starts with the word, and the route's number -- an identifier, not a
word of its name -- added noise rather than signal.

## The rule

Match a route's **name alone** as well as its whole line, and keep the better
of the two (`nameWords`, in `buildIndex` and `find`):

- `Broadway` now finds the route named Broadway as strongly as a place that
  starts with it, so the route leads.
- `15 Colfax` still matches the number and the name together, because the
  whole-line match is kept.
- The rule is derived from the data (each route's own `name`), not a
  per-name exception; no route name is written in the code.

## Evidence

- `test/search-find.test.mjs`, "a route typed by its name leads places of the
  same name (#1167)": a route named Broadway leads Places, which are still
  found below it.
- `qa/1167-search/REPORT.md`: before/after rows and captures on the real
  build, light and dark.
- The #1163 coverage audit rerun on this branch: data 621/621, page 623/623
  in both themes (no failures). Station names sharing a street with a route
  (`Colfax`, `Federal`, `Alameda`) still show their station in the top 3
  (`qa/search-coverage/street-check.mjs`).
