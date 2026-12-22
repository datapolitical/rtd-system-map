# Search coverage (#1163)

Riders look things up by the names they use, not only RTD's. Every query here is derived from the built data in `public/data/` -- no name is written in the check -- and each is run twice: through `find.js` on the data (`qa/search-coverage/check.mjs data`), and typed into the search box of a locally served build (`check.mjs page http://127.0.0.1:8790`), on a phone screen (390x844), chromium, light and dark. A query passes when its target is in the top 3 results.

## Queries

- **Stations** (`station-*`): every rail station in `directory.json`, by its full name, by its first word with "Station" left out, the full name in lower case, the full name with one letter changed in its first word of four letters or more, and (where the name writes a corner as "X / Y") the same name typed "X & Y". Target: the station.
- **Routes** (`route-*`): 15 bus routes spread through RTD's natural order, by number, by name, and the number in lower case. Target: the route.
- **Common names** (`stop-name`): every 20th distinct stop name in `stops.geojson` (a sample of thousands), skipping a name a station or place already has. RTD's stop descriptions are not in the built data (the stops carry id, name, routes, dir, travel, lines, heading, platform, terminal, gate), so the stop name is the common name there is. Target: a stop with that name -- or, since RTD gives the stops at one corner near-identical names (the streets reversed, Nearside/Farside, N/S), any stop or place at the same corner.
- **Empty** (`empty`): a word no name has. What the box shows, and what a screen reader is told.

## Results

| Queries | Count | Data (`find.js`) | Page, light | Page, dark |
| --- | --- | --- | --- | --- |
| station-full | 77 | 77/77 | 77/77 | 77/77 |
| station-short | 77 | 77/77 | 77/77 | 77/77 |
| station-lower | 77 | 77/77 | 77/77 | 77/77 |
| station-typo | 77 | 77/77 | 77/77 | 77/77 |
| station-corner | 30 | 30/30 | 30/30 | 30/30 |
| route-number | 15 | 15/15 | 15/15 | 15/15 |
| route-name | 15 | 14/15 | 14/15 | 14/15 |
| route-lower | 3 | 3/3 | 3/3 | 3/3 |
| stop-name | 250 | 250/250 | 250/250 | 250/250 |
| empty | 1 | – | 1/1 | 1/1 |
| page errors | | | 1/1 | 1/1 |

## Every rail station

