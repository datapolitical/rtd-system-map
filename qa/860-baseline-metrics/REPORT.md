# 860 Baseline Metrics Report

**Input commit:** c4b3d4da
**Data stamp:** 2026-12-17T05:49:30.244Z
**Generated:** 2026-12-19T01:42:57.493Z

## Summary

- **Lettering plan version:** 2
- **Reference zoom:** 12
- **Drawings:** 8 (zooms 8.75, 10, 11, 12, 13, 14, 15, 16)
- **Total labels:** 9688
- **Total placements (stops):** 18080
- **Conditional placements (shown only while a route is picked):** 337
- **Kinds:** hall-label=2, hall-name=1, line-letter=900, route-list=4754, station-letter=73, station-name=68, street-name=3890

---

## 1. Per-Station Side Changes and Their Reasons

**Total station-name side changes:** 6

| Station | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) | Text |
|---------|-----------|---------|-----------|---------|--------|-----------|------|
| station-name:128:0 | 11 | 12 | bottom-left | top-right | returns to the side chosen across zooms (top-right) at zoom 12 | 177.3 | Louisiana / Pearl |
| station-name:177:0 | 10 | 11 | top | bottom | the side chosen across zooms (top) is not clear here; placed bottom | 64.7 | Perry |
| station-name:177:0 | 11 | 12 | bottom | top | returns to the side chosen across zooms (top) at zoom 12 | 61.5 | Perry |
| station-name:222:0 | 8.75 | 10 | right | top | returns to the side chosen across zooms (top) at zoom 10 | 92.2 | Wheat Ridge / Ward Rd |
| station-name:224:0 | 11 | 12 | top | bottom-right | returns to the side chosen across zooms (bottom-right) at zoom 12 | 132.3 | 60th / Sheridan-Arvada Gold Strike |
| station-name:225:0 | 11 | 12 | bottom-right | top | returns to the side chosen across zooms (top) at zoom 12 | 94 | Clear Creek / Federal |

**All side-bearing kinds side changes:** 6

| Kind | Key | Text | From Zoom | To Zoom | From Side | To Side | Reason | Move (px) |
|------|-----|------|-----------|---------|-----------|---------|--------|-----------|
| station-name | station-name:128:0 | Louisiana / Pearl | 11 | 12 | bottom-left | top-right | returns to the side chosen across zooms (top-right) at zoom 12 | 177.3 |
| station-name | station-name:177:0 | Perry | 10 | 11 | top | bottom | the side chosen across zooms (top) is not clear here; placed bottom | 64.7 |
| station-name | station-name:177:0 | Perry | 11 | 12 | bottom | top | returns to the side chosen across zooms (top) at zoom 12 | 61.5 |
| station-name | station-name:222:0 | Wheat Ridge / Ward Rd | 8.75 | 10 | right | top | returns to the side chosen across zooms (top) at zoom 10 | 92.2 |
| station-name | station-name:224:0 | 60th / Sheridan-Arvada Gold Strike | 11 | 12 | top | bottom-right | returns to the side chosen across zooms (bottom-right) at zoom 12 | 132.3 |
| station-name | station-name:225:0 | Clear Creek / Federal | 11 | 12 | bottom-right | top | returns to the side chosen across zooms (top) at zoom 12 | 94 |

---

## 2. Visibility (Labels per Zoom)

| Zoom | Total | Carried | Retained | Fresh |
|------|-------|---------|----------|-------|
| 8.75 | 17 | 0 | 0 | 17 |
| 10 | 64 | 9 | 6 | 55 |
| 11 | 122 | 34 | 9 | 88 |
| 12 | 370 | 56 | 11 | 314 |
| 13 | 777 | 295 | 155 | 482 |
| 14 | 2394 | 699 | 443 | 1695 |
| 15 | 4730 | 2190 | 1089 | 2540 |
| 16 | 9606 | 4524 | 2099 | 5082 |

---

## 3. Text Changes (Wording Handovers)

**Total text shortenings:** 5

