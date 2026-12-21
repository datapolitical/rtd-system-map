# #1074: the zoom-sweep pixel check runs where frames mean something

`qa/checks/steps.spec.mjs`'s "a continuous zoom sweep keeps a transit drawing
visible through the handoffs" reads frame pixels during a 7 s zoom. On a slow
software-GL runner the incoming drawings are still loading between the sparse
frames, so it fails on the runner, not the map (#1035, job 2375: 11 frames with
no ink; 6/6 passed on the Mac GPU).

## What changed

- `qa/checks/steps.spec.mjs`: on a Mac the file asks for the real GPU
  (`--use-angle=metal --enable-gpu --ignore-gpu-blocklist`; headless Chromium
  otherwise draws in software). `SOFTWARE_GL=1` keeps the software path on
  purpose. Before the sweep, the test reads the page's WebGL renderer and
  `test.skip`s when it is a software rasteriser, with the reason stated in the
  report (never silently).
- `qa/lib/renderer.mjs`: `isSoftwareRenderer` (SwiftShader, llvmpipe, softpipe,
  swrast, software) and `softwareRendererReason`.
- `test/software-renderer.test.mjs`: names software and real-GPU renderer
  strings, and the stated reason.

The blank-frame assertion itself is unchanged:
`expect(blank.map(({ zoom }) => zoom), 'frames with no transit pixels').toEqual([])`,
as are the frame-count and background setup around it.

## Runs

Server: `npm run dev` (PORT=8788) in this worktree.

Real GPU (Mac, Metal):

```
npx playwright test -c qa/playwright.config.mjs steps -g "continuous zoom sweep" --reporter=line
  [phone-light] zoom sweep: 419 frames, background #f5f3ef, 0 with no transit
  [phone-dark]  zoom sweep: 420 frames, background #0e141d, 0 with no transit
  2 passed (17.9s)
```

Software GL (`SOFTWARE_GL=1`, Chromium's SwiftShader as the config asks):

```
  phone-light skipped
  phone-dark  skipped
  reason: software GL (ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)
          (0x0000C0DE)), SwiftShader driver)): this check reads frame pixels during
          a zoom sweep, and a software renderer drops frames and leaves incoming
          drawings loading, so it would measure the runner, not the map (#1035,
          #1074). Run it on a Mac GPU (a macOS runner, or the Mac).
```

The same software run before the change executed the sweep (69/68 frames on
this fast Mac, 0 blank) - i.e. it was a real measurement that can fail on a slow
runner, not a skip.

## Evidence pictures

`sweep-<theme>-z<zoom>.png` are frames the check reads (canvas copies during the
sweep, iPhone 14 390x844, real GPU, real RTD data): light and dark at z10.5,
z12.5, z14.5 and z16. I read the z12.5 and z16 pairs: transit lines and labels
are drawn in every one, in both themes.

## #1067

The issue notes #1067 may change handoff timing. It has landed in this
checkout's history (`ea57160f`, #1072), so these runs are after it.
