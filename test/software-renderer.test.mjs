import test from 'node:test';
import assert from 'node:assert/strict';
import { isSoftwareRenderer, softwareRendererReason } from '../qa/lib/renderer.mjs';

test('software GL renderers are named, real GPUs are not', () => {
  assert.equal(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)'), true);
  assert.equal(isSoftwareRenderer('Mesa/X.org llvmpipe (LLVM 15.0.7, 256 bits)'), true);
  assert.equal(isSoftwareRenderer('ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)'), false);
  assert.equal(isSoftwareRenderer('Apple M1'), false);
});

test('the skip reason names the renderer and says why frames do not mean anything there', () => {
  const reason = softwareRendererReason('SwiftShader driver');
  assert.match(reason, /SwiftShader driver/);
  assert.match(reason, /measure the runner, not the map/);
});
