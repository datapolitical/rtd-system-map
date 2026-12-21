## Screen checks without a browser

| family | status | faults | notes | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 1 | 2 | 2.7 s | 455 MB |
| colour | ok | 36 | 273 | 8.3 s | 844 MB |
| shape | ok | 35 | 1643 | 73.9 s | 2550 MB |
| relations | ok | 0 | 556 | 187.7 s | 867 MB |
| steady | ok | 0 | 192 | 5.8 s | 664 MB |
| plants | ok | 0 | 0 | 118.2 s | 1755 MB |

Run time 396.6 s.

**Data pins:** 18 found, 4 clean (of 25); 1 missed, 2 raised where a pin says not here, 0 not run.
- d01-downtown-direction-1: raised
- d02-downtown-direction-1.5: raised
- d20-planted-truth-bus-missing: missed (also in the clean run)

**New faults since the baseline: 7.**
- truth|truth-bus|4|-|route 131: Bus route 131 has trips in the next 14 days but is not in the finest drawing (4).
- shape|shape-direction|0|-|40.01555,-105.31971: 30% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.87303,-104.97971: 39% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.98614,-105.23728: 32% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.63266,-104.90612: 29% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.84475,-104.97971: 26% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|3.5|-|39.85569,-104.98689: 20% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.

**Faults gone: 7.**
- shape|shape-direction|0|-|39.87302,-104.94291
- shape|shape-direction|0|-|39.90187,-105.02387
- shape|shape-direction|0|-|39.98614,-105.27408
- shape|shape-direction|1|-|39.63265,-104.90612
- shape|shape-off|3.5|-|39.76687,-104.85168
- shape|shape-off|4|-|39.70136,-104.98972
- shape|shape-off|4|-|39.90255,-104.95985
