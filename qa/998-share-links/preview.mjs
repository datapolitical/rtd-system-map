// Prototype for #998: what a link-preview bot could be told for a shared station or route view.
// Pure, and it reads only the build's own data (directory.json), so the link-format decision can
// be judged from real output without changing the page. Nothing in public/ imports this.
//
// A share link puts the named thing in the query, where a server can see it, and leaves the
// camera in the fragment the page already reads:
//   /?station=Union%20Station#15/39.75360/-105.00067
//   /?route=15L&mode=bus#11/39.73152/-104.90997/bus/15L
// Old fragment-only links keep working; they simply cannot have a view-specific preview.

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The named view in a URL's query, or null when it names none. */
export function shareOf(url) {
  const asked = new URL(String(url), 'https://map.chrisfnicholson.com/').searchParams;
  const station = asked.get('station')?.trim() || null;
  const route = asked.get('route')?.trim() || null;
  const modeAsked = asked.get('mode');
  const mode = modeAsked === 'rail' || modeAsked === 'bus' ? modeAsked : null;
  if (!station && !route) return null;
  return { station, route, mode };
}

/** The query a share writes: the rider-facing label, and a route's mode when it has one. */
export function writeShare({ station = null, route = null, mode = null } = {}) {
  const query = new URLSearchParams();
  if (station) query.set('station', station);
  if (route) {
    query.set('route', route);
    if (mode === 'bus' || mode === 'rail') query.set('mode', mode);
  }
  return query.toString();
}

/** A station the share names: by label ("Union Station"), by RTD's own name, or by id. */
export function findStation(stations, asked) {
  if (!asked) return null;
  const by = fold(asked);
  return (stations ?? []).find((s) => String(s.id) === asked)
    ?? (stations ?? []).find((s) => fold(s.label) === by)
    ?? (stations ?? []).find((s) => fold(s.name) === by)
    ?? null;
}

/** A route the share names: by the route the map draws, or by RTD's older code for it. */
export function findRoute(routes, asked, mode = null) {
  if (!asked) return null;
  const by = fold(asked);
  const fits = (r) => !mode || r.mode === mode;
  return (routes ?? []).find((r) => fits(r) && fold(r.route) === by)
    ?? (routes ?? []).find((r) => fits(r) && fold(r.code) === by)
    ?? null;
}

const count = (text) => String(text ?? '').split(/[,\s]+/).filter(Boolean).length;
const list = (text, n = 4) => {
  const all = String(text ?? '').split(/[,\s]+/).filter(Boolean);
  return all.length <= n ? all.join(', ') : `${all.slice(0, n).join(', ')} and ${all.length - n} more`;
};

/**
 * The preview fields for a share, from the directory the build made.
 * @returns {{title: string, description: string, imageAlt: string, station?: object, route?: object}}
 *   or null when the URL names no view.
 */
export function previewOf(share, { stations = [], routes = [] } = {}) {
  if (!share) return null;
  if (share.station) {
    const station = findStation(stations, share.station);
    if (!station) {
      return {
        title: `Station not found \u00b7 RTD system map`,
        description: `This map has no station by that name. Browse RTD rail stations, bus routes and stops on the RTD system map.`,
        imageAlt: `Map of RTD service in the Denver region.`,
      };
    }
    const trains = count(station.lines);
    const buses = count(station.buses);
    const served = [
      trains ? `${trains === 1 ? '1 train line' : `${trains} train lines`}` : '',
      buses ? `${buses === 1 ? '1 bus route' : `${buses} bus routes`}` : '',
    ].filter(Boolean).join(' and ');
    return {
      title: `${station.label ?? station.name} \u00b7 RTD system map`,
      description: `${served ? `${served} at ` : ''}${station.label ?? station.name}. Unofficial map of RTD bus and rail service, built from RTD's public data.`,
      imageAlt: `Map of ${station.label ?? station.name} and the RTD lines that serve it.`,
      station,
    };
  }
  const route = findRoute(routes, share.route, share.mode);
  if (!route) {
    return {
      title: `Route not found \u00b7 RTD system map`,
      description: `This map has no route by that name. Browse RTD bus routes and rail lines on the RTD system map.`,
      imageAlt: `Map of RTD service in the Denver region.`,
    };
  }
  const ends = (route.goes ?? []).map((g) => g.name).filter(Boolean);
  const between = ends.length >= 2 ? ` between ${ends[0]} and ${ends.at(-1)}` : ends.length === 1 ? ` to ${ends[0]}` : '';
  const every = route.wk ? `Every ${route.wk} minutes on weekdays` : 'Weekday service';
  return {
    title: `${route.route}${route.name ? ` ${route.name}` : ''} \u00b7 RTD system map`,
    description: `${every}${between}. Unofficial map of RTD bus and rail service, built from RTD's public data.`,
    imageAlt: `Map of RTD route ${route.route}${route.name ? `, ${route.name},` : ''} across the Denver region.`,
    route,
  };
}

// The tags a bot reads, in the order the page has them. Kept as exact strings so the prototype
// proves the replacement on the real index.html, not on a made-up snippet.
const TAGS = [
  ['title', /<title>[^<]*<\/title>/],
  ['description', /<meta name="description" content="[^"]*">/],
  ['og:title', /<meta property="og:title" content="[^"]*">/],
  ['og:description', /<meta property="og:description" content="[^"]*">/],
  ['og:url', /<meta property="og:url" content="[^"]*">/],
  ['og:image:alt', /<meta property="og:image:alt" content="[^"]*">/],
];

/**
 * index.html with the preview tags for a shared view. A function at the edge would do this to
 * the asset before it answers a bot; this prototype does it to the built page in the demo server.
 * The fragment is never part of og:url: the server never sees it.
 */
export function withPreview(html, preview, url) {
  const at = new URL(String(url), 'https://map.chrisfnicholson.com/');
  const address = `${at.origin}${at.pathname}${at.search}`;
  const values = {
    title: preview.title,
    description: preview.description,
    'og:title': preview.title,
    'og:description': preview.description,
    'og:url': address,
    'og:image:alt': preview.imageAlt,
  };
  let out = html;
  for (const [key, pattern] of TAGS) {
    const tag = key === 'title' ? `<title>${escape(values[key])}</title>` : `<meta ${key === 'description' ? 'name' : 'property'}="${key}" content="${escape(values[key])}">`;
    if (!pattern.test(out)) throw new Error(`index.html has no ${key} tag to replace`);
    out = out.replace(pattern, tag);
  }
  return out;
}

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
