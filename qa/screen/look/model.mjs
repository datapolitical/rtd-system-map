// One way to ask a model about pictures. `makeModel(opts)` returns `{ ask, stats }`.
//   ask({ model, images, prompt, schema }) -> parsed JSON that matches `schema`.
// - The command is an option: `command({ model, prompt, images, schema })` returns `{ text, usage }`.
//   The default (`engineCommand`) picks one of three engines by the model's name: a bare `claude-*` name runs the
//   Claude Code command line, a bare `gpt-*` name runs Codex, anything else runs OpenCode
//   (`opencode run -m MODEL --format json MESSAGE -f pic...`). Premium names (claude-*, gpt-*, opencode/gpt-*)
//   run only when config.mjs `look.premium` lists them: the weekly step's explicit choice. The nightly path
//   (`check:screen`) never loads this file (test/screen-look.test.mjs proves it).
// - The run happens in an empty scratch folder, so no project files load as instructions.
// - `opencodeCommand` itself still refuses any Claude-family name: Claude runs only through `claudeCommand`.
// - Pictures are PNG only, and no side longer than `maxSide` (1568 px: the model does not take more unshrunk):
//   a longer one is shrunk into the cache folder first. Crops are cut from the 3x capture, never from a 1x one.
// - A cache keyed by the pictures' hashes, the model, the prompt and the schema: a rerun costs no call.
// - A bad answer (not JSON, or not matching the schema) is retried once; the retry counts as a call.
// - Every real call is appended to a log (calls, tokens); `maxCalls` is a hard cap: the call after it throws.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, appendFile, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { CONFIG } from '../config.mjs';

export const MAX_SIDE = 1568;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const sha = (b) => createHash('sha256').update(b).digest('hex');

export class CallCapError extends Error {}
export class BadAnswerError extends Error {}

/** A small subset of JSON Schema: type, enum, properties, required, items, additionalProperties:false, minimum, maximum. Returns a list of problems. */
export function validate(value, schema, path = '$') {
  const bad = [];
  const t = schema.type;
  const ty = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (t && !(t === ty || (t === 'integer' && Number.isInteger(value)) || (t === 'number' && ty === 'number'))) return [`${path}: expected ${t}, got ${ty}`];
  if (schema.enum && !schema.enum.includes(value)) bad.push(`${path}: ${JSON.stringify(value)} not in ${JSON.stringify(schema.enum)}`);
  if (typeof value === 'number') { if (schema.minimum != null && value < schema.minimum) bad.push(`${path}: below ${schema.minimum}`); if (schema.maximum != null && value > schema.maximum) bad.push(`${path}: above ${schema.maximum}`); }
  if (ty === 'object') {
    for (const k of schema.required ?? []) if (!(k in value)) bad.push(`${path}.${k}: missing`);
    for (const [k, s] of Object.entries(schema.properties ?? {})) if (k in value) bad.push(...validate(value[k], s, `${path}.${k}`));
    if (schema.additionalProperties === false) for (const k of Object.keys(value)) if (!(k in (schema.properties ?? {}))) bad.push(`${path}.${k}: not allowed`);
  }
  if (ty === 'array') {
    if (schema.minItems != null && value.length < schema.minItems) bad.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems != null && value.length > schema.maxItems) bad.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => bad.push(...validate(v, schema.items, `${path}[${i}]`)));
  }
  return bad;
}