| Kind | Key | From Zoom | To Zoom | Was | Now | Reason |
|------|-----|-----------|---------|-----|-----|--------|
| station-name | station-name:182:0 | 12 | 13 | Federal Center | Federal Ctr | handover: the closer drawing changes the wording at zoom 13 |
| station-name | station-name:222:0 | 8.75 | 10 | Wheat Ridge / Ward Road | Wheat Ridge / Ward Rd | returns to the side chosen across zooms (top) at zoom 10; handover: the closer drawing changes the wording at zoom 10 |
| station-name | station-name:226:0 | 13 | 14 | Pecos Junction | Pecos Jct | handover: the closer drawing changes the wording at zoom 14 |
| station-name | station-name:234:0 | 13 | 14 | Aurora Metro Center | Aurora Metro Ctr | handover: the closer drawing changes the wording at zoom 14 |
| station-name | station-name:89:0 | 14 | 15 | Union Station | Union Stn | handover: the closer drawing changes the wording at zoom 15 |

---

## 4. Distance Distributions and Maxima

### Overall Move Statistics (all kinds, all zooms)

| Metric | Value (px) |
|--------|------------|
| Count | 520 |
| Min | 1.1 |
| Max | 20619.8 |
| Mean | 88.1 |
| Median | 42.1 |
| P90 | 90.1 |
| P95 | 111.1 |
| P99 | 176.3 |

### By Kind

| Kind | Count | Min | Max | Mean | Median | P90 | P95 | P99 |
|------|-------|-----|-----|------|--------|-----|-----|-----|
| route-list | 9 | 10.7 | 114.6 | 35.84 | 23 | 114.6 | 114.6 | 114.6 |
| station-name | 368 | 1.1 | 185.6 | 45.25 | 40.4 | 79.3 | 104.7 | 155.6 |
| street-name | 143 | 12.4 | 20619.8 | 201.64 | 50.1 | 107 | 116.2 | 281.6 |

### Top 10 Largest Moves Per Kind

#### route-list

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| route-list:116X,CV,EV | 16 | 114.6 | 116X, CV, EV |
| route-list:6,15,15L,16 | 13 | 53 | 6, 15, 15L, 16 |
| route-list:38 | 15 | 40.3 | 38 |
| route-list:11,21,130 | 14 | 34.2 | 11, 21, 130 |
| route-list:20,28,32,44 | 14 | 23 | 20, 28, 32, 44 |
| route-list:37 | 13 | 21.2 | 37 |
| route-list:AT | 16 | 13.2 | AT |
| route-list:PD | 15 | 12.4 | PD |
| route-list:PD | 13 | 10.7 | PD |

#### station-name

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| station-name:251:0 | 12 | 185.6 | 48th Ave / Brighton Blvd
Nat'l Western Ctr |
| station-name:128:0 | 12 | 177.3 | Louisiana / Pearl |
| station-name:89:0 | 15 | 176.3 | Union Stn |
| station-name:221:0 | 10 | 155.6 | Denver Airport |
| station-name:224:0 | 16 | 135.6 | 60th / Sheridan-Arvada Gold Strike |
| station-name:87:0 | 12 | 132.8 | Ball Arena / Elitch Gardens |
| station-name:224:0 | 12 | 132.3 | 60th / Sheridan-Arvada Gold Strike |
| station-name:87:0 | 14 | 127.3 | Ball Arena /
Elitch Gardens |
| station-name:59:0 | 16 | 123.2 | Auraria
West Campus |
| station-name:59:0 | 15 | 123 | Auraria West Campus |

#### street-name

| Key | Zoom | Move (px) | Text |
|-----|------|-----------|------|
| street-name:Walnut St | 15 | 20619.8 | Walnut St |
| street-name:W 8th Ave | 15 | 281.6 | W 8th Ave |
| street-name:Washington Ave | 15 | 239.9 | Washington Ave |
| street-name:S Boston St | 15 | 153.8 | S Boston St |
| street-name:Tower Rd | 16 | 125.6 | Tower Rd |
| street-name:Main St | 16 | 118.5 | Main St |
| street-name:Mississippi Ave | 16 | 118.3 | Mississippi Ave |
| street-name:Broadway | 16 | 116.2 | Broadway |
| street-name:Valley Pkwy | 16 | 112.8 | Valley Pkwy |
| street-name:S Chambers Rd | 16 | 112.1 | S Chambers Rd |

---

## 5. Street Contacts (Route Lists and Their Street Names)