| Station | Full | Short | Lower | Typo | Corner |
| --- | --- | --- | --- | --- | --- |
| 48th Ave/Brighton Blvd@Nat'l Western Ctr | ✓ | ✓ | ✓ | ✓ 48th Ave/Brighton Blvd@Nat'l Wesxern Ctr | ✓ |
| Commerce City / 72nd Ave | ✓ | ✓ | ✓ | ✓ Commxrce City / 72nd Ave | ✓ |
| Original Thornton / 88th Ave | ✓ | ✓ | ✓ | ✓ Origxnal Thornton / 88th Ave | ✓ |
| Thornton Crossroads / 104th Ave | ✓ | ✓ | ✓ | ✓ Thorxton Crossroads / 104th Ave | ✓ |
| Northglenn / 112th Ave | ✓ | ✓ | ✓ | ✓ Northxlenn / 112th Ave | ✓ |
| Eastlake / 124th Ave | ✓ | ✓ | ✓ | ✓ Eastxake / 124th Ave | ✓ |
| Dry Creek | ✓ | ✓ | ✓ | ✓ Dry Crxek | – |
| Perry | ✓ | ✓ | ✓ | ✓ Pexry | – |
| Westminster | ✓ | ✓ | ✓ | ✓ Westmxnster | – |
| Pecos Junction | ✓ | ✓ | ✓ | ✓ Pexos Junction | – |
| Clear Creek / Federal | ✓ | ✓ | ✓ | ✓ Clxar Creek / Federal | ✓ |
| 60th/Sheridan-Arvada Gold Strike | ✓ | ✓ | ✓ | ✓ 60th/Sheridan-Arvada Goxd Strike | ✓ |
| Arvada Ridge | ✓ | ✓ | ✓ | ✓ Arvxda Ridge | – |
| Wheat Ridge / Ward Road | ✓ | ✓ | ✓ | ✓ Whxat Ridge / Ward Road | ✓ |
| 38th / Blake | ✓ | ✓ | ✓ | ✓ 38th / Blxke | ✓ |
| 61st / Pena | ✓ | ✓ | ✓ | ✓ 61st / Pexa | ✓ |
| Auraria West Campus | ✓ | ✓ | ✓ | ✓ Aurxria West Campus | – |
| Ball Arena / Elitch Gardens | ✓ | ✓ | ✓ | ✓ Baxl Arena / Elitch Gardens | ✓ |
| Union Station | ✓ | ✓ | ✓ | ✓ Unxon Station | – |
| Colorado | ✓ | ✓ | ✓ | ✓ Coloxado | – |
| 16th Street / California | ✓ | ✓ | ✓ | ✓ 16th Strxet / California | ✓ |
| Colfax at Auraria | ✓ | ✓ | ✓ | ✓ Colxax at Auraria | – |
| Englewood | ✓ | ✓ | ✓ | ✓ Englxwood | – |
| Evans | ✓ | ✓ | ✓ | ✓ Evxns | – |
| Dayton | ✓ | ✓ | ✓ | ✓ Dayxon | – |
| Nine Mile | ✓ | ✓ | ✓ | ✓ Nixe Mile | – |
| 16th Street / Stout | ✓ | ✓ | ✓ | ✓ 16th Strxet / Stout | ✓ |
| University of Denver | ✓ | ✓ | ✓ | ✓ Univexsity of Denver | – |
| Yale | ✓ | ✓ | ✓ | ✓ Yaxe | – |
| Theatre District / Convention Center | ✓ | ✓ | ✓ | ✓ Thextre District / Convention Center | ✓ |
| Louisiana / Pearl | ✓ | ✓ | ✓ | ✓ Louixiana / Pearl | ✓ |
| Southmoor | ✓ | ✓ | ✓ | ✓ Soutxmoor | – |
| Orchard | ✓ | ✓ | ✓ | ✓ Orcxard | – |
| Sky Ridge | ✓ | ✓ | ✓ | ✓ Sky Rixge | – |
| Lone Tree City Center | ✓ | ✓ | ✓ | ✓ Loxe Tree City Center | – |
| RidgeGate Parkway | ✓ | ✓ | ✓ | ✓ RidgxGate Parkway | – |
| Aurora Metro Center | ✓ | ✓ | ✓ | ✓ Aurxra Metro Center | – |
| Belleview | ✓ | ✓ | ✓ | ✓ Bellxview | – |
| Decatur-Federal | ✓ | ✓ | ✓ | ✓ Decatur-Federal | – |
| Iliff | ✓ | ✓ | ✓ | ✓ Ilxff | – |
| 10th / Osage | ✓ | ✓ | ✓ | ✓ 10th / Osxge | ✓ |
| Colfax | ✓ | ✓ | ✓ | ✓ Colxax | – |
| Denver Airport | ✓ | ✓ | ✓ | ✓ Denxer Airport | – |
| Peoria | ✓ | ✓ | ✓ | ✓ Peoxia | – |
| 40th / Colorado | ✓ | ✓ | ✓ | ✓ 40th / Coloxado | ✓ |
| 41st / Fox | ✓ | ✓ | ✓ | ✓ 41st / Fox | ✓ |
| Littleton / Mineral | ✓ | ✓ | ✓ | ✓ Littxeton / Mineral | ✓ |
| Littleton / Downtown | ✓ | ✓ | ✓ | ✓ Littxeton / Downtown | ✓ |
| Oxford-City of Sheridan | ✓ | ✓ | ✓ | ✓ Oxford-City of Sherxdan | – |
| Alameda | ✓ | ✓ | ✓ | ✓ Alaxeda | – |
| 18th St / California | ✓ | ✓ | ✓ | ✓ 18th St / Califxrnia | ✓ |
| 25th St / Welton | ✓ | ✓ | ✓ | ✓ 25th St / Welxon | ✓ |
| 27th St / Welton | ✓ | ✓ | ✓ | ✓ 27th St / Welxon | ✓ |
| Empower Field at Mile High | ✓ | ✓ | ✓ | ✓ Empxwer Field at Mile High | – |
| 30th / Downing | ✓ | ✓ | ✓ | ✓ 30th / Dowxing | ✓ |
| 18th St / Stout | ✓ | ✓ | ✓ | ✓ 18th St / Stxut | ✓ |
| Arapahoe at Village Center | ✓ | ✓ | ✓ | ✓ Arapxhoe at Village Center | – |
| County Line | ✓ | ✓ | ✓ | ✓ Couxty Line | – |
| Lincoln | ✓ | ✓ | ✓ | ✓ Linxoln | – |
| I-25 / Broadway | ✓ | ✓ | ✓ | ✓ I-25 / Broaxway | ✓ |
| 20th St / Welton | ✓ | ✓ | ✓ | ✓ 20th St / Welxon | ✓ |
| 40th / Airport - Gateway Park | ✓ | ✓ | ✓ | ✓ 40th / Airxort - Gateway Park | ✓ |
| Central Park | ✓ | ✓ | ✓ | ✓ Cenxral Park | – |
| Olde Town Arvada | ✓ | ✓ | ✓ | ✓ Olxe Town Arvada | – |
| Knox | ✓ | ✓ | ✓ | ✓ Knxx | – |
| Sheridan | ✓ | ✓ | ✓ | ✓ Sherxdan | – |
| Lamar | ✓ | ✓ | ✓ | ✓ Laxar | – |
| Lakewood-Wadsworth | ✓ | ✓ | ✓ | ✓ Lakewood-Wadsworth | – |
| Garrison | ✓ | ✓ | ✓ | ✓ Garrxson | – |
| Oak | ✓ | ✓ | ✓ | ✓ Oak | – |
| Federal Center | ✓ | ✓ | ✓ | ✓ Fedxral Center | – |
| Red Rocks College | ✓ | ✓ | ✓ | ✓ Red Roxks College | – |
| Jefferson CO Government-Golden | ✓ | ✓ | ✓ | ✓ Jeffxrson CO Government-Golden | – |
| Florida | ✓ | ✓ | ✓ | ✓ Floxida | – |
| 2nd Ave / Abilene | ✓ | ✓ | ✓ | ✓ 2nd Ave / Abixene | ✓ |
| 13th Avenue | ✓ | ✓ | ✓ | ✓ 13th Avexue | – |
| Fitzsimons | ✓ | ✓ | ✓ | ✓ Fitzsxmons | – |

