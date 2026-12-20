# 860 Baseline Metrics Report

**Input commit:** c4b3d4da
**Data stamp:** 2026-12-17T05:49:30.244Z
**Generated:** 2026-12-20T14:41:21.248Z

## Summary

- **Lettering plan version:** 2
- **Reference zoom:** 12
- **Drawings:** 8 (zooms 8.75, 10, 11, 12, 13, 14, 15, 16)
- **Total labels:** 9827
- **Total placements (stops):** 19412
- **Conditional placements (shown only while a route is picked):** 344
- **Kinds:** hall-label=2, hall-name=1, line-letter=899, route-end=280, route-list=4485, station-letter=73, station-name=68, street-name=4019

---

## 1. Per-Station Side Changes and Their Reasons

**Total station-name side changes:** 5

| Station | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) | Text |
|---------|-----------|---------|-----------|---------|--------|-----------|------|
| station-name:177:0 | 10 | 11 | top | bottom | the side chosen across zooms (top) is not clear here; placed bottom | 64.7 | Perry |
| station-name:177:0 | 11 | 12 | bottom | top | returns to the side chosen across zooms (top) at zoom 12 | 61.5 | Perry |
| station-name:224:0 | 11 | 12 | top | bottom-right | returns to the side chosen across zooms (bottom-right) at zoom 12 | 132.3 | 60th / Sheridan-Arvada Gold Strike |
| station-name:225:0 | 11 | 12 | bottom-right | top | returns to the side chosen across zooms (top) at zoom 12 | 94 | Clear Creek / Federal |
| station-name:89:0 | 8.75 | 10 | top-right | left | returns to the side chosen across zooms (left) at zoom 10 | 153.4 | Union Station |

**All side-bearing kinds side changes:** 5

| Kind | Key | Text | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) |
|------|-----|------|-----------|---------|-----------|---------|--------|-----------|
| station-name | station-name:177:0 | Perry | 10 | 11 | top | bottom | the side chosen across zooms (top) is not clear here; placed bottom | 64.7 |
| station-name | station-name:177:0 | Perry | 11 | 12 | bottom | top | returns to the side chosen across zooms (top) at zoom 12 | 61.5 |
| station-name | station-name:224:0 | 60th / Sheridan-Arvada Gold Strike | 11 | 12 | top | bottom-right | returns to the side chosen across zooms (bottom-right) at zoom 12 | 132.3 |
| station-name | station-name:225:0 | Clear Creek / Federal | 11 | 12 | bottom-right | top | returns to the side chosen across zooms (top) at zoom 12 | 94 |
| station-name | station-name:89:0 | Union Station | 8.75 | 10 | top-right | left | returns to the side chosen across zooms (left) at zoom 10 | 153.4 |

---

## 2. Visibility (Labels per Zoom)

| Zoom | Total | Carried | Retained | Fresh |
|------|-------|---------|----------|-------|
| 8.75 | 250 | 0 | 0 | 250 |
| 10 | 285 | 9 | 6 | 276 |
| 11 | 330 | 33 | 9 | 297 |
| 12 | 579 | 56 | 12 | 523 |
| 13 | 970 | 302 | 140 | 668 |
| 14 | 2541 | 688 | 364 | 1853 |
| 15 | 4786 | 2116 | 887 | 2670 |
| 16 | 9671 | 4357 | 1785 | 5314 |

---

## 3. Text Changes (Wording Handovers)

**Total text shortenings:** 5

| Kind | Key | From Zoom | To Zoom | Was | Now | Reason |
|------|-----|-----------|---------|-----|-----|--------|
| station-name | station-name:182:0 | 12 | 13 | Federal Center | Federal Ctr | handover: the closer drawing changes the wording at zoom 13 |
| station-name | station-name:222:0 | 8.75 | 10 | Wheat Ridge / Ward Road | Wheat Ridge / Ward Rd | handover: the closer drawing changes the wording at zoom 10 |
| station-name | station-name:226:0 | 13 | 14 | Pecos Junction | Pecos Jct | handover: the closer drawing changes the wording at zoom 14 |
| station-name | station-name:234:0 | 13 | 14 | Aurora Metro Center | Aurora Metro Ctr | handover: the closer drawing changes the wording at zoom 14 |
| station-name | station-name:89:0 | 14 | 15 | Union Station | Union Stn | handover: the closer drawing changes the wording at zoom 15 |

