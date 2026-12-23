# Route 49 Layer vs GTFS Extent Comparison

## Summary

**Verdict: (b) GTFS runs further — the ArcGIS layer is missing the southern ~9.3 km of Route 49**

Route 49's ArcGIS layer (the map's line source) covers only lat 39.7729–39.8273 (from 40th & Colorado Station north to Commerce City & 72nd Station), while RTD's GTFS shapes run the full route south to Alameda Station at lat 39.7076, roughly **9.3 km further south** than the layer draws.

The issue's premise is **confirmed**, though the issue misidentified the direction: the missing segment is **south** of the drawn portion (toward Alameda Station), not north toward Commerce City. Commerce City is at the northern end (lat 39.825), not the southern end.

---

## Route 49 Extent Comparison

| Source | Lat Range | Lon Range | Length |
|--------|-----------|-----------|--------|
| **ArcGIS layer** (routes.geojson) | 39.7729 – 39.8273 | -104.9436 – -104.9052 | 17.1 km |
| **GTFS shapes** (max extent across all patterns) | **39.7076 – 39.8273** | -105.0002 – -104.9052 | **26.4 km** |
| **Drawn sheet-0** (bus lines) | 39.7751 – 39.8276 | -104.9425 – -104.9095 | 9.8 km |

The ArcGIS layer and drawn sheet both stop at ~40th & Colorado Station (lat 39.773). The GTFS continues south through downtown Denver to Alameda Station (lat 39.708).

---

## GTFS Shape Details for Route 49

Route 49 has 5 shapes in GTFS, falling into two groups:

| Shape ID | Direction | Trips | Headsign | Lat Range | Length |
|----------|-----------|-------|----------|-----------|--------|
| 1342068 | 0 (NB) | 98 | Commerce City & 72nd Ave Stn via 60th & Dahlia | 39.7729 – 39.8273 | 14.4 km |
| 1342069 | 1 (SB) | 96 | 40th & Colorado Stn via 60th & Dahlia | 39.7729 – 39.8273 | 14.1 km |
| 1348364 | 0 (NB) | 6 | Commerce City 72nd Station | 39.7729 – 39.8273 | 14.3 km |
| **1348363** | **0 (NB)** | **99** | **Commerce City 72nd Station** | **39.7076 – 39.8273** | **26.4 km** |
| **1348365** | **1 (SB)** | **99** | **Alameda Station** | **39.7085 – 39.8273** | **25.4 km** |

The **majority of trips** (198 of 398) use the longer shapes (1348363, 1348365) that run the full route from Alameda Station to Commerce City. The shorter shapes only cover the northern segment.

---

## Stops on the Undrawn Southern Segment (lat < 39.773)

The following stops are served by Route 49 trips on the longer shapes but lie south of the ArcGIS layer's extent:

