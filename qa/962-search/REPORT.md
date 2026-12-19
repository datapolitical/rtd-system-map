# Search check (#962, re-run by #965)

Base: http://localhost:8788. Chromium, 390x844, light. 35 searches.

| Group | Right one first | In top 3 | First result |
|---|---|---|---|
| places | 10/10 | 10/10 | Coors Field, Landmark, Blake St @ 20th St |
| stations | 15/15 | 15/15 | 10th / Osage, Rail station, C, E |
| routes | 10/10 | 10/10 | Route 0, Broadway, Every 15 min |

## Verdict: pass

Places first 10/10 (9 wanted), stations 15/15 and routes 10/10 (all wanted). Street intersections are not searched yet (DESIGN.md, "Search"), so this check leaves them out.

Page errors: none.
