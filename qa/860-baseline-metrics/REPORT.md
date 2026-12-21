# 860 Baseline Metrics Report

**Input commit:** c4b3d4da
**Data stamp:** 2026-12-17T05:49:30.244Z
**Generated:** 2026-12-21T06:30:04.507Z

## Summary

- **Lettering plan version:** 2
- **Reference zoom:** 12
- **Drawings:** 8 (zooms 8.75, 10, 11, 12, 13, 14, 15, 16)
- **Total labels:** 9721
- **Total placements (stops):** 19203
- **Conditional placements (shown only while a route is picked):** 316
- **Kinds:** hall-label=2, hall-name=1, line-letter=900, route-end=281, route-list=4374, station-letter=73, station-name=69, street-name=4021

---

## 1. Per-Station Side Changes and Their Reasons

**Total station-name side changes:** 4

| Station | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) | Text |
|---------|-----------|---------|-----------|---------|--------|-----------|------|
| station-name:224:0 | 11 | 12 | top | bottom-right | returns to the side chosen across zooms (bottom-right) at zoom 12 | 108.5 | 60th /
Sheridan-Arvada Gold Strike |
| station-name:225:0 | 11 | 12 | bottom-right | top | returns to the side chosen across zooms (top) at zoom 12 | 94 | Clear Creek / Federal |
| station-name:7:0 | 11 | 12 | top-left | right | returns to the side chosen across zooms (right) at zoom 12 | 205.1 | 40th /
Airport - Gateway Park |
| station-name:89:0 | 8.75 | 10 | top-right | left | returns to the side chosen across zooms (left) at zoom 10 | 153.4 | Union Station |

**All side-bearing kinds side changes:** 4

| Kind | Key | Text | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) |
|------|-----|------|-----------|---------|-----------|---------|--------|-----------|
| station-name | station-name:224:0 | 60th /
Sheridan-Arvada Gold Strike | 11 | 12 | top | bottom-right | returns to the side chosen across zooms (bottom-right) at zoom 12 | 108.5 |
| station-name | station-name:225:0 | Clear Creek / Federal | 11 | 12 | bottom-right | top | returns to the side chosen across zooms (top) at zoom 12 | 94 |
| station-name | station-name:7:0 | 40th /
Airport - Gateway Park | 11 | 12 | top-left | right | returns to the side chosen across zooms (right) at zoom 12 | 205.1 |
| station-name | station-name:89:0 | Union Station | 8.75 | 10 | top-right | left | returns to the side chosen across zooms (left) at zoom 10 | 153.4 |

---

## 2. Visibility (Labels per Zoom)

| Zoom | Total | Carried | Retained | Fresh |
|------|-------|---------|----------|-------|
| 8.75 | 250 | 0 | 0 | 250 |
| 10 | 284 | 9 | 6 | 275 |
| 11 | 336 | 35 | 10 | 301 |
| 12 | 571 | 60 | 12 | 511 |
| 13 | 954 | 289 | 138 | 665 |
| 14 | 2511 | 672 | 362 | 1839 |
| 15 | 4716 | 2091 | 859 | 2625 |
| 16 | 9581 | 4274 | 1742 | 5307 |

---

## 3. Text Changes (Wording Handovers)

**Total text shortenings:** 5

| Kind | Key | From Zoom | To Zoom | Was | Now | Reason |
|------|-----|-----------|---------|-----|-----|--------|
| station-name | station-name:129:0 | 11 | 12 | University of Denver | Univ of Denver | handover: the closer drawing changes the wording at zoom 12 |
| station-name | station-name:182:0 | 12 | 13 | Federal Center | Federal Ctr | handover: the closer drawing changes the wording at zoom 13 |
| station-name | station-name:226:0 | 13 | 14 | Pecos Junction | Pecos Jct | handover: the closer drawing changes the wording at zoom 14 |
| station-name | station-name:234:0 | 13 | 14 | Aurora Metro Center | Aurora Metro Ctr | handover: the closer drawing changes the wording at zoom 14 |
| station-name | station-name:89:0 | 14 | 15 | Union Station | Union Stn | handover: the closer drawing changes the wording at zoom 15 |

---

## 4. Distance Distributions and Maxima

### Overall Move Statistics (all kinds, all zooms)

