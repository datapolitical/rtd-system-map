# #1056: how long a smooth zoom shows the stretched overview on a slow phone network

**Measured, no map code changed.** On the slow-4G phone profile (1.6 Mbps,
150 ms RTT, CPU 4x), a 6 s smooth zoom from the opening drawing (z10) to z16
spends **65 s or more** with the z10 overview stretched under the camera: the
whole gesture plus the full 60 s observation after it, with the landing drawing
still not drawn at the end. On typical 4G (9 Mbps, 170 ms) the same zoom is
stretched for **about 26 s** and the landing drawing takes over at about 27 s.

The issue body could not be read in this job (`gh` is blocked here), so this
answers the title's request with the phone network profiles DESIGN.md defines
("Speed": typical 4G 170 ms / 9 Mbps / CPU 4x, slow 4G 150 ms / 1.6 Mbps) and
the zoom the continuous-sweep check uses.

## Method

`qa/1056-overview-slow/measure.mjs`, run against the dev server with real RTD
data on disk, iPhone 14 profile forced to Chromium (`browserName: 'chromium'`),
390x844, light and dark.

1. Open the map at the opening drawing (z10, centred on the network hub) with
   no throttling and wait until it is still and every tile is loaded. This is
   the rider's map already on screen; the context's cache holds only the
   opening drawing's tiles, so every deeper drawing is a cold download.
2. Put the phone's network and CPU on the profile
   (CDP `Network.emulateNetworkConditions`, `Emulation.setCPUThrottlingRate 4`).
3. One linear `easeTo` from z10 to z16 over 6000 ms (the motion of the
   continuous-sweep check, `qa/checks/steps.spec.mjs`).
4. Every render frame records `window.__handoffDebug()` (the handoff's own
   `active`, `target`, `best`, `rest`) and the loaded sheet tiles of the active
   and target drawings. No feature queries run per frame.
5. After the gesture, keep sampling until the z16 drawing is the active one, or
   60 s. Then pan 1 px to see whether a fresh camera update changes it.

A frame is **stretched** when the active drawing's zoom is below the drawing
the camera's zoom nominally asks for (`drawingAt(zoom)`). The time is the sum of
the frame intervals in that state; `longest` is the longest single interval.
The captures in `shots/` come from separate runs that are not part of the
timing numbers, so copying the canvas cannot delay a frame being measured.

## Results

One run per cell (`summary.json`, raw frames in `runs/`):

| profile | theme | gesture | measured window | stretched | in gesture | after gesture | longest |
| --- | --- | --- | --- | --- | --- | --- | --- |
| slow 4G | light | 6.1 s | 66.2 s (cap) | **65.1 s (98%)** | 5.1 s | 60.0 s | 59.9 s |
| slow 4G | dark | 6.1 s | 66.2 s (cap) | **65.2 s (98%)** | 5.1 s | 60.1 s | 59.9 s |
| typical 4G | light | 6.1 s | 26.9 s | **25.9 s (96%)** | 5.1 s | 20.8 s | 11.3 s |
| typical 4G | dark | 6.1 s | 27.1 s | **25.9 s (96%)** | 5.1 s | 20.8 s | 10.5 s |

- **No drawing between the overview and the landing drawing ever took over.**
  Through the whole sweep the active drawing stayed drawing 1 (the z10
  overview) while the camera went to z16, so it was stretched across five zoom
  levels. On typical 4G the first takeover was directly to drawing 4, at
  ~25.9 s for a boundary crossed at ~5.1 s (overshoot 5 levels).
- At every half-zoom capture the target drawing had **0 loaded sheet tiles**
  (`shots/light-index.json`, `shots/dark-index.json`): e.g. at z13.5 the target
  is drawing 2.5 with 0 of 2 tiles loaded, and the drawn drawing is still 1.
- On slow 4G the landing drawing was still not drawn 60 s after the gesture
  (`final active=1`, target tiles 0/1), and a 1 px pan did not change it. The
  same was true on typical 4G at the moment of takeover (`tilesLoaded=false`):
  the overview is what the rider reads until the landing drawing's tiles win.
- The z16 view on this profile transfers roughly 18 MB in a fresh session
  (measured separately at the opening), which alone is ~90 s at 1.6 Mbps; that
  floor explains an order of a minute rather than a fraction of a second, but
  not the lack of any intermediate handoff.

## Pictures (read by me)

`shots/<theme>-z{11.5,12.5,13.5,14.5,15.5}.png` show the same effect: rail
lines and streets grow thicker and coarser with every level (the z10 drawing's
ink scaled up), and no z10 labels survive into the deeper views. I read
`light-z12.5.png`, `light-z14.5.png` and `dark-z13.5.png`; at 14.5 the single
stretched drawing is very visibly overzoomed (thick rail band, straight-chord
geometry, no route numbers). All five per theme were captured with
`active: 1` and `best: 1`.

## Reproduce

```sh
PORT=8788 npm run dev &
node qa/1056-overview-slow/measure.mjs --runs 1 --duration 6000 --tailCap 60000
```

Options: `--profiles slow4g,typical4g`, `--themes light,dark`, `--cpu 4`,
`--captures 0`, `--out DIR`.

## Caveats

- One run per cell; the slow-4G numbers are a lower bound (the 60 s cap was
  reached, not a takeover).
- The opening view is loaded before throttling, so the numbers are about the
  zoom itself, not the initial page load.
- Headless Chromium on the Mac's Metal GPU; CPU slowed 4x stands in for the
  phone's processor, as the project's other phone measurements do.
- No production code was changed, so `check:recall` is unaffected.
