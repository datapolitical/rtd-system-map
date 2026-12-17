// Print the plan's gave-way carry faults (a label that ended with no successor):
// attribution evidence when check:plan reports an unrecorded change.
import { readFileSync } from 'node:fs';
import { carryFaults } from '../../scripts/lib/lettering-plan.mjs';

const plan = JSON.parse(readFileSync(process.argv[2] ?? 'public/data/lettering-plan.json', 'utf8'));
const label = process.argv[3] ?? '';
const faults = carryFaults(plan).filter((f) => f.kind === 'gave-way');
console.log(`${label} gave-way faults: ${faults.length} ${JSON.stringify(faults)}`);
