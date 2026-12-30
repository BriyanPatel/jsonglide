// Writes the types that shapes.js has found, as TypeScript, Go, Rust or Kotlin.

import { D, K, N } from './shapes.js';
import { camel, go, Names, pascal, shared, singular, snake, words } from './names.js';

const set = (text) => new Set(text.split(' '));
const several = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

// Signs that nobody can see, or that turn the direction of text, are written as escapes.
const HIDDEN = /[^\p{L}\p{M}\p{N}\p{P}\p{S} ]/gu;
const four = (c) => c.split('').map((u) => `\\u${u.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');
const quoted = (key, escape = four) => `"${key.replace(/["\\]/g, '\\$&').replace(HIDDEN, escape)}"`;
const half = (text) => /[\ud800-\udfff]/u.test(text);
// A name for each field. A key that can stay as it is keeps its name before others come near it.
function fieldNames(fields, wanted, taken = []) {
  const names = new Names(taken), all = fields.map((f) => wanted(f.key)), out = [];
  for (const same of [true, false]) fields.forEach((f, i) => { if ((all[i] === f.key) === same) out[i] = names.give(all[i], ...(taken.includes(all[i]) ? [`${all[i]}_`] : [])); });
  return out;
}
const start = (name, lead) => (/^\p{L}/u.test(name) ? name : lead + name);

// What more than one language needs to know of a type.
const SIMPLE = K.bool | K.number | K.text;
const kinds = (t) => [K.bool, K.number, K.text, K.list, K.object].filter((k) => t.k & k);
const unknown = (t) => (t.k & K.any) !== 0 || kinds(t).length === 0;
const mixed = (t) => !(t.k & K.any) && kinds(t).length > 1;
const none = (t) => (t.k & K.null) !== 0;
// A number that no usual type holds: too large for 64 bits, or for a double.
const large = (t) => (t.k & K.number) !== 0 && ((t.n & N.far) !== 0 || ((t.n & N.huge) !== 0 && !(t.n & N.broken)));
const isWhole = (t) => !(t.n & N.broken);

function every(model, visit) {
  const open = [model.root, ...model.types.flatMap((t) => t.fields.map((f) => f.type))];
  while (open.length) { const t = open.pop(); visit(t); if (t.items) open.push(t.items); if (t.each) open.push(t.each); }
}

// Without the types that nothing leads to, because mixed values are open in this language.
function reached(model) {
  const { root, types } = model, place = new Map(), out = [];
  const take = (t) => {
    if (mixed(t) || t.k & K.any) return { ...t, items: undefined, each: undefined, ref: undefined };
    const to = { ...t };
    if (t.items) to.items = take(t.items);
    if (t.each) to.each = take(t.each);
    if (t.ref !== undefined) { if (!place.has(t.ref)) { place.set(t.ref, out.length); out.push(types[t.ref]); } to.ref = place.get(t.ref); }
    return to;
  };
  const first = take(root);
  for (let i = 0; i < out.length; i++) out[i] = { ...out[i], up: place.get(out[i].up) ?? -1, fields: out[i].fields.map((f) => ({ ...f, type: take(f.type) })) };
  return { root: first, types: out };
}

// Types that hold themselves without a list or a dictionary between: a set for each type of those it
// must reach through a pointer. `through` answers whether a field holds its object directly.
function rings(types, through) {
  const next = types.map((t) => t.fields.filter((f) => f.type.ref !== undefined && f.type.k & K.object && through(f.type)).map((f) => f.type.ref));
  // Tarjan, without recursion.
  const low = [], order = [], group = [], stack = [];
  let n = 0;
  for (let s = 0; s < types.length; s++) {
    if (order[s] !== undefined) continue;
    const open = [[s, 0]];
    while (open.length) {
      const top = open.at(-1), [v, k] = top;
      if (k === 0) { order[v] = low[v] = n++; stack.push(v); }
      if (k < next[v].length) {
        top[1]++;
        const w = next[v][k];
        if (order[w] === undefined) open.push([w, 0]); else if (group[w] === undefined) low[v] = Math.min(low[v], order[w]);
      } else {
        // Its children are done, so their marks count.
        for (const w of next[v]) if (group[w] === undefined) low[v] = Math.min(low[v], low[w]);
        open.pop();
        if (low[v] === order[v]) for (let w; w !== v;) { w = stack.pop(); group[w] = v; }
      }
    }
  }
  return (from, to) => group[from] === group[to];
}

