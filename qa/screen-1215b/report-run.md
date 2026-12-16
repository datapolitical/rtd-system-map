## Screen checks without a browser

| family | status | faults | notes | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 0 | 2 | 4 s | 465 MB |
| colour | ok | 36 | 235 | 8.3 s | 1049 MB |
| shape | ok | 38 | 1644 | 74.5 s | 2851 MB |
| relations | ok | 0 | 556 | 184.6 s | 926 MB |
| steady | ok | 0 | 192 | 5.2 s | 680 MB |
| plants | ok | 0 | 0 | 21.7 s | 1871 MB |

Run time 298.2 s.

**Data pins:** 20 found, 4 clean (of 24); 0 missed, 0 raised where a pin says not here, 0 not run.

**New faults since the baseline: 8.**
- shape|shape-direction|0|-|40.01555,-105.31971: 30% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.87303,-104.97971: 39% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.98614,-105.23728: 32% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.63266,-104.90612: 29% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.84475,-104.97971: 26% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-off|4|-|39.70137,-104.98972: 55 px of drawn bus line lie more than 20 px (12 m) from any street its routes use.
- shape|shape-direction|3.5|-|39.85569,-104.98689: 20% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-off|3.5|-|39.76688,-104.85168: 27 px of drawn bus line lie more than 12 px (12 m) from any street its routes use.

**Faults gone: 6.**
- shape|shape-direction|0|-|39.87302,-104.94291
- shape|shape-direction|0|-|39.90187,-105.02387
- shape|shape-direction|0|-|39.98614,-105.27408
- shape|shape-direction|1|-|39.63265,-104.90612
- shape|shape-off|3.5|-|39.76687,-104.85168
- shape|shape-off|4|-|39.70136,-104.98972
