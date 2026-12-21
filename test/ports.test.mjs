import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { checkURL, devCommand, port, ports } from '../scripts/lib/ports.mjs';

test('local servers retain their default ports and accept independent overrides', () => {
  assert.deepEqual(ports({}), { site: 8788, live: 8789 });
  assert.deepEqual(ports({ PORT: '', LIVE_PORT: '' }), { site: 8788, live: 8789 });
  assert.deepEqual(ports({ PORT: '8790', LIVE_PORT: '8791' }), { site: 8790, live: 8791 });
  assert.deepEqual(ports({ LIVE_PORT: '9000' }), { site: 8788, live: 9000 });
  assert.equal(port('PORT', 8788, { PORT: '65535' }), 65535);
});

test('invalid ports fail before a server can start on an unintended port', () => {
  for (const value of ['0', '-1', '65536', '8790x', '1.5', ' 8790', 'Infinity']) {
    for (const name of ['PORT', 'LIVE_PORT']) assert.throws(() => ports({ [name]: value }), new RegExp(name));
  }
  assert.throws(() => ports({ PORT: '8791', LIVE_PORT: '8791' }), /different/);
});

test('QA uses PORT locally while explicit CHECK_URL keeps its path and precedence', () => {
  assert.equal(checkURL({}), 'http://127.0.0.1:8788');
  assert.equal(checkURL({ PORT: '8790' }), 'http://127.0.0.1:8790');
  assert.equal(checkURL({ PORT: '8790', CHECK_URL: 'https://example.com/archive/' }), 'https://example.com/archive');
  assert.equal(checkURL({}, 'http://127.0.0.1:8825/'), 'http://127.0.0.1:8825');
  assert.equal(checkURL({ PORT: '8790' }, 'http://127.0.0.1:8825/'), 'http://127.0.0.1:8790');
});

test('the site and relay share discovery only within the same worktree', () => {
  const env = { PORT: '8790', LIVE_PORT: '8791', CUSTOM: 'preserved' };
  const site = devCommand(false, env, '/tmp/worktree-a');
  const live = devCommand(true, env, '/tmp/worktree-a');
  assert.equal(site.args[site.args.indexOf('--port') + 1], '8790');
  assert.equal(live.args[live.args.indexOf('--port') + 1], '8791');
  assert.equal(site.env.WRANGLER_REGISTRY_PATH, live.env.WRANGLER_REGISTRY_PATH);
  assert.notEqual(site.env.WRANGLER_REGISTRY_PATH, devCommand(true, env, '/tmp/worktree-b').env.WRANGLER_REGISTRY_PATH);
  assert.equal(site.env.CUSTOM, 'preserved');
  assert.equal(site.args[site.args.indexOf('--inspector-port') + 1], '0');
  assert.equal(live.args[live.args.indexOf('--inspector-port') + 1], '0');
  // The dev asset server sends whole files for Range reads; the Function that
  // answers them is switched on for the site server only (#1077).
  assert.equal(site.args[site.args.indexOf('--binding') + 1], 'DEV_BYTE_RANGES=1');
  assert.equal(live.args.indexOf('--binding'), -1);
});

test('Playwright and the shared QA page resolve the same selected server', () => {
  const source = `import config from './qa/playwright.config.mjs';
    import { BASE } from './qa/lib/page.mjs';
    console.log(JSON.stringify([config.use.baseURL, BASE]));`;
  for (const [env, expected] of [
    [{ PORT: '', CHECK_URL: '' }, 'http://127.0.0.1:8788'],
    [{ PORT: '8790', CHECK_URL: '' }, 'http://127.0.0.1:8790'],
    [{ PORT: '8790', CHECK_URL: 'https://example.com/preview/' }, 'https://example.com/preview'],
  ]) {
    const actual = execFileSync(process.execPath, ['--input-type=module', '-e', source], {
      cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, ...env }, encoding: 'utf8',
    });
    assert.deepEqual(JSON.parse(actual), [expected, expected]);
  }
});
