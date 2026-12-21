// Collect page errors and console errors with their full text and location for
// QA captures. Playwright's message.text() can be just "Error" when a library
// logs an Error object (MapLibre does for tile/read failures), so an init
// script also stringifies every console.error argument, including an Error's
// message and stack, into window.__consoleErrors. Captures print both the
// Playwright console event (with location) and the full stringified arguments,
// so a failure names its real cause instead of "console: Error".

const INIT = () => {
  window.__consoleErrors = [];
  const orig = console.error.bind(console);
  console.error = (...args) => {
    try {
      window.__consoleErrors.push(args.map((x) => {
        if (x instanceof Error) return `${x.name}: ${x.message}\n${x.stack ?? ''}`;
        if (x && typeof x === 'object') {
          try { return JSON.stringify(x, Object.getOwnPropertyNames(x)).slice(0, 1500); } catch { return String(x); }
        }
        return String(x);
      }).join(' | '));
    } catch { /* never throw from the error path */ }
    orig(...args);
  };
};

async function describeConsole(m) {
  const loc = m.location();
  let args = [];
  try {
    args = await Promise.all(m.args().map(async (h) => {
      try {
        const v = await h.jsonValue();
        return typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 800);
      } catch { return undefined; }
    }));
  } catch { /* args unavailable */ }
  const shown = args.filter((a) => a !== undefined && a !== '{}');
  return `console: ${m.text() || '(empty)'}${shown.length ? ` args=${JSON.stringify(shown)}` : ''} @ ${loc.url || '?'}:${loc.lineNumber}:${loc.columnNumber}`;
}

/**
 * Watch a page from before its first navigation. Call `reset()` at the start of
 * each view; `list()` returns the formatted pageerror + console-error strings
 * and `full()` the full console.error arguments captured by the init script.
 */
export async function trackPageErrors(page, { consoleErrors = true, pageErrors = true } = {}) {
  const events = [];
  let pending = [];
  if (pageErrors) page.on('pageerror', (e) => events.push(`pageerror: ${e.message}`));
  if (consoleErrors) {
    await page.addInitScript(INIT);
    page.on('console', (m) => { if (m.type() === 'error') pending.push(describeConsole(m)); });
  }
  return {
    async reset() {
      events.length = 0;
      pending = [];
      if (consoleErrors) await page.evaluate(() => { window.__consoleErrors = []; }).catch(() => {});
    },
    async list() {
      const consoleEvents = consoleErrors ? await Promise.all(pending) : [];
      return [...events, ...consoleEvents];
    },
    async full() {
      if (!consoleErrors) return [];
      return page.evaluate(() => (window.__consoleErrors ?? []).slice()).catch(() => []);
    },
  };
}
