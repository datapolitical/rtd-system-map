import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { devCommand } from './lib/ports.mjs';

const { args, env } = devCommand(process.argv[2] === 'live');
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const child = spawn(process.execPath, [wrangler, ...args, ...process.argv.slice(3)], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', (error) => { console.error(error); process.exitCode = 1; });
child.on('exit', (code, signal) => { process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 143); });
