// Shared by the local servers and QA. Explicit URLs still take precedence.
import path from 'node:path';

export function port(name, fallback, env = process.env) {
  const value = env[name] || String(fallback);
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error(`${name} must be an integer from 1 to 65535; got ${JSON.stringify(value)}`);
  }
  return Number(value);
}

export function ports(env = process.env) {
  const site = port('PORT', 8788, env), live = port('LIVE_PORT', 8789, env);
  if (site === live) throw new Error('PORT and LIVE_PORT must be different');
  return { site, live };
}

export function checkURL(env = process.env, fallback = 'http://127.0.0.1:8788') {
  return (env.CHECK_URL || (env.PORT ? `http://127.0.0.1:${port('PORT', 8788, env)}` : fallback)).replace(/\/$/, '');
}

export function devCommand(live, env = process.env, root = process.cwd(), siteDir = 'public') {
  const p = ports(env);
  return {
    args: [...(live ? ['dev', '--config', 'live/wrangler.toml'] : ['pages', 'dev', siteDir,
      // The dev asset server sends whole files for Range reads; the Function
      // answers them when this is set (functions/_middleware.js, #1077).
      '--binding', 'DEV_BYTE_RANGES=1']),
      '--port', String(live ? p.live : p.site), '--inspector-port', '0'],
    env: {
      ...env,
      // Both commands discover each other here; other worktrees cannot overwrite
      // the registry entry for the identically named Live Worker.
      WRANGLER_REGISTRY_PATH: path.resolve(root, '.wrangler', 'dev-registry'),
    },
  };
}
