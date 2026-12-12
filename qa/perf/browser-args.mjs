// Chromium flags for load measurements (issue #417). Headless Chromium on a Mac falls back to
// software GL (SwiftShader), which adds a block of about a second on the main thread that a phone's
// GPU doesn't have: it made `rtd:load` jump between about 0.5 s and 1.4 s and one tile look late.
// So on a Mac the real GPU is the default. CHROMIUM_ARGS replaces the flags; SOFTWARE_GL=1 asks
// for the software path on purpose (frame timings are then meaningless).
export const MAC_GPU = ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
export function chromiumArgs(env = process.env, platform = process.platform) {
  if (env.CHROMIUM_ARGS !== undefined) return env.CHROMIUM_ARGS.split(' ').filter(Boolean);
  if (env.SOFTWARE_GL) return [];
  return platform === 'darwin' ? [...MAC_GPU] : [];
}
