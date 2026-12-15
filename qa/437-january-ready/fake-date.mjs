// Rehearsal clock for the January 2027 build (#437): preload with
// `node --import` so `new Date()` / Date.now() read a fixed instant.
//   RTD_FAKE_NOW=2027-01-04T18:00:00Z node --import ./qa/437-january-ready/fake-date.mjs scripts/build-data.mjs
// 2027-01-04T18:00Z is 11:00 in Denver on Monday 2027-01-04, the first
// weekday of the January period. Nothing else is faked: the build still
// downloads RTD's live ArcGIS layers and measures the GTFS feed it is
// given; only the "today" its representative-date and station-service
// windows hang off moves. Timers are untouched.
const FIXED = new Date(process.env.RTD_FAKE_NOW ?? '2027-01-04T18:00:00.000Z').getTime();
if (!Number.isFinite(FIXED)) throw new Error(`RTD_FAKE_NOW is not a date: ${process.env.RTD_FAKE_NOW}`);

class FakeDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [FIXED]));
  }
  static now() {
    return FIXED;
  }
}
globalThis.Date = FakeDate;