| Metric | Value (px) |
|--------|------------|
| Count | 528 |
| Min | 1.8 |
| Max | 239.9 |
| Mean | 46.77 |
| Median | 41.6 |
| P90 | 80 |
| P95 | 103.3 |
| P99 | 153.4 |

### By Kind

| Kind | Count | Min | Max | Mean | Median | P90 | P95 | P99 |
|------|-------|-----|-----|------|--------|-----|-----|-----|
| route-list | 8 | 6.1 | 155 | 30.29 | 12.35 | 155 | 155 | 155 |
| station-name | 365 | 1.8 | 205.1 | 44.08 | 40.4 | 72.7 | 85.8 | 152.7 |
| street-name | 155 | 7 | 239.9 | 53.95 | 49.6 | 96.8 | 108.5 | 153.8 |

### Top 10 Largest Moves Per Kind

#### route-list

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| route-list:120,120L | 15 | 155 | 120, 120L |
| route-list:37 | 13 | 21.2 | 37 |
| route-list:15 | 15 | 12.4 | 15 |
| route-list:PD | 15 | 12.4 | PD |
| route-list:93L | 15 | 12.3 | 93L |
| route-list:3,4 | 16 | 12.2 | 3, 4 |
| route-list:PD | 13 | 10.7 | PD |
| route-list:116X,CV,EV | 16 | 6.1 | 116X, CV, EV |

#### station-name

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| station-name:7:0 | 12 | 205.1 | 40th /
Airport - Gateway Park |
| station-name:221:0 | 10 | 175.4 | Denver Airport |
| station-name:89:0 | 10 | 153.4 | Union Station |
| station-name:222:0 | 16 | 152.7 | Wheat Ridge /
Ward Road |
| station-name:89:0 | 15 | 141.5 | Union Stn |
| station-name:59:0 | 16 | 123.2 | Auraria
West Campus |
| station-name:254:0 | 13 | 122.4 | Thornton Crossroads /
104th Ave |
| station-name:224:0 | 16 | 120.6 | 60th /
Sheridan-Arvada Gold Strike |
| station-name:7:0 | 14 | 110.7 | 40th /
Airport - Gateway Park |
| station-name:89:0 | 14 | 110.6 | Union Station |

#### street-name

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| street-name:Washington Ave | 15 | 239.9 | Washington Ave |
| street-name:S Boston St | 15 | 153.8 | S Boston St |
| street-name:Hwy 74 | 16 | 123.3 | Hwy 74 |
| street-name:Main St | 16 | 118.5 | Main St |
| street-name:W Coal Mine Ave | 16 | 117.9 | W Coal Mine Ave |
| street-name:S Buckley Rd | 16 | 113.5 | S Buckley Rd |
| street-name:W Bowles Ave | 16 | 109.4 | W Bowles Ave |
| street-name:Broadway | 16 | 108.5 | Broadway |
| street-name:US 287 | 16 | 107.4 | US 287 |
| street-name:Leetsdale Dr | 16 | 106.4 | Leetsdale Dr |

---

## 5. Street Contacts (Route Lists and Their Street Names)

**Total contacts:** 2269