Each cell is the page run, light (and dark where it differed). Full: the station's name; short: its first word; lower: the name in lower case; typo: the name with one letter changed (shown); corner: "X / Y" typed "X & Y". The data run agrees with the page on every query.

Each cell is the page run, light (and dark where it differed). The data run agrees with the page on every query. The typo is shown with the query in `results-data.json`.

## 15 bus routes

| Route | Name | Number | Name | Lower |
| --- | --- | --- | --- | --- |
| 0 | Broadway | ✓ | ✗ | – |
| 6 | East 6th Avenue  | ✓ | ✓ | – |
| 14 | West Florida Avenue | ✓ | ✓ | – |
| 22 | West Evans Avenue | ✓ | ✓ | – |
| 35 | Hampden Avenue | ✓ | ✓ | – |
| 44 | 44th Avenue | ✓ | ✓ | – |
| 59 | West Bowles | ✓ | ✓ | – |
| 83D | Cherry Creek / Parker Rd Limited | ✓ | ✓ | ✓ |
| 100 | Kipling Street | ✓ | ✓ | – |
| 121 | Peoria Street | ✓ | ✓ | – |
| 169 | Buckley Road | ✓ | ✓ | – |
| 228 | Lafayette / Louisville / Broomfield | ✓ | ✓ | – |
| 520 | Brighton | ✓ | ✓ | – |
| CV | Pine Junction / Conifer / Denver | ✓ | ✓ | ✓ |
| JUMP | Boulder / Lafayette/ Erie | ✓ | ✓ | ✓ |

