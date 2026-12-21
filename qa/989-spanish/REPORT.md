# #989 — Spanish walk of the live map

Run: 2026-12-20 22:16 UTC (live public site, `RTD_SITE_URL` fallback; `?lang=es` QA switch)
Deploy manifest: commit `c7dce1e53deaa76d647102cbbe565e1eb7676f34` on `main`, `dirty: true`,
built `2026-12-20T21:12:26.315Z`, deployed `2026-12-20T21:41:19.364Z`.

Device/tool: Playwright Chromium (SwiftShader WebGL), iPhone UA, 390×844 CSS px, DPR 2,
mobile + touch, both `light` and `dark` themes. No local build or dev server was used.

Method: `qa/989-spanish/walk.mjs` walked Network, Live, Go, Key (weekday daytime, weekday
evening, Saturday and Live), search with results and with no matches, Union Station
station/stop/route cards, route 15 alerts/vehicles/vehicle card, HOP route card, load
details, search/route-stops/departures/live-stream/Go failures, startup module failure,
and no-WebGL. It recorded visible text, attributes and `.sr` text, checked controls for
clipping/wrapping, and saved PNGs for the cited findings. Raw results are in
`results.json`; the run summary is in `run.log`.

Totals: 56 screens (including light/dark duplicates), 2,495 recorded strings, 232 finding
matches, 0 clipped/wrapped controls. RTD route names, stop names, alert text and times
are data and were not treated as translation faults.

## Faults found (both themes unless noted)

### 1. Key panel: time chooser and status line

| Screen | Observed text | lang.js key / source | Capture |
| --- | --- | --- | --- |
| Key, weekday daytime / Saturday / evening | `Showing Entre semana, 9am a 3pm`; `Showing Sábado, 9am a 3pm`; `Showing Weekday evenings, 7 a 10pm` | **None** for `Showing`. `main.js:1736` prepends `Showing` to `timeLabel`; `lang.js` has no `Showing` entry/pattern, so only the weekday/Saturday fragments inside it translate. `#say` also keeps this English text after a time is chosen. | `captures/key-top-light.png`, `key-top-dark.png`, `key-saturday-light.png`, `key-saturday-dark.png`, `key-evening-light.png`, `key-evening-dark.png` |
| Key, all times | `Show Entre semana, 9am a 3pm`; `Show Weekday evenings, 7 a 10pm`; `Show Sábado, 9am a 3pm`; `Show Domingo, 9am a 3pm` (button `aria-label`) | **None** for `Show`. `main.js:1764` builds ``Show ${timeLabel(...)}``; `lang.js` has no `Show` entry/pattern. | same Key captures |
| Key, all times | `Weekday daytime`, `Weekday evenings` (chooser buttons) | **None**. `times.js:28-31` `NAMES`; `lang.js` has `Weekdays`, `Saturday`, `Sunday`, but no `Weekday daytime` / `Weekday evenings`. | same Key captures |
| Key, all times | `Time of service shown` (`#key-times` `aria-label`) | **None**. Static `index.html:602`; `lang.js` has no entry for this phrase. | `captures/key-top-light.png`, `key-top-dark.png` |
| Key while Live is on | `En vivo, next 90 minutes` | **Partial**: `PATTERNS` `/^Live, (.+)$/` (`lang.js:266`) translates `Live,` to `En vivo,`, but `next 90 minutes` is a literal in `main.js:1735` and has no entry/pattern. | `captures/key-live-light.png`, `key-live-dark.png` |

### 2. Key panel: legend wording moved ahead of lang.js keys

