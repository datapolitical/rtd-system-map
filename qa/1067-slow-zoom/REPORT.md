# #1067: the stretched overview through a smooth zoom on a phone network

**Measured first, then fixed.** On the phone profiles, a 6 s smooth zoom from the
opening drawing (z10) to z16 spent the whole window with the z10 overview stretched
under the camera: 65 s on slow 4G (the cap, landing drawing never drawn) and 26 s on
typical 4G (job 2437, `qa/1056-overview-slow/`). The per-frame log and the PMTiles
range waterfall (job 2458, `before/runs/`) show why, and the fix is in
`public/js/sheets`.

## What a rider sees

A rider pinches in on a phone. The map keeps showing the wide overview drawing,
overzoomed further every second, until a deeper drawing finally covers the screen.
On a phone network that is most of a minute, and on slow 4G the street view never
arrives at all. DESIGN.md's Principles put this second only to being correct
(use, "nothing popping in").

## Method

`qa/1067-slow-zoom/measure-1056.mjs` is the script that reported the fault (the
same sweep as job 2437): open the map at z10 unthrottled and settled, then put
iPhone 14 (Chromium 390x844) on slow 4G (150 ms, 1.6 Mbps, CPU 4x) or typical 4G
(170 ms, 9 Mbps), ease z10 -> z16 linearly over 6 s, and keep sampling until the
landing drawing is active or the cap. A frame is stretched when the drawn
drawing is below the one the camera's zoom asks for. Service workers are blocked,
so every range read is a real network read (a first visit's condition).

`qa/1067-slow-zoom/measure.mjs` runs the same sweep and additionally records:
every `/tiles/*.pmtiles` request with its `Range` header, start, end, bytes and
whether it was cancelled (CDP), and per render frame the handoff's
`active/target/best/needed` plus each drawing's ground/sheet/routes manager
(`used`, loaded, total, tile states).

## Cause

The archive host answers a range request with **HTTP 200 and the whole archive**
(the dev server here; Cloudflare Pages does the same by design, see
`public/sw.js`). The loader slices the requested range correctly, but nothing
kept the answer, so every range read downloaded the archive again. In the typical
4G run of job 2458 one 27 s zoom transferred **20.2 MB**, including:

- `ground-overview` **3x** 1.72 MB (a header, a directory and a tile read each
  pulled the full file),
- `sheet-1.5-overview` 3x 0.56 MB, `sheet-2-mid` 4x 0.43 MB,
- `sheet-4-street` 3.51 MB for a single 16 KiB header read,
- `ground-street-sw` 3.36 MB, `sheet-3.5-street` 2.8 MB.

At the same time the handoff requested **every band the camera passed through**.
`needed` held the target, the next drawing and (because drawing boundaries are
one zoom apart and the fade window is +/-0.5, so `atEdge` is true almost
everywhere) the previous one. So the link was spread over drawings 1.5, 2, 2.5,
3, 3.5 and 4 while the drawn drawing stayed 1, and none of them finished. On slow
4G `ground-mid` (6.1 MB) and `sheet-4`'s header read were still unfinished 45 s
after the sweep; the target drawing had 0 loaded sheet tiles at every capture
and the render loop had 11 s gaps with no frame at all, waiting on the network.
When the camera moves past a band its managers are marked unused, MapLibre aborts
their in-flight tiles, and the bytes already sent are lost.

So: whole-archive answers multiplied by every range read, times every drawing the
camera passes through, saturating a phone link before the landing drawing's first
read can finish.

## Fix

`public/js/sheets/pmtiles.js`: keep the first whole-file answer per archive and
slice every later range from it. One archive costs one download, not one per
header, directory and tile.

`public/js/sheets/drawing-handoff.js`: record the end zoom a programmatic zoom
announces (`easeTo`/`flyTo`), and once the camera is more than 1.5 bands past the
drawing on screen, request that landing drawing instead of the bands in between
(the overview stays the active cover). On a fast link the drawn drawing keeps
advancing band by band, so the strategy never engages and nothing changes. The
landing is dropped at `moveend` (a short zoom then loads its own band) and when
the camera reverses.

## Before / after

| profile | theme | before: stretched | before: landing | after: stretched | after: landing |
| --- | --- | --- | --- | --- | --- |
| slow 4G | light | 65.1 s (cap) | never | 60.2 s | 55.0 s |
| typical 4G | light | 25.9 s | 26.9 s | 13.8 s | 15.3 s |

Before numbers are job 2437 (`qa/1056-overview-slow/REPORT.md`); after numbers
are job 2469 (`after/timing/`, `after/waterfall/`, light; the handoff is
theme-independent and the before runs matched between themes to 0.2 s).

What improved is the part the handoff owns: on typical 4G the landing drawing
now starts downloading at 1.8 s (it used to wait until z15), the whole zoom
requests 9.3 MB instead of 20.2 MB (no archive is read twice, and the bands
passed through are not fetched), and the landing appears 9 s after the gesture
instead of 21 s. What remains is transfer time: the landing drawing's own
archives are 3.5 MB (sheet-4) and 3.4 MB (ground-street), and the host hands
each over whole for a 16 KiB header read; at the measured ~0.7 MB/s that is
about 10 s, which no handoff choice can remove. On slow 4G the same 6.9 MB
takes most of a minute, and the landing now does arrive (55 s) instead of never.

## Reproduce

```sh
PORT=8788 npm run dev &
node qa/1067-slow-zoom/measure-1056.mjs --profiles slow4g,typical4g --runs 1 --captures 0 --out /tmp/timing
node qa/1067-slow-zoom/measure.mjs --profiles slow4g,typical4g --out /tmp/waterfall
```

The no-throttle control and the steps sweep are `qa/1067-slow-zoom/run-fast.sh`.