| Route List | List Text | Street | Zoom | Distance (px) | List Side | Street Side |
|------------|-----------|--------|------|---------------|-----------|-------------|
| route-list:0,0L,3,PD | 0, 0L, 3, PD | S Broadway | 16 | 0 | above | above |
| route-list:0,0L,3L,6,83D,83L,116X,CV,EV,PD | 0, 0L, 3L, 6, 83D, 83L, 116X, CV, EV, PD | Lincoln St | 15 | 0.05 | above | above |
| route-list:0,0L,3L,83,116X,CV,EV,PD | 0, 0L, 3L, 83, 116X, CV, EV, PD | Broadway | 15 | 0.43 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | Broadway | 14 | 0.44 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | Broadway | 15 | 0.44 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | Broadway | 16 | 0.44 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 15 | 0.01 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 16 | 0.01 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | Lincoln St | 16 | 0.06 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 16 | 0 | above | above |
| route-list:0,0L,PD | 0, 0L, PD | S Lincoln St | 16 | 0 | above | above |
| route-list:0,11 | 0, 11 | S Broadway | 16 | 0.01 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.05 | above | above |
| route-list:0 | 0 | S Broadway | 14 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.02 | above | above |
| route-list:0 | 0 | S Broadway | 14 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.03 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.03 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.04 | above | above |
| route-list:0 | 0 | S Broadway | 15 | 0.05 | above | above |
| route-list:0 | 0 | S Broadway | 16 | 0.05 | above | above |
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
| route-list:0B | 0B | S Broadway | 16 | 0.14 | above | above |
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
| route-list:1,10,23 | 1, 10, 23 | Auraria Pkwy | 16 | 0 | above | above |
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
| route-list:10,15,15L | 10, 15, 15L | Colfax Ave | 15 | 0.01 | above | above |
| route-list:10,15,15L | 10, 15, 15L | Colfax Ave | 16 | 0.01 | above | above |
| route-list:10,15,15L | 10, 15, 15L | Colfax Ave | 16 | 0 | above | above |
| route-list:10,40 | 10, 40 | Colorado Blvd | 15 | 0.18 | above | above |
| route-list:10 | 10 | 11th Ave | 14 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0 | above | above |
| route-list:10 | 10 | 9th Ave | 15 | 0.48 | above | above |
| route-list:10 | 10 | 9th Ave | 16 | 0.48 | above | above |
| route-list:10 | 10 | 12th Ave | 16 | 0.03 | above | above |
| route-list:10 | 10 | 12th Ave | 16 | 0.04 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.04 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.02 | above | above |
| route-list:10 | 10 | 12th Ave | 14 | 0.01 | above | above |
| route-list:10 | 10 | 12th Ave | 15 | 0.01 | above | above |
| route-list:10 | 10 | 12th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 14 | 0.05 | above | above |

... and 2169 more

---

## 6. Across-Street Associations (Opposite Sides of Same Street)

**Total associations:** 493

| Street | Zoom | Label A (Kind, Key, Side) | Label B (Kind, Key, Side) | Distance (px) |
|--------|------|---------------------------|---------------------------|---------------|
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,AB,BOLT,FF, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,BOLT, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205, above | 0.02 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:AB,FF, above | 0.01 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,AB,BOLT,FF, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,BOLT, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205, above | 0.02 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:AB,FF, above | 0.01 |
| 28th St | 15 | street-name, street-name:28th St, below | route-list, route-list:205,BOLT, above | 0 |
| 28th St | 15 | street-name, street-name:28th St, below | route-list, route-list:205, above | 0.02 |
| 28th St | 15 | street-name, street-name:28th St, below | route-list, route-list:AB,FF, above | 0.01 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,AB,BOLT,FF, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205,BOLT, above | 0 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:205, above | 0.02 |
| 28th St | 16 | street-name, street-name:28th St, below | route-list, route-list:AB,FF, above | 0 |
| 33rd Pl | 16 | street-name, street-name:33rd Pl, below | route-list, route-list:37, above | 0.01 |
| 36th Ave | 15 | street-name, street-name:36th Ave, above | route-list, route-list:65, below | 0 |
| 36th Ave | 16 | street-name, street-name:36th Ave, above | route-list, route-list:65, below | 0 |
| 36th Ave | 16 | street-name, street-name:36th Ave, above | route-list, route-list:65, below | 0.01 |
| 36th Ave | 16 | street-name, street-name:36th Ave, above | route-list, route-list:65, below | 0 |
| Bannock St | 16 | street-name, street-name:Bannock St, above | route-list, route-list:52, below | 0 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,3L,83,116X,CV,EV,PD, above | 0.02 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,PD, above | 0.03 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,HOP,SKIP, above | 0.39 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,SKIP, above | 0.38 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.4 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.41 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.4 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:48,ART, above | 0 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.07 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.05 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:AB,DASH,FF,GS,SKIP, above | 0.36 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.41 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,PD, above | 0.03 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,HOP,SKIP, above | 0.39 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,SKIP, above | 0.38 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.4 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.41 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:48,ART, above | 0 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.06 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.06 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.04 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:AB,Bound,DASH,FF,GS,SKIP, above | 0.37 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:AB,DASH,FF,GS,SKIP, above | 0.36 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.41 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,PD, above | 0.03 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,HOP,SKIP, above | 0.38 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,SKIP, above | 0.38 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.4 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.4 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:48,ART, above | 0 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.06 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.05 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.04 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:AB,Bound,DASH,FF,GS,SKIP, above | 0.37 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:AB,DASH,FF,GS,SKIP, above | 0.36 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.41 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 14 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,PD, above | 0.03 |
| Broadway | 14 | street-name, street-name:Broadway, below | route-list, route-list:204,SKIP, above | 0.43 |
| Broadway | 14 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.41 |
| Broadway | 14 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.07 |
| Broadway | 14 | street-name, street-name:Broadway, below | route-list, route-list:AB,DASH,FF,GS,SKIP, above | 0.36 |
| Broadway | 14 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,3L,83,116X,CV,EV,PD, above | 0.01 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,PD, above | 0.03 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,HOP,SKIP, above | 0.39 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,SKIP, above | 0.38 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.41 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.41 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.4 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:48,ART, above | 0.01 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.08 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.06 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:AB,DASH,FF,GS,SKIP, above | 0.36 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 15 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.43 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:0,0L,PD, above | 0.03 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,HOP,SKIP, above | 0.39 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:204,225,AB,DASH,FF,GS,SKIP, above | 0.38 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.41 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:208,SKIP, above | 0.41 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:48,ART, above | 0.01 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.07 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.06 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:8, above | 0.04 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:AB,Bound,DASH,FF,GS,SKIP, above | 0.37 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:AB,DASH,FF,GS,SKIP, above | 0.36 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.42 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.43 |
| Broadway | 16 | street-name, street-name:Broadway, below | route-list, route-list:SKIP, above | 0.43 |
| CO 42 | 16 | street-name, street-name:CO 42, below | route-list, route-list:228, above | 0 |
| Denver West Pkwy | 16 | street-name, street-name:Denver West Pkwy, below | route-list, route-list:23, above | 0.01 |
| Denver West Pkwy | 16 | street-name, street-name:Denver West Pkwy, below | route-list, route-list:23, above | 0.01 |
| Denver West Pkwy | 16 | street-name, street-name:Denver West Pkwy, below | route-list, route-list:23, above | 0 |
| Denver West Pkwy | 16 | street-name, street-name:Denver West Pkwy, below | route-list, route-list:23, above | 0.01 |