**Total contacts:** 2361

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
| route-list:0B,66 | 0B, 66 | S Broadway | 15 | 0.11 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 16 | 0.11 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 16 | 0.11 | above | above |
| route-list:0B,66 | 0B, 66 | S Broadway | 16 | 0.11 | above | above |
| route-list:0B | 0B | S Broadway | 14 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.07 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.08 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.08 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.09 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.09 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.12 | above | above |
| route-list:0B | 0B | S Broadway | 15 | 0.13 | above | above |
| route-list:0B | 0B | S Broadway | 16 | 0.13 | above | above |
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
| route-list:1 | 1 | W 1st Ave | 15 | 0.01 | above | above |
| route-list:1 | 1 | W 1st Ave | 15 | 0.02 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0.02 | above | above |
| route-list:1 | 1 | Knox Ct | 16 | 0 | above | above |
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
| route-list:1 | 1 | Knox Ct | 15 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 16 | 0.01 | above | above |
| route-list:1 | 1 | Knox Ct | 15 | 0 | above | above |
| route-list:1 | 1 | W 1st Ave | 15 | 0 | above | above |
| route-list:1 | 1 | W 1st Ave | 16 | 0 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 14 | 0.04 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 15 | 0.04 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 16 | 0.04 | above | above |
| route-list:10,121 | 10, 121 | Peoria St | 16 | 0.04 | above | above |
| route-list:10,15,15L,20,FF | 10, 15, 15L, 20, FF | Colfax Ave | 14 | 0.12 | above | above |
| route-list:10,40 | 10, 40 | Colorado Blvd | 15 | 0.18 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.05 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.03 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.01 | above | above |
| route-list:10 | 10 | 9th Ave | 15 | 0.48 | above | above |
| route-list:10 | 10 | 12th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.04 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.02 | above | above |
| route-list:10 | 10 | 12th Ave | 14 | 0.01 | above | above |
| route-list:10 | 10 | 12th Ave | 15 | 0.01 | above | above |
| route-list:10 | 10 | 12th Ave | 16 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 14 | 0.05 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.05 | above | above |
| route-list:10 | 10 | 11th Ave | 16 | 0.05 | above | above |
| route-list:10 | 10 | 11th Ave | 14 | 0.01 | above | above |
| route-list:10 | 10 | 11th Ave | 15 | 0.01 | above | above |

... and 2261 more

---

## 6. Across-Street Associations (Opposite Sides of Same Street)

**Total associations:** 624

| Street | Zoom | Label A (Kind, Key, Side) | Label B (Kind, Key, Side) | Distance (px) |
|--------|------|---------------------------|---------------------------|---------------|
| 33rd Pl | 16 | street-name, street-name:33rd Pl, below | route-list, route-list:37, above | 0.01 |
| Bannock St | 16 | street-name, street-name:Bannock St, above | route-list, route-list:52, below | 0 |
| Bannock St | 16 | street-name, street-name:Bannock St, above | route-list, route-list:52, below | 0 |
| CO 42 | 16 | street-name, street-name:CO 42, below | route-list, route-list:228, above | 0 |
| Denver West Pkwy | 16 | street-name, street-name:Denver West Pkwy, below | route-list, route-list:23, above | 0.01 |
| Denver West Pkwy | 16 | street-name, street-name:Denver West Pkwy, below | route-list, route-list:23, above | 0 |
| Erie Pkwy | 16 | street-name, street-name:Erie Pkwy, below | route-list, route-list:JUMP, above | 0.01 |
| Erie Pkwy | 16 | street-name, street-name:Erie Pkwy, below | route-list, route-list:JUMP, above | 0 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:105, above | 0.07 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:105, above | 0.06 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.04 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.04 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.12 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.15 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.16 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.15 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.17 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,105, above | 0.05 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40,65, above | 0.02 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,46,105, above | 0.03 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35, above | 0.03 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:105, above | 0.06 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.04 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.04 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.04 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.14 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.16 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.15 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.15 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.12 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.17 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,105, above | 0.05 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40,65, above | 0.02 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,46,105, above | 0.03 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35, above | 0.03 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:105, above | 0.05 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.06 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.1 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.15 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,105, above | 0.03 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 14 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,46,105, above | 0.01 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:105, above | 0.05 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:105, above | 0.04 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.06 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.06 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.11 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.1 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.14 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.1 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.15 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,105, above | 0.03 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40,65, above | 0 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.02 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,46,105, above | 0.01 |
| Hampden Ave | 15 | street-name, street-name:Hampden Ave, below | route-list, route-list:35, above | 0.05 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:105, above | 0.04 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.06 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.06 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:12,35, above | 0.06 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.11 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.14 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.13 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.1 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:133, above | 0.15 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,105, above | 0.03 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40,65, above | 0 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.02 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,40, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35,46,105, above | 0.01 |
| Hampden Ave | 16 | street-name, street-name:Hampden Ave, below | route-list, route-list:35, above | 0.05 |
| Highlands Ranch Pkwy | 15 | street-name, street-name:Highlands Ranch Pkwy, above | route-list, route-list:402L, below | 0.03 |
| Highlands Ranch Pkwy | 16 | street-name, street-name:Highlands Ranch Pkwy, above | route-list, route-list:402L, below | 0.03 |
| Highlands Ranch Pkwy | 15 | street-name, street-name:Highlands Ranch Pkwy, above | route-list, route-list:402L, below | 0.06 |
| Highlands Ranch Pkwy | 16 | street-name, street-name:Highlands Ranch Pkwy, above | route-list, route-list:402L, below | 0.06 |
| Highlands Ranch Pkwy | 15 | street-name, street-name:Highlands Ranch Pkwy, above | route-list, route-list:402L, below | 0.01 |
| Highlands Ranch Pkwy | 16 | street-name, street-name:Highlands Ranch Pkwy, above | route-list, route-list:402L, below | 0.01 |
| Highlands Ranch Pkwy | 15 | street-name, street-name:Highlands Ranch Pkwy, below | route-list, route-list:402L, above | 0.04 |
| Highlands Ranch Pkwy | 15 | street-name, street-name:Highlands Ranch Pkwy, below | route-list, route-list:402L, above | 0.06 |

