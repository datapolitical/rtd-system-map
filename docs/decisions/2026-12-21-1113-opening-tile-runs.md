# 2026-12-21: the opening view's bytes are read once per contiguous run (#1113)

Issue #1113, from #1109's live measurement (job 2578, `qa/1109-live-load/REPORT.md`):
a first visit on typical 4G is ready at 2,382 / 2,376 ms against DESIGN.md's
2 s Speed floor, and the last stage (map-made -> ready) is the wall.

## What the stage waits for

The #1109 waterfall shows the only work in that window: at `rtd:map-made` the
head warm-up starts 12 byte-range reads of the opening archives (6 ground + 6
sheet-1, 308 KB), and ready follows the last one by ~90 ms. Their TTFBs step up
by roughly one round trip each (182, 388, 528, 746, 889, 1067 ms on the
typical-4G profile), so the stage is bound by the number of reads in flight,
not by bytes: 308 KB at 9 Mbps is ~274 ms.

## The change

`public/index.html`'s head warm-up now groups the stamped opening ranges by
archive and reads each contiguous run once, slicing each tile's bytes (and
decompressing them exactly as before) out of the run. Only ranges that already
touch are merged, so the bytes read are the same set, never an extra gap. On a
phone the 6 tiles per archive are two runs.

A repeat visit keeps one read per tile: its worker range cache is keyed by the
exact ranges the loader asks for (`public/sw.js`), so a merged read would miss
it and re-download. When `navigator.serviceWorker.controller` is set the head
asks for the same exact ranges as before.

## Principles

- 2, "It is a pleasure to use, and everything can be read": a new visitor on a
  phone network gets a usable map sooner; nothing they see changes.
- 1, "Nothing a rider acts on is wrong": no drawing, data or tile set changes;
  the same bytes are read.

## Evidence

`test/pmtiles-warm.test.mjs` (a first visit reads one run per file and every
tile still gets its own bytes; a repeat visit keeps exact ranges). Red on the
old head, green on this one. The before/after Mac measurement and the live
re-measurement are on #1113.

Measured on GitHub's macOS runner (Apple GPU through ANGLE Metal, typical 4G,
5 runs x both themes, local build served with byte ranges; the two builds differ
only in `public/index.html`): first-visit ready 3,614 / 3,845 -> 3,135 / 3,267 ms,
map-made -> ready 1,941 / 2,021 -> 1,357 / 1,493 ms, opening tile reads after
map-made 14 -> 4/6. Strict 4G is unchanged (stage ~2,000 ms both), the return
visit stays at 0 KB, and the slow-4G zoom keeps zero post-gesture tail and no
duplicate range reads. Absolute times there are higher than the maintainer's
Mac (a paravirtual GPU and a slower runner), so this does not by itself confirm
the 2 s floor; it confirms the stage the change targets falls by ~0.5 s with no
regression on the other measured paths.
