import test from 'node:test';
import assert from 'node:assert/strict';
import { chromiumArgs, MAC_GPU } from '../qa/perf/browser-args.mjs';

// #417: headless Chromium on a Mac draws in software unless told otherwise, which added a ~1 s
// main-thread block and a bimodal load time to every measurement. Measurements use the GPU there.
test('a Mac measurement uses the real GPU by default', () => {
  assert.deepEqual(chromiumArgs({}, 'darwin'), MAC_GPU);
  assert.ok(MAC_GPU.includes('--use-angle=metal'));
});
test('other machines and explicit choices are respected', () => {
  assert.deepEqual(chromiumArgs({}, 'linux'), []);
  assert.deepEqual(chromiumArgs({ SOFTWARE_GL: '1' }, 'darwin'), []);
  assert.deepEqual(chromiumArgs({ CHROMIUM_ARGS: '--a --b' }, 'darwin'), ['--a', '--b']);
  assert.deepEqual(chromiumArgs({ CHROMIUM_ARGS: '' }, 'darwin'), []);
});
