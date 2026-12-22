# Deep links on the live site

Run 2026-12-22T05:12:46.199Z on a GitHub command job, against the live site (its address is supplied at run time, not kept in the repo).

- Build whose data chose the sample: `860d5892b07c9dca7b7dfdc66cec42ffa6d5001c34775de4f0affa61e429c2f2` (`public/data`, the live build the job checked out).
- Phone profile: Chromium, 390 x 844 CSS px at 2x, touch, light and dark, service workers blocked.
- Sample: 29 links, drawn from `directory.json` and `sheets.json`: 9 rail lines covered by the station sample, 119 routes in the directory.
- A capture is only kept when transit actually drew (rendered transit features > 0).

## Summary

54 of 58 link checks passed (29 links x 2 themes). 4 failed; see the rows marked ❌ and the faults below.

## Stations

A station link is the address of the view (`#zoom/lat/lon`): the address has no station id, so the check is that the station’s drawn mark lands on screen at the centre.

| Link | Target | Light | Dark | What opened | Notes |
| --- | --- | --- | --- | --- | --- |
| `#16/39.77058/-104.97391` | 38th / Blake Station (A) | ✅ [pic](captures/station-38th_Blake_Station-light.png) | ✅ [pic](captures/station-38th_Blake_Station-dark.png) | no card | mark 1 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.82297/-105.02952` | Westminster Station (B) | ✅ [pic](captures/station-Westminster_Station-light.png) | ✅ [pic](captures/station-Westminster_Station-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.74167/-105.01079` | Auraria West Campus Station (C E W) | ✅ [pic](captures/station-Auraria_West_Campus_Station-light.png) | ✅ [pic](captures/station-Auraria_West_Campus_Station-dark.png) | no card | mark 1 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.57907/-104.87678` | Dry Creek Station (E R T) | ✅ [pic](captures/station-Dry_Creek_Station-light.png) | ✅ [pic](captures/station-Dry_Creek_Station-dark.png) | no card | mark 1 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.80517/-105.00501` | Pecos Junction Station (G B) | ✅ [pic](captures/station-Pecos_Junction_Station-light.png) | ✅ [pic](captures/station-Pecos_Junction_Station-dark.png) | no card | mark 1 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.78487/-104.96828` | 48th Ave/Brighton Blvd@Nat'l Western Ctr (N) | ✅ [pic](captures/station-48th_Ave_Brighton_Blvd_Nat_l_Western_Ctr-light.png) | ✅ [pic](captures/station-48th_Ave_Brighton_Blvd_Nat_l_Western_Ctr-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.73472/-105.03990` | Perry Station (W) | ✅ [pic](captures/station-Perry_Station-light.png) | ✅ [pic](captures/station-Perry_Station-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.80681/-104.78402` | 61st / Pena Station (A) | ✅ [pic](captures/station-61st_Pena_Station-light.png) | ✅ [pic](captures/station-61st_Pena_Station-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.74861/-105.00974` | Ball Arena / Elitch Gardens Station (C E) | ✅ [pic](captures/station-Ball_Arena_Elitch_Gardens_Station-light.png) | ✅ [pic](captures/station-Ball_Arena_Elitch_Gardens_Station-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.80395/-105.02334` | Clear Creek / Federal Station (G) | ✅ [pic](captures/station-Clear_Creek_Federal_Station-light.png) | ✅ [pic](captures/station-Clear_Creek_Federal_Station-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.82634/-104.94303` | Commerce City / 72nd Ave (N) | ✅ [pic](captures/station-Commerce_City_72nd_Ave-light.png) | ✅ [pic](captures/station-Commerce_City_72nd_Ave-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.64315/-104.87771` | Dayton Station (R) | ✅ [pic](captures/station-Dayton_Station-light.png) | ✅ [pic](captures/station-Dayton_Station-dark.png) | no card | mark 1 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.67966/-104.93768` | Colorado Station (T) | ✅ [pic](captures/station-Colorado_Station-light.png) | ✅ [pic](captures/station-Colorado_Station-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |
| `#16/39.75360/-105.00067` | Union Station Transit Center (A B C) | ❌ [pic](captures/station-Union_Station_Transit_Center-light.png) | ❌ [pic](captures/station-Union_Station_Transit_Center-dark.png) | no card | the station’s drawn mark was not on screen; no mark; view link: the address carries no station id, so no panel is expected |
| `#16/39.80369/-105.04918` | 60th/Sheridan-Arvada Gold Strike Station (G) | ✅ [pic](captures/station-60th_Sheridan-Arvada_Gold_Strike_Station-light.png) | ✅ [pic](captures/station-60th_Sheridan-Arvada_Gold_Strike_Station-dark.png) | no card | mark 0 px from centre; view link: the address carries no station id, so no panel is expected |

## Bus routes

The address names a route (`#zoom/lat/lon/bus/ROUTE`): the view lands, the route is picked and its card opens with a heading.

| Link | Target | Light | Dark | What opened | Notes |
| --- | --- | --- | --- | --- | --- |
| `#13/39.70500/-104.99444/bus/0` | 0 (frequent) | ✅ [pic](captures/route-0-light.png) | ✅ [pic](captures/route-0-dark.png) | card: “Broadway”; pick bus 0 | clean |
| `#13/39.73947/-105.05365/bus/16` | 16 (frequent) | ✅ [pic](captures/route-16-light.png) | ✅ [pic](captures/route-16-dark.png) | card: “West Colfax Avenue”; pick bus 16 | clean |
| `#13/39.78766/-105.01694/bus/31` | 31 (frequent) | ✅ [pic](captures/route-31-light.png) | ✅ [pic](captures/route-31-dark.png) | card: “Federal Blvd ”; pick bus 31 | clean |
| `#13/39.70947/-104.89060/bus/105` | 105 (frequent) | ✅ [pic](captures/route-105-light.png) | ✅ [pic](captures/route-105-dark.png) | card: “Havana Street”; pick bus 105 | clean |
| `#13/39.88249/-105.05384/bus/FF` | FF (frequent) | ✅ [pic](captures/route-FF-light.png) | ✅ [pic](captures/route-FF-dark.png) | card: “Flatiron Flyer”; pick bus FF | clean |
| `#13/39.60160/-104.99329/bus/0B` | 0B (every30) | ✅ [pic](captures/route-0B-light.png) | ✅ [pic](captures/route-0B-dark.png) | card: “South Broadway”; pick bus 0B | clean |
| `#13/39.66804/-104.95353/bus/24` | 24 (hourly) | ✅ [pic](captures/route-24-light.png) | ✅ [pic](captures/route-24-dark.png) | card: “University Blvd”; pick bus 24 | clean |
| `#13/39.60129/-104.95314/bus/66` | 66 (hourly) | ✅ [pic](captures/route-66-light.png) | ✅ [pic](captures/route-66-dark.png) | card: “Arapahoe Road”; pick bus 66 | clean |
| `#13/39.68283/-104.81947/bus/130` | 130 (every30) | ✅ [pic](captures/route-130-light.png) | ✅ [pic](captures/route-130-dark.png) | card: “Yale / Buckley”; pick bus 130 | clean |
| `#13/39.55752/-104.95461/bus/402L` | 402L (hourly) | ✅ [pic](captures/route-402L-light.png) | ✅ [pic](captures/route-402L-dark.png) | card: “Highlands Ranch Parkway”; pick bus 402L | clean |

## Views

A plain view (`#zoom/lat/lon`): the camera lands at the zoom and centre, and no card opens.

| Link | Target | Light | Dark | What opened | Notes |
| --- | --- | --- | --- | --- | --- |
| `#11/39.75430/-105.00178` | z11 | ✅ [pic](captures/view-z11-light.png) | ✅ [pic](captures/view-z11-dark.png) | no card | clean |
| `#14/39.75430/-105.00178` | z14 | ✅ [pic](captures/view-z14-light.png) | ✅ [pic](captures/view-z14-dark.png) | no card | clean |
| `#16/39.75430/-105.00178` | z16 | ✅ [pic](captures/view-z16-light.png) | ✅ [pic](captures/view-z16-dark.png) | no card | clean |

## An id that names nothing

A route the build does not draw: the page must say so, clearly, instead of showing a blank map.

| Link | Target | Light | Dark | What opened | Notes |
| --- | --- | --- | --- | --- | --- |
| `#14/39.75430/-105.00178/bus/NOPE99` | NOPE99 | ❌ [pic](captures/unknown-NOPE99-light.png) | ❌ [pic](captures/unknown-NOPE99-dark.png) | no card | no message: the card stayed shut; the message does not name NOPE99 |

## Faults

- station Union Station Transit Center: the station’s drawn mark was not on screen (light capture: captures/station-Union_Station_Transit_Center-light.png)

- unknown NOPE99: no message: the card stayed shut (light capture: captures/unknown-NOPE99-light.png)

## Console

No console errors on any link.
