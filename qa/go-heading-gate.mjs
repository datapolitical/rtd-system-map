// QA gate caller for qa/go-heading.mjs (#494). Usage:
//   node qa/go-heading-gate.mjs capture.json
// capture.json: [{properties:{...}, liveBearing: <number|null>}, ...]
// Prints heading summary + failures; exits 1 if any heading verdict fails
// (including a genuinely wrong known heading). Mac gates should invoke this
// (or import qa/go-heading.mjs) instead of `bearing: properties.bearing ?? 0`.
import { readFileSync } from 'node:fs';
import { checkHeading, summarizeHeadings } from './go-heading.mjs';

const rows = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const failures = [];
rows.forEach((row, i) => {
  const v = checkHeading(row.properties, row.liveBearing, row.rest != null ? { rest: row.rest } : {});
  if (!v.ok) failures.push({ i, id: row.properties?.id ?? null, reason: v.reason, canonical: v.canonical, liveBearing: row.liveBearing ?? null });
});
console.log(JSON.stringify({ summary: summarizeHeadings(rows.map((r) => r.properties)), failures }, null, 2));
if (failures.length) process.exit(1);