| Screen | Observed text | lang.js key / source | Capture |
| --- | --- | --- | --- |
| Key marks | `Bright dashes down a bus line` | **None** for the current string. `lang.js:167` still has the older `Pale dashes down a bus line` (`key.js:127` now says `Bright`). | `captures/key-marks-light.png`, `key-marks-dark.png` |
| Key marks | `an express or airport bus that runs often, over its solid line — the dashes end where that bus thins out` | **None** for the full sentence. `lang.js:168` has only the older shorter `an express or airport bus that runs often`; the longer current string in `key.js:128-129` does not match it. | same `key-marks` captures |
| Key part-time section | `Dashed or dotted wherever you are.` and, on Saturday/evening, `Dashed or dotted wherever you are. A street with no bus at this time is a faint hairline.` | **None**. `lang.js:182` still translates the older `Drawn this way only far out. Close in, these are plain thin lines like the quietest buses above.`; `key.js:198-199` now uses the new wording. | `captures/key-marks-light.png`, `key-marks-dark.png`, `key-saturday-marks-light.png`, `key-saturday-marks-dark.png` |
| Key Saturday/evening | `A few trips at this time` | **None**. `lang.js:71` has `A few trips a day` and `lang.js:101` has `A few trips`; `key.js:206` says `A few trips at this time` at non-weekday times. | same `key-saturday-marks` captures |
| Key, Other agencies section | `Other agencies’ buses`; `Drawn like RTD’s buses of the same frequency, but run by another agency — not RTD.`; `operated by Via Mobility Services` | **None**. `key.js:214-218`; `lang.js` has no entries/pattern for this section (only the operator name itself is data). | `captures/key-agencies-light.png`, `key-agencies-dark.png` |

### 3. Station, stop, route and vehicle cards

