# #1226: Live badge fading over a zoom curve

**What was wrong.** A drawing crossfade gives a letter layer's opacity a zoom
curve (`style.js`, `fadeLetterLayer`: one `interpolate` over `['zoom']`).
`applyBadges` multiplied that value as `['*', curve, 0.3]`, and MapLibre only
accepts `['zoom']` as the input of a top-level `step`/`interpolate`, so it
rejected the expression:

    Error: layers.letter-0.paint.icon-opacity: "zoom" expression may only be used
    as input to a top-level "step" or "interpolate" expression.

The badge layer kept its full opacity and the error repeated on every Live
install/restyle.

**Fix.** `scaledOpacity` in `public/js/live-badges.js` scales the curve's
output stops instead (base output and step outputs for `step`), leaving
`['zoom']` at the top level; non-zoom expressions still multiply as `['*', ...]`.

**Captures.** Chromium, iPhone viewport 390x844, real served RTD data, Live on,
treatment `ringfade`, downtown Denver at z10.3 (a drawing edge, where the
crossfade curve is non-zero), light and dark, before (HEAD's `live-badges.js`,
served by request interception) and after. `records.json` holds the console
errors and the `letter-0` opacity each shot:

| shot | letter-0 text-opacity | zoom errors |
|------|----------------------|-------------|
| light before | interpolate 9.5→1, 10.5→0 | 6 |
| light after | interpolate 9.5→0.3, 10.5→0 | 0 |
| dark before | interpolate 9.5→1, 10.5→0 | 6 |
| dark after | interpolate 9.5→0.3, 10.5→0 | 0 |

Read personally (light/dark, before/after): the held station chips stay full
(#495), loose letters at the crossfade are dimmer after. The pixel difference
is small by nature (the curve is already near zero in the middle drawings):
RMSE 2.0/65535 light, 0.97/65535 dark for the z10.3 pairs.
