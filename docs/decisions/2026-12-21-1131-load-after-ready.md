# 2026-12-21: first-visit requests that the opening view does not need start after it (#1131)

From the first-visit audit (#1128), some requests came before ready that the
opening view does not draw with: loadlog.js and the lang.js it imports,
startup.js, and a duplicate maplibre-gl.css fetch.

Paired main-vs-branch measurement, 390x844 Chromium, CPU 4x, software GL
(SwiftShader, which inflates the absolute times), 7 interleaved runs each,
`qa/slow-phone/measure.mjs`:

- Before ready: **2909.4 -> 2877.9 KB** transfer and **21 -> 17 requests**
  (median of 7). Four requests fewer: loadlog.js, lang.js, startup.js and the
  duplicate CSS.
- typical 4G (170 ms, 9 Mbps): ready 5126 -> 5034 ms, paired median **-94 ms**
  (pairs -338,-298,16,189,-85,-94,-532).
- slow 4G (150 ms, 1.6 Mbps): ready 15187 -> 14971 ms, paired median **-220 ms**
  (pairs -213,60,-238,-255,-220,-314,-113).

Load details still record the first load: started after ready, loadlog takes
the ready time from the page's `rtd:load` mark. The failure path imports
startup.js where it needs it and falls back to an inline reload line if it
cannot be fetched offline. `qa/checks/startup.spec.mjs` passes.

The shader warm-up stays where it was, ahead of ready. It compiles the
programs in parallel with the first draw (worth ~280 ms on a fresh iPhone,
2026-11-26), and a WebKit-profile paired run that could show no first-draw
loss was not available, so it was not moved. Its programs.json fetch stays low
priority. This was reviewed and corrected after the automation's first patch
(PR #1136).

The Details button is in the footer markup from the first frame, so it does
not pop in when loadlog starts at ready; loadlog only wires it.

maplibre-gl.css is a low-priority `rel=preload as=style` and becomes the
stylesheet at the maplibre gate; clearing `disabled` had fetched it a second
time.