const TAKEN = {
  typescript: set('Array Record String Number Boolean Object Symbol Function Date Map Set Error Promise'),
  go: set(''),
  rust: set('Vec String Option Some None Ok Err Result Box HashMap Self Serialize Deserialize Debug Clone PartialEq Copy Send Sync Sized Drop Fn FnMut FnOnce Iterator Default Eq Ord PartialOrd Hash From Into ToString ToOwned Extend IntoIterator DoubleEndedIterator ExactSizeIterator AsRef AsMut TryFrom TryInto FromIterator Unpin'),
  kotlin: set('String Int Long Short Byte Char Double Float Boolean ULong UInt Number Any Unit Nothing List Map Set Array Pair Triple Enum Annotation Comparable Iterable Sequence Throwable Exception Error Serializable SerialName BigNumber BigNumberSerializer BigDecimal KSerializer Decoder Encoder PrimitiveKind PrimitiveSerialDescriptor JsonDecoder JsonEncoder JsonUnquotedLiteral OptIn JvmInline JsonElement JsonPrimitive JsonObject JsonArray JsonNull Json Suppress Deprecated Lazy Result Regex Object Companion'),
};

// A name for each type and for the whole. The types are in the order in which a reader meets them,
// so what stands higher up gets the plain name.
function name(model, language, title) {
  const names = new Names([...TAKEN[language]], true);
  const letters = (list) => { const n = language === 'go' ? go(list) : pascal(list), up = n[0]?.toUpperCase(); return !n || !/^\p{Lu}/u.test(up) && (language === 'go' || !/^\p{L}/u.test(n)) ? `Type${n}` : up.length === 1 ? up + n.slice(1) : n; };
  const base = words(title).length ? words(title) : ['Root'];
  const { root, types } = model, direct = root.k === K.object && root.ref === 0;
  let top = letters(base);
  if (!names.free(top)) top += 'Data';
  const whole = names.give(top), given = [], said = [];
  types.forEach((t, i) => {
    if (i === 0 && direct) { given.push(whole); said.push([]); return; }
    const uses = t.uses.map((u) => (u.key === null ? (direct ? base : singular(base)) : u.item ? singular(words(u.key)) : words(u.key))).filter((w) => w.length);
    let list = uses.length ? shared(uses) : ['Item'];
    // Many different keys of one object, such as days: named after that object.
    if (uses.length > 2 && list === uses[0] && said[t.up]?.length && t.uses.every((u) => u.up === t.up && !u.item)) { list = singular(said[t.up]); if (list.join() === said[t.up].join()) list = [...list, 'Item']; }
    said.push(list);
    const plain = letters(list), up = given[t.up];
    given.push(names.give(plain, ...(up ? [up + plain] : [`${plain}Item`])));
  });
  return { whole, direct, given, names, letters, base };
}

// Dates are text for all of them, so only a remark tells.
const seen = (t) => (t.k === K.null ? 'Always null here' : t.d === D.day ? `A date, such as ${t.date}` : t.d ? `A date with time, such as ${t.date}` : '');
function remarks(t, more) {
  const out = [seen(t), ...more].filter(Boolean);
  for (const o of [t.items, t.each]) if (o && !out.length) out.push(...remarks(o, []));
  return out.join('. ');
}

// ---- TypeScript

