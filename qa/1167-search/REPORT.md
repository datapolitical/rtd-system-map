# #1167: a route typed by its name ranks behind places of the same name

Typing "Broadway" on the real build, at 390x844 in Chromium, light and dark:

- **Before** (`before-*.png`): Places (Broadway & Dartmouth, Broadway Marketplace), then Stations
  (I-25 / Broadway), then Routes (Broadway SKIP, Broadway 0, South Broadway Limited, South Broadway).
- **After** (`after-*.png`): Routes first (Broadway SKIP, Broadway 0, South Broadway Limited,
  South Broadway), then Places, Stations and Bus stops.

The route's number is an identifier, not a word of its name, so `find.js` now matches a route's
name by itself as well as the whole line ("15 Colfax" still matches the number and name together).
A route named exactly "Broadway" then scores as well as a place that starts with the word.

`capture.mjs <label>` recreates both sets against a running `npm run dev` (PORT=8790),
with `RTD_URL` to point elsewhere. The `*.json` files are the rows the list showed.