---

## 4. Distance Distributions and Maxima

### Overall Move Statistics (all kinds, all zooms)

| Metric | Value (px) |
|--------|------------|
| Count | 525 |
| Min | 1.8 |
| Max | 20619.8 |
| Mean | 88.41 |
| Median | 42.7 |
| P90 | 84.9 |
| P95 | 109.6 |
| P99 | 175.4 |

### By Kind

| Kind | Count | Min | Max | Mean | Median | P90 | P95 | P99 |
|------|-------|-----|-----|------|--------|-----|-----|-----|
| route-list | 10 | 6.1 | 53 | 21.93 | 17 | 40.3 | 53 | 53 |
| station-name | 368 | 1.8 | 185.6 | 47.26 | 41.75 | 81.5 | 105.9 | 153.4 |
| street-name | 147 | 12.4 | 20619.8 | 195.94 | 50.1 | 95.7 | 116.2 | 281.6 |

### Top 10 Largest Moves Per Kind

#### route-list

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| route-list:6,15,15L,16 | 13 | 53 | 6, 15, 15L, 16 |
| route-list:38 | 15 | 40.3 | 38 |
| route-list:80 | 14 | 29.4 | 80 |
| route-list:37 | 13 | 21.2 | 37 |
| route-list:7,12,ART | 14 | 20.8 | 7, 12, ART |
| route-list:AT | 16 | 13.2 | AT |
| route-list:PD | 15 | 12.4 | PD |
| route-list:120,120L | 15 | 12.3 | 120, 120L |
| route-list:PD | 13 | 10.6 | PD |
| route-list:116X,CV,EV | 16 | 6.1 | 116X, CV, EV |

#### station-name

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| station-name:251:0 | 12 | 185.6 | 48th Ave / Brighton Blvd
Nat'l Western Ctr |
| station-name:89:0 | 15 | 178.4 | Union Stn |
| station-name:221:0 | 10 | 175.4 | Denver Airport |
| station-name:89:0 | 10 | 153.4 | Union Station |
| station-name:222:0 | 16 | 152.7 | Wheat Ridge /
Ward Road |
| station-name:224:0 | 16 | 135.6 | 60th / Sheridan-Arvada Gold Strike |
| station-name:87:0 | 12 | 132.8 | Ball Arena / Elitch Gardens |
| station-name:224:0 | 12 | 132.3 | 60th / Sheridan-Arvada Gold Strike |
| station-name:87:0 | 14 | 127.3 | Ball Arena /
Elitch Gardens |
| station-name:59:0 | 16 | 123.2 | Auraria
West Campus |

#### street-name

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| street-name:Walnut St | 15 | 20619.8 | Walnut St |
| street-name:W 8th Ave | 15 | 281.6 | W 8th Ave |
| street-name:Washington Ave | 15 | 239.9 | Washington Ave |
| street-name:S Boston St | 15 | 153.8 | S Boston St |
| street-name:Hwy 74 | 16 | 123.3 | Hwy 74 |
| street-name:Main St | 16 | 118.5 | Main St |
| street-name:Mississippi Ave | 16 | 118.3 | Mississippi Ave |
| street-name:Broadway | 16 | 116.2 | Broadway |
| street-name:S Buckley Rd | 16 | 113.5 | S Buckley Rd |
| street-name:US 287 | 16 | 107.4 | US 287 |

---

## 5. Street Contacts (Route Lists and Their Street Names)

**Total contacts:** 2288

