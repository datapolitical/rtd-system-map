// One way to ask a model about pictures. `makeModel(opts)` returns `{ ask, stats }`.
//   ask({ model, images, prompt, schema }) -> parsed JSON that matches `schema`.
// - The command is an option: `command({ model, prompt, images, schema })` returns `{ text, usage }`.
//   The default runs the Claude Code command line without a session (`claude -p --model M --output-format json`),
//   the prompt on stdin, the pictures as file paths the model reads with its Read tool.
// - Pictures are PNG only, and no side longer than `maxSide` (1568 px; the model does not take more unshrunk):
//   a longer one is shrunk into the cache folder first. Crops are cut from the 3x capture, never from a 1x one.
// - A cache keyed by the pictures' hashes, the model, the prompt and the schema: a rerun costs no call.
// - A bad answer (not JSON, or not matching the schema) is retried once; the retry counts as a call.
// - Every real call is appended to a log (calls, tokens); `maxCalls` is a hard cap: the call after it throws.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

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

/** The default engine: the Claude Code command line, no session, the prompt on stdin. */
export function claudeCommand({ bin = 'claude', extraArgs = [], timeoutMs = 300_000 } = {}) {
  return ({ model, prompt, images }) => new Promise((ok, fail) => {
    const dirs = [...new Set(images.map((p) => dirname(p)))];
    const args = ['-p', '--model', model, '--output-format', 'json', '--allowedTools', 'Read', '--no-session-persistence', ...extraArgs, ...dirs.flatMap((d) => ['--add-dir', d])];
    const p = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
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
}

export function makeModel({ command = claudeCommand(), cacheDir = 'qa/.scratch/screen/model-cache', logFile = null, maxCalls = Infinity, maxSide = MAX_SIDE } = {}) {
  const stats = { calls: 0, cached: 0, retries: 0, input: 0, output: 0, cost: 0, byModel: {} };
  const log = async (row) => { if (logFile) { await mkdir(dirname(logFile), { recursive: true }); await appendFile(logFile, JSON.stringify(row) + '\n'); } };
  const call = async (args) => {
    if (stats.calls >= maxCalls) throw new CallCapError(`call cap reached (${maxCalls})`);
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
    const full = `${prompt}\n\nThe picture${pics.length > 1 ? 's are files you read with the Read tool, in this order' : ' is a file you read with the Read tool'}:\n${names}\n\nAnswer with one JSON value only, no other words, matching this JSON Schema:\n${JSON.stringify(schema)}`;
    let problem = null, answer;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) stats.retries++;
      const text = await call({ model, prompt: attempt ? `${full}\n\nYour last answer was rejected (${problem}). Answer again, JSON only.` : full, images: pics.map((p) => p.path), tag });
      try {
        answer = extractJson(text);
        const bad = validate(answer, schema);
        if (!bad.length) { await mkdir(cacheDir, { recursive: true }); await writeFile(file, JSON.stringify({ model, tag, answer })); return answer; }
        problem = bad.slice(0, 3).join('; ');
      } catch (e) { if (!(e instanceof BadAnswerError)) throw e; problem = e.message; }
    }
    throw new BadAnswerError(`bad answer twice: ${problem}`);
  }
  return { ask, stats };
}