/** The first JSON value in a model's text: bare, or inside a code fence, or after some words. */
export function extractJson(text) {
  const s = String(text ?? '').trim();
  const tries = [s, ...(s.match(/```(?:json)?\s*([\s\S]*?)```/g) ?? []).map((m) => m.replace(/```(?:json)?/g, '')), s.slice(Math.max(0, s.search(/[{[]/)))];
  for (const x of tries) {
    try { return JSON.parse(x.trim()); } catch { /* next */ }
  }
  // the largest balanced {...} or [...] starting at the first bracket
  const i = s.search(/[{[]/);
  if (i >= 0) for (let j = s.length; j > i; j--) { try { return JSON.parse(s.slice(i, j)); } catch { /* shorter */ } }
  throw new BadAnswerError(`no JSON in the answer: ${s.slice(0, 120)}`);
}

/** PNG bytes ready to send: refuse anything that is not a PNG; shrink when a side is over `maxSide`. */
export async function preparePicture(file, { maxSide = MAX_SIDE, dir }) {
  const buf = await readFile(file);
  if (!buf.subarray(0, 8).equals(PNG)) throw new Error(`${file}: only PNG is sent to a model`);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  if (Math.max(w, h) <= maxSide) return { path: resolve(file), hash: sha(buf), w, h, shrunk: false };
  const k = maxSide / Math.max(w, h), nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k));
  const cv = createCanvas(nw, nh), cx = cv.getContext('2d');
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(await loadImage(buf), 0, 0, nw, nh);
  const out = cv.toBuffer('image/png'), hash = sha(out), path = resolve(dir, `shrunk-${hash.slice(0, 16)}.png`);
  await mkdir(dir, { recursive: true });
  if (!existsSync(path)) await writeFile(path, out);
  return { path, hash, w: nw, h: nh, shrunk: true };
}

/** The default engine: the OpenCode command line in one shot, JSON events on stdout.
 * The message comes first, then one `-f` per picture; the model reads them with its Read tool.
 * Usage (input/output tokens, cost) is summed from the `step_finish` events. The run happens in an
 * empty scratch folder (also its PWD), so no project files load as instructions. A premium-family model name
 * is refused outright, and so is any model whose name does not end in `-free`. */
export function opencodeCommand({ bin = 'opencode', extraArgs = [], timeoutMs = 300_000, cwd = null } = {}) {
  return ({ model, prompt, images }) => new Promise((ok, fail) => {
    if (new RegExp('cla' + 'ude', 'i').test(model)) return fail(new Error(`refusing premium-family model "${model}": the screen checks never use one`));
    if (!/-free$/.test(model)) return fail(new Error(`refusing OpenCode model "${model}": only a model whose name ends in -free runs through OpenCode`));
    const run = async () => {
      const dir = cwd ?? await mkdtemp(join(tmpdir(), 'rtd-screen-model-'));
      const args = ['run', '-m', model, '--format', 'json', prompt, ...images.flatMap((p) => ['-f', p]), ...extraArgs];
      return new Promise((ok2, fail2) => {
        // OpenCode finds opencode.json through $PWD, so the child's PWD is its scratch folder, not the parent's
        const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: dir, env: { ...process.env, PWD: dir } });
        let out = '', err = '';
        const timer = setTimeout(() => { p.kill(); fail2(new Error('model command timed out')); }, timeoutMs);
        p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
        p.on('error', (e) => { clearTimeout(timer); fail2(e); });
        p.on('close', (code) => {
          clearTimeout(timer);
          const { text, usage } = parseEvents(out);
          if (text == null) return fail2(new Error(`model command gave no text (exit ${code}): ${(out || err).slice(0, 200)}`));
          ok2({ text, usage });
        });
      });
    };
    run().then(ok, fail);
  });
}

/** The environment for the claude child only. When CLAUDE_CODE_OAUTH_TOKEN is not set and LOOK_CLAUDE_TOKEN_FILE names a
 * readable file, its trimmed text is passed as CLAUDE_CODE_OAUTH_TOKEN. The token is never printed, logged, cached or written. */
export async function claudeEnv(base = process.env) {
  const env = { ...base };
  if (!env.CLAUDE_CODE_OAUTH_TOKEN && env.LOOK_CLAUDE_TOKEN_FILE) {
    const t = (await readFile(env.LOOK_CLAUDE_TOKEN_FILE, 'utf8').catch(() => '')).trim();
    if (t) env.CLAUDE_CODE_OAUTH_TOKEN = t;
  }
  return env;
}

/** The Claude Code command line: no session, the prompt on stdin, run from an empty scratch folder; each
 * picture's folder is added so its Read tool can open them. Cost is the command's own `total_cost_usd`. */
export function claudeCommand({ bin = 'claude', extraArgs = [], timeoutMs = 300_000, cwd = null } = {}) {
  return async ({ model, prompt, images }) => {
    const dir = cwd ?? await mkdtemp(join(tmpdir(), 'rtd-screen-model-'));
    const dirs = [...new Set(images.map((p) => dirname(p)))];
    const args = ['-p', '--model', model, '--output-format', 'json', '--allowedTools', 'Read', '--no-session-persistence', ...extraArgs, ...dirs.flatMap((d) => ['--add-dir', d])];
    const env = await claudeEnv();
    return new Promise((ok, fail) => {
      const p = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: dir, env });
      let out = '', err = '';
      const timer = setTimeout(() => { p.kill(); fail(new Error('model command timed out')); }, timeoutMs);
      p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
      p.on('error', (e) => { clearTimeout(timer); fail(e); });
      p.on('close', () => {
        clearTimeout(timer);
        let j; try { j = JSON.parse(out); } catch { return fail(new Error(`model command gave no JSON: ${(out || err).slice(0, 200)}`)); }
        if (j.is_error) return fail(new Error(`model command error: ${j.result ?? j.api_error}`));
        ok({ text: j.result ?? '', usage: { input: (j.usage?.input_tokens ?? 0) + (j.usage?.cache_read_input_tokens ?? 0) + (j.usage?.cache_creation_input_tokens ?? 0), output: j.usage?.output_tokens ?? 0, cost: j.total_cost_usd ?? 0 } });
      });
      p.stdin.end(prompt);
    });
  };
}

/** Codex: `codex exec -m MODEL --json -i pic ...`, the prompt on stdin, read-only, no session, an empty scratch folder.
 * Codex reports tokens but no price, so cost is tokens times `prices[model]` ({ input, output }, dollars per million), else 0. */
export function codexCommand({ bin = 'codex', extraArgs = [], timeoutMs = 300_000, cwd = null, prices = CONFIG.look?.prices ?? {}, effort = CONFIG.look?.effort ?? null } = {}) {
  return async ({ model, prompt, images }) => {
    const dir = cwd ?? await mkdtemp(join(tmpdir(), 'rtd-screen-model-'));
    const args = ['exec', '-m', model, ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : []), '--json', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-C', dir, ...images.flatMap((f) => ['-i', f]), ...extraArgs];
    return new Promise((ok, fail) => {
      const p = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: dir });
      let out = '', err = '';
      const timer = setTimeout(() => { p.kill(); fail(new Error('model command timed out')); }, timeoutMs);
      p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
      p.on('error', (e) => { clearTimeout(timer); fail(e); });
      p.on('close', (code) => {
        clearTimeout(timer);
        const { text, usage } = parseCodexEvents(out, prices[model]);
        if (text == null) return fail(new Error(`model command gave no text (exit ${code}): ${(err || out).slice(0, 300)}`));
        ok({ text, usage });
      });
      p.stdin.end(prompt);
    });
  };
}

/** Fold `codex exec --json` events: the agent messages' text; tokens from `turn.completed` usage. */
export function parseCodexEvents(out, price = null) {
  let text = null, input = 0, output = 0;
  for (const line of String(out ?? '').split('\n')) {
    const l = line.trim();
    if (!l.startsWith('{')) continue;
    let j; try { j = JSON.parse(l); } catch { continue; }
    const item = j.item ?? null;
    if (j.type === 'item.completed' && item?.type === 'agent_message' && typeof item.text === 'string') text = text == null ? item.text : `${text}\n${item.text}`;
    if (j.type === 'turn.completed') { input += j.usage?.input_tokens ?? 0; output += (j.usage?.output_tokens ?? 0) + (j.usage?.reasoning_output_tokens ?? 0); }
  }
  const cost = price ? (input * (price.input ?? 0) + output * (price.output ?? 0)) / 1e6 : 0;
  return { text, usage: { input, output, cost } };
}

/** Which engine runs a model name. Pure. */
export function engineOf(model) {
  if (/^claude-/i.test(model)) return 'claude';
  if (/^gpt-/i.test(model)) return 'codex';
  return 'opencode';
}
const isPremium = (model) => /^(claude-|gpt-|opencode\/gpt-)/i.test(model);

/** The default command: routes by `engineOf`, and runs a premium name only when `allow` lists it. */
export function engineCommand({ allow = CONFIG.look?.premium ?? [], engines = {} } = {}) {
  const e = { opencode: opencodeCommand(), claude: claudeCommand(), codex: codexCommand(), ...engines };
  return (args) => {
    if (isPremium(args.model) && !allow.includes(args.model)) return Promise.reject(new Error(`refusing premium model "${args.model}": not listed in config look.premium`));
    return e[engineOf(args.model)](args);
  };
}

/** Fold `opencode run --format json` events: concatenated `text` parts, tokens and cost from `step_finish`. */
export function parseEvents(out) {
  let text = '', input = 0, output = 0, cost = 0, seen = false;
  for (const line of String(out ?? '').split('\n')) {
    const l = line.trim();
    if (!l.startsWith('{')) continue;
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j.type === 'text' && typeof j.part?.text === 'string') { text += j.part.text; seen = true; }
    if (j.type === 'step_finish') {
      const t = j.part?.tokens ?? {};
      input += t.input ?? 0; output += (t.output ?? 0) + (t.reasoning ?? 0); cost += j.part?.cost ?? 0; seen = true;
    }
  }
  return { text: seen && text ? text : null, usage: { input, output, cost } };
}

export function makeModel({ command = engineCommand(), cacheDir = 'qa/.scratch/screen/model-cache', logFile = null, maxCalls = Infinity, maxCost = Number(process.env.LOOK_MAX_COST ?? Infinity), maxSide = MAX_SIDE } = {}) {
  const stats = { calls: 0, cached: 0, retries: 0, parseFailures: 0, input: 0, output: 0, cost: 0, byModel: {} };
  const log = async (row) => { if (logFile) { await mkdir(dirname(logFile), { recursive: true }); await appendFile(logFile, JSON.stringify(row) + '\n'); } };
  const call = async (args) => {
    if (stats.calls >= maxCalls) throw new CallCapError(`call cap reached (${maxCalls})`);
    if (stats.cost >= maxCost) throw new CallCapError(`cost cap reached (${maxCost})`);
    stats.calls++;
    const r = await command(args);
    const u = r.usage ?? {};
    stats.input += u.input ?? 0; stats.output += u.output ?? 0; stats.cost += u.cost ?? 0;
    const m = (stats.byModel[args.model] ??= { calls: 0, input: 0, output: 0 });
    m.calls++; m.input += u.input ?? 0; m.output += u.output ?? 0;
    await log({ t: new Date().toISOString(), model: args.model, images: args.images.length, input: u.input ?? 0, output: u.output ?? 0, cost: u.cost ?? 0, tag: args.tag ?? null });
    return r.text;
  };

  async function ask({ model, images, prompt, schema, tag = null }) {
    const pics = [];
    for (const f of images) pics.push(await preparePicture(f, { maxSide, dir: cacheDir }));
    const key = sha(JSON.stringify({ model, prompt, schema, pics: pics.map((p) => p.hash) }));
    const file = resolve(cacheDir, `${key}.json`);
    if (existsSync(file)) { stats.cached++; return JSON.parse(await readFile(file, 'utf8')).answer; }
    const names = pics.map((p, i) => `${i + 1}. ${p.path}`).join('\n');
    const full = `${prompt}\n\nThe attached picture${pics.length > 1 ? `s, in this order` : ''} (read each with the Read tool at its path):\n${names}\n\nAnswer with one JSON value only, no other words, matching this JSON Schema:\n${JSON.stringify(schema)}`;
    let problem = null, answer;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) stats.retries++;
      const text = await call({ model, prompt: attempt ? `${full}\n\nYour last answer was rejected (${problem}). Answer again, JSON only.` : full, images: pics.map((p) => p.path), tag });
      try {
        answer = extractJson(text);
        const bad = validate(answer, schema);
        if (!bad.length) { await mkdir(cacheDir, { recursive: true }); await writeFile(file, JSON.stringify({ model, tag, answer })); return answer; }
        problem = bad.slice(0, 3).join('; '); stats.parseFailures++;
      } catch (e) { if (!(e instanceof BadAnswerError)) throw e; problem = e.message; stats.parseFailures++; }
    }
    throw new BadAnswerError(`bad answer twice: ${problem}`);
  }
  return { ask, stats };
}
