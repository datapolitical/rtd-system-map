// What GL the page got, and whether frames from it mean anything.
// A software rasteriser (SwiftShader on CI, llvmpipe in Mesa) paints far
// slower than realtime, so a frame-pixel check measures the runner, not the
// map: #1035 found the stretched drawing came from the slow runner, and #1074
// gates the zoom-sweep check on it.

/**
 * Whether a WebGL renderer string names software rasterisation rather than a GPU.
 * Chromium on software GL reports e.g.
 * "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)".
 */
export function isSoftwareRenderer(renderer) {
  return /swiftshader|llvmpipe|softpipe|swrast|software/i.test(String(renderer ?? ''));
}

/** The stated reason a frame-pixel check skips on this renderer. */
export function softwareRendererReason(renderer) {
  return `software GL (${renderer}): this check reads frame pixels during a zoom sweep, and a software renderer `
    + 'drops frames and leaves incoming drawings loading, so it would measure the runner, not the map '
    + '(#1035, #1074). Run it on a Mac GPU (a macOS runner, or the Mac).';
}
