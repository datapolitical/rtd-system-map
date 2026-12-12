# Prior art and tooling notes (read 2026-12-11)

What other people have published that bears on checking a drawn map by its pixels. Each line
gives the source. "Unverified" means the page could not be opened and the claim comes from a
search result only.

## MapLibre: what the page can tell a check

- No public call returns a placed label's box. `queryRenderedFeatures` returns features, and
  leaves out symbols hidden by collision; it still returns features on layers whose opacity
  is 0. (MapLibre GL JS source, `src/ui/map.ts`, `src/style/style.ts`; upstream test
  `test/integration/query/tests/symbol-features-in/hidden`.)
- Placement never reads `text-opacity` or `icon-opacity`; drawing skips a symbol layer only when
  its constant opacity is 0. `visibility: none` and zoom ranges do change what is laid out. So a
  mask made by setting paint opacity to 0 keeps every label where it was; hiding layers does
  not. This is a reading of the source (`src/symbol/placement.ts`,
  `src/webgl/draw/draw_symbol.ts`, `src/source/worker_tile.ts`), which is why capture also
  compares the query result before and after as a check.
- Exact placed boxes exist only in internals (`map.style.placement.collisionIndex.grid`,
  coordinates offset by 100 px of viewport padding). Not public; pin the MapLibre version before
  relying on it.
- MapLibre's own render tests: `fadeDuration` 0, wait for idle, pixelmatch with per-pixel
  threshold 0.1285 and 0.00025 of pixels allowed to differ.
  https://github.com/maplibre/maplibre-gl-js/tree/main/test/integration

## Picture comparison

- Playwright `toHaveScreenshot` uses pixelmatch, threshold 0.2, and keeps baselines per
  platform because rendering differs by OS and hardware. https://playwright.dev/docs/test-snapshots
- pixelmatch: default threshold 0.1, detects anti-aliasing. https://github.com/mapbox/pixelmatch

## Label quality

- Kern and Brewer (2008) score automatic labelling by how many labels are placed, how many are
  free of overlap and how many sit in the preferred position.
  https://cartographicperspectives.org/index.php/journal/article/view/cp60-kern-brewer
- Rylov and Reimer (2015) define raster-based quality measures for overlap with features,
  contrast and layer order (unverified; publisher page blocked).
  https://doi.org/10.1007/s10707-014-0214-6
- Mapbox's style-quality checklist names WCAG ratios (4.5:1 text, 3:1 large text and controls)
  and leaves label collisions and colour-blind appearance to the eye.
  https://github.com/mapbox/mapbox-agent-skills
- No engineering write-up of automated label checks was found from Protomaps, Stadia, Felt or
  the OpenStreetMap Carto project.

## Colour

- A just-noticeable difference is about 2.3 in most Delta E formulas. That is whether a
  difference can be seen at all, not whether two lines can be told apart at a glance.
  https://colorjs.io/docs/color-difference
- Perceived difference shrinks with mark size and differs for points, bars and lines (Szafir
  2018). https://cmci.colorado.edu/visualab/VisColors/
- Metro-line colours: Griffioen and Kiselev maximise the smallest CIEDE2000 distance between
  any two lines; they publish no pass mark.
  https://www.scientificamerican.com/article/painting-new-lines-maximizing-color-difference-in-metro-maps/
- No published minimum colour distance for transit lines was found. The threshold here is set
  from this map's own pinned faults and recorded with the pair table.
- Colour-vision simulation: Machado, Oliveira and Fernandes (2009), 3x3 matrices for protan,
  deutan and tritan at severity 0 to 1.
  https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html
- WCAG 1.4.11: graphics need 3:1 against what is next to them.
  https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html

## Models that look at pictures

- Vision models are weak at exactly the geometric questions a map check asks: do two things
  overlap, do lines cross, how many. https://arxiv.org/abs/2407.06581
- Accuracy drops sharply when the subject is small in the picture.
  https://arxiv.org/abs/2502.17422
- Model judges agree with people on comparing two pictures, less on scoring one, and are
  inconsistent between runs. https://arxiv.org/abs/2402.04788 https://arxiv.org/abs/2510.27106
- A judge's miss rate and false-alarm rate bias any count it produces; measure both on a
  human-labelled set and report them. https://arxiv.org/abs/2511.21140
- Marking the picture (numbered boxes) improves grounding. https://arxiv.org/abs/2310.11441
- Interface critique improves with a few worked examples and boxes drawn on the picture.
  https://arxiv.org/abs/2407.08850 https://arxiv.org/abs/2412.16829
- Anthropic's guidance: grade with code where code can decide; one isolated judge per
  question; a clear rubric; an "unknown" answer allowed; a different model from the one that
  made the thing; calibrate against people.
  https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents
- Picture limits: a model downscales large pictures unless they fit its limit, and small text
  is lost when that happens; send pictures at a size that is not resized, ask for pixel boxes,
  and avoid lossy JPEG for text. https://platform.claude.com/docs/en/build-with-claude/vision

## Real browsers

- Playwright's WebKit is built from WebKit's open source, not Apple's Safari, and is often
  ahead of it. https://playwright.dev/docs/browsers
- Apple's `safaridriver` drives the real Safari, one session at a time, and can drive Safari
  in the iOS Simulator (`safari:useSimulator`).
  https://developer.apple.com/documentation/webkit/testing-with-webdriver-in-safari
- The iOS Simulator draws with the Mac's graphics hardware, so it shows Safari's layout and
  bars but not an iPhone's graphics chip. `xcrun simctl io booted screenshot` saves the screen.

## What this suite takes from it

1. Overlap, edge and distance questions are answered by measurement, never by a model.
2. Masks are made with paint opacity; the query result is compared before and after.
3. Models get full-resolution crops with numbered boxes, one question at a time, may answer
   "unknown", and are scored for misses and false alarms on the pinned faults.
4. Colour closeness is the smallest CIEDE2000 distance between lines, in normal vision and
   under each simulated colour-vision deficiency, in both themes.
5. Fast runs use Playwright; a periodic run confirms on real Safari in the Simulator.