| Screen | Observed text | lang.js key / source | Capture |
| --- | --- | --- | --- |
| Union Station station card | `every 30 min` (dark pass also showed `every 60 min`) | **None**. `panel/departures.js:221` emits lowercase `every ${row.every} min`; `lang.js` patterns/fragments only match capitalised `Every N min` (`lang.js:259-263`, `364-365`). | `captures/station-card-light.png`, `station-card-dark.png` |
| Station card, live times | `, live` screen-reader text inside each live `<time>` | **None**. `panel/departures.js:221` emits `<span class="sr">, live</span>`; no `lang.js` entry/fragment for `, live` (only `live` as a standalone word). | same station-card captures |
| Stop card (#33646) | `Last trip tonight: a Free MallRide Civic Center, 11:55pm` | **None**. `panel/departures.js:186-187` `lastTripHtml` (and `193-194` `lastTripSaid`); no `lang.js` entry/pattern. | `captures/stop-card-light.png`, `stop-card-dark.png` |
| Stop card, screen reader | `Union Station. Bus stop 33646, Hacia el sur. Ruta FreeRide` | **None** for the composed `.sr` announcement. `say.js` `cardSaid` joins with `. ` and converts `·` to `, `; `lang.js` patterns only match `^Bus stop ... · Direction` / `^Bus stop ...` (`lang.js:293-294`), so `Bus stop` survives in the sentence. | same stop-card captures (DOM `.sr` text recorded in `results.json`) |
| Route 15 card, alerts section | `Alerts` | **None**. `panel/alerts.js:59` heading and `:65` spoken prefix; `lang.js` has `Service alert`, `Alert details`, `RTD alert` only. | `captures/route-card-light.png`, `route-card-dark.png`, `route-more-light.png`, `route-more-dark.png`; also `route-stops-error` results (dark station card snapshot showed the same heading) |
| Route 15 card, vehicles section | `Vehicles now`; `and 6 more` (light) / `and 5 more` (dark) | **None** for `Vehicles now` (`main.js:1205`) or `and N more` (`main.js:1205`). `lang.js:308` only matches the longer `and N more routes in the next N hours`. | `captures/route-card-light.png`, `route-card-dark.png`, `route-more-light.png`, `route-more-dark.png` |
| Route card screen reader | `Ruta 15 resaltada, el resto atenuado. Route. Bus. Ruta 15` | **None** for the composed `#say` sentence. `Route` and `Bus` both have `lang.js` entries, but `say.js` compositions use `. Route. Bus.` and are not covered by a pattern/fragment. | `route-stops-error` results (DOM `.sr` text in `results.json`) |
| Vehicle card | `Hacia el norte next stop Colfax Station` (light); `Hacia el oeste next stop Colfax Station` (dark); `.sr`: `Ruta 15. Hacia el norte · next stop Colfax Station` | **None** for `next stop` / `Next stop`. `panel/vehicle.js:49`; `lang.js` has no entry. | `captures/vehicle-card-light.png`, `vehicle-card-dark.png` |
| Vehicle card, follow-up capture | `Hacia el oeste · next stop Union Station Gate B14 · 1 min late · Many seats available` | **None** for `N min late` / `N min early` / `On time` (`panel/vehicle.js:38`) or occupancy words `Empty`, `Many seats available`, `Few seats available`, `Standing room only`, `Crushed standing room only`, `Full`, `Not accepting passengers` (`panel/vehicle.js:22-31`). No `lang.js` entries. | `captures/vehicle-card-delay-light.png` (targeted follow-up tap on route 15 Live, same live build; the main walk's random vehicle snapshot showed only `next stop`) |
| HOP route card, operator line | `City of Boulder service, operated by Via Mobility Services — not RTD` | **None** for the template `… service, operated by … — not RTD` (`panel/route.js:68`). The agency/operator names are data and stay as data; `lang.js` has no entry/pattern for the surrounding words. | `captures/hop-route-light.png`, `hop-route-dark.png` |
| HOP route card, link text | `The HOP on the City of Boulder’s site` | **None**. `panel/route.js` uses data-provided `urlText` when present; `lang.js` only translates the fallback `Timetable on RTD’s site` (`lang.js:108`). This is a data-provided label, noted for a product decision (translate the link wording or use the translated fallback). | same `hop-route` captures |

### 4. Load details build line

| Screen | Observed text | lang.js key / source | Capture |
| --- | --- | --- | --- |
| Load details dialog | `Compilación: c7dce1e (uncommitted)` | **None** for `(uncommitted)`. `loadlog.js:180` appends the literal English suffix when the manifest is dirty; `lang.js` has no entry/fragment (its `unknown` fragment does not cover `uncommitted`). | `captures/load-details-build-light.png`, `load-details-build-dark.png` |

### 5. Startup module failure leaves the page English

When `/js/sheets/first.js` fails to load, the page never runs `installLanguage()` (it is
called at `sheets/main.js:14,17` inside the bundle that failed; `index.html:886` imports
that bundle). The visible error shell therefore stays English in Spanish mode: 22
strings were matched on both themes, including `Search the map`, `Search routes,
stations, places`, `List what's in view`, `Key`, `Map mode`, `Network`, `Live`, `Go`,
`Show my location`, `Show whole district`, `Zoom in`, `Dark mode`, `Unofficial. Data:
RTD`, `Details`, and `The map couldn’t load. Reload the page to try again.`. `lang.js`
already has translations for these words, including the error sentence (`lang.js:16-23`,
`234`), so the fault is that language installation is tied to the map module bundle.

Capture: `captures/startup-error-light.png`, `captures/startup-error-dark.png`.
Reproduction: block `**/js/sheets/first.js`, load `/?lang=es`.

## Screens that passed (both themes)

- Network opening: 31 strings, no findings, no layout issues (search, mode buttons,
  Key/theme/locate/zoom controls, footer and credit).
- Search results for `Union` and no-match search: visible search UI clean; the only
  finding on these screens is the stale screen-reader `#say` text left by the Key time
  chooser (`Showing ...`), covered above.
- Live mode: status and controls translated (`En vivo, ahora mismo`), no findings.
- Go mode with geolocation granted: `A tu alrededor`, heading counts and nearby alerts
  translated, no findings.
- Error states: search failure (`La búsqueda no se carga. Revisa tu conexión e inténtalo
  otra vez.`), departures failure (`Los horarios de salida no se cargan. Revisa tu
  conexión.`), live-stream failure (`Las posiciones en vivo no se cargan ahora.`) and Go
  stop-list failure (`Ir no puede leer la lista de paradas ahora. Toca Ir para
  reintentar.`) are translated. Route-stops failure shows the translated card message
  (`Las paradas no se cargan. Toca esta línea otra vez para reintentar.`); its route
  card still carries the `Alerts`/`Route. Bus.` findings above.
- No-WebGL startup: translated WebGL message and `rtd-denver.com` link, no findings.
- Route 15 card and HOP card core content (route name, frequency, departures, weekday
  rows, close button, `Cada N min`) translated; only the specific strings listed above
  remain English.
- No clipped or wrapped controls were detected in either theme after 390×844 checks.
  Long paragraphs (`Last trip tonight`, HOP operator line, vehicle detail) wrap naturally
  without clipping.

## Proposed GitHub issue (not posted)

**Title:** Spanish: translate remaining Key, card, vehicle, load-details and startup-error strings

**Body:**

> Walking the live map in Spanish (`?lang=es`) on 2026-12-20 (deploy manifest commit
> `c7dce1e53deaa76d647102cbbe565e1eb7676f34`, main, dirty; 390×844 Playwright Chromium,
> light and dark) found the interface mostly translated, but the following strings
> remain English. RTD route/stop/alert data is excluded as data.
>
> Evidence and captures: `qa/989-spanish/REPORT.md`, `qa/989-spanish/results.json`,
> `qa/989-spanish/captures/`, script `qa/989-spanish/walk.mjs`.
>
> **Key panel**
> - Time chooser: `Showing …` line (`Showing Entre semana…`, `Showing Sábado…`,
>   `Showing Weekday evenings…`), `Show …` aria-labels, `Weekday daytime` /
>   `Weekday evenings` buttons, `Time of service shown` aria-label, and the Live status
>   `En vivo, next 90 minutes` (partial `Live,` translation leaves `next 90 minutes`).
>   `Showing`/`Show` are assembled in `main.js` around `timeLabel`; `times.js` has the
>   English names; none have complete `lang.js` entries.
> - Legend wording drift: `Bright dashes down a bus line` and its longer express/airport
>   subtitle, `Dashed or dotted wherever you are.` (and the Saturday/evening longer
>   sentence), `A few trips at this time`, and the entire `Other agencies’ buses` section
>   including `Drawn like RTD’s buses of the same frequency, but run by another agency —
>   not RTD.` and `operated by …`. `lang.js` has stale keys (`Pale dashes…`, the older
>   short express subtitle, `Drawn this way only far out…`, only `A few trips a day`) and
>   no entries for the new wording.
>
> **Cards**
> - Station card: `every N min` (lowercase `every` does not match capitalised patterns) and
>   screen-reader `, live`.
> - Stop card: `Last trip tonight: …` (visible and spoken) and screen-reader
>   `Union Station. Bus stop 33646, Hacia el sur…` (`cardSaid` joins with `, ` instead of
>   the `·` the lang.js pattern expects).
> - Route card: `Alerts`, `Vehicles now`, `and N more`, and the screen-reader
>   `Route. Bus.` fragment.
> - Vehicle card: `next stop`, `N min late` / `N min early` / `On time`, and occupancy
>   words (`Empty`, `Many seats available`, etc.) have no `lang.js` entries.
> - HOP route card: `City of Boulder service, operated by Via Mobility Services — not RTD`
>   template, and the data-provided link label `The HOP on the City of Boulder’s site`
>   (needs a decision: translate the link wording or use the translated RTD fallback).
>
> **Load details**
> - `Compilación: c7dce1e (uncommitted)` leaves `(uncommitted)` English
>   (`loadlog.js:180`); add a lang.js entry/fragment.
>
> **Startup failure**
> - Blocking `/js/sheets/first.js` leaves the entire error shell English even with
>   `?lang=es` (`Search the map`, `Key`, `Network`, `Live`, `Go`, `Dark mode`, `The map
>   couldn’t load…`, etc.). `installLanguage()` runs inside the failed map bundle; language
>   setup should still run so startup errors and controls are translated. This is the
>   highest-impact fault because no Spanish is shown at all.
>
> **Acceptance:** all listed interface strings translate in both themes; the stale legend
> keys are refreshed or the strings are reworded; startup failure with `?lang=es` shows
> Spanish chrome and error text; walk script reports no untranslated strings in these
> areas (RTD data excluded). No fixes were made in this issue.

## Proposed #989 comment (not posted)

> Spanish walk of the live map recorded on `c7dce1e` (main, dirty; 2026-12-20, 390×844
> Chromium, light/dark). Everything is in `qa/989-spanish/`: `REPORT.md`, `results.json`,
> `run.log`, `walk.mjs` and 31 cited PNGs. Main chrome, search, Live, Go, error cards and
> no-WebGL are fully translated; grouped issue proposal covers Key time/legend wording, card
> strings, vehicle details, HOP operator/link text, `(uncommitted)` in load details, and
> the startup module failure that leaves the page English. No fixes made and nothing
> posted.