... and 524 more

---

## 7. Selected-State Movement (Conditional Labels)

**Total conditional placements (plan.conditional):** 337

### Conditional Labels per Drawing

| Zoom | Total Labels on Drawing | Conditional (route lists with multiple routes) |
|------|------------------------|-----------------------------------------------|
| 8.75 | 17 | 0 |
| 10 | 58 | 0 |
| 11 | 125 | 0 |
| 12 | 376 | 89 |
| 13 | 646 | 190 |
| 14 | 2019 | 353 |
| 15 | 3821 | 677 |
| 16 | 7876 | 1314 |

---

## 8. Transition Summary (Neighbouring Drawings)

| From -> To | Before | After | Carried | Retained | Moved | Handovers | Gave Way | Added |
|------------|--------|-------|---------|----------|-------|-----------|----------|-------|
| 8.75 -> 10 | 17 | 64 | 9 | 6 | 0 | 0 | 0 | 47 |
| 10 -> 11 | 64 | 122 | 34 | 9 | 0 | 4 | 0 | 62 |
| 11 -> 12 | 122 | 370 | 56 | 11 | 0 | 1 | 0 | 249 |
| 12 -> 13 | 370 | 777 | 295 | 155 | 3 | 5 | 0 | 412 |
| 13 -> 14 | 777 | 2394 | 699 | 443 | 2 | 9 | 0 | 1626 |
| 14 -> 15 | 2394 | 4730 | 2190 | 1089 | 97 | 40 | 0 | 2376 |
| 15 -> 16 | 4730 | 9606 | 4524 | 2099 | 115 | 22 | 2 | 4899 |

---

## 9. Street Names Lost Between Drawings

- **Colfax Ave** at -104.83020, 39.74039, zoom 15 -> 16: every stretch near it is taken by a route list, a tile edge, a stop's ring; no route list in the way has another legible spot on its line
- **Table Mesa Dr** at -105.23928, 39.98594, zoom 15 -> 16: every stretch near it is taken by a route list, a tile edge, a stop's ring; no route list in the way has another legible spot on its line

---

## 10. Overlaps and Faults

- **Overlapping label pairs:** 0 (check:plan passes)
- **Unexplained zoom changes:** 0 (check:plan passes)
- **Unexplained side changes:** 0 (check:plan passes)
- **Structural faults:** 0 (planFaults passes)

---

*Report generated by qa/860-baseline-metrics/generate-report.mjs*