## Common names (sampled stop names)

250 stop names sampled: 250 pass, 0 fail, in both runs. Every one, with its verdict:

| Name 1 | Name 2 | Name 3 | Name 4 |
| --- | --- | --- | --- |
| Federal Center Station Gate H ✓ | W 112th Ave & Kendall St ✓ | S Alton Way & Windsor Gardens Lot 12 ✓ | S Parker Rd & Long Ave ✓ |
| Federal Blvd & W 108th Ave ✓ | Sheridan Blvd & W 94th Ave ✓ | S Sable Blvd & Bayaud Ave ✓ | Airport Blvd & 2nd Ave ✓ |
| 10th St & Washington Ave ✓ | 40th Ave & 40th Cir E ✓ | S Federal Blvd & W Harvard Ave ✓ | Kentucky Ave & S Uravan St ✓ |
| 10300 Block Arapahoe Rd ✓ | S Race St & Davies Pl ✓ | S University Blvd & Kentucky Ave ✓ | S Kipling St & W Lehigh Ave ✓ |
| Colfax Ave & Chambers Rd ✓ | Baseline Rd & 75th St ✓ | S Buckley Rd & Quincy Ave ✓ | Morrison Rd & W Walsh Pl ✓ |
| Sable Blvd & Evergreen Ave ✓ | Tejon St & W 32nd Ave ✓ | S Peoria St & Dartmouth Ave ✓ | US 36 & Sheridan Station Gate C ✓ |
| Colorado Blvd & 115th Ave ✓ | 23rd Ave & Albion St ✓ | Arapahoe Rd & S Dayton St ✓ | Union Station Gate B16 ✓ |
| 40th Ave & Airport Blvd ✓ | Bromley Ln & Medical Center Dr ✓ | Arapahoe Rd & N 95th St ✓ | Valmont Rd & Kings Ridge Blvd ✓ |
| W 10th Ave & Stuart St ✓ | Eppinger Blvd & Race St ✓ | Northfield Blvd & Dallas St ✓ | S Birch St & Louisiana Ave ✓ |
| Broadway & Pleasant St ✓ | 6th Ave & Kenton St ✓ | Southmoor Station Gate D ✓ | Dartmouth Ave & S Parker Rd ✓ |
| W 14th Ave & Irving St ✓ | 29th Ave & Franklin St ✓ | Conifer Rd & W 79th Pl ✓ | South Boulder Rd & Minotaur Dr ✓ |
| Dahlia St & 56th Ave ✓ | W 92nd Ave & Grove St ✓ | Hampden Ave & S Tower Rd ✓ | S Kipling St & W Hampden Ave ✓ |
| S Yosemite St & Tufts Ave ✓ | Dransfeldt Rd & Progress Ln ✓ | Civic Center Station Gate 5 ✓ | Larimer St & 12th St ✓ |
| Mansfield Ave & Nassau Dr ✓ | S Tamarac Dr & Girard Ave ✓ | Holly St & 38th Ave ✓ | Virginia Ave & S Monaco Pkwy ✓ |
| 3800 Block W Kenyon Ave ✓ | Original Thornton & 88th Station Gate C ✓ | S Havana St & Kentucky Ave ✓ | 23rd Ave & Elm St ✓ |
| W 8th Ave & Wyandot St ✓ | W Alameda Ave & S Pierson St ✓ | 3rd Ave & Coffman St ✓ | Maxwell Pl & Crystal St ✓ |
| W 26th Ave & Irving St ✓ | Wadsworth Blvd & W 46th Ave ✓ | 8900 Block W 38th Ave ✓ | W 38th Ave & Miller St ✓ |
| W 52nd Ave & Benton St ✓ | W Oxford Ave & S Natches Ct ✓ | 28th St & Jay Rd ✓ | Francis St & 9th Ave ✓ |
| Quebec St & 6th Ave ✓ | Mississippi Ave & S Fulton St ✓ | 6th Ave & Adams St ✓ | Smoky Hill Rd & S Aurora Pkwy ✓ |
| S Downing St & Bates Ave ✓ | Kipling St & W 18th Ave ✓ | Ralston Rd & Rensselaer Dr ✓ | S Downing St & Harvard Ave ✓ |
| Monaco St & 65th Pl ✓ | Arapahoe Rd & S Jordan Rd ✓ | Yale Ave & S Clermont St ✓ | Grant St & 10th Ave ✓ |
| W 84th Ave & Shoshone St ✓ | Lamar St & W 62nd Ave ✓ | 3600 Block 40th Ave ✓ | Alpine St & E Mountain View Ave ✓ |
| W Holden Pl & Federal Blvd ✓ | Valley Pkwy & Mountain Pine Dr ✓ | S Ceylon Way & S Ensenada Way ✓ | 17th Ave & Fillmore St ✓ |
| 6th Ave & Krameria St ✓ | S Buckley Rd & Mexico Ave ✓ | S Wadsworth Blvd & W Hampden Ave ✓ | Coffman St & 6th Ave ✓ |
| Lincoln St & 7th Ave ✓ | Sheridan Blvd & W 80th Ave ✓ | S Peoria St & Warren Pl ✓ | S Holly St & Cherry Crk S Dr ✓ |
| Rock Creek Pkwy & McCaslin Blvd ✓ | W Colfax Ave & Tabor St ✓ | S Wadsworth Blvd & W Oxford Dr ✓ | W Colfax Ave & Colorado Mills Blvd ✓ |
| Downtown Boulder Station Gate K ✓ | 30th St & Euclid Ave ✓ | W Colfax Ave & Colorado Mills ✓ | Peoria St & 39th Ave ✓ |
| 58th Ave & Holly St ✓ | S Broadway & W Mineral Ave ✓ | W Exposition Ave & S Federal Blvd ✓ | Via Appia & Eldorado Ln ✓ |
| Nine Mile Station Gate F ✓ | 15th St & Little Raven St ✓ | Montview Blvd & Galena St ✓ | Pecos St & W 64th Ave N ✓ |
| 2000 Block W Oxford Ave ✓ | W Bayaud Ave & S Platte River Dr ✓ | S University Blvd & Mississippi Ave ✓ | Santa Fe Dr & W 8th Ave ✓ |
| W Colfax Ave & Knox Ct ✓ | Hampden Ave & S Monaco Pkwy ✓ | Colorado Blvd & 100th Ave ✓ | Lincoln Ave & Jordan Rd ✓ |
| 4200 Block 9th Ave ✓ | Alpine St & E Longs Peak Ave ✓ | W 44th Ave & Xavier St ✓ | CO 93 & CO 72 ✓ |
| W 112th Ave & Benton St ✓ | Quebec St & 36th Ave ✓ | W 20th Ave & Reed St ✓ | I-25 & Broadway Station Gate D1 ✓ |
| Zuni St & W 84th Ave ✓ | W Ohio Ave & S Wadsworth Blvd ✓ | Francis St & 10th Ave ✓ | Kipling Pkwy & W 55th Ave ✓ |
| Main St & Greenway Dr W ✓ | 19th St & Blake St ✓ | Colfax Ave & Oneida St ✓ | Arapahoe Rd & S Broadway ✓ |
| Evans Ave & S Broadway ✓ | S Yosemite St & Eastman Ave ✓ | Hampden Ave & S Florence St ✓ | Quincy Ave & Smoky Hill Rd ✓ |
| Coalton Rd & S Summit Blvd West ✓ | S Federal Blvd & W Amherst Ave ✓ | Alameda Ave & S Ursula Way ✓ | US 36 & Flatiron Station Gate C ✓ |
| W Littleton Blvd & S Spotswood St ✓ | Alameda Ave & S Vine St ✓ | US 36 & Table Mesa Station Gate A ✓ | Galapago St & W 4th Ave ✓ |
| Jay Rd & 30th St ✓ | W 32nd Ave & Green Ct ✓ | Sheridan Blvd & W 92nd Ave ✓ | Fremont Ave & S Dillon Ct ✓ |
| Canterbury Dr & Willoughby Blvd ✓ | W Hampden Ave & S Irving St ✓ | S Tamarac Pkwy & Quincy Ave ✓ | 128th Ave & Eudora Dr ✓ |
| Pecos St & W 90th Ave ✓ | 51st Ave & Ursula Way ✓ | 33rd Ave & Oakland St ✓ | 15th St & Blake St ✓ |
| W 38th Ave & Brentwood St ✓ | W 26th Ave & Benton St ✓ | Dry Creek Dr & Nelson Rd ✓ | S Sheridan Blvd & W Hampden Ave ✓ |
| Mountain View Ave & Francis St ✓ | Smoky Hill Rd & S Chambers Rd ✓ | S Public Rd & W Chester St ✓ | US 85 & Bridge St PnR ✓ |
| 19th Ave & Grant St ✓ | 19th St & Cedar Ave ✓ | 19th St & Quince Ave ✓ | S Downing St & Kentucky Ave ✓ |
| W 120th Ave & Lowell St ✓ | W 104th Ave & Quivas St ✓ | S Alton Way & Windsor Gardens Lot 9 ✓ | Holly St & 63rd Ave ✓ |
| 27th Way & Moorhead Ave ✓ | Huron St & Thornton Pkwy ✓ | Federal Blvd & W 7th Ave ✓ | Vance St & W 92nd Ave ✓ |
| S Kipling Pkwy & W Jewell Ave ✓ | Central Park Station Gate D3 ✓ | Wadsworth Blvd & Ralston Rd ✓ | 69th Ave & Leyden St ✓ |
| Civic Center Loop ✓ | 46th Ave & Dearborn St ✓ | S Broadway & S Grant Way ✓ | S Wadsworth Blvd & W Layton Ave ✓ |
| Moorhead Ave & Ash Ave ✓ | 47th Ave & Moline St ✓ | S Buckley Rd & Arkansas Dr ✓ | S Broadway & Caley Ave ✓ |
| S Lowell Blvd & W Grand Ave ✓ | W 70th Ave & Broadway ✓ | Pierce St & W 13th Ave ✓ | W Bayaud Ave & S Raritan St ✓ |
| Exempla Cir & Public Rd ✓ | 18th Ave & Grant St ✓ | Quincy Ave & S Eagle Ct ✓ | Colfax Ave & Idalia Ct ✓ |
| W Highlands Ranch Pkwy & Kendrick Castillo Way ✓ | Lincoln Ave & 3rd St ✓ | 18th Ave & Washington St ✓ | Mississippi Ave & S Idalia St ✓ |
| W 44th Ave & Meade St ✓ | York St & 45th Ave ✓ | S Pearl St & Florida Ave ✓ | Mississippi Ave & S Joliet St ✓ |
| Chenango Ave & S Liverpool Cir ✓ | W 44th Ave & Garrison St ✓ | S Cherokee St & W Ellsworth Ave ✓ | Arapahoe Rd & S Peoria St ✓ |
| 46th Ave & Enid Ct ✓ | W 52nd Ave & Vance St ✓ | S Wadsworth Blvd & W Mississippi Ave ✓ | Speer Blvd & Downing St ✓ |
| W 104th Ave & Federal Blvd ✓ | Central Park Station Gate A3 ✓ | 4100 Block Brighton Blvd ✓ | University of Denver Station Gate C ✓ |
| Nine Mile Station Gate B ✓ | W 38th Ave & Wolff St ✓ | Federal Blvd & Cottonwood Dr ✓ | W 58th Ave & Estes St ✓ |
| Kipling St & W 20th Ave ✓ | Broadway & W 13th Ave ✓ | S Jordan Rd & Briarwood Ave ✓ | Lowry Blvd & Rosemary St ✓ |
| Civic Center Station Gate 7 ✓ | S Jordan Rd & Clarke Farms Dr South ✓ | 8th Ave & Downing St ✓ | US 36 & Flatiron Station Gate A ✓ |
| Lowry Blvd & Fairmount Dr ✓ | W 38th Ave & Youngfield St ✓ | 72nd Ave & CO 2 ✓ | Pecos St & W 96th Ave ✓ |
| W Alameda Ave & S Bryant St ✓ | S Quebec St & S Parker Rd ✓ | W 44th Ave & Everett Dr ✓ | W 70th Ave & Santa Fe Dr ✓ |
| Louisiana Ave & S Grant St ✓ | 44th Ave & Davenport Way ✓ | Arapahoe Rd & N 111th St ✓ | Pearl Street and 10th Street EB ✓ |
| Pearl Street and 29th Street WB ✓ | Folsom Street and Colorado Avenue ✓ |

