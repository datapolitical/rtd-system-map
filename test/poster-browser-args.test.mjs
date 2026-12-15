import assert from 'node:assert/strict';
import { chromiumArgs, LINUX_SWIFTSHADER, MAC_GPU } from '../scripts/lib/browser-args.mjs';
assert.deepEqual(chromiumArgs({}, 'darwin'), MAC_GPU);
assert.deepEqual(chromiumArgs({}, 'linux'), LINUX_SWIFTSHADER);
assert.ok(LINUX_SWIFTSHADER.includes('--enable-unsafe-swiftshader'));
assert.deepEqual(chromiumArgs({ CHROMIUM_ARGS: '--a --b' }, 'linux'), ['--a', '--b']);
console.log('ok');
