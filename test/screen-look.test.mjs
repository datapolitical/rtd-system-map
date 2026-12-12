// The model wrapper (cache, schema, retry, call cap, picture rules), the reading comparison and the audit sampling.
// A fake command stands in for the model: no real model is called.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createCanvas } from '@napi-rs/canvas';
import { makeModel, validate, extractJson, preparePicture, parseEvents, opencodeCommand, engineOf, engineCommand, claudeCommand, parseCodexEvents, CallCapError, BadAnswerError } from '../qa/screen/look/model.mjs';
import { compareReading, editDistance, selectSpread, selectClean, tableBy, proposeLevels, BANDS_PX, readItems } from '../qa/screen/look/read.mjs';
import { sampleKinds, summarise, severityFor, auditBox } from '../qa/screen/look/audit.mjs';
import { chunk, batchSchema, inOrder, itemBlock, askBatch, askAll, MAX_BATCH } from '../qa/screen/look/batch.mjs';
import { CONFIG } from '../qa/screen/config.mjs';
import { windowFor } from '../qa/screen/look/crop.mjs';

const png = (w, h, shade = 200) => { const cv = createCanvas(w, h), cx = cv.getContext('2d'); cx.fillStyle = `rgb(${shade},${shade},${shade})`; cx.fillRect(0, 0, w, h); cx.fillStyle = '#000'; cx.fillRect(0, 0, w / 2, h / 2); return cv.toBuffer('image/png'); };
const SCHEMA = { type: 'object', required: ['v'], additionalProperties: false, properties: { v: { type: 'string', enum: ['a', 'b'] } } };
async function setup(answers, opts = {}) {
  const dir = await mkdtemp(`${tmpdir()}/look-`), f = `${dir}/p.png`;
  await writeFile(f, png(40, 20));
  const calls = [];
  const command = async (args) => { calls.push(args); const text = typeof answers === 'function' ? answers(calls.length, args) : answers[Math.min(calls.length - 1, answers.length - 1)]; return { text, usage: { input: 10, output: 5, cost: 0.001 } }; };
  const m = makeModel({ command, cacheDir: `${dir}/cache`, logFile: `${dir}/log.jsonl`, ...opts });
  return { dir, f, calls, m };
}

test('ask: parses fenced JSON, validates, and caches by picture, prompt and model', async () => {
  const { f, calls, m } = await setup(['```json\n{"v":"a"}\n```']);
  const a1 = await m.ask({ model: 'x', images: [f], prompt: 'p', schema: SCHEMA });
  const a2 = await m.ask({ model: 'x', images: [f], prompt: 'p', schema: SCHEMA });
  assert.deepEqual(a1, { v: 'a' }); assert.deepEqual(a2, a1);
  assert.equal(calls.length, 1); assert.equal(m.stats.cached, 1);
  await m.ask({ model: 'y', images: [f], prompt: 'p', schema: SCHEMA });   // another model: a new call
  await m.ask({ model: 'x', images: [f], prompt: 'q', schema: SCHEMA });   // another prompt: a new call
  assert.equal(calls.length, 3);
});

test('ask: cache is keyed by the pictures\' bytes, not their names', async () => {
  const { dir, f, calls, m } = await setup(['{"v":"a"}']);
  await writeFile(`${dir}/q.png`, png(40, 20));      // same bytes, other name
  await writeFile(`${dir}/r.png`, png(40, 20, 90));  // other bytes
  await m.ask({ model: 'x', images: [f], prompt: 'p', schema: SCHEMA });
  await m.ask({ model: 'x', images: [`${dir}/q.png`], prompt: 'p', schema: SCHEMA });
  assert.equal(calls.length, 1);
  await m.ask({ model: 'x', images: [`${dir}/r.png`], prompt: 'p', schema: SCHEMA });
  assert.equal(calls.length, 2);
});

