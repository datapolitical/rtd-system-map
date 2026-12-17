## Screen checks without a browser

| family | status | faults | notes | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 0 | 2 | 3.5 s | 460 MB |
| colour | ok | 36 | 273 | 7.9 s | 527 MB |
| shape | ok | 38 | 1643 | 69.7 s | 2837 MB |
| relations | ok | 0 | 556 | 179.5 s | 1074 MB |
| steady | ok | 15 | 192 | 5.2 s | 676 MB |
| plants | ok | 0 | 0 | 105 s | 2071 MB |

Run time 370.7 s.

**Data pins:** 20 found, 4 clean (of 24); 0 missed, 0 raised where a pin says not here, 0 not run.

**New faults since the baseline: 23.**
- shape|shape-direction|0|-|40.01555,-105.31971: 30% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.87303,-104.97971: 39% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.98614,-105.23728: 32% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.63266,-104.90612: 29% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.84475,-104.97971: 26% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-off|4|-|39.70137,-104.98972: 55 px of drawn bus line lie more than 20 px (12 m) from any street its routes use.
- shape|shape-direction|3.5|-|39.85569,-104.98689: 20% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-off|3.5|-|39.76688,-104.85168: 27 px of drawn bus line lie more than 12 px (12 m) from any street its routes use.
- steady|colour-ground|4|light|badge-B~water#d3e1ec: badge badge-B is 3.00:1 against the water (#d3e1ec) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-W~water#d3e1ec: badge badge-W is 2.99:1 against the water (#d3e1ec) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-R~water#d3e1ec: badge badge-R is 2.99:1 against the water (#d3e1ec) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-B~river#d3e1ec: badge badge-B is 3.00:1 against the river (#d3e1ec) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-W~river#d3e1ec: badge badge-W is 2.99:1 against the river (#d3e1ec) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-R~river#d3e1ec: badge badge-R is 2.99:1 against the river (#d3e1ec) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-A~hall#dcd8cf: badge badge-A is 2.92:1 against the hall (#dcd8cf) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-B~hall#dcd8cf: badge badge-B is 2.87:1 against the hall (#dcd8cf) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-G~hall#dcd8cf: badge badge-G is 2.88:1 against the hall (#dcd8cf) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-C~hall#dcd8cf: badge badge-C is 2.91:1 against the hall (#dcd8cf) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-W~hall#dcd8cf: badge badge-W is 2.88:1 against the hall (#dcd8cf) in the light theme (under 3:1).
- steady|colour-ground|4|light|badge-R~hall#dcd8cf: badge badge-R is 2.85:1 against the hall (#dcd8cf) in the light theme (under 3:1).
- steady|colour-ground|4|dark|badge-B~hall#243147: badge badge-B is 2.98:1 against the hall (#243147) in the dark theme (under 3:1).
- steady|colour-ground|4|dark|badge-E~hall#243147: badge badge-E is 2.99:1 against the hall (#243147) in the dark theme (under 3:1).
- steady|colour-ground|4|dark|badge-T~hall#243147: badge badge-T is 2.89:1 against the hall (#243147) in the dark theme (under 3:1).

**Faults gone: 6.**
- shape|shape-direction|0|-|39.87302,-104.94291
- shape|shape-direction|0|-|39.90187,-105.02387
- shape|shape-direction|0|-|39.98614,-105.27408
- shape|shape-direction|1|-|39.63265,-104.90612
- shape|shape-off|3.5|-|39.76687,-104.85168
- shape|shape-off|4|-|39.70136,-104.98972
