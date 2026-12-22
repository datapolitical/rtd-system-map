# #998 Share links: the decision brief (not the decision)

**Status:** prepared, not decided. No production code changed on this branch.
The issue is a product choice about link format, and its Done-when starts with
"a decision is recorded". That decision is Chris's, so this branch records what
he needs to make it: the numbers, the options, the bot-visible output and two
mock preview cards. The second half of Done-when (a station link and a route
link pasted into a preview bot fetch showing that view's name and picture)
follows once he picks a form.

The issue's parking note says "do not pick it up until the launch work is
done". The "Launch (v1.0)" milestone is closed with 0 open issues, so the
condition on that note appears to be met; this branch still only prepares the
decision, it does not adopt one.

## What happens today, measured

Fetching the built page as `facebookexternalhit/1.1` (no JavaScript) with
a station view and a route view in the fragment returns **exactly the home
page's head**:

| Link | title | description | og:image |
| --- | --- | --- | --- |
| `/` | RTD system map | An easy-to-read map of RTD bus and rail service… | og.png |
| `/#15/39.75360/-105.00067` | RTD system map | An easy-to-read map of RTD bus and rail service… | og.png |
| `/#14/39.74000/-104.93000/bus/15L` | RTD system map | An easy-to-read map of RTD bus and rail service… | og.png |

That is expected: browsers never send the `#fragment`, and preview bots run no
JavaScript. It is not only the camera that is hidden: the mode and the chosen
time are in the fragment too (`#…?mode=live&time=sunday`), so a server sees
nothing of the view at all.

## The address today

`public/js/sheets/address.js` reads and writes one grammar:

```
#<zoom>/<lat>/<lon>[/<bus|rail>/<route>][?mode=live|go][&time=<day>]
#14.35/39.72264/-104.99487/bus/ART
```

Any server-visible form has to sit **before** the `#`: in the path or the
query. The page already reads a few query switches from `location.search`
(`?theme=`, `?lang=`, `?bridge=`, `?timing=`), so reading a share key there has
precedent.

## The numbers (this build; `numbers.json` is written by `numbers.mjs`)

| Fact | Number |
| --- | --- |
| Stations in `directory.json` | 77 (77 unique labels) |
| Station names drawn on the sheets | 67 |
| Sheet names matching the station layer exactly | 7 of 67 |
| Routes | 119 (9 rail, 110 bus) |
| Route codes shared between bus and rail today | 0 |
| Bus stops | 7,579 |
| Named station + route views | 196 |
| … if stops are included | 7,775 |
| Station labels with anything but letters and digits | 55 of 77 |
| Longest station label | 40 chars, `48th Ave/Brighton Blvd@Nat'l Western Ctr` |
| Slug collisions among station labels today | 0 |
| Longest share address | 87 chars (that station) |
| Current `og.png` | 223,605 bytes |
| 196 per-view pictures at that size | 43,826,580 bytes (41.8 MiB) |
| Longest generated title | 85 chars |
| Longest generated description | 188 chars (31 of 196 are over 160, 0 over 200) |

The station identity is the one surprising number: the sheet's drawn names
("Union Station") and RTD's facility names ("Union Station Transit Center")
agree exactly only 7 times. A name-keyed link needs the page's own lookup
(directory `label`, then `name`, then `id`), not an exact string match against
one file. Ids are stable but opaque; labels are readable but can be renamed.
The prototype accepts all three and writes the label, so an old id link keeps
working and a readable link is what people paste.

## Options

### A. Leave it (status quo)

Every shared view keeps the generic card. Cost 0, nothing to maintain. The
fragment stays the only address, and no server can ever fit a preview. This is
the one option that makes the issue's Done-when impossible.

### B. Named thing in the query, camera in the fragment (recommended)

```
https://map.chrisfnicholson.com/?station=Union%20Station#15/39.75360/-105.00067
https://map.chrisfnicholson.com/?route=15L&mode=bus#13/39.74000/-104.93000/bus/15L
```

- A Pages Function reads `station` / `route` / `mode` and writes the title,
  description, `og:url` and image alt into the HTML it serves. Non-share
  requests pass through untouched, so the common path pays nothing.
- The page reads the same query at startup and opens the station or route card
  (and frames it when the fragment carries no camera).
- Old fragment-only links are unchanged, and every existing rewrite keeps
  working once it preserves `location.search`.
- Scales to stops (7,579 of them) with no new files per view.
- The link is long but readable; the longest station address is 87 chars.
- Downside: the named view becomes visible to servers and logs, where today it
  is not. Query URLs also need a canonical/`og:url` rule so the 196 variants are
  not treated as duplicates.

### C. Path pages

```
https://map.chrisfnicholson.com/station/Union-Station
https://map.chrisfnicholson.com/route/15L
```

Prettier and more indexable. But it needs a slug registry (55 of 77 labels
carry punctuation, and a rename needs a redirect), a path-to-card resolver,
and either 196 prebuilt pages or the same edge injection. Extending it to stops
means 7,579 paths. It is more moving parts for a nicer string, and the camera
still has to ride in the fragment or another query part.

### D. Per-view picture (an add-on to B or C)

The picture is the expensive half. The existing `scripts/og-image.mjs` already
takes a map picture at a view: measured here, one capture takes 4.9 to 7.3 s
including page load, so 196 of them add roughly 16-24 minutes to a build and
41.8 MiB to the deploy (or they are taken for a subset, or at a smaller size).
The alternative is the generic `og.png` with a view-specific title and
description, which the Done-when may or may not accept as "that view's picture".

### E. Richer generic card only

Keep the fragment, improve the one card for everyone. Cheap, but it is still
the same preview for every view, so it does not meet the issue.

## The pictures

- `card-station.png`: the mock unfurl for `?station=Union Station`, with the
  map picture at Union Station, the title, the description and the address.
- `card-route.png`: the same for `?route=15L&mode=bus`, on Colfax at zoom 13
  where the 15/15L labels and stops are drawn.
- `map-station.png`, `map-route.png`: the map pictures alone, as a per-view
  `og:image` would be.

They are mocks for judging the words and the picture, not a claim about how
any one app lays a card out.

## Bot-visible output (from the demo edge in `capture.mjs`)

For `/?station=Union%20Station`:

```html
<title>Union Station · RTD system map</title>
<meta name="description" content="7 train lines and 13 bus routes at Union Station. Unofficial map of RTD bus and rail service, built from RTD's public data.">
<meta property="og:title" content="Union Station · RTD system map">
<meta property="og:description" content="7 train lines and 13 bus routes at Union Station. Unofficial map of RTD bus and rail service, built from RTD's public data.">
<meta property="og:url" content="https://map.chrisfnicholson.com/?station=Union%20Station">
<meta property="og:image" content="https://map.chrisfnicholson.com/og.png?v=8b06f75ac9">
<meta property="og:image:alt" content="Map of Union Station and the RTD lines that serve it.">
```

For `/?route=15L&mode=bus`, the same shape with
`<title>15L East Colfax Limited · RTD system map</title>` and
`Every 10 minutes on weekdays between Union Station and Aurora Metro Center Station. …`

An unknown name gets a "Station not found" / "Route not found" card rather
than a wrong one (`numbers.json`, `samplePreviews`).

## What I recommend

B, with the generic picture first and D as a measured follow-up. It keeps every
existing link, needs no per-view files, and the edge work is one small function
on a path the site already serves. The exact question for Chris:

1. **Link form:** query beside the fragment (B), path pages (C), or leave it (A)?
2. **Picture:** generic `og.png` with the view's name and description, or a
   per-view picture (D, 41.8 MiB and ~16-24 min of build for all 196)?

If he picks B, the Done-when's second half is one function, the page's startup
read, and a bot fetch of the two links. Estimated 2-3 h of agent time with the
generic picture, plus the picture work if D is wanted.

## Implementation sketch (for after the decision)

- `public/js/sheets/address.js`: read `station` / `route` / `mode` from
  `location.search` beside `readView(hash)`; write them when a pick is shared.
- `public/js/sheets/main.js`: open the named card at startup; preserve
  `location.search` in every `history.replaceState` (today `Ql`, `Sa` and `mp`
  write the hash alone and would drop the query).
- `functions/share.js` (or the existing `_middleware.js`): for HTML requests
  with a share key, fetch the asset, replace the preview tags, return it;
  otherwise `context.next()`. Title and counts come from `directory.json` at
  request time, never a hardcoded list.
- `public/index.html`: mark the preview block so the function replaces it
  without matching hand-typed tags (the prototype matches exact tags only to
  prove it on the real page).
- `test/sheets-address.test.mjs` for the new parts, and a function test for the
  injected head, including an unknown name and a route removed from the build.

## Evidence and how to reproduce

- `preview.mjs`: the prototype resolver and tag writer (pure, reads the
  directory the build made).
- `numbers.mjs` → `numbers.json`: every number above.
- `capture.mjs` → `captures.json`, `map-*.png`, `card-*.png`: serves `public/`
  locally, fetches it as a preview bot, takes the map pictures in Chromium at
  the 1200x630 preview size, and draws the mock cards. Run:
  `node qa/998-share-links/numbers.mjs && node qa/998-share-links/capture.mjs`.
- `npm test` on this branch: 2332 tests, 2329 pass, 1 fail, 2 skipped
  (`npm-test-summary.txt`). The failure is the first-frame bundle freshness
  check (#587): `public/js/sheets/first.js` is stale at HEAD 348f8457, and
  `node scripts/bundle-first.mjs --check` says so on a clean checkout too. No
  production file changed on this branch, so it is not from this work.