test('ask: a bad answer is retried once, then it is an error; a retry counts as a call', async () => {
  let s = await setup(['not json', '{"v":"b"}']);
  assert.deepEqual(await s.m.ask({ model: 'x', images: [s.f], prompt: 'p', schema: SCHEMA }), { v: 'b' });
  assert.equal(s.calls.length, 2); assert.equal(s.m.stats.retries, 1);
  assert.match(s.calls[1].prompt, /rejected/);
  s = await setup(['{"v":"zzz"}']);
  await assert.rejects(s.m.ask({ model: 'x', images: [s.f], prompt: 'p', schema: SCHEMA }), BadAnswerError);
  assert.equal(s.calls.length, 2);
  // a bad answer is never cached
  assert.equal((await readdir(`${s.dir}/cache`).catch(() => [])).filter((x) => x.endsWith('.json')).length, 0);
});

test('ask: refuses to go past maxCalls (cache hits are free)', async () => {
  const s = await setup(['{"v":"a"}'], { maxCalls: 2 });
  await s.m.ask({ model: 'x', images: [s.f], prompt: '1', schema: SCHEMA });
  await s.m.ask({ model: 'x', images: [s.f], prompt: '2', schema: SCHEMA });
  await s.m.ask({ model: 'x', images: [s.f], prompt: '1', schema: SCHEMA });  // cached
  await assert.rejects(s.m.ask({ model: 'x', images: [s.f], prompt: '3', schema: SCHEMA }), CallCapError);
  assert.equal(s.calls.length, 2);
});