function typescript(model, { title, style, facts }) {
  const { whole, direct, given } = name(model, 'typescript', title), lines = [];
  let rounded = '';
  const type = (t) => parts(t).join(' | ') || 'unknown';
  const parts = (t) => {
    const all = [];
    if (t.k & K.any) return all;
    if (t.k & K.text) all.push('string');
    if (t.k & K.number) { all.push('number'); if (t.n & (N.unsafe | N.far | N.fine)) rounded ||= t.odd; }
    if (t.k & K.bool) all.push('boolean');
    if (t.k & K.list) { const item = type(t.items ?? { k: 0 }); all.push(t.items && parts(t.items).length > 1 ? `(${item})[]` : `${item}[]`); }
    if (t.k & K.object) all.push(t.ref !== undefined ? given[t.ref] : `Record<string, ${type(t.each ?? { k: 0 })}>`);
    if (none(t)) all.push('null');
    return all;
  };
  const care = (t) => (t.k & K.number && t.n & (N.unsafe | N.far | N.fine) ? `JavaScript can change numbers such as ${t.odd}` : '');
  const remark = (t) => remarks(t, [care(t)]);
  const put = (text, lead) => { if (text) lines.push(`${lead}/** ${text}. */`); };
  if (!direct) { put(remark(model.root), ''); lines.push(`export type ${whole} = ${type(model.root)};`, ''); }
  model.types.forEach((t, i) => {
    lines.push(style === 'type' ? `export type ${given[i]} = {` : `export interface ${given[i]} {`);
    for (const f of t.fields) {
      put(remark(f.type), '  ');
      lines.push(`  ${/^[\p{L}_$][\p{L}\p{Nd}_$]*$/u.test(f.key) && !/[\u{10000}-\u{10ffff}]/u.test(f.key) ? f.key : quoted(f.key)}${f.may ? '?' : ''}: ${type(f.type)};`);
    }
    lines.push(style === 'type' ? '};' : '}', '');
  });
  const notes = [];
  if (rounded) notes.push(`JSON.parse rounds large and long numbers, such as ${rounded}. A remark marks each place.`);
  if (facts.repeats) notes.push('Some objects have the same key twice. JSON.parse keeps the last one.');
  return { text: lines.join('\n'), notes, first: whole };
}

// ---- Go

