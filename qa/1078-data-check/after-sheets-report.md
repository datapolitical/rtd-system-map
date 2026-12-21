## Screen checks without a browser

| family | status | faults | notes | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 1 | 2 | 2.4 s | 456 MB |
| colour | ok | 36 | 273 | 7.2 s | 522 MB |
| shape | ok | 23 | 1577 | 63.6 s | 2673 MB |
| relations | ok | 0 | 540 | 177.5 s | 1389 MB |
| steady | ok | 0 | 194 | 4.8 s | 679 MB |
| plants | ok | 0 | 0 | 109.1 s | 2297 MB |

Run time 364.6 s.

**Data pins:** 18 found, 6 clean (of 25); 1 missed, 0 raised where a pin says not here, 0 not run.
- d20-planted-truth-bus-missing: missed (also in the clean run)

**New faults since the baseline: 8.**
- truth|truth-bus|4|-|route 131: Bus route 131 has trips in the next 14 days but is not in the finest drawing (4).
- shape|shape-direction|0|-|40.01555,-105.31971: 30% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.87303,-104.97971: 39% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.98614,-105.23728: 32% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.93029,-105.13481: 25% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.78819,-104.94291: 28% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1.5|-|39.93665,-105.12690: 37% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|3.5|-|39.85569,-104.98689: 20% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.

**Faults gone: 20.**
- shape|shape-direction|0|-|39.87302,-104.94291
- shape|shape-direction|0|-|39.90187,-105.02387
- shape|shape-direction|0|-|39.98614,-105.27408
- shape|shape-direction|1.5|-|39.74556,-105.00538
- shape|shape-direction|1.5|-|39.75991,-104.99811
- shape|shape-direction|1.5|-|39.79526,-105.08090
- shape|shape-direction|1|-|39.61767,-104.76500
- shape|shape-direction|1|-|39.63265,-104.90612
- shape|shape-direction|1|-|39.74577,-104.99811
- shape|shape-direction|1|-|39.75977,-104.76500
- shape|shape-direction|1|-|39.80233,-104.92452
- shape|shape-direction|1|-|39.95871,-105.13481
- shape|shape-direction|1|-|40.14167,-105.12690
- shape|shape-direction|2|-|39.75977,-105.00538
- shape|shape-direction|3.5|-|39.70204,-104.98920
- shape|shape-off|3.5|-|39.76687,-104.85168
- shape|shape-off|4|-|39.56195,-104.96056
- shape|shape-off|4|-|39.70136,-104.98972
- shape|shape-off|4|-|39.83367,-104.68597
- shape|shape-off|4|-|39.90255,-104.95985