... and 393 more

---

## 7. Selected-State Movement (Conditional Labels)

**Total conditional placements (plan.conditional):** 316

### Conditional Labels per Drawing

| Zoom | Total Labels on Drawing | Conditional (route lists with multiple routes) |
|------|------------------------|-----------------------------------------------|
| 8.75 | 17 | 0 |
| 10 | 58 | 0 |
| 11 | 124 | 0 |
| 12 | 365 | 72 |
| 13 | 634 | 163 |
| 14 | 1996 | 327 |
| 15 | 3801 | 595 |
| 16 | 7852 | 1220 |

---

## 8. Transition Summary (Neighbouring Drawings)

| From -> To | Before | After | Carried | Retained | Moved | Handovers | Gave Way | Added |
|------------|--------|-------|---------|----------|-------|-----------|----------|-------|
| 8.75 -> 10 | 250 | 284 | 9 | 6 | 0 | 0 | 0 | 48 |
| 10 -> 11 | 284 | 336 | 35 | 10 | 0 | 4 | 0 | 67 |
| 11 -> 12 | 336 | 571 | 60 | 12 | 0 | 1 | 0 | 245 |
| 12 -> 13 | 571 | 954 | 289 | 138 | 2 | 7 | 0 | 405 |
| 13 -> 14 | 954 | 2511 | 672 | 362 | 0 | 9 | 0 | 1566 |
| 14 -> 15 | 2511 | 4716 | 2091 | 859 | 110 | 30 | 0 | 2241 |
| 15 -> 16 | 4716 | 9581 | 4274 | 1742 | 129 | 32 | 2 | 4899 |

---

## 9. Street Names Lost Between Drawings

- **Canyon Blvd** at -105.27771, 40.01631, zoom 15 -> 16: no stretch that holds the name comes near enough
- **Colfax Ave** at -104.83020, 39.74039, zoom 15 -> 16: every stretch near it is taken by a route list, a tile edge, a stop's ring; no route list in the way has another legible spot on its line

---

## 10. Overlaps and Faults

- **Overlapping label pairs:** 0 (check:plan passes)
- **Unexplained zoom changes:** 0 (check:plan passes)
- **Unexplained side changes:** 0 (check:plan passes)
- **Structural faults:** 0 (planFaults passes)

---

*Report generated by qa/860-baseline-metrics/generate-report.mjs*