function golang(all, { title, pointers, facts }) {
  const model = reached(all);
  const { whole, direct, given } = name(model, 'go', title), notes = [], body = [];
  const near = rings(model.types, (t) => !mixed(t) && !(t.k & K.any));
  let careful = false, raw = false, zero = false, lost = 0, loose = 0;
  every(all, (t) => { if (t.k & K.number && t.n & (N.far | N.unsafe)) careful = true; });
  const free = () => { if (careful) raw = true; return careful ? 'json.RawMessage' : 'any'; };
  const type = (t, may = false, from = -1) => {
    if (unknown(t)) return t.k & K.any ? free() : 'any';
    if (mixed(t)) return free();
    if (t.k & K.list) return `[]${type(t.items ?? { k: 0 })}`;
    if (t.k & K.object && t.ref === undefined) return `map[string]${type(t.each ?? { k: 0 })}`;
    const lead = (may || none(t)) && (pointers || (t.ref !== undefined && from >= 0 && near(from, t.ref))) ? '*' : '';
    if (t.k & K.object) return lead + given[t.ref];
    if (t.k & K.text) return `${lead}string`;
    if (t.k & K.bool) return `${lead}bool`;
    if (large(t)) { raw = true; return `${lead}json.Number`; }
    return lead + (isWhole(t) ? (t.n & N.wide ? 'uint64' : 'int64') : 'float64');
  };
  const care = (t) => (mixed(t) ? `Holds ${told(t)}` : large(t) ? `Too large for a number type, such as ${t.odd}` : t.k & K.number && !isWhole(t) && t.n & N.fine ? `A float64 rounds ${t.odd}` : '');
  const remark = (t) => remarks(t, [care(t)]);
  every(model, (t) => { if (mixed(t)) loose++; });
  if (!direct) { const r = remark(model.root); if (r) body.push(`// ${r}.`); const t = type(model.root); body.push(`type ${whole} ${/^(\[\]|map)/.test(t) ? '' : '= '}${t}`, ''); }
  model.types.forEach((t, i) => {
    const names = new Names(), rows = [];
    for (const f of t.fields) {
      const r = remark(f.type), n = go(words(f.key)), field = /^\p{Lu}/u.test(n) ? n : n && !/^\p{Nd}/u.test(n) ? `X${n}` : `Field${n}`;
      // The rules of encoding/json for the name in a tag.
      if (!/^[-!#$%&()*+./:;<=>?@[\]^_{|}~ \p{L}\p{Nd}]+$/u.test(f.key)) { rows.push(`// ${quoted(f.key)} is left out: encoding/json has no way to name this key.`); lost++; continue; }
      if (r) rows.push(`// ${r}.`);
      const how = type(f.type, f.may, i), open = /^(\[\]|map)/.test(how);
      if (f.may && open) zero = true;
      rows.push([names.give(field), how, `\`json:"${f.key}${f.may ? (open ? ',omitzero' : ',omitempty') : f.key === '-' ? ',' : ''}"\``]);
    }
    body.push(`type ${given[i]} struct {`, ...columns(rows), '}', '');
  });
  if (lost) notes.push(`${several(lost, 'key')} cannot be named in Go and ${lost === 1 ? 'is' : 'are'} left out: quotes, commas, backslashes and signs such as emoji. A remark marks each place.`);
  if (loose) notes.push(`Go has no type for mixed values. ${several(loose, 'place')} ${loose === 1 ? 'is' : 'are'} written as ${careful ? 'json.RawMessage, which keeps large numbers' : 'any'}.`);
  if (!pointers) notes.push('Without pointers, a missing value and null are read as an empty value.');
  if (facts.repeats) notes.push('Some objects have the same key twice. Go keeps the last one.');
  if (facts.halves) notes.push('Some texts hold half of a character (\\ud800 and the like). Go puts \ufffd in its place.');
  return { text: ['package main', '', ...(raw ? ['import "encoding/json"', ''] : []), ...(zero ? ['// omitzero needs Go 1.24 or newer.', ''] : []), ...body].join('\n'), notes, first: whole };
}
const told = (t) => { const all = kinds(t).map((k) => ({ [K.bool]: 'true or false', [K.number]: 'numbers', [K.text]: 'text', [K.list]: 'lists', [K.object]: 'objects' })[k]); return `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`; };
// In columns, as gofmt has them. A remark begins new ones.
function columns(rows) {
  const out = [], long = (s) => [...s].length;
  for (let i = 0; i < rows.length;) {
    if (typeof rows[i] === 'string') { out.push(`\t${rows[i++]}`); continue; }
    let j = i;
    while (j < rows.length && typeof rows[j] !== 'string') j++;
    const part = rows.slice(i, j), a = Math.max(...part.map((r) => long(r[0]))), b = Math.max(...part.map((r) => long(r[1])));
    for (const [n, t, tag] of part) out.push(`\t${n}${' '.repeat(a - long(n) + 1)}${t}${' '.repeat(b - long(t) + 1)}${tag}`);
    i = j;
  }
  return out;
}

// ---- Rust

const RUST = set('abstract as async await become box break const continue do dyn else enum extern false final fn for gen if impl in let loop macro match mod move mut override priv pub ref return static struct trait true try type typeof unsafe unsized use virtual where while yield');
const RENAME = {
  camelCase: (s) => { const p = RENAME.PascalCase(s); return p[0].toLowerCase() + p.slice(1); },
  PascalCase: (s) => s.split('_').map((w) => w.replace(/^[a-z]/, (c) => c.toUpperCase())).join(''),
  'kebab-case': (s) => s.replace(/_/g, '-'),
  SCREAMING_SNAKE_CASE: (s) => s.replace(/[a-z]/g, (c) => c.toUpperCase()),
};

function rust(all, { title, enums, facts }) {
  let exact = false, near = false;
  every(all, (t) => { if (large(t)) exact = true; if (t.k & K.number && t.n & N.near && !isWhole(t)) near = true; });
  // Mixed values go through a store of serde that cannot hold such numbers.
  const choose = enums && !exact, model = choose ? all : reached(all);
  const { whole, direct, given, names, letters, base } = name(model, 'rust', title), notes = [], body = [], extra = [], made = new Map();
  let maps = false, loose = 0, lost = 0;
  every(model, (t) => { if (mixed(t)) loose++; });
  const ring = rings(model.types, (t) => !(t.k & K.any) && (!mixed(t) || choose));
  const core = (t, use, from) => {
    if (unknown(t)) return 'serde_json::Value';
    if (mixed(t)) return choose ? variants(t, use, from) : 'serde_json::Value';
    return kind(t, kinds(t)[0], use, from);
  };
  const kind = (t, k, use, from) => {
    if (k === K.bool) return 'bool';
    if (k === K.text) return 'String';
    if (k === K.number) return large(t) ? 'serde_json::Number' : isWhole(t) ? (t.n & N.wide ? 'u64' : 'i64') : 'f64';
    if (k === K.list) return `Vec<${type(t.items ?? { k: 0 }, false, use, -1)}>`;
    if (t.ref !== undefined) return from >= 0 && ring(from, t.ref) ? `Box<${given[t.ref]}>` : given[t.ref];
    maps = true;
    return `HashMap<String, ${type(t.each ?? { k: 0 }, false, use, -1)}>`;
  };
  const type = (t, may, use, from) => { const c = core(t, use, from); return may || none(t) ? `Option<${c}>` : c; };
  // An enum for each mix of kinds. Simple ones are named by what they hold and serve everywhere.
  const variants = (t, use, from) => {
    const all = kinds(t).map((k) => [{ [K.bool]: 'Bool', [K.number]: isWhole(t) ? 'Integer' : 'Float', [K.text]: 'String', [K.list]: 'List', [K.object]: 'Object' }[k], kind(t, k, use, from)]);
    const key = all.map(([n, h]) => `${n}(${h})`).join();
    if (!made.has(key)) {
      const simple = !(t.k & ~(SIMPLE | K.null));
      const n = names.give(simple ? all.map(([v]) => v).join('Or') : `${letters(use)}Value`);
      made.set(key, n);
      extra.push('#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]', '#[serde(untagged)]', `pub enum ${n} {`, ...all.map(([v, h]) => `    ${v}(${h}),`), '}', '');
    }
    return made.get(key);
  };
  const care = (t) => (large(t) ? `Too large for a number type, such as ${t.odd}` : t.k & K.number && !isWhole(t) && t.n & N.fine ? `An f64 rounds ${t.odd}` : mixed(t) && !choose ? `Holds ${told(t)}` : '');
  const remark = (t) => remarks(t, [care(t)]);
  if (!direct) { const r = remark(model.root); if (r) body.push(`/// ${r}.`); body.push(`pub type ${whole} = ${type(model.root, false, base, -1)};`, ''); }
  model.types.forEach((t, i) => {
    const rows = [];
    const kept = t.fields.filter((f) => !half(f.key) || !rows.push(`    // ${quoted(f.key)} is left out: it holds half of a character.`));
    const called = fieldNames(kept, (key) => start(snake(words(key)), 'field_').replace(/_$/, ''), ['self', 'super', 'crate']), fields = kept.map((f, k) => ({ ...f, name: called[k] }));
    lost += rows.length;
    // The style of names that leaves the fewest to be renamed one by one.
    const odd = (how) => fields.filter((f) => how(f.name) !== f.key).length;
    let style = '', fewest = odd((s) => s);
    // serde stops at a first letter that is not ASCII.
    if (fields.every((f) => /^[a-z]/.test(f.name))) for (const [s, how] of Object.entries(RENAME)) { const n = odd(how); if (n + 1 < fewest) { style = s; fewest = n; } }
    const how = RENAME[style] ?? ((s) => s);
    for (const f of fields) {
      const r = remark(f.type), about = [];
      if (r) rows.push(`    /// ${r}.`);
      if (how(f.name) !== f.key) about.push(`rename = ${quoted(f.key, (c) => `\\u{${c.codePointAt(0).toString(16)}}`)}`);
      if (f.may) about.push('skip_serializing_if = "Option::is_none"');
      if (about.length) rows.push(`    #[serde(${about.join(', ')})]`);
      rows.push(`    pub ${RUST.has(f.name) ? 'r#' : ''}${f.name}: ${type(f.type, f.may, words(f.key), i)},`);
    }
    body.push('#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]', ...(style ? [`#[serde(rename_all = "${style}")]`] : []), `pub struct ${given[i]} {`, ...rows, '}', '', ...extra.splice(0));
  });
  body.push(...extra);
  if (exact) notes.push('Some numbers are too large for Rust\'s number types. They need the feature "arbitrary_precision" of serde_json, as the first line says.');
  if (loose && !choose) notes.push(`${several(loose, 'place')} with mixed values ${loose === 1 ? 'is' : 'are'} written as serde_json::Value${enums ? ', because enums cannot hold numbers that large' : ''}.`);
  if (facts.maybe) notes.push(both('Rust', 'None'));
  if (facts.repeats) notes.push('Some objects have the same key twice. serde refuses to read them into a struct.');
  if (facts.halves) notes.push(`Some texts hold half of a character (\\ud800 and the like). serde_json refuses them.${lost ? ` ${several(lost, 'key')} ${lost === 1 ? 'is' : 'are'} left out for this.` : ''}`);
  if (facts.deep > 127) notes.push(`It is nested ${facts.deep.toLocaleString('en-GB')} levels deep. serde_json stops at 128 unless you turn its limit off.`);
  // Without this feature serde_json can be wrong in the last digit.
  const features = [...(exact ? ['"arbitrary_precision"'] : []), ...(near ? ['"float_roundtrip"'] : [])];
  const text = [`// Cargo.toml: serde = { version = "1", features = ["derive"] }, serde_json = ${features.length ? `{ version = "1", features = [${features.join(', ')}] }` : '"1"'}`, '', 'use serde::{Deserialize, Serialize};', ...(maps ? ['use std::collections::HashMap;'] : []), '', ...body];
  if (!model.types.length && !made.size) text.splice(2, 1);
  return { text: text.join('\n'), notes, first: whole };
}
const both = (language, empty) => `Some fields are missing in one place and null in another. ${language} reads both as ${empty}.`;

// ---- Kotlin

const KOTLIN = set('as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while');

// kotlinx.serialization has no type of its own for numbers of any size.
const BIG = `/** A number of any size. */
@Serializable(BigNumberSerializer::class)
@JvmInline
value class BigNumber(val value: BigDecimal)

@OptIn(ExperimentalSerializationApi::class)
object BigNumberSerializer : KSerializer<BigNumber> {
    override val descriptor = PrimitiveSerialDescriptor("BigNumber", PrimitiveKind.DOUBLE)
    override fun deserialize(decoder: Decoder) = BigNumber(BigDecimal((decoder as JsonDecoder).decodeJsonElement().jsonPrimitive.content))
    override fun serialize(encoder: Encoder, value: BigNumber) = (encoder as JsonEncoder).encodeJsonElement(JsonUnquotedLiteral(value.value.toString()))
}
`;

function kotlin(all, { title, always, facts }) {
  const model = reached(all);
  const { whole, direct, given } = name(model, 'kotlin', title), notes = [], body = [], used = new Set();
  let loose = 0, wide = 0;
  const uses = (n) => { used.add(n); return n; };
  const core = (t) => {
    if (unknown(t) || mixed(t)) return uses('JsonElement');
    if (t.k & K.list) return `List<${type(t.items ?? { k: 0 })}>`;
    if (t.k & K.object) return t.ref !== undefined ? given[t.ref] : `Map<String, ${type(t.each ?? { k: 0 })}>`;
    if (t.k & K.text) return 'String';
    if (t.k & K.bool) return 'Boolean';
    return large(t) ? uses('BigNumber') : t.n & N.broken ? 'Double' : t.n & N.wide ? 'ULong' : 'Long';
  };
  const type = (t, may = false) => core(t) + (may || none(t) ? '?' : '');
  const care = (t) => (mixed(t) ? `Holds ${told(t)}` : large(t) ? `Too large for a number type, such as ${t.odd}` : t.k & K.number && !isWhole(t) && t.n & N.fine ? `A Double rounds ${t.odd}` : '');
  const remark = (t) => remarks(t, [care(t)]);
  const put = (text, lead) => { if (text) body.push(`${lead}/** ${text}. */`); };
  every(model, (t) => { if (mixed(t)) loose++; });
  if (!direct) { put(remark(model.root), ''); body.push(`typealias ${whole} = ${type(model.root)}`, ''); }
  model.types.forEach((t, i) => {
    // A constructor on the JVM takes 255 places, and long and double numbers need two each.
    const size = t.fields.reduce((n, f) => n + (/^(Long|Double|ULong)$/.test(type(f.type, f.may)) ? 2 : 1), 0);
    if (size + Math.ceil(t.fields.length / 32) + 4 > 255) { wide++; body.push(`/** It has ${t.fields.length} fields, more than a class can take. */`, `typealias ${given[i]} = ${uses('JsonObject')}`, ''); return; }
    uses('Serializable');
    body.push('@Serializable', `data class ${given[i]}(`);
    const called = fieldNames(t.fields, (key) => start(camel(words(key)), 'field'));
    for (const [k, f] of t.fields.entries()) {
      put(remark(f.type), '    ');
      const n = called[k];
      if (n !== f.key || always) { uses('SerialName'); body.push(`    @SerialName(${quoted(f.key).replace(/\$/g, '\\$')})`); }
      body.push(`    val ${KOTLIN.has(n) ? `\`${n}\`` : n}: ${type(f.type, f.may)}${f.may ? ' = null' : ''},`);
    }
    body.push(')', '');
  });
  let careful = false;
  every(all, (t) => { if (large(t)) careful = true; });
  if (used.delete('BigNumber')) {
    body.push(...BIG.split('\n'));
    for (const n of ['Serializable', 'KSerializer', 'BigDecimal', 'ExperimentalSerializationApi', 'PrimitiveKind', 'PrimitiveSerialDescriptor', 'Decoder', 'Encoder', 'JsonDecoder', 'JsonEncoder', 'JsonUnquotedLiteral', 'jsonPrimitive']) used.add(n);
  }
  if (loose) notes.push(`Kotlin has no type for mixed values. ${several(loose, 'place')} ${loose === 1 ? 'is' : 'are'} written as JsonElement.${careful ? ' It keeps large numbers when it reads, but not when it writes.' : ''}`);
  if (wide) notes.push(`${several(wide, 'object')} with more fields than a class can take ${wide === 1 ? 'is' : 'are'} written as JsonObject.`);
  if (facts.maybe) notes.push(both('Kotlin', 'null'));
  if (facts.repeats) notes.push('Some objects have the same key twice. Kotlin keeps the last one.');
  const imports = [...used].map((n) => (n === 'BigDecimal' ? 'import java.math.BigDecimal' : `import kotlinx.serialization.${/^(De|En)coder$/.test(n) ? 'encoding.' : /^Primitive/.test(n) ? 'descriptors.' : /^json/i.test(n) ? 'json.' : ''}${n}`)).sort();
  return { text: ['// Needs the Gradle plugin "plugin.serialization" and the library kotlinx-serialization-json.', '', ...imports, ...(imports.length ? [''] : []), ...body].join('\n'), notes, first: whole };
}

const WRITERS = { typescript, go: golang, rust, kotlin };
// Answers the code and what a person has to know about it.
export function write(model, facts, language, options) {
  const { text, notes, first } = WRITERS[language](model, { ...options, facts });
  if (facts.lines) notes.unshift('Each line of the file is one value of the first type.');
  if (facts.many) notes.push('An object with more than 1,000 different keys is a dictionary here.');
  if (facts.more) notes.push('The document has too many different places. Some of its deeper parts are left open.');
  const file = { typescript: `${snake(words(options.title)) || 'types'}.ts`, go: `${snake(words(options.title)) || 'types'}.go`, rust: `${snake(words(options.title)) || 'types'}.rs`, kotlin: `${pascal(words(options.title)) || 'Types'}.kt` }[language];
  return { text: `${text.trimEnd()}\n`, notes, file, first, types: (text.match(/^(export (type|interface)|type|pub (struct|enum|type)|data class|typealias) /gm) ?? []).length };
}
