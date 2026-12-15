- 2026-12-15: Keep `qa/operate/COVERAGE.md` mergeable with a post-merge
  regeneration helper, not a union merge. The page is generated whole from
  the evidence files, including its one `Evidence fingerprint` line. Union
  merging two branches that both changed that line leaves both fingerprints
  (tested in a scratch clone), and `npm run check:operate` fails on the
  duplicate. `scripts/regen-coverage.sh` rewrites both generated pages from
  the merged sources and then runs the check; `scripts/job-prepare.sh` calls
  it so prepared checkouts are repaired too. Workers run it after merging
  `main` and commit the result. This follows Principle 1, "**Nothing a rider
  acts on is wrong:** which line, which station, how often, where it goes. A
  drawing may be tidied; a fact may not" (docs/principles.md): a stale or
  duplicated coverage fingerprint is wrong evidence, even though no drawing
  changed. A union attribute was rejected because it hides the conflict while
  producing an invalid page.