| Route List | List Text | Street | Zoom | Distance (px) | List Side | Street Side |
|------------|-----------|--------|------|---------------|-----------|-------------|
| route-list:0,0L,3,PD | 0, 0L, 3, PD | S Broadway | 16 | 0 | above | above |
| route-list:0,0L,3L,6,83D,83L,116X,CV,EV,PD | 0, 0L, 3L, 6, 83D, 83L, 116X, CV, EV, PD | Lincoln St | 15 | 0.05 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 15 | 0.01 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 16 | 0.01 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | Lincoln St | 16 | 0.06 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 16 | 0 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 16 | 0 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.05 | above | above |
| route-list:0 | 0 | S Broadway | 14 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 14 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.03 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.03 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.05 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.05 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.03 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 14 | 0.1 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 15 | 0.1 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 16 | 0.1 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 15 | 0.1 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 16 | 0.1 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 16 | 0.11 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 16 | 0.11 | above | above |
| route-list:0B | 0B | S Broadway | 14 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.08 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.08 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.09 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.09 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.12 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.13 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.14 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.13 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.06 | above | above |
| route-list:0B | 0B | S Broadway | 14 | 0.09 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.09 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.09 | above | above |
| route-list:0B | 0B | S Broadway | 14 | 0.12 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.12 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.12 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.07 | above | above |
| route-list:1 | 1 | Knox Ct | 16 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0.02 | above | above |
| route-list:1 | 1 | Knox Ct | 14 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 15 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 16 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 14 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 15 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 16 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 14 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 15 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 15 | 0 | above | above |
| route-list:1 | 1 | W 1st Ave | 15 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 15 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 15 | 0.02 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 14 | 0.04 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 15 | 0.04 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 16 | 0.04 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 16 | 0.05 | above | above |
| route-list:10,15,15L,20,FF | 10, 15, 15L, 20, FF | Colfax Ave | 14 | 0.02 | above | above |
| route-list:10,15,15L,20 | 10, 15, 15L, 20 | Colfax Ave | 16 | 0.02 | above | above |
| route-list:10,15,15L | 10, 15, 15L | Colfax Ave | 15 | 0.01 | above | above |
| route-list:10,15,15L | 10, 15, 15L | Colfax Ave | 16 | 0.01 | above | above |
| route-list:10,15,15L | 10, 15, 15L | Colfax Ave | 16 | 0 | above | above |
| route-list:10,40 | 10, 40 | Colorado Blvd | 15 | 0.18 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.01 | above | above |
| route-list:10 | 10 | 9th Ave | 15 | 0.48 | above | above |
| route-list:10 | 10 | 9th Ave | 16 | 0.48 | above | above |
| route-list:10 | 10 | 12th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 12th Ave | 14 | 0.01 | above | above |
| route-list:10 | 10 | 12th Ave | 15 | 0.01 | above | above |
| route-list:10 | 10 | 12th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.04 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.02 | above | above |
| route-list:10 | 10 | 11th Ave | 14 | 0.05 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.05 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.05 | above | above |
| route-list:10 | 10 | 11th Ave | 14 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 14 | 0.03 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.03 | above | above |

... and 2188 more

---

## 6. Across-Street Associations (Opposite Sides of Same Street)

**Total associations:** 728