| Stop | Lat | Lon | Notes |
|------|-----|-----|-------|
| Alameda Station Gate E | 39.7087 | -104.9925 | Southern terminus |
| S Bannock St & W Dakota Ave | 39.7091 | -104.9899 | |
| S Cherokee St & W Byers Pl | 39.7126 | -104.9923 | |
| S Cherokee St & W Bayaud Ave | 39.7151 | -104.9921 | |
| S Cherokee St & W Ellsworth Ave | 39.7165 | -104.9921 | |
| W Ellsworth Ave & Galapago St | 39.7166 | -104.9960 | |
| Galapago St & W 2nd Ave | 39.7195 | -104.9963 | |
| Galapago St & W 4th Ave | 39.7228 | -104.9963 | |
| Galapago St & W 5th Ave | 39.7243 | -104.9963 | |
| Galapago St & W 6th Ave | 39.7260 | -104.9963 | |
| W 7th Ave & Galapago St | 39.7274 | -104.9968 | |
| W 7th Ave & Santa Fe Dr | 39.7274 | -104.9984 | |
| Santa Fe Dr & W 8th Ave | 39.7291 | -104.9986 | |
| Santa Fe Dr & W 11th Ave | 39.7339 | -104.9986 | |
| Santa Fe Dr & W 13th Ave | 39.7374 | -104.9986 | |
| Kalamath St & W 14th Ave | 39.7389 | -104.9998 | |
| Stout St & W Colfax Ave | 39.7406 | -104.9998 | |
| Stout St & 14th St | 39.7439 | -104.9955 | |
| Stout St & 16th St | 39.7457 | -104.9931 | |
| Stout St & 18th St | 39.7475 | -104.9907 | |
| Stout St & 19th St | 39.7488 | -104.9891 | |
| Broadway & 21st St | 39.7509 | -104.9873 | |
| Broadway & Curtis St | 39.7533 | -104.9873 | |
| Broadway & Lawrence St | 39.7561 | -104.9873 | |
| Larimer St & 26th St | 39.7584 | -104.9854 | |
| Larimer St & 28th St | 39.7603 | -104.9830 | |
| Larimer St & 30th St | 39.7620 | -104.9807 | |
| Larimer St & 32nd St | 39.7642 | -104.9779 | |
| Larimer St & 34th St | 39.7659 | -104.9758 | |
| Walnut St & 40th St | 39.7721 | -104.9694 | |
| 40th Ave & Williams St | 39.7728 | -104.9654 | |
| 40th Ave & York St | 39.7727 | -104.9602 | |
| 40th Ave & Clayton St | 39.7729 | -104.9552 | |
| 40th Ave & Milwaukee St | 39.7729 | -104.9521 | |
| 40th Ave & Steele St | 39.7728 | -104.9493 | |
| 3600 Block 40th Ave | 39.7728 | -104.9447 | **Layer starts here** |
| 40th & Colorado Station Gate A | 39.7759 | -104.9426 | |

**25 stops** on the southern segment are not drawn on the map.

---

## System-Wide Layer vs GTFS Comparison

The same comparison for **all bus routes** reveals 37 routes where GTFS extends >500 m beyond the ArcGIS layer:

| Route | GTFS Longer | Direction | Gap (km) |
|-------|-------------|-----------|----------|
| 3 | 13.1 | south | 13.1 |
| 7 | 0.5 | north | 0.5 |
| 8 | 16.4 | north | 16.4 |
| 9 | 16.8 | south | 16.8 |
| 10 | 9.3 | north | 9.3 |
| 11 | 35.1 | south | 35.1 |
| 15 | 24.8 | south | 24.8 |
| 23 | 17.2 | north | 17.2 |
| 31 | 22.0 | south | 22.0 |
| **49** | **9.3** | **south** | **9.3** |
| 51 | 33.5 | south | 33.5 |
| 59 | 15.0 | south | 15.0 |
| 65 | 25.3 | south | 25.3 |
| 100 | 10.5 | north | 10.5 |
| 120L | 21.8 | south | 21.8 |
| 121 | 6.8 | north | 6.8 |
| 145X | 30.4 | south | 30.4 |
| 169 | 30.0 | north | 30.0 |
| 169L | 30.9 | south | 30.9 |
| 225 | 18.8 | south | 18.8 |
| A | 36.7 | north | 36.7 |
| AL | 83.8 | south | 83.8 |
| AT | 50.7 | south | 50.7 |
| B | 8.2 | south | 8.2 |
| C | 9.3 | south | 9.3 |
| E | 30.4 | south | 30.4 |
| G | 17.4 | north | 17.4 |
| GS | 44.0 | south | 44.0 |
| JUMP | 14.1 | south | 14.1 |
| LD1 | 65.4 | south | 65.4 |
| LX2 | 58.3 | south | 58.3 |
| MetroRide | 1.5 | south | 1.5 |
| N | 2.7 | south | 2.7 |
| R | 15.8 | south | 15.8 |
| RX | 34.8 | south | 34.8 |
| T | 17.4 | south | 17.4 |
| W | 19.6 | south | 19.6 |

**This is a systemic issue**: the ArcGIS route layer is incomplete for many routes. The build should derive missing stretches from GTFS shapes at build time, per DESIGN.md "Zero maintenance".

---

## Detector Gap: `check:accuracy`

The `npm run check:accuracy` check did **not** flag Route 49's missing 9.3 km. This is a detector gap that must be pinned in `qa/recall/finds.json` before fixing.

The accuracy check should compare each route's drawn extent against its GTFS shape extent and flag when GTFS extends >500 m beyond the layer.