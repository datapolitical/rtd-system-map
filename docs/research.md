## Why: the research behind these choices

- **Maps come before trip planners.** People look for transit information only
  once they already consider transit an option (Farag & Lyons, 2010, 2012).
  Trip planners answer a question you already have. A map shows what is
  possible, which is how people find the question (Wessel, *Human Transit*).
- **Frequency is the most useful thing a map can show.** In a Vienna
  experiment, maps showing service frequency helped most on trips with
  transfers, especially for novices; real-time positions helped most on simple
  trips (Hochmair). Frequent-network maps show *when* service exists, not just
  *where* (Walker). RTD's current map draws a route that comes every 10
  minutes exactly like one that runs four times a day.
- **Maps strongly shape decisions.** London riders weighted Tube map distance
  twice as heavily as actual travel time (Guo, 2011). Redrawing one transfer
  on the Paris RER map reversed riders' choices, and about a third misread
  transfers (Grison et al., 2022). Clutter and ambiguous drawing cause wrong
  choices.
- **Whole-network bus maps are cluttered for local questions.** Riders find
  them a useful reference but hard to read for "what's near me" (UK suburban
  bus map research, 1982). Maps of a single stop's service improved accuracy
  and speed (Evans, 2009).
- **Live data helps, modestly.** Real-time arrivals cut perceived and actual
  waits (Watkins et al., 2011, Seattle: 7.5 vs 9.9 minutes perceived) and
  raised bus ridership about 2% (Brakewood et al., 2015, NYC; Tang &
  Thakuriah, 2012, Chicago). Worth having, but it is a layer, not the product.
- **Preference is not performance.** The most popular map designs in Maxwell
  Roberts's studies caused the most journey-planning errors, and users did not
  notice. We validate with task tests, not opinion.
- **A typical-weekday map overstates service at night and on weekends.**
  Counted from RTD's schedule (November 2026 feed) by departures in one hour at each
  route's busiest stop, about 125 routes in all:

  | When | Every 15 min or better | Not running |
  |---|---|---|
  | Weekday 7am | 32 (7 of them rail) | 16 |
  | Weekday noon | 27 (7 rail) | 19 |
  | Weekday 6pm | 22 (5 rail) | 16 |
  | Weekday 9pm | 5 (no rail) | 44 |
  | Weekday 11pm | 2 | 65 |
  | Saturday noon | 20 (7 rail) | 26 |
  | Sunday noon | 16 (7 rail) | 37 |
  | Sunday 9pm | 2 | 55 |

  A rider at a stop at 9pm, shown the noon map, sees 22 frequent lines that
  aren't. That's why Live exists, and why the full map labels its frequencies
  "weekdays 9 to 3".
- **Other agencies' maps name what they draw** (survey, 2026-11-01, region
  to street zoom, phone and desktop):
  - **TransLink** (Vancouver): shows only rapid lines at region zoom. At city
    zoom it repeats every route's number along its line and names every
    station. At street zoom it shows every stop with its stop number.
  - **RTD's own map** names each rail line along it at region zoom ("A-Line").
  - **Google** draws rail only, but fills the map with places: neighborhoods,
    hospitals, malls, the zoo.
  - **TriMet** opens on downtown with vehicles moving live.
  - **Metro Transit** (Minneapolis) shows every route number at once, which
    is unreadable.
  - **MTA** has retired its live subway map.

  Our V2 drew lines one or two zoom levels before naming them. On the opening
  view no line, station, or airport was named, which is why it felt like it
  said less than it should.

Links are in [Sources](#sources).

