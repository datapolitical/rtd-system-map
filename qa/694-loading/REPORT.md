# #694 — Return visit on iPhone Safari stayed on "Loading…" until reload

## What happened (issue, read in full)

2026-12-14 10:18 Denver time, iPhone Safari stayed on "Loading…" on a return
visit to the live site; a reload fixed it by 10:21. Fresh loads in WebKit and
Chromium cleared Loading with no errors. Suspects named in the issue: the
service worker's cache across the 09:55 deploy, and the PMTiles warm-up on a
return visit. (`gh` had no credentials in this job; the issue was read over
the public web.)

## Root cause found

Cloudflare Pages answers HTTP range requests with **200 and the whole file**,
not 206 — stated in its serving docs ("Pages currently returns `200`
responses for HTTP range requests"). On the custom domain in front of Pages,
206s come from a warm edge cache; a cold edge answers 200 with the whole file
(measured by others with `curl -r` + `cf-cache-status`). A deploy publishes
**new content-hashed `.pmtiles` filenames that no edge has cached**, so the
first visits after a deploy are exactly the cold ones — 09:55 deploy, 10:18
phone visit. A live probe during this job (`curl -H 'Range: bytes=0-16383'`
against a current archive on map.chrisfnicholson.com) returned 206 with
`cf-cache-status: HIT`: warm edges answer 206, which is why the reload a few
minutes later (edge now warm, and a fresh page) worked.

Every consumer of a range answer assumed the body *was* the requested slice:

- the head warm-up (`rangeFetch` in `public/index.html`) handed the whole
  archive on as the slice — header parse survived by luck (slices at fixed
  offsets), the directory parse read garbage from offset 0, tile ranges
  failed to decode;
- the PMTiles loader's `FetchSource` threw on a 200 whose length exceeded the
  request, and the warmed wrapper returned whole-file bytes as a slice;
- the service worker's range handler passed the 200 whole file straight
  through and (correctly, for a 206-only cache) never cached it, so a return
  visit re-downloaded whole archives per range and never warmed its cache.

Result: no tile decoded, the opening sketch + "Loading…" stayed up (on a slow
phone network, minutes of whole-archive downloads first). Reload = new page +
warm edge = 206s = fixed. Fresh-load checks passed because the edges they hit
were warm.

## Reproduction (before the fix)

Local server variant answering every range request with 200 + whole file
(`qa/.scratch/694/serve-200.mjs`, derived from `qa/perf/serve-range.mjs`),
WebKit (Playwright, iPhone UA), 390×844, real packed tiles packed from the
loose tiles on disk:

- First and return visits both signalled `sheetsReady` (MapLibre fires `load`
  on a background-only first frame) with `Failed to Decode Data` errors, and
  the SW range cache stayed at **0 entries**.
- By pixels: `before-cold200-light.png` — only the loading sketch and
  "Loading…", no ground, no labels, no lines. Same code against a 206 server
  drew ground + labels + lines.
- Cross-deploy sequence on the 206 server (first visit, return, deploy B with
  a changed opening tile → new archive hash, return served A + revalidate,
  next navigation switching to B, return on B): all visits ready in WebKit —
  the generation switch itself was never the fault, which narrowed it to the
  range answers.

## The fix

Slice 200 whole-file answers to the requested range at all three consumers;
cite #694 in each:

- `public/sw.js` (`rangeResponse`): a 200 answer is sliced to the requested
  range, the slice cached under its range key, and a proper 206 returned
  (416 when the range starts past the end of the file).
- `public/index.html` (head `rangeFetch`): a 200 body is sliced to the
  requested range before it is memoised as that range's bytes.
- `public/js/sheets/pmtiles.js` (`warmedFetchSource`): a warmed answer is
  trusted only when its length is exactly the requested range's; the network
  fetch is our own and slices a 200 (and trims a 206) to the request.

No network facts are hardcoded: ranges come from the request itself, archive
names/hashes from the build's stamps as before. Principle 2 (nothing makes a
rider wait): a cold edge now costs one whole-file download per distinct range
(the server sent it anyway) instead of a stuck Loading…; warm edges and the
SW range cache are unchanged.

## Verification

- New tests fail without the fix, pass with it (verified in that order):
  `test/sheets-offline.test.mjs` (SW slices a 200 to 206 and caches it; a 206
  answer still caches/replays), `test/pmtiles-warm.test.mjs` (head warm-up and
  loader slice whole-file answers). Targeted run: 31 pass / 0 fail across
  `sheets-offline`, `pmtiles-warm`, `pmtiles-startup`, `pmtiles-pack`.
- WebKit cold-200 probe after the fix: both visits draw ground + labels (read
  by pixels), no decode errors, SW range cache populates (6 entries) despite
  the network answering 200 to every range.
- WebKit cross-deploy probe after the fix: all six visits ready, generation
  switch A→B clean.
- Chromium 390×844 settled captures, read by pixels:
  `after-cold200-light.png` / `after-cold200-dark.png` /
  `after-cold200-return-light.png` (SW-controlled return visit) against the
  200 server, and `after-206-light.png` against the 206 server — ground,
  labels and controls identical in all.

## Honest limits

- This worktree's tile copy is inconsistent with its committed index stamps
  (the sheet-1 archive packed from the loose tiles on disk covers z9 only;
  the committed stamp's build had z10 sheet-1 tiles), so sheet/route *lines*
  do not draw in local captures — before, after, on 206 and on 200 alike
  (verified: the pre-fix 206-server capture has the same gap). Ground tiles,
  the PMTiles range path in the incident, are unaffected and are what the
  captures prove. Rebuilt production data does not have this mismatch.
- No real iPhone was available (per the job rules, Chromium + WebKit only).
  The mechanism is nevertheless not iOS-specific: it is the documented Pages
  200-to-range behaviour meeting code that assumed 206 slices, reproduced
  deterministically in WebKit and Chromium; iOS only decided which edge the
  phone's first post-deploy ranges landed on.
- `npm test` counts: see the commit message / job report.
