// Chromium flags for build-time recording (scripts/poster.mjs et al.).
// A bare launch() falls back differently per platform: on Linux CI it may
// pick an unusable GL backend and the map never finishes loading, while on
// macOS it silently gets SwiftShader instead of the real GPU. So pick the
// proven backend per platform: Metal on Mac (qa/perf/browser-args.mjs),
// explicit SwiftShader on Linux (the flags every qa capture uses there).
// CHROMIUM_ARGS (space separated) overrides; SOFTWARE_GL=1 forces bare on a Mac.
export const MAC_GPU = ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
export const LINUX_SWIFTSHADER = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
export function chromiumArgs(env = process.env, platform = process.platform) {
  if (env.CHROMIUM_ARGS !== undefined) return env.CHROMIUM_ARGS.split(' ').filter(Boolean);
  if (platform === 'darwin') return env.SOFTWARE_GL ? [...LINUX_SWIFTSHADER] : [...MAC_GPU];
  if (platform === 'linux') return [...LINUX_SWIFTSHADER];
  return [];
}
