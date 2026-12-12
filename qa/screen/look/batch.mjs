// Several items in one model call, the answer a list keyed by item number. Used by the audit, the sweep and the trace.
//   askBatch(model, { model, items, itemSchema, intro, tag }) -> answers aligned with `items`
// An item is `{ images: [file, ...], text }`: its pictures and the words about it. The pictures of all items go in one list
// (the model's own picture numbering); the prompt says which numbers belong to which item. A batch is at most `MAX_BATCH` items.
// The answer is `{ items: [{ n, ...itemSchema }] }` with exactly one entry per item; a list with a repeated or missing number
// is a bad answer (the model layer retries once).
import { BadAnswerError } from './model.mjs';

export const MAX_BATCH = 10;

/** Split into lists of at most `size`, order kept. Pure. */
export function chunk(list, size = MAX_BATCH) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** The schema of a batched answer for `n` items whose own answer matches `item` (a schema with properties and required). Pure. */
export function batchSchema(item, n) {
  return { type: 'object', required: ['items'], additionalProperties: false, properties: { items: { type: 'array', minItems: n, maxItems: n, items: {
    type: 'object', required: ['n', ...(item.required ?? [])], additionalProperties: false,
    properties: { n: { type: 'integer', minimum: 1, maximum: n }, ...item.properties } } } } };
}

/** The list a model answered, put in item order; throws when a number is missing or repeated. Pure. */
export function inOrder(answer, n) {
  const slot = Array(n).fill(null);
  for (const a of answer.items) {
    if (slot[a.n - 1]) throw new BadAnswerError(`item ${a.n} answered twice`);
    slot[a.n - 1] = a;
  }
  const miss = slot.findIndex((x) => !x);
  if (miss >= 0) throw new BadAnswerError(`item ${miss + 1} not answered`);
  return slot.map(({ n: _n, ...rest }) => rest);
}

/** The words that say which pictures belong to which item. Pure. */
export function itemBlock(items) {
  let at = 0;
  return items.map((it, i) => {
    const from = at + 1; at += it.images.length;
    return `Item ${i + 1} (${it.images.length === 1 ? `picture ${from}` : `pictures ${from} to ${at}`}): ${it.text}`;
  }).join('\n');
}

export async function askBatch(m, { model, items, itemSchema, intro, tag }) {
  if (!items.length) return [];
  if (items.length > MAX_BATCH) throw new Error(`a batch holds at most ${MAX_BATCH} items`);
  const prompt = `${intro}\n\nThere are ${items.length} item${items.length === 1 ? '' : 's'}. Answer each one on its own; what you see in one item says nothing about another. Answer {"items":[...]} with exactly one entry per item, each carrying its item number as "n".\n\n${itemBlock(items)}`;
  const answer = await m.ask({ model, images: items.flatMap((i) => i.images), prompt, schema: batchSchema(itemSchema, items.length), tag });
  return inOrder(answer, items.length);
}

/** Every item in batches of `size`; returns answers in item order. */
export async function askAll(m, { items, size = MAX_BATCH, ...rest }) {
  const out = [];
  for (const part of chunk(items, size)) out.push(...await askBatch(m, { items: part, ...rest }));
  return out;
}
