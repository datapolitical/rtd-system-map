# #1020: Live offline, before and after

`capture.mjs` loads the site (Chromium, 390x844, dpr 2), waits for the map,
then:

- `light`, `dark`: puts the browser offline, taps Live, waits past Live's 10 s
  wait, shoots.
- `feed-light`: taps Live while online, then goes offline, waits, shoots.

`before-*` are the old code (retry wording / never offline); `after-*` are this
branch.

    node qa/1020-offline/capture.mjs after

The map canvas itself is blank in captures on this Mac: headless Chromium and
WebKit both give a WebGL context whose `readPixels` is all zero (tried
SwiftShader, Metal, EGL and `--disable-gpu`), so the map's pixels cannot be
captured here, though `queryRenderedFeatures` sees the drawn data. The status
bubble is DOM and is what these captures judge: before, "Live positions can't
be drawn right now. Try Live again." / "Live positions aren't loading right
now."; after, "You're offline." in both themes.
