// Makes a schema from a document. What the document is made of comes from the shapes that "Make types"
// uses too, so lists are merged and trees and dictionaries are known. This adds what a schema can say
// about texts. It says only what holds for every value, and accepts the document it was made from.

import { LIST, OBJECT, STRING } from '../../doc.js';
import { camel, Names, shared as common, singular, words } from '../types/names.js';
import { K, look, N } from '../types/shapes.js';
import { formats } from './formats.js';

// Forms that are told, and none that a text could have by chance. The order decides.
const FORMS = [['date-time', /^\d{4}-/], ['date', /^\d{4}-/], ['time', /^\d\d:/], ['uuid', /-/], ['email', /@/], ['uri', /^[a-z][a-z\d+.-]*:\/\//i], ['ipv4', /^\d+\./]];
const FEW = 12;                  // values that are listed at most, and
const OFTEN = 4;                 // how often each is there, on average
const DEEP = 12;                 // objects written inside each other before one gets a name

export async function make(job, { required = true, open = true, values = false }) {
  const { doc } = job, { model, facts } = await look(job, 0, { dictionaries: true, lines: doc.lines });
  await texts(job, model, doc.lines ? [...doc.members(0)] : [0], values);
  const uses = model.types.map(() => 0), names = new Names(), defs = new Map(), called = [];
  const inner = (t) => [t.items, t.each].filter(Boolean);
  const count = (t) => { if (t.ref !== undefined) uses[t.ref]++; inner(t).forEach(count); };
  count(model.root);
  for (const { fields } of model.types) for (const f of fields) count(f.type);
  const top = model.root.k === K.object ? model.root.ref : undefined;
  const waiting = [];

  const name = (i) => {
    if (called[i] === undefined) {
      const keys = model.types[i].uses.map(({ key, item }) => { const w = words(key ?? ''); return item ? singular(w) : w; }).filter((w) => w.length);
      called[i] = names.give(camel(keys.length ? common(keys) : []) || 'item');
      waiting.push(i);
    }
    return `#/$defs/${encodeURIComponent(called[i])}`;
  };
  const fields = (s, i, deep) => {
    const { fields: list } = model.types[i], must = required ? list.filter((f) => !f.may).map((f) => f.key) : [];
    s.set('properties', new Map(list.map((f) => [f.key, schema(f.type, deep + 1)])));
    if (must.length) s.set('required', must);
    if (!open) s.set('additionalProperties', false);
  };
  // `whole` writes the fields of a shape here even when it has a name.
  const schema = (t, deep, whole) => {
    if (t.k & K.any) return true;
    const s = new Map(), types = [];
    const named = t.ref !== undefined && !whole && (t.ref === top ? '#' : uses[t.ref] > 1 || deep > DEEP ? name(t.ref) : null);
    if (t.k & K.object && !named) types.push('object');
    if (t.k & K.list) types.push('array');
    if (t.k & K.text) types.push('string');
    if (t.k & K.number) types.push(t.n & N.broken ? 'number' : 'integer');
    if (t.k & K.bool) types.push('boolean');
    if (t.k & K.null) types.push('null');
    if (types.length) s.set('type', types.length > 1 ? types : types[0]);
    if (t.words) s.set('enum', t.k & K.null ? [...t.words, null] : t.words); else if (t.form) s.set('format', t.form);
    if (t.items) s.set('items', schema(t.items, deep));
    if (t.each) s.set('additionalProperties', schema(t.each, deep));
    else if (t.ref !== undefined && !named) fields(s, t.ref, deep);
    if (!named) return s;
    return types.length ? new Map([['anyOf', [new Map([['$ref', named]]), s]]]) : new Map([['$ref', named]]);
  };

  const root = new Map([['$schema', 'https://json-schema.org/draft/2020-12/schema']]), says = schema(model.root, 0, top !== undefined);
  if (says instanceof Map) for (const [k, v] of says) root.set(k, v);
  for (let n = 0; n < waiting.length; n++) {
    if (job.due) await job.turn(0.99);
    const i = waiting[n], s = new Map([['type', 'object']]);
    fields(s, i, 0);
    defs.set(called[i], s);
  }
  if (defs.size) root.set('$defs', defs);
  const notes = [];
  if (facts.more) notes.push('The document has very many different keys. What comes after the first 300,000 may be anything.');
  if (!facts.values) notes.push('The document has no lines, so the schema allows everything.');
  return { text: `${pretty(root)}\n`, notes, items: doc.lines };
}

// A text that is too long for an expression has no form.
const has = (name, text) => { try { return formats[name](text); } catch { return false; } };

// Goes through the texts once more and notes on each type which form or which few values they have.
async function texts(job, model, roots, values) {
  const { doc } = job, maps = model.types.map((t) => new Map(t.fields.map((f) => [f.key, f.type])));
  const types = [], ends = [], seen = new Set();
  let deep = 0;
  for (const root of roots) for (let i = root, end = doc.next(root); i < end; i++) {
    if (job.due) await job.turn(0.9 + 0.09 * (i / doc.size));
    while (deep && i >= ends[deep - 1]) deep--;
    const up = types[deep - 1], t = i === root ? model.root : !up ? undefined : doc.hasKey(i) ? (up.each ?? maps[up.ref]?.get(doc.key(i))) : up.items, type = doc.type(i);
    if (!t || t.k & K.any) { i = doc.next(i) - 1; continue; }
    if (type >= LIST) { types[deep] = t; ends[deep++] = doc.next(i); continue; }
    if (type !== STRING || (t.k & ~K.null) !== K.text || t.done) continue;
    const text = doc.text(i);
    if (!seen.has(t)) { seen.add(t); t.count = 0; t.few = new Set(); t.form = FORMS.find(([name, looks]) => looks.test(text) && has(name, text))?.[0]; }
    t.count++;
    if (t.form && !has(t.form, text)) t.form = undefined;
    if (values && t.few && t.few.add(text).size > FEW) t.few = null;
    if (!t.form && (!values || !t.few)) t.done = true;
  }
  // A form is worth more than a list, and one value is not a choice.
  if (values) for (const t of seen) if (!t.form && t.few?.size > 1 && t.count >= t.few.size * OFTEN) t.words = [...t.few];
}

function pretty(v, gap = '') {
  const more = `${gap}  `;
  if (v instanceof Map) return v.size ? `{\n${[...v].map(([k, w]) => `${more}${JSON.stringify(k)}: ${pretty(w, more)}`).join(',\n')}\n${gap}}` : '{}';
  if (!Array.isArray(v)) return JSON.stringify(v);
  const line = `[${v.map((w) => (w instanceof Map ? '' : JSON.stringify(w))).join(', ')}]`;
  return line.length < 80 && !v.some((w) => w instanceof Map) ? line : `[\n${v.map((w) => more + pretty(w, more)).join(',\n')}\n${gap}]`;
}