| Street | Zoom | Label A (Kind, Key, Side) | Label B (Kind, Key, Side) | Distance (px) |
|--------|------|---------------------------|---------------------------|---------------|
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,AB,BOLT,FF, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,BOLT, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205, above | 0.02 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:AB,FF, above | 0.01 |
| 28th St | 15 | street-name, street-name:28th St, below | route-list, route-list:205,BOLT, above | 0 |
| 28th St | 15 | street-name, street-name:28th St, below | route-list, route-list:205, above | 0.02 |
| 28th St | 15 | street-name, street-name:28th St, below | route-list, route-list:AB,FF, above | 0.02 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,AB,BOLT,FF, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,BOLT, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205, above | 0.02 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:AB,FF, above | 0 |
| 33rd Pl | 16 | street-name, street-name:33rd Pl, below | route-list, route-list:37, above | 0.01 |
| 40th Ave | 15 | street-name, street-name:40th Ave, below | route-list, route-list:24, above | 0.01 |
| 40th Ave | 15 | street-name, street-name:40th Ave, below | route-list, route-list:42,121, above | 0.14 |
| 40th Ave | 15 | street-name, street-name:40th Ave, below | route-list, route-list:42,121, above | 0.14 |
| 40th Ave | 16 | street-name, street-name:40th Ave, below | route-list, route-list:24, above | 0.01 |
| 40th Ave | 16 | street-name, street-name:40th Ave, below | route-list, route-list:42,121, above | 0.14 |
| 40th Ave | 16 | street-name, street-name:40th Ave, below | route-list, route-list:42,121, above | 0.14 |
| 40th Ave | 16 | street-name, street-name:40th Ave, below | route-list, route-list:42,45,121, above | 0.15 |
| 6th Ave | 14 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.08 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.08 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.08 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.04 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.06 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.06 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.07 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.07 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.04 |
| 6th Ave | 14 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.04 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.04 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.04 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.08 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.04 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 14 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.07 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.07 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 14 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.02 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.03 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0 |
| 6th Ave | 14 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 14 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.09 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.09 |
| 6th Ave | 15 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.08 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.08 |
| 6th Ave | 16 | street-name, street-name:6th Ave, above | route-list, route-list:6, below | 0.01 |
| Bannock St | 16 | street-name, street-name:Bannock St, above | route-list, route-list:52, below | 0 |
| Bannock St | 16 | street-name, street-name:Bannock St, above | route-list, route-list:52, below | 0 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.42 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.03 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.03 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.43 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.43 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.42 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.42 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.41 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.41 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.41 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.4 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.4 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.37 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.37 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.37 |
| Broadway | 16 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.36 |
| Broadway | 15 | street-name, street-name:Broadway, above | route-list, route-list:8, below | 0.07 |

... and 628 more

---

## 7. Selected-State Movement (Conditional Labels)

**Total conditional placements (plan.conditional):** 344

### Conditional Labels per Drawing

| Zoom | Total Labels on Drawing | Conditional (route lists with multiple routes) |
|------|------------------------|-----------------------------------------------|
| 8.75 | 17 | 0 |
| 10 | 59 | 0 |
| 11 | 125 | 0 |
| 12 | 380 | 86 |
| 13 | 647 | 186 |
| 14 | 2023 | 341 |
| 15 | 3844 | 647 |
| 16 | 7936 | 1246 |

---

## 8. Transition Summary (Neighbouring Drawings)

| From -> To | Before | After | Carried | Retained | Moved | Handovers | Gave Way | Added |
|------------|--------|-------|---------|----------|-------|-----------|----------|-------|
| 8.75 -> 10 | 250 | 285 | 9 | 6 | 0 | 0 | 0 | 49 |
| 10 -> 11 | 285 | 330 | 33 | 9 | 1 | 4 | 0 | 63 |
| 11 -> 12 | 330 | 579 | 56 | 12 | 0 | 1 | 0 | 260 |
| 12 -> 13 | 579 | 970 | 302 | 140 | 3 | 3 | 0 | 411 |
| 13 -> 14 | 970 | 2541 | 688 | 364 | 2 | 9 | 0 | 1580 |
| 14 -> 15 | 2541 | 4786 | 2116 | 887 | 110 | 36 | 0 | 2288 |
| 15 -> 16 | 4786 | 9671 | 4357 | 1785 | 117 | 32 | 2 | 4926 |

---

## 9. Street Names Lost Between Drawings

- **Colfax Ave** at -104.83020, 39.74039, zoom 15 -> 16: every stretch near it is taken by a route list, a tile edge, a stop's ring; no route list in the way has another legible spot on its line

---

## 10. Overlaps and Faults

- **Overlapping label pairs:** 0 (check:plan passes)
- **Unexplained zoom changes:** 0 (check:plan passes)
- **Unexplained side changes:** 0 (check:plan passes)
- **Structural faults:** 0 (planFaults passes)

---

*Report generated by qa/860-baseline-metrics/generate-report.mjs*
