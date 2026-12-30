// The worker's side of JSON Schema: checks the open document, and makes a schema of it.

import { LIST, OBJECT, STRING } from '../../doc.js';
import { Book, DRAFTS, draftOf, speaks } from './book.js';
import { Ask, Check, Faults } from './check.js';
import { parse } from './json.js';
import { make as write } from './make.js';
import { kind, told } from './words.js';

const META = 'third_party/json-schema/drafts.json';

// Reads the schema and everything it needs. `more` are other schemas: [{ at, text }].
export async function shelve(job, { text, more = [], draft, formats = true, name = 'The schema' }) {
  const ask = new Ask(job.doc, formats), book = new Book(job, ask);
  const { root, repeats } = await parse(job, text);
  if (!(root instanceof Map) && typeof root !== 'boolean') throw new Error(`${name} is not a JSON Schema: it is ${Array.isArray(root) ? 'a list' : 'a single value'}, and a schema is an object.`);
  const guessed = draft || guess(root);
  const home = await book.add(root, { draft: guessed });
  for (const other of more) await book.add((await parse(job, other.text)).root, { at: other.at, draft: guessed });
  let all;
  // The schemas that describe schemas are in the page.
  await book.settle(async (address) => {
    if (!/^https?:\/\/json-schema\.org\/draft/.test(address)) return null;
    if (!all) { const list = (await parse(job, new TextDecoder().decode(await job.bytes(META)))).root; all = new Map(list.map((s) => [(s.get('$id') ?? s.get('id')).replace(/#$/, ''), s])); }
    const found = all.get(address);
    return found ? [found] : null;
  });
  await book.build();
  return { book, ask, top: book.fill(book.of(root, { where: '#', at: '', home }, '')), home, repeats };
}

// The draft of a schema that does not say: the newest, unless it uses words that are older.
function guess(root) {
  if (!(root instanceof Map)) return DRAFTS.at(-1);
  const open = [root];
  let old = 0;
  for (let n = 0; open.length && n < 20_000; n++) {
    const v = open.pop();
    if (Array.isArray(v)) { open.push(...v.slice(0, 1000)); continue; }
    if (!(v instanceof Map)) continue;
    if (v.has('$defs') || v.has('prefixItems') || v.has('$dynamicRef') || v.has('unevaluatedProperties')) return 2020;
    if (typeof v.get('exclusiveMinimum') === 'boolean' || typeof v.get('exclusiveMaximum') === 'boolean') old = 4;
    if (!old && (Array.isArray(v.get('items')) || v.has('additionalItems') || v.has('dependencies') || v.get('definitions') instanceof Map)) old = 7;
    open.push(...v.values());
  }
  return old || DRAFTS.at(-1);
}

export async function check(job, args) {
  const { doc } = job, { book, ask, top, home, repeats } = await shelve(job, args);
  if (home.root instanceof Map && !speaks(home.root)) throw new Error(`${args.name ?? 'This'} is not a JSON Schema: it has no word of one, such as "type" or "properties".`);
  const faults = new Faults(), checker = new Check(job, book, ask);
  await checker.all(doc.lines ? doc.members(0) : [0], top, faults);
  // Places in the order of the document, and sentences for them.
  faults.list.sort((a, b) => (a.i < 0 ? ~a.i : a.i) - (b.i < 0 ? ~b.i : b.i));
  const rules = [...faults.rules].sort((a, b) => b[1] - a[1]), place = new Map(rules.map(([rule], k) => [rule, k])), list = [];
  for (const { i, rule, more } of faults.list) {
    if (job.due) await job.turn(1);
    const value = i < 0 ? ~i : i;
    list.push({ value, path: doc.path(value), text: told(rule, i, more, ask), rule: place.get(rule) });
  }
  job.mark({ attention: [...new Set(list.map((f) => f.value))] });
  const about = (rule) => { const part = rule.c?.part; return part instanceof Map && typeof part.get('description') === 'string' ? part.get('description').slice(0, 300) : ''; };
  return {
    total: faults.total, list, rules: rules.map(([rule, n]) => ({ ...kind(rule), where: rule.where, n, about: about(rule) })),
    values: doc.size, items: doc.lines && doc.type(0) === LIST ? [...doc.members(0)].length : 0,
    draft: home.draft, says: root(home), repeats: repeats.slice(0, 5),
    missing: [...book.missing].map(([at, n]) => ({ at: at.replace(/^schema:\/\/\//, ''), full: at, n })), wrong: book.wrong.slice(0, 50), wrongs: book.wrong.length, beside: [book.beside.length, book.beside[0]],
    doubts: [...ask.doubts.keys()].slice(0, 20), unknown: [...book.unknown].slice(0, 20), dialects: [...book.dialects],
  };
}
const root = (home) => { const says = home.root instanceof Map ? home.root.get('$schema') : null; return typeof says === 'string' ? says : ''; };

export const make = (job, options) => write(job, options);

// The schema that the document names, if any.
export async function names({ doc }) {
  let n = 0;
  if (doc.type(0) === OBJECT) for (const k of doc.members(0)) { if (doc.type(k) === STRING && doc.key(k) === '$schema') { const says = doc.text(k); return { says, draft: draftOf(says) }; } if (++n > 1000) break; }
  return {};
}
