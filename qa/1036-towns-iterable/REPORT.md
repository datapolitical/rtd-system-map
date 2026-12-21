# #1036: `i is not iterable` in first.js during `jumpTo`

## The minified handler is `townsOnScreen`

`public/js/sheets/main.js:924-953` (the place-name edge clause), and `i` is
`map.getFilter(placeLayerId)`, spread at `main.js:950`:

```js
for (const id of ids) {
  let filter = map.getFilter(id);
  ...
  map.setFilter(id, [...filter, clause]);   // throws when filter is undefined/null
}
```

Job 2313 ran on branch `mac/949-cities-17`, so its bundle was the one built at
`e4b530025` ("Fix #949: name DENVER and AURORA at the widest zooms"). In that
committed bundle the function is named `Di`, and it is `townsOnScreen` verbatim:

```
function Di(){let e=ge().id,t=[`place-${e}`,`place-${e}-planned`]...
  let i=d.getFilter(s),l=Ys.get(s),c=l&&Array.isArray(i)&&...
  ...,d.setFilter(s,[...i,r]))}}d.on("moveend",Di);d.on("idle",Di)
```

`git rev-list --all -- public/js/sheets/first.js` finds `e4b530025` as the only
committed bundle containing `.on("moveend",Di)`. On current main the same
function is minified `nl`; `node scripts/bundle-first.mjs --check` passes.

## Reproduced

`repro.mjs` clears the two place layers' filters (what a harness "forcing
place-label placement" must do to reach the throw), then calls `jumpTo`. Stack:

```
TypeError: i is not iterable
    at PR.nl (js/sheets/first.js:2:101059)
    at PR.fire (vendor/maplibre-gl.mjs)
    at lR.fire ...
    at rR._deliverPendingEvents
    at rR.fireAfterQueued
    at lR.jumpTo
```

That is the reported shape: `fire -> _deliverPendingEvents -> jumpTo`, from a
`moveend` handler in first.js.

## Can a normal camera jump hit it? No.

`townsOnScreen` only throws when a `place-<n>` or `place-<n>-planned` layer
exists whose filter is not an array. Both layers are always built with an array
filter (`style.js`, place layers: `filter: [...placeFilter, ...]`), and the only
code that writes their filter is:

- `townsOnScreen` itself, always `[...filter, clause]` (an array), and
- `themePlan`/`applyThemeOps` (`theme-switch.js`), which writes a filter only
  when the two themes' filters differ; the place filters are theme-independent.

The harness is the only place that removed the filter: forcing placement by
`setFilter(id, null)` (or rebuilding the style without it) is exactly what makes
`getFilter` undefined. The job's modified `capture.mjs` is not in this checkout,
so that step is inferred from the crash's requirement, not read.

Checked empirically (`qa/.scratch` probe, not committed): deep links with and
without a picked route, search results (`DENVER`, `15L`), theme switches both
ways, Key open/closed, Go mode with a location, a resize, and jumps across every
drawing band. No place layer's filter was ever missing or non-array, and no
`i is not iterable` was thrown.
