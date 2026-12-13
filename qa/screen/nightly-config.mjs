// The settings of the nightly run and its GitHub issues (qa/screen/notes/nightly.md). Nothing here changes what a
// check finds; the levels of the checks are in config.mjs and stay there.
export const NIGHTLY = {
  site: 'https://rtd-system-map.pages.dev',
  label: 'found by checks',
  quietLabel: 'not a fault',   // a person puts this on an issue to quiet its group for good
  standingTitle: 'Screen checks: standing faults',
  maxNew: 5,                   // new issues a night; the rest of the new groups go in the standing list
  goneNights: 2,               // nights in a row a group is missing before its issue is closed
  countMargin: 0.25,           // a still-there group is commented on when its count moved by this share of the old count...
  countMinStep: 3,             //   and by at least this many places
  worstMargin: 0.25,           // ...or when its worst measure (rank) moved by this share
  bodyLimit: 60000,            // characters; GitHub refuses 65536
};
