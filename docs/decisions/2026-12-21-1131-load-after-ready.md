# 2026-12-21: first-visit requests that the opening view does not need start after it (#1131)

From the first-visit audit (#1128), four requests came before ready that the
opening view does not draw with: loadlog.js and the lang.js it imports,
startup.js, and the shader warm-up's programs.json (plus a duplicate
maplibre-gl.css fetch). Measured in `qa/1131-load-after-ready/REPORT.md`:

- Page bytes before ready fell 776.5 -> 755.4 KB and requests 21 -> 17; with
  the worker's programs.json (7.1 KB, now after ready) the first visit drops
  **783.6 -> 755.4 KB**, the issue's ~29 KB.
- ready improved in every case (typical 4G 2142/2136 -> 2075/2006 ms; strict
  4G 4983/4968 -> 4742/4741 ms). map-made -> ready did not move: an
  interleaved 5-pair A/B of the warm-up gave a paired median of -1 ms.
- Load details still record the first load: started after ready, loadlog takes
  the ready time from the page's `rtd:load` mark. The failure path imports
  startup.js where it needs it and falls back to an inline reload line if it
  cannot be fetched offline. `qa/checks/startup.spec.mjs` passes.

The shader warm-up stays where it was, ahead of ready. It compiles the
programs in parallel with the first draw (worth ~280 ms on a fresh iPhone,
2026-11-26), and a WebKit-profile paired run that could show no first-draw
loss was not available here, so it was not moved. Its programs.json fetch
stays low priority. This was reviewed and corrected after the automation's
first patch (PR #1136).

maplibre-gl.css is a low-priority `rel=preload as=style` and becomes the
stylesheet at the maplibre gate; clearing `disabled` had fetched it a second
time.