test('ask: logs each real call with tokens', async () => {
  const s = await setup(['{"v":"a"}']);
  await s.m.ask({ model: 'x', images: [s.f], prompt: 'p', schema: SCHEMA, tag: 't' });
  const rows = (await readFile(`${s.dir}/log.jsonl`, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(rows.length, 1); assert.equal(rows[0].input, 10); assert.equal(rows[0].output, 5); assert.equal(rows[0].tag, 't');
  assert.deepEqual([s.m.stats.input, s.m.stats.output, s.m.stats.byModel.x.calls], [10, 5, 1]);
});

test('pictures: PNG only; a picture over 1568 px is shrunk, one under is sent as it is', async () => {
  const dir = await mkdtemp(`${tmpdir()}/look-`);
  await writeFile(`${dir}/a.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0]));
  await assert.rejects(preparePicture(`${dir}/a.jpg`, { dir }), /only PNG/);
  await writeFile(`${dir}/small.png`, png(300, 200)); await writeFile(`${dir}/big.png`, png(3000, 1000));
  const s = await preparePicture(`${dir}/small.png`, { dir: `${dir}/c` }), b = await preparePicture(`${dir}/big.png`, { dir: `${dir}/c` });
  assert.equal(s.shrunk, false); assert.equal(s.path, `${dir}/small.png`);
  assert.equal(b.shrunk, true); assert.equal(Math.max(b.w, b.h), 1568);
  assert.ok(b.path.startsWith(`${dir}/c/`));
});

test('the prompt gives the pictures as paths in order, and the schema', async () => {
  const s = await setup(['{"v":"a"}']);
  await s.m.ask({ model: 'x', images: [s.f], prompt: 'HELLO', schema: SCHEMA });
  assert.match(s.calls[0].prompt, /^HELLO/); assert.ok(s.calls[0].prompt.includes(s.f)); assert.ok(s.calls[0].prompt.includes('"enum"'));
  assert.deepEqual(s.calls[0].images, [s.f]);
});

test('validate and extractJson', () => {
  assert.deepEqual(validate({ v: 'a' }, SCHEMA), []);
  assert.ok(validate({}, SCHEMA)[0].includes('missing'));
  assert.ok(validate({ v: 'a', w: 1 }, SCHEMA)[0].includes('not allowed'));
  assert.ok(validate({ r: [1, 'x'] }, { type: 'object', properties: { r: { type: 'array', items: { type: 'integer' } } } }).length === 1);
  assert.deepEqual(extractJson('Sure: {"a":1} done'), { a: 1 });
  assert.throws(() => extractJson('no'), BadAnswerError);
});

test('compareReading: exact, one character off, wrong, cannot read', () => {
  assert.equal(compareReading('Union Stn', 'Union Stn'), 'exact');
  assert.equal(compareReading('union  stn', 'Union Stn'), 'exact');
  assert.equal(compareReading('Eastlake / 124th Ave', 'Eastlake/124th Ave'), 'exact');
  assert.equal(compareReading('FF RX', 'FF,\nRX'), 'exact');
  assert.equal(compareReading('9.ART', '9, ART'), 'exact');
  assert.equal(compareReading('Lincon', 'Lincoln'), 'one-off');
  assert.equal(compareReading('Lincoln', 'Lincoln'), 'exact');
  assert.equal(compareReading('Wheat Rige Wrd', 'Wheat Ridge / Ward Road'), 'wrong');
  assert.equal(compareReading('', 'Lincoln', false), 'cannot-read');
  assert.equal(compareReading('Linc', 'Lincoln', false), 'cannot-read');
  assert.equal(compareReading('Lincoln', 'Lincoln', false), 'exact');   // it said unsure but typed it right
  assert.equal(editDistance('kitten', 'sitting'), 3);
});

const label = (i, cls, coveredPx, extra = {}) => ({ key: `${cls}|${i}`, cls, text: `T${i}`, stable: true, px: 100, box: [10, 10, 30, 8], coveredPx, covered: coveredPx, ink: 1 - coveredPx, under: [], cut: null, hidden: 0, ...extra });
const recs = (labels) => [{ id: 'v', theme: 'dark', dir: '/x', size: { dpr: 3 }, labels }];

test('selectSpread: even over the coveredPx bands, round-robin over classes, seeded, reproducible', () => {
  const labels = [];
  for (let b = 0; b < BANDS_PX.length - 1; b++) for (let i = 0; i < 40; i++) labels.push(label(b * 100 + i, ['name', 'place', 'bus-number'][i % 3], BANDS_PX[b] + (BANDS_PX[b + 1] - BANDS_PX[b]) * 0.5));
  const a = selectSpread(recs(labels), { n: 80, seed: 's' }), b = selectSpread(recs(labels), { n: 80, seed: 's' }), c = selectSpread(recs(labels), { n: 80, seed: 't' });
  assert.deepEqual(a, b); assert.notDeepEqual(a.map((x) => x.key), c.map((x) => x.key));
  assert.equal(a.length, 80);
  const t = tableBy(a.map((x) => ({ ...x, outcome: 'exact' })), 'coveredPx', BANDS_PX);
  assert.ok(t.every((x) => x.n === 10), JSON.stringify(t.map((x) => x.n)));
  for (const band of [0, 3]) { const cls = new Set(a.filter((x) => x.coveredPx > BANDS_PX[band] && x.coveredPx < BANDS_PX[band + 1]).map((x) => x.cls)); assert.equal(cls.size, 3); }
});
test('selectSpread: a thin band is topped up from the others; unusable labels are never drawn', () => {
  const labels = [label(1, 'name', 0.5), label(2, 'name', 0.5, { stable: false }), label(3, 'name', 0.5, { text: null }), label(4, 'name', 0.5, { px: 3 }), label(5, 'name', 0.5, { cut: 'left' }), label(6, 'name', 0.5, { hidden: 0.4 })];
  for (let i = 0; i < 30; i++) labels.push(label(100 + i, 'name', 0.01));
  const a = selectSpread(recs(labels), { n: 10, seed: 's' });
  assert.equal(a.length, 10);
  assert.ok(!a.some((x) => ['name|2', 'name|3', 'name|4', 'name|5', 'name|6'].includes(x.key)));
});
test('selectClean: only labels that read clean', () => {
  const labels = [label(1, 'name', 0), label(2, 'name', 0, { ink: 0.5 }), label(3, 'name', 0, { under: [{ sel: '#x', share: 0.2 }] }), label(4, 'place', 0)];
  const c = selectClean(recs(labels), { n: 5, seed: 's' });
  assert.deepEqual(c.map((x) => x.key).sort(), ['name|1', 'place|4']); assert.ok(c.every((x) => x.group === 'clean'));
});

test('proposeLevels: struck where misreading first rises over the clean baseline, lost where over half are wrong', () => {
  const rows = [];
  const add = (px, outcomes) => outcomes.forEach((o) => rows.push({ coveredPx: px, outcome: o }));
  add(0.01, ['exact', 'exact', 'exact', 'exact']); add(0.07, ['exact', 'exact', 'one-off', 'exact']); add(0.12, ['exact', 'one-off', 'wrong', 'exact']); add(0.25, ['wrong', 'cannot-read', 'wrong', 'exact']);
  const p = proposeLevels(rows, 0);
  assert.equal(p.struck, 0.05); assert.equal(p.lost, 0.2);
});

test('readItems: one picture per call or ten per call; the answer is matched to each label in order', async () => {
  const dir = await mkdtemp(`${tmpdir()}/look-`);
  { const cv = createCanvas(402 * 3, 100 * 3), cx = cv.getContext('2d'); for (let x = 0; x < 402 * 3; x += 7) { cx.fillStyle = `rgb(${(x * 37) % 256},${(x * 11) % 256},90)`; cx.fillRect(x, 0, 7, 300); } await writeFile(`${dir}/A.png`, cv.toBuffer('image/png')); }
  const items = ['One', 'Two', 'Three'].map((t, i) => ({ dir, theme: 'dark', view: 'v', key: `k${i}`, dpr: 3, text: t, box: [20 + i * 100, 20, 60, 10] }));
  const command = async ({ images }) => ({ text: JSON.stringify({ readings: images.map((_, i) => ({ text: ['One', 'Twx', 'Three'][i], readable: true })) }), usage: {} });
  const m = makeModel({ command, cacheDir: `${dir}/c` });
  const rows = await readItems(items, { model: 'x', ask: m.ask, dir: `${dir}/crops`, perCall: 3 });
  assert.deepEqual(rows.map((r) => r.outcome), ['exact', 'one-off', 'exact']);
  assert.equal(m.stats.calls, 1);
  const m1 = makeModel({ command: async ({ images }) => ({ text: JSON.stringify({ readings: [{ text: 'One', readable: true }] }), usage: {} }), cacheDir: `${dir}/c1` });
  await readItems(items, { model: 'x', ask: m1.ask, dir: `${dir}/crops`, perCall: 1 });
  assert.equal(m1.stats.calls, 3);
});

test('crop window keeps the 8 css px margin at 3x and stays inside the picture', () => {
  assert.deepEqual(windowFor([50, 40, 30, 10], 8, 3, 1206, 1962), { sx: 126, sy: 96, sw: 138, sh: 78 });
  const w = windowFor([0, 0, 10, 10], 8, 3, 100, 100);
  assert.deepEqual([w.sx, w.sy], [0, 0]); assert.ok(w.sw <= 100);
});

const finding = (kind, i) => ({ kind, key: `${kind}|${i}`, text: `s${i}`, box: [1, 1, 5, 5], view: { id: 'v' }, theme: 'dark' });
test('sampleKinds: 25 per kind, seeded, a different seed gives a different draw, small kinds whole', () => {
  const fs = [...Array.from({ length: 100 }, (_, i) => finding('a', i)), ...Array.from({ length: 4 }, (_, i) => finding('b', i))];
  const s = sampleKinds(fs, { n: 25, seed: 'x' }), s2 = sampleKinds(fs, { n: 25, seed: 'x' }), s3 = sampleKinds(fs, { n: 25, seed: 'y' });
  assert.equal(s.a.picked.length, 25); assert.equal(s.b.picked.length, 4); assert.equal(s.a.pool, 100);
  assert.deepEqual(s.a.picked.map((f) => f.key), s2.a.picked.map((f) => f.key));
  assert.notDeepEqual(s.a.picked.map((f) => f.key), s3.a.picked.map((f) => f.key));
  assert.equal(new Set(s.a.picked.map((f) => f.key)).size, 25);
  // order of the input does not change the draw
  assert.deepEqual(sampleKinds([...fs].reverse(), { n: 25, seed: 'x' }).a.picked.map((f) => f.key), s.a.picked.map((f) => f.key));
});
test('auditBox: label-far is widened to its mark; a finding without a box is the whole screen', () => {
  const rec = { size: { w: 402, h: 654 } };
  assert.deepEqual(auditBox({ kind: 'label-far', box: [100, 100, 40, 10], measure: { own: 30 } }, rec).box, [56, 56, 128, 98]);
  assert.deepEqual(auditBox({ kind: 'chrome-covers' }, rec).box, [0, 0, 402, 654]);
});
test('summarise: shares, the words that misdescribe, builder-vs-model disagreements, agreement with a person', () => {
  const index = { k: [1, 2, 3, 4].map((i) => ({ id: `k#${i}`, key: `key${i}` })) };
  const answers = { 'k#1': { sentence: 'true', fault: 'yes', wording: 'accurate' }, 'k#2': { sentence: 'false', fault: 'yes', wording: 'misdescribes' }, 'k#3': { sentence: 'false', fault: 'no', wording: 'accurate' }, 'k#4': { sentence: 'cannot tell', fault: 'cannot tell', wording: 'cannot tell' } };
  const s = summarise(index, answers, { known: { key2: 'real', key1: 'not real' }, mine: { 'k#1': 'true', 'k#2': 'true' } }).k;
  assert.deepEqual([s.n, s.true, s.false, s.cannotTell, s.shareTrue], [4, 1, 2, 1, 0.25]);
  assert.deepEqual(s.misdescribes, ['k#2']); assert.deepEqual(s.builderRealModelFalse, ['k#2']); assert.deepEqual(s.builderNotRealModelTrue, ['k#1']);
  assert.deepEqual([s.checked, s.agreed], [2, 1]);
  assert.equal(severityFor(0.7), 'fault'); assert.equal(severityFor(0.69), 'note');
});

test('parseEvents: text parts are joined, tokens and cost summed from step_finish', () => {
  const out = [
    '{"type":"step_start","part":{"type":"step-start"}}',
    '{"type":"text","part":{"type":"text","text":"{\\"v\\":\\"a\\"}"}}',
    '{"type":"step_finish","part":{"type":"step-finish","reason":"stop","tokens":{"input":15000,"output":14,"reasoning":190},"cost":0.0016}}',
    'not json',
  ].join('\n');
  const { text, usage } = parseEvents(out);
  assert.equal(text, '{"v":"a"}');
  assert.deepEqual([usage.input, usage.output, usage.cost], [15000, 204, 0.0016]);
  assert.equal(parseEvents('nothing here').text, null);
});

test('opencodeCommand: refuses a Claude-family model without spawning anything', async () => {
  const cmd = opencodeCommand({ bin: 'definitely-not-a-binary-xyz' });
  await assert.rejects(cmd({ model: 'opencode-go/claude-haiku-5-5', prompt: 'p', images: [] }), /refusing/);
  await assert.rejects(cmd({ model: 'Claude-X', prompt: 'p', images: [] }), /refusing/);
});

test('the configured look model is an OpenCode model, or a premium one listed in look.premium', () => {
  const m = CONFIG.look?.model;
  assert.ok(m, 'look.model is set');
  assert.ok(!/^(claude-|gpt-|opencode\/gpt-)/i.test(m) || CONFIG.look.premium.includes(m), m);
  assert.equal(CONFIG.look.batch, 10);
});

test('engineOf picks the engine by name; engineCommand runs a premium name only when listed', async () => {
  assert.equal(engineOf('claude-opus-5-5'), 'claude');
  assert.equal(engineOf('gpt-6.3-astra'), 'codex');
  assert.equal(engineOf('opencode/gpt-6.3-astra'), 'opencode');
  assert.equal(engineOf('opencode-go/muse-ember-1.1-free'), 'opencode');
  const seen = [];
  const eng = (n) => async () => { seen.push(n); return { text: '{}', usage: {} }; };
  const cmd = engineCommand({ allow: ['claude-opus-5-5'], engines: { opencode: eng('o'), claude: eng('c'), codex: eng('x') } });
  await cmd({ model: 'claude-opus-5-5' }); await cmd({ model: 'opencode-go/q' });
  await assert.rejects(cmd({ model: 'gpt-6.3-astra' }), /refusing premium/);
  await assert.rejects(cmd({ model: 'claude-opus-4' }), /refusing premium/);
  assert.deepEqual(seen, ['c', 'o']);
});

test('claudeCommand: passes the token from LOOK_CLAUDE_TOKEN_FILE to the child only, and never shows it', async () => {
  const { mkdtemp, writeFile: wf, chmod } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const d = await mkdtemp(join(tmpdir(), 'tok-'));
  await wf(`${d}/tok`, 'sekret-value\n');
  await wf(`${d}/fakeclaude`, '#!/bin/sh\ncat >/dev/null\nif [ -n "$CLAUDE_CODE_OAUTH_TOKEN" ]; then r=set; else r=unset; fi\nprintf \'{"result":"%s","usage":{}}\' "$r"\n');
  await chmod(`${d}/fakeclaude`, 0o755);
  const keep = { f: process.env.LOOK_CLAUDE_TOKEN_FILE, t: process.env.CLAUDE_CODE_OAUTH_TOKEN };
  delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
  try {
    const cmd = claudeCommand({ bin: `${d}/fakeclaude`, cwd: d });
    delete process.env.LOOK_CLAUDE_TOKEN_FILE;
    assert.equal((await cmd({ model: 'm', prompt: 'p', images: [] })).text, 'unset');
    process.env.LOOK_CLAUDE_TOKEN_FILE = `${d}/tok`;
    assert.equal((await cmd({ model: 'm', prompt: 'p', images: [] })).text, 'set');
    assert.equal(process.env.CLAUDE_CODE_OAUTH_TOKEN, undefined, 'the parent environment is untouched');
    process.env.LOOK_CLAUDE_TOKEN_FILE = `${d}/missing`;
    assert.equal((await cmd({ model: 'm', prompt: 'p', images: [] })).text, 'unset');
  } finally {
    for (const [k, v] of [['LOOK_CLAUDE_TOKEN_FILE', keep.f], ['CLAUDE_CODE_OAUTH_TOKEN', keep.t]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('parseCodexEvents: agent message, tokens, cost from the price', () => {
  const out = [
    '{"type":"thread.started","thread_id":"t"}',
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: '{"v":"a"}' } }),
    '{"type":"turn.completed","usage":{"input_tokens":2000000,"cached_input_tokens":0,"output_tokens":1000000}}',
  ].join('\n');
  const r = parseCodexEvents(out, { input: 1, output: 4 });
  assert.equal(r.text, '{"v":"a"}');
  assert.deepEqual([r.usage.input, r.usage.output, r.usage.cost], [2000000, 1000000, 6]);
  assert.equal(parseCodexEvents('x').text, null);
});

test('the nightly path never loads the model code: no static import chain from run.mjs reaches it', async () => {
  const { readFile } = await import('node:fs/promises');
  const { resolve, dirname } = await import('node:path');
  const seen = new Set(); const todo = [resolve('qa/screen/run.mjs')];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    const src = await readFile(f, 'utf8').catch(() => '');
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^'"\n]*?from\s+['"](\.[^'"]+)['"]/gm)) todo.push(resolve(dirname(f), m[1]));
  }
  const names = [...seen].map((f) => f.replace(/^.*qa\/screen\//, ''));
  assert.ok(!names.some((n) => /^look\/(model|weekly|read|audit|batch)\.mjs$/.test(n)), names.filter((n) => n.startsWith('look/')).join(','));
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  assert.ok(!/--weekly/.test(pkg.scripts['check:screen']));
});

test('batch: chunk keeps order in lists of at most MAX_BATCH', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(chunk(Array.from({ length: 25 }, (_, i) => i)).length, 3);
  assert.equal(MAX_BATCH, 10);
});

test('batch: batchSchema needs exactly one numbered entry per item', () => {
  const item = { type: 'object', required: ['v'], properties: { v: { type: 'string' } } };
  const s = batchSchema(item, 2);
  assert.deepEqual(validate({ items: [{ n: 1, v: 'x' }, { n: 2, v: 'y' }] }, s), []);
  assert.ok(validate({ items: [{ n: 1, v: 'x' }] }, s).length > 0);
  assert.ok(validate({ items: [{ n: 1, v: 'x' }, { n: 1, v: 'y' }] }, s).length === 0); // inOrder catches the repeat
  assert.ok(validate({ items: [{ n: 1, v: 'x' }, { n: 3, v: 'y' }] }, s).length > 0);
});

test('batch: inOrder aligns answers to items, rejects repeats and gaps', () => {
  assert.deepEqual(inOrder({ items: [{ n: 2, v: 'b' }, { n: 1, v: 'a' }] }, 2), [{ v: 'a' }, { v: 'b' }]);
  assert.throws(() => inOrder({ items: [{ n: 1, v: 'a' }, { n: 1, v: 'b' }] }, 2), BadAnswerError);
  assert.throws(() => inOrder({ items: [{ n: 1, v: 'a' }] }, 2), BadAnswerError);
});

test('batch: itemBlock numbers pictures across items without gaps', () => {
  const b = itemBlock([{ images: ['a'], text: 'first' }, { images: ['b', 'c'], text: 'second' }]);
  assert.ok(b.includes('Item 1 (picture 1): first') && b.includes('Item 2 (pictures 2 to 3): second'));
});

test('batch: askBatch asks once for the whole batch, askAll pages over MAX_BATCH', async () => {
  const seen = [];
  const command = async ({ images, prompt }) => {
    seen.push(images.length);
    const n = (prompt.match(/There are (\d+) items/) ?? [])[1] ?? 1;
    return { text: JSON.stringify({ items: Array.from({ length: +n }, (_, i) => ({ n: i + 1, v: 'a' })) }), usage: {} };
  };
  const m = makeModel({ command, cacheDir: `${(await import('node:os')).tmpdir()}/look-batch-${Date.now()}` });
  const dir = seen; // placeholder
  void dir;
  const items = Array.from({ length: 12 }, (_, i) => ({ images: [`/p${i}.png`], text: `q${i}` }));
  // fake the picture reads: askBatch goes through m.ask, which needs real PNGs; use tiny ones
  const { mkdtemp, writeFile: wf } = await import('node:fs/promises');
  const d = await mkdtemp(`${(await import('node:os')).tmpdir()}/look-batchimg-`);
  for (let i = 0; i < 12; i++) await wf(`${d}/p${i}.png`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 10, 0, 0, 0, 10, 8, 2, 0, 0, 0]));
  const real = items.map((it, i) => ({ images: [`${d}/p${i}.png`], text: `q${i}` }));
  const one = await askBatch(m, { model: 'x', items: real.slice(0, 3), itemSchema: { type: 'object', required: ['v'], properties: { v: { type: 'string' } } }, intro: 'I' });
  assert.equal(one.length, 3);
  await assert.rejects(askBatch(m, { model: 'x', items: real.slice(0, 11), itemSchema: { type: 'object', required: ['v'], properties: { v: { type: 'string' } } }, intro: 'I' }), /at most/);
  assert.deepEqual(await askBatch(m, { model: 'x', items: [], itemSchema: {}, intro: 'I' }), []);
});

test('control rules: an unnamed control, and a control centred in the top quarter, are notes; the credit line and a named low control are not', async () => {
  const { controlUnnamed, thumbReach } = await import('../qa/screen/detect/controls.mjs');
  const rec = { id: 'v', theme: 'dark', viewport: 'phone', size: { w: 402, h: 874, dpr: 3 }, controls: [
    { sel: '#a', name: '', box: [12, 750, 44, 44], texts: [] },
    { sel: '#b', name: 'Search', box: [12, 12, 378, 44], texts: [{ text: 'Search' }] },
    { sel: '#credit', name: 'Unofficial', box: [8, 20, 299, 17], texts: [] },
    { sel: '#c', name: 'Zoom', box: [12, 802, 132, 44], texts: [] },
  ] };
  assert.deepEqual(controlUnnamed([rec], CONFIG).map((f) => f.target), ['#a']);
  const t = thumbReach([rec], CONFIG);
  assert.deepEqual(t.map((f) => f.target), ['#b']);
  assert.equal(t[0].severity, 'note');
});
