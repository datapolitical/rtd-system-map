# Bridge end ticks run only to the casing edge, and only at a true bridge end

Audit F3 (line audit, #541): the `?bridge=tick` mockup's end ticks overshot the
bridge casing by ~2.5px each side (`busWide/2 + 3.5` in `bridgeCrossings`), and
where a span ends just outside a rail pack (the I-25 E/T/R + C corridor) that
overshoot stabbed past the bus street as a transverse mark parallel to the pack,
reading as a cut across every pack line. Ticks now run exactly to the casing
edge (`busWide/2 + bridgeCasing`, mirroring style.js `CASING`), and a tick is
not drawn at an end where the span runs to the street's own end (a terminal
arrival at a station, not a bridge end).

Principles: P6 "lines that end together", even packs, clean branches; P2
readable in light and dark at phone size. The default `under` drawing is
unchanged (it draws no ticks); the #812 dash-overlay casing is untouched.
