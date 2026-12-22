// The default page fixture with the page's own fault reporting off (#1183):
// a check's failed request must never reach a real /faults and page Chris.
// Specs that check fault reporting import '@playwright/test' directly and
// point it at the local stub instead.
import { test as base } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

export const test = base.extend({
  page: async ({ page }, use) => {
    await quietFaults(page);
    await use(page);
  },
});

export { expect } from '@playwright/test';
