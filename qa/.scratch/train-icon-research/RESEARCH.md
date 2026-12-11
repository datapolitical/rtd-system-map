# How others draw live rail vehicles (issue #385), 2026-12-10

"Read" = the page text said it (fetched or quoted in search results). "Not stated" = the page was
read and does not say. Nothing below comes from my own sight of the apps: no app was run, so every
shape/colour/size cell is "not stated" unless a page said it. Where I name a design idea beyond
that, it is marked INFERRED and is my own judgment, not an observed fact.

| Source | Shape | Direction cue | Colour / size / label | Stacks, dense areas | Vehicle vs. station/route mark |
|---|---|---|---|---|---|
| [Citymapper, Live Muni](https://citymapper.com/news/563/live-muni-on-the-map) | "icons" on list+map after tapping a route | not stated | not stated; tap shows last-updated time | not stated | not stated |
| [Moovit via TechCrunch](https://techcrunch.com/2022/11/29/moovit-users-can-now-track-transit-vehicles-on-map-in-real-time/) | icon that "moves along the map" (a reader calls it a "little bus icon") | not stated | not stated; last-updated time | several lines at once; no detail | not stated |
| [MBTA Subway Real-Time, Harvard (unofficial)](https://mbta.sites.fas.harvard.edu/T/subway-map.html) | marker | optional "train heading arrow" toggle | optional "verbose marker labels": destination, sign, direction, car number or route | "red clusters of markers" when too many trains are close; click to zoom | stations not described |
| [MBTA Transit Tracker (third party)](https://sconway.github.io/TransitTrackerWebsite) | train icon | "top of the train icon points in the direction the train is traveling" | not stated | not stated | not stated |
| [RTS SmartTraveler help](https://wmb.myrts.com/HelpFiles/RealTimeHelpen-US.htm) | bus icon | "arrowhead that indicates the vehicle's current travel direction" | hover gives vehicle id, route, on time / minutes late | not stated | stops are a "small red dot", selected stop a larger green dot: a vehicle is a different shape and size from a stop |
| [Transit app](https://transitapp.com/) / [help](https://help.transitapp.com/category/83-tracking-your-bus-or-train) | not stated (homepage: "real-time bus and train locations") | not stated | not stated | not stated | not stated |
| [Google Maps: live transit](https://blog.google/products/maps/grab-seat-and-be-time-new-transit-updates-google-maps/) and press ([Tom's Guide](https://www.tomsguide.com/phones/i-just-tried-google-maps-new-bus-tracking-feature-in-the-uk-its-a-good-start-but-theres-room-to-improve)) | not stated | not stated | not stated; Tom's Guide says the UK feature does not show a specific bus's physical spot | not stated | not stated |
| Apple Maps | no source found | | | | |
| SEPTA TrainView, BART, NYC MTA, WMATA, TfL, Swiftly/TransSee, SBB/Trafiklab | pages unreachable (TfL 403, trainfinder DNS error), static, or without a legend in the results; no glyph detail found | | | | |

SEPTA's own wayfinding survey ([public survey results](https://planning.septa.org/initiatives/rail-transit-wayfinding-master-plan/public-survey-results)) found riders had trouble identifying line icons without their colour; seen only as a search-result summary, not read in full. It supports not relying on colour alone to separate a train from a badge.

## What the evidence supports

1. Direction is shown by the vehicle glyph itself (an arrowhead or a heading edge), not by a separate arrow (Harvard MBTA, Transit Tracker, RTS). RTD vehicles carry a bearing, so this is available to us.
2. Vehicles and stops/route marks are told apart by shape and size (RTS: tiny dot vs. vehicle icon). Nothing found says colour alone does it.
3. Dense areas: only the Harvard MBTA map documents clustering. INFERRED: for a phone map where trains must stay visible, a smaller dot at low zoom that grows into the full mark is the lighter alternative.
4. Details such as halo, trail or inverted letters are INFERRED from general map practice, not seen in a source above. I could not verify any live app's glyph; the main apps document the feature but not the drawing.

## Gap

Not confirmed for Transit, Citymapper, Google, Apple, Moovit, SEPTA, BART, MTA, WMATA, TfL, Swiftly, SBB: shape, colour, size, stacks. Seeing them needs the apps or screenshots, which the tools here could not provide.
