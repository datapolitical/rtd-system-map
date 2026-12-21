// Where on a site each map is: the current sheet map at the root, and Classic
// at /classic/ on an archive server (or at the root on an older build). Each
// resolver names the application it wants and refuses the other rather than
// silently checking a different map.
const located = new Map();
const read = (base, path) => fetch(base + path).then((response) => (response.ok ? response.text() : null), () => null);
const isClassic = (html) => /\bsrc=["'](?:\.{1,2}\/|\/)?js\/main\.js["']/.test(html ?? '');
const isSheets = (html) => /(?:src|href)=["'](?:\.{1,2}\/|\/)?js\/sheets\/(?:first|main)\.js["']/.test(html ?? '');

function locate(base) {
  if (!located.has(base)) {
    located.set(base, Promise.all([read(base, '/'), read(base, '/classic/')]).then(([home, page]) => ({
      sheet: isSheets(home) ? '/' : null,
      // A site with no page at /classic/ answers with its front page
      // (Cloudflare Pages) or with nothing, so Classic must be its own page.
      classic: page !== null && page !== home && isClassic(page) ? '/classic/' : isClassic(home) ? '/' : null,
    })));
  }
  return located.get(base);
}

// Classic-only browser tools (qa/lib/page.mjs, qa/checks/report.mjs,
// qa/sweep/sweep.mjs, qa/classic/checks): must never silently check the sheet map.
export async function mapPath(base) {
  const { classic } = await locate(base);
  if (classic) return classic;
  throw new Error(`No Classic map at ${base}. Select a classic-archive server with CHECK_URL; use npm run check for the current sheet map.`);
}

// Current-map tools (qa/recall/capture.mjs, qa/checks/review-captures.mjs):
// must never silently substitute the archived Classic map.
export async function sheetPath(base) {
  const { sheet } = await locate(base);
  if (sheet) return sheet;
  throw new Error(`No current sheet map at ${base}. Classic is archive-only; serve the current map at / (or select its preview with CHECK_URL).`);
}