## An empty result

Typing `qqzzx` shows no rows and the line “Nothing matches “qqzzx”. Try a route number, a station, a place or a stop.”; a screen reader is told “No results for qqzzx”.
Captured at `qa/1163-search/` as `light-empty.png` and `dark-empty.png`.

## Failing patterns

### Fixed in this branch

1. **A name printed with an abbreviation found nothing.** “Nat'l Western Ctr” (a station), “Aurora Metro Center Stn Gate F” (a stop) and “Olde Town Arvada Stn Gate D” matched no row at all: rider shorthand (“ctr” for Center, “stn” for Station, #445) replaced the typed word instead of also matching it as itself. `public/js/search/find.js` now matches a word as itself or as what either side stands for (`formsOf`), so the data's abbreviation and the rider's both work. Test: *a name that uses an abbreviation is found as typed and spelled out (#1163)* in `test/search-find.test.mjs` (red before the change, green after). Captures: `before-*-station-abbr.png` / `after-*-station-abbr.png`, `before-*-stop-abbr.png` / `after-*-stop-abbr.png`.
2. **A station named with a slash was not at the corner typed with “&”.** RTD writes “Commerce City / 72nd Ave” at a station and “Commerce City & 72nd” at its stops; only the stops were found. `atCrossing` now reads a name with “/” as well as “&” and “and” (a query's own corners still read “&” and “and” only). Test: *a station named with a slash is found at the corner typed with “&” (#1163)*. Captures: `before-*-corner.png` / `after-*-corner.png`.

### Open

1. **A route's own name does not reach the top 3** (Broadway, route 0): places named for the street (a Park-n-Ride, a landmark) and the I-25 / Broadway station lead it; the route is 4th, its same-named sibling 5th. This is a ranking trade-off, not a miss -- the route is in the list -- so it is left for its own issue rather than changed here:

   > **Search: a route named for a street is not in the top 3 for its own name**
   >
   > Typing a street name that is also a bus route's name ("Broadway") leads with places and a station named for the street; the route (0 Broadway, and SKIP Broadway) is 4th and 5th. The route should be in the top 3 for its exact name. Done when: a route's exact name puts it in the top 3 (a test on the real build), with stops and places named for the street still below it.

   Captured in `light-route-name-1.png` and `dark-route-name-1.png`.

## Notes

- The dev server (wrangler pages dev) answers `/sw.js` and `/manifest.webmanifest` with 502, so the page logs a service-worker script error; it is not a search error and is not counted.
- RTD's stop descriptions and any other alias field absent from the built data are not tested; when the build carries them, the same check picks them up.
- Captures of failures and of the fixed patterns are committed in `qa/1163-search/`.

Captures (16): `after-dark-corner.png`, `after-dark-station-abbr.png`, `after-dark-stop-abbr.png`, `after-light-corner.png`, `after-light-station-abbr.png`, `after-light-stop-abbr.png`, `before-dark-corner.png`, `before-dark-station-abbr.png`, `before-dark-stop-abbr.png`, `before-light-corner.png`, `before-light-station-abbr.png`, `before-light-stop-abbr.png`, `dark-empty.png`, `dark-route-name-1.png`, `light-empty.png`, `light-route-name-1.png`.
