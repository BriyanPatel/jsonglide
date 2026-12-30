// The worker's side: the document in pieces for jq, examples made from it, and a result on the map.

import { LIST, NULL, NUMBER, OBJECT, STRING } from '../../doc.js';

const PIECE = 4 << 20;           // bytes given to jq at once
const LOOK = 400;                // values looked at for the examples

// The document from `from` on, which is a byte, or a value when it is JSON Lines. Broken lines are
// not in it.
export function piece(job, { from }) {
  const { engine } = job, { lines, values } = engine.facts();
  if (lines) { const { bytes, next } = engine.items(0, from, PIECE); return { text: job.move(bytes), next, last: next >= values, share: next / values }; }
  const { start, end } = engine.value(0), at = start + from, to = Math.min(end, at + PIECE);
  return { text: job.move(engine.source(at, to)), next: to - start, last: to >= end, share: (to - start) / (end - start) };
}

// A result as a map. It takes the place of the document there until the tool goes back to it.
export async function show(job, { text }) { await job.show(new Uint8Array(text)); }
export function back(job) { job.back(); }

// ---- examples

const plain = /^[A-Za-z_]\w*$/;
// A key as jq has it after a dot. The backslash of \( is doubled, so nothing in it is run.
export const step = (key) => (plain.test(key) ? `.${key}` : `.${JSON.stringify(key)}`);

// The way to a value as jq writes it. In JSON Lines it begins at the line, as the filter does.
export function wayTo(doc, value) {
  const steps = [];
  for (let v = value; v > 0; v = doc.parent(v)) {
    const up = doc.parent(v);
    if (up === 0 && doc.lines) break;
    if (doc.type(up) === OBJECT) { steps.push(step(doc.key(v))); continue; }
    let i = 0;
    for (let k = up + 1; k !== v; k = doc.next(k)) i++;
    steps.push(`[${i}]`);
  }
  const all = steps.reverse().join('');
  return all.startsWith('.') ? all : `.${all}`;
}
export const way = (job, { value }) => wayTo(job.doc, value);

function first(doc, value, most = LOOK) { const all = []; for (const v of doc.members(value)) { all.push(v); if (all.length === most) break; } return all; }

// The largest list of objects near the top, and what its objects have in common.
function table(doc) {
  let best = null;
  const open = [{ v: 0, deep: 0 }];
  for (let n = 0; open.length && n < LOOK; n++) {
    const { v, deep } = open.shift(), type = doc.type(v);
    if (type === LIST) {
      const items = first(doc, v);
      if (items.length > 1 && items.every((i) => doc.type(i) === OBJECT) && (!best || items.length > best.items.length)) best = { list: v, items };
    }
    if (deep < 3) for (const k of first(doc, v, 40)) if (doc.type(k) >= LIST) open.push({ v: k, deep: deep + 1 });
  }
  if (!best) return null;
  const fields = new Map();
  for (const item of best.items) for (const k of first(doc, item, 60)) {
    const key = doc.key(k), f = fields.get(key) ?? { key, types: new Set(), values: [] };
    f.types.add(doc.type(k) === 1 ? 2 : doc.type(k));
    if (doc.type(k) < LIST && doc.next(k) === k + 1) f.values.push(doc.raw(k).slice(0, 200));
    fields.set(key, f);
  }
  const all = [...fields.values()].filter((f) => f.values.length === best.items.length && !f.types.has(NULL) && f.types.size === 1);
  for (const f of all) { f.type = [...f.types][0]; f.kinds = new Set(f.values).size; }
  return { ...best, fields: all };
}

export function examples(job) {
  const { doc } = job, out = [], add = (say, filter) => { out.push({ say, filter }); };
  const of = doc.lines ? null : table(doc);
  const lines = doc.lines ? first(doc, 0) : [];
  if (of) {
    const at = wayTo(doc, of.list), name = of.list ? doc.key(of.list) : null, items = name ? `“${name}”` : 'the list';
    const each = at === '.' ? '.[]' : `${at}[]`, on = at === '.' ? '' : `${at} | `;
    const short = (f) => f.key.length < 24 && f.key.isWellFormed(), label = of.fields.find((f) => f.type === STRING && f.kinds > 1 && short(f)) ?? of.fields.find(short);
    const number = of.fields.find((f) => f.type === NUMBER && f.kinds > 1 && short(f) && !/id$/i.test(f.key)) ?? of.fields.find((f) => f.type === NUMBER && f.kinds > 1 && short(f));
    const kind = of.fields.find((f) => (f.type === STRING || f.type === 2) && short(f) && f.kinds > 1 && f.kinds <= of.items.length / 2 && f.values.every((v) => v.length < 40));
    add(`How many are in ${items}`, `${on}length`);
    if (label) add(`Every ${label.key} in ${items}`, `${each} | ${step(label.key)}`);
    if (number) {
      const middle = [...number.values].sort((a, b) => a - b)[number.values.length >> 1];
      add(`Those with ${number.key} above ${middle}`, `${on}map(select(${step(number.key)} > ${middle}))`);
      add(`The three with the largest ${number.key}`, `${on}sort_by(${step(number.key)}) | reverse | .[:3]`);
    }
    if (kind) {
      if (kind.type === STRING) add(`Those where ${kind.key} is ${kind.values[0]}`, `${on}map(select(${step(kind.key)} == ${kind.values[0]}))`);
      add(`How often each ${kind.key} occurs`, `${on}group_by(${step(kind.key)}) | map({${plain.test(kind.key) ? kind.key : JSON.stringify(kind.key)}: .[0]${step(kind.key)}, count: length})`);
    }
    const few = of.fields.filter(short).slice(0, 3);
    if (few.length > 1) add(`Only ${few.map((f) => f.key).slice(0, -1).join(', ')} and ${few.at(-1).key}`, `${on}map({${few.map((f) => (plain.test(f.key) ? f.key : JSON.stringify(f.key))).join(', ')}})`);
  }
  if (lines.length) {
    const items = lines.filter((v) => doc.type(v) === OBJECT);
    if (items.length === lines.length) {
      const keys = first(doc, items[0], 40).map((k) => doc.key(k)).filter((k) => k.length < 24), key = keys[0];
      if (key !== undefined) add(`Every ${key}`, step(key));
      if (keys.length > 1) add(`Only ${keys[0]} and ${keys[1]}`, `{${keys.slice(0, 2).map((k) => (plain.test(k) ? k : JSON.stringify(k))).join(', ')}}`);
    }
  } else if (doc.type(0) === OBJECT) add('The keys at the top', 'keys_unsorted');
  if (doc.type(0) >= LIST) {
    add('Every path to a simple value', 'paths(type != "object" and type != "array") | map(tostring) | join(".")');
    add('All numbers in the document', '.. | numbers');
  } else add('What kind of value this is', 'type');
  return out;
}
