set -e
node scripts/bundle-first.mjs --check
node --test test/basemap-bake.test.mjs test/place-planned.test.mjs test/basemap-names.test.mjs test/basenames.test.mjs
npm run build:basenames
npm run build:sheets
npm run check:plan
node scripts/tiles.mjs
node qa/331-planned-points/capture.mjs after light
node qa/331-planned-points/capture.mjs after dark || true
npm test 2>&1 | tail -20

git add qa/331-planned-points public/data 2>/dev/null || true
git -c user.email=job@local -c user.name=job commit -m "qa(#331): stage-3 captures" --allow-empty || true
