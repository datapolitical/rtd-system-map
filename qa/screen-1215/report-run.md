## Screen checks without a browser

| family | status | faults | notes | time | peak memory |
|---|---|--:|--:|--:|--:|
| truth | ok | 0 | 2 | 2.5 s | 459 MB |
| colour | ok | 35 | 234 | 8.7 s | 803 MB |
| shape | ok | 40 | 1661 | 63.8 s | 2826 MB |
| relations | ok | 0 | 559 | 180.2 s | 861 MB |
| steady | ok | 0 | 301 | 5 s | 665 MB |
| plants | ok | 0 | 0 | 21.3 s | 1195 MB |

Run time 281.6 s.

**Data pins:** 20 found, 4 clean (of 24); 0 missed, 0 raised where a pin says not here, 0 not run.

**New faults since the baseline: 18.**
- colour|colour-close|2.5|dark|E~bus-c15-airport: E and bus-c15-airport are 13.7 apart in normal vision on the dark ground (under 16), and they meet in this drawing.
- shape|shape-direction|0|-|39.84505,-104.94991: 29% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.61769,-105.17179: 26% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.78821,-104.86932: 33% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.78821,-104.75893: 30% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.90190,-104.94991: 23% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.64682,-105.05330: 28% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.61854,-104.75893: 28% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.73137,-104.94991: 21% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.84477,-105.09010: 27% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|0|-|39.64682,-104.86932: 26% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.80235,-104.92452: 37% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1|-|39.78821,-104.83897: 22% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|2|-|39.75979,-105.00538: 23% of the drawn bus line in this half-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1.5|-|39.79528,-105.08090: 32% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-direction|1.5|-|39.99324,-105.08090: 31% of the drawn bus line in this quarter-screen window runs more than 15 degrees off the direction of the streets those routes really use.
- shape|shape-off|3.5|-|39.76690,-104.85168: 27 px of drawn bus line lie more than 12 px (12 m) from any street its routes use.
- shape|shape-off|3.5|-|39.80598,-105.00538: 24 px of drawn bus line lie more than 12 px (12 m) from any street its routes use.

**Faults gone: 10.**
- shape|shape-direction|0|-|39.61769,-105.09783
- shape|shape-direction|0|-|39.73137,-105.17179
- shape|shape-direction|0|-|39.78821,-104.80198
- shape|shape-direction|0|-|39.78821,-104.90612
- shape|shape-direction|0|-|39.87305,-104.97971
- shape|shape-direction|0|-|39.98617,-105.23728
- shape|shape-direction|1|-|39.75979,-104.76500
- shape|shape-direction|1|-|39.78821,-104.83253
- shape|shape-direction|1|-|39.81663,-104.91293
- shape|shape-direction|1|-|39.97203,-105.23728
