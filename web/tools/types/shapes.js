// What a document is made of. A place is where values stand: under a key, or in a list, whose items
// are one place together. It knows what kinds of value were seen there. The objects of a place are one
// shape. Shapes that belong together then become one: dictionaries, trees and repeated ones.

import { FALSE, LIST, NULL, NUMBER, OBJECT, STRING, TRUE } from '../../doc.js';
import { singular, words } from './names.js';

// Kinds of value seen at a place.
export const K = { null: 1, bool: 2, number: 4, text: 8, list: 16, object: 32, any: 64 };
const HOLDS = K.list | K.object;
// Numbers seen at a place: whole ones, others, below zero, those that a quick reader gets wrong in the
// last digit. Then what needs care, the worst last: with more digits than a double keeps, whole ones
// that JavaScript rounds, up to 64 bits without a sign, beyond that, and beyond a double.
export const N = { whole: 1, broken: 2, minus: 4, near: 8, fine: 16, unsafe: 32, wide: 64, huge: 128, far: 256 };
const USUAL = 15;
export const D = { day: 1, time: 2, other: 4 };

const MANY = 1000;               // an object with more keys is a dictionary, whatever else
const MOST = 300_000;            // places kept apart; what stands in a new one after that can be anything
const DEEP = 12;                 // lists and dictionaries directly inside each other
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

class Place {
  constructor() {
    this.same = null;            // the place, or below the shape, that this one has become a part of
    this.kinds = this.numbers = this.dates = 0;
    this.odd = this.date = '';   // examples: a number that needs care, a date
    this.items = null;           // the place in its lists
    this.shape = null;           // of its objects
  }
}
class Shape {
  constructor() {
    this.same = null;
    this.objects = 0;
    this.fields = new Map();     // key: { key, place, seen, … }
    this.order = [];
    this.each = null;            // the place of all values, once it is a dictionary; it has no fields then
    this.tree = false;           // it holds itself
  }
}
const at = (s) => { while (s.same) s = s.same; return s; };

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])([T ]([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,9})?)?(Z|[+-]\d\d:?\d\d)?)?$/;

function number(way, bytes) {
  let k = bytes[0] === 45 ? 1 : 0;
  if (bytes.length < 16) {
    const minus = k, zero = bytes[k] === 48;
    while (k < bytes.length && bytes[k] > 47 && bytes[k] < 58) k++;
    // Rust reads -0 as a number with a point, to keep the sign.
    if (k === bytes.length) { way.numbers |= minus ? (zero ? N.broken : N.whole | N.minus) : N.whole; return; }
  }
  const text = decoder.decode(bytes), odd = measure(text);
  if (odd > USUAL && (!way.odd || odd > (way.numbers | USUAL))) way.odd = text.length > 60 ? `${text.slice(0, 57)}...` : text;
  way.numbers |= odd;
}
const beyond = (digits, most) => digits.length > most.length || (digits.length === most.length && digits > most);
function measure(text) {
  const minus = text[0] === '-', digits = text.replace(/e.*$/i, '').replace(/[-.]/g, '').replace(/^0+/, ''), value = Number(text);
  let is = /^-?\d+$/.test(text) && text !== '-0' ? N.whole : N.broken;
  const told = digits.replace(/0+$/, '');
  if (told.length > 15 || Math.abs(Number(text.match(/e(.+)/i)?.[1] ?? 0)) > 9 || text.length > 22) is |= N.near;
  if (told.length > 17 || (told.length > 15 && value.toExponential(told.length - 1).replace(/e.*$/, '').replace(/[-.]/g, '') !== told)) is |= N.fine;
  if (!Number.isFinite(value)) is |= N.far;
  if (is & N.whole) {
    if (minus) is |= N.minus;
    if (beyond(digits, '9007199254740991')) is |= N.unsafe;
    if (beyond(digits, minus ? '9223372036854775808' : '9223372036854775807')) is |= minus || beyond(digits, '18446744073709551615') ? N.huge : N.wide;
  }
  return is;
}

function text(way, doc, i, flags, facts) {
  const a = doc.number(3, i), b = doc.number(4, i);
  if (way.dates < D.other) {
    const long = b - a - 2, bytes = doc.bytes(a, b), date = long >= 10 && long < 40 && bytes[5] === 45 && bytes[1] > 47 && bytes[1] < 58 && decoder.decode(bytes.subarray(1, -1));
    if (date && DATE.test(date)) { way.date ||= date; way.dates |= date.length > 10 ? D.time : D.day; } else way.dates |= D.other;
  }
  if (flags & 16 && half(doc.text(i))) facts.halves = true;
}
const half = (text) => /[\ud800-\udfff]/u.test(text);

// Reads value `root` and all below it. `lines` says that each item of it is a document of its own.
export async function look(job, root, { dictionaries, lines }) {
  const { doc } = job, facts = { values: doc.next(root) - root, halves: false, repeats: false, many: false, more: false, deep: 0, lines };
  const first = new Place(), end = doc.next(root);
  // The containers that are open: place, end, own number, and the key that should come next.
  const places = [], ends = [], own = [], coming = [];
  let deep = 0, made = 1;
  const fresh = () => { made++; return new Place(); };
  for (let i = root; i < end; i++) {
    if (job.due) await job.turn((i - root) / (end - root) * 0.9);
    while (deep && i >= ends[deep - 1]) deep--;
    const flags = doc.number(0, i), type = flags & 15;
    let place = first;
    if (i > root) {
      const up = places[deep - 1];
      if (up.kinds & K.any) { i = ends[deep - 1] - 1; continue; }
      if (doc.hasKey(i)) {
        if (flags & 64) facts.repeats = true;
        place = up.shape.each ?? member(up.shape, i, deep - 1);
      } else place = up.items ??= fresh();
      if (!place) { up.kinds |= K.any; i = ends[deep - 1] - 1; continue; }
      if (place.kinds & K.any && type >= LIST) { i = doc.next(i) - 1; continue; }
    }
    if (type === STRING) { place.kinds |= K.text; text(place, doc, i, flags, facts); }
    else if (type === NUMBER) { place.kinds |= K.number; number(place, doc.bytes(doc.number(3, i), doc.number(4, i))); }
    else if (type === NULL) place.kinds |= K.null;
    else if (type === TRUE || type === FALSE) place.kinds |= K.bool;
    else {
      if (type === LIST) place.kinds |= K.list; else { place.kinds |= K.object; (place.shape ??= new Shape()).objects++; }
      places[deep] = place; ends[deep] = doc.next(i); own[deep] = i; coming[deep] = 0;
      if (++deep > facts.deep) facts.deep = deep;
    }
  }
  function member(shape, i, d) {
    const raw = doc.bytes(doc.number(1, i), doc.number(2, i));
    // Objects of a list mostly have the same keys in the same order.
    let field = shape.order[coming[d]];
    if (!field || !equal(field.raw, raw)) {
      const key = doc.key(i);
      field = shape.fields.get(key);
      if (!field) {
        if (shape.fields.size >= MANY) { facts.many = true; toDictionary(shape); return shape.each; }
        if (made > MOST * 2) return null;
        facts.halves ||= half(key);
        field = { key, raw: raw.slice(), index: shape.order.length, place: fresh(), seen: 0, last: -1 };
        shape.fields.set(key, field);
        shape.order.push(field);
        if (made > MOST) { facts.more = true; field.place.kinds = K.any; }
      }
    }
    coming[d] = field.index + 1;
    if (field.last !== own[d]) { field.last = own[d]; field.seen++; }
    return field.place;
  }

  const top = lines ? first.items ?? first : first;
  // What one step finds can show the next: a tree becomes one shape, and then its keys are many.
  for (let round = 0; round < 8; round++) {
    const was = dictionaries && await findDictionaries(job, top);
    if (!await findTrees(job, top) && !was) break;
  }
  await joinAlike(job, top);
  return { model: await list(job, top, facts), facts };
}
const equal = (a, b) => { if (a.length !== b.length) return false; for (let k = a.length - 1; k >= 0; k--) if (a[k] !== b[k]) return false; return true; };

// ---- shapes that become one

// Takes pairs of shapes, or of places. The first of each stays and takes in the other.
function join(...pairs) {
  while (pairs.length) {
    const [a, b] = pairs.pop().map(at);
    if (a === b) continue;
    b.same = a;
    if (a instanceof Place) {
      a.kinds |= b.kinds; a.dates |= b.dates;
      if (!a.odd || b.numbers > (a.numbers | USUAL)) a.odd = b.odd || a.odd;
      a.numbers |= b.numbers;
      a.date ||= b.date;
      if (a.items && b.items) pairs.push([a.items, b.items]); else a.items ??= b.items;
      if (a.shape && b.shape) pairs.push([a.shape, b.shape]); else a.shape ??= b.shape;
      continue;
    }
    a.objects += b.objects; a.tree ||= b.tree;
    if (a.each || b.each) {
      const [one, ...rest] = [...inside(a), ...inside(b)];
      a.each = one;
      a.fields = new Map();
      for (const p of rest) pairs.push([one, p]);
    } else for (const f of b.fields.values()) {
      const mine = a.fields.get(f.key);
      if (mine) { mine.seen += f.seen; pairs.push([mine.place, f.place]); } else a.fields.set(f.key, f);
    }
    b.fields = b.order = b.each = null;
  }
}
const inside = (s) => (s.each ? [at(s.each)] : [...s.fields.values()].map((f) => at(f.place)));
function toDictionary(s) {
  const [one, ...rest] = inside(s);
  s.each = one;
  s.fields = new Map();
  s.order = null;
  join(...rest.map((p) => [one, p]));
}
// The shapes at a place and in its lists.
function shapesOf(place) { const out = []; for (let p = at(place); p; p = p.items && at(p.items)) if (p.shape) out.push(at(p.shape)); return out; }

// All shapes from the top on, each once.
async function walk(job, top, visit) {
  const seen = new Set(), open = shapesOf(top);
  while (open.length) {
    if (job.due) await job.turn(0.92);
    const s = at(open.pop());
    if (seen.has(s)) continue;
    seen.add(s);
    visit(s);
    for (const p of inside(s).reverse()) open.push(...shapesOf(p));
  }
}

// ---- dictionaries: objects whose keys are data, such as an id, a day or a path

const ID = /^[-+]?\d+([.:/_-]\d+)*$|^[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}$|^(?=.*\d)[0-9a-f]{12,}$|^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])[\w-]{16,}$/;
const PLACE = /[/@:#?=\\]|\.\w/;
function keysAreData(s) {
  const n = s.fields.size;
  let ids = 0, places = 0, seen = 0;
  const alike = new Map();
  for (const { key, seen: k } of s.fields.values()) {
    seen += k;
    if (ID.test(key)) ids++;
    else if (PLACE.test(key)) places++;
    else if (/\d/.test(key)) { const p = key.replace(/\d+/g, '0'); alike.set(p, (alike.get(p) ?? 0) + 1); }
  }
  for (const k of alike.values()) if (k > 4) places += k;
  // Every object has nearly all of the keys, so they are fields.
  const full = s.objects > 2 && seen >= s.objects * n * 0.8;
  return { n, ids, places: ids + places, full, thin: s.objects > 4 && seen <= s.objects * n * 0.3 };
}
function isDictionary(s) {
  if (s.each || s.tree || s.fields.size < 2) return false;
  const { n, ids, places, full, thin } = keysAreData(s), like = likeness(s), holds = inside(s).some((p) => p.kinds & HOLDS);
  return like >= 0.4 && (ids >= n * 0.9 || (!full && ((n > 4 && places >= n * 0.5) || n >= (like > 0.8 ? 8 : holds ? 20 : 50) || (n > 9 && thin))));
}
// How many of all keys below an object of `s` has, on average: 1 when all are the same. 0 when the
// values are not of one kind, and 0.4 when they are simple or have data for keys as well.
function likeness(s) {
  let kinds = 0, objects = 0, keys = 0;
  const all = new Set();
  for (const p of inside(s)) {
    const k = p.kinds & ~K.null;
    if (!k) continue;
    if (kinds && k !== kinds) return 0;
    kinds = k;
    const { fields } = p.shape ? at(p.shape) : {};
    if (fields?.size && !keysAreData(at(p.shape)).places) { objects++; keys += fields.size; for (const key of fields.keys()) all.add(key); }
  }
  return !kinds ? 0 : objects ? keys / objects / all.size : 0.4;
}
async function findDictionaries(job, top) {
  let found = false;
  await walk(job, top, (s) => { if (isDictionary(s)) { toDictionary(s); found = true; } });
  return found;
}

// ---- trees: an object with others of its kind somewhere below it

const clash = (a, b) => { const x = at(a).kinds & ~K.null, y = at(b).kinds & ~K.null; return x && y && x !== y; };
// The object with fields that a place leads to, through lists and dictionaries.
function object(place) {
  for (let p = place, k = 0; p && k <= DEEP; k++) { p = at(p); const s = p.shape && at(p.shape); if (s && !s.each && s.fields.size) return { shape: s, item: k > 0 }; p = p.items ?? s?.each; }
  return null;
}
// `key` leads from `a` down to `b`. When `b` has it too, both may be the same.
function related(a, b, key) {
  if (!b.fields.has(key)) return false;
  const [few, many] = a.fields.size < b.fields.size ? [a, b] : [b, a];
  let both = 0, other = 0;
  for (const f of few.fields.values()) {
    const g = many.fields.get(f.key);
    if (!g) continue;
    both++;
    if (clash(f.place, g.place) && f.key !== key) other++;
  }
  if (other > both * 0.25) return false;
  if (both === 1) return few.fields.size === 1 && many.fields.size === 1 && !!object(b.fields.get(key).place)?.shape.fields.has(key);
  return both >= few.fields.size * 0.6;
}
async function findTrees(job, top) {
  const seen = new Set(), pairs = [], open = shapesOf(top).map((s) => [s, null]);
  while (open.length) {
    if (job.due) await job.turn(0.95);
    const [s, up] = open.pop();
    if (seen.has(s)) continue;
    seen.add(s);
    if (s.each) { for (const o of shapesOf(s.each)) open.push([o, up]); continue; }
    for (let a = up, k = 0; a && k < 12; a = a.up, k++) if (related(a.shape, s, a.key)) { pairs.push([a.shape, s]); break; }
    for (const f of [...s.fields.values()].reverse()) for (const o of shapesOf(f.place)) open.push([o, { shape: s, key: f.key, up }]);
  }
  for (const [a, b] of pairs) { at(a).tree = true; join([a, b]); }
  return pairs.length > 0;
}

// ---- shapes that are the same in different places

async function joinAlike(job, top) {
  // The same keys under the same name, where nothing speaks against it: an owner here and there.
  const known = new Map(), uses = new Map();
  await walk(job, top, (s) => {
    for (const f of s.fields.values()) { const o = object(f.place); if (o && !uses.has(o.shape)) uses.set(o.shape, (o.item ? singular(words(f.key)) : words(f.key)).join(' ').toLowerCase()); }
  });
  for (const [s, name] of uses) {
    if (job.due) await job.turn(0.96);
    if (s.same) continue;
    const key = JSON.stringify([name, ...[...s.fields.keys()].sort()]), others = known.get(key) ?? [];
    const like = others.map(at).find((o) => o === s || ![...s.fields.values()].some((f) => o.fields.has(f.key) && clash(f.place, o.fields.get(f.key).place)));
    if (like) join([like, s]); else known.set(key, [...others, s]);
  }

  // Then all that are equal to the last field. Shapes start in groups by their own fields, and each
  // round parts those whose objects have turned out to be different.
  const all = [], group = new Map(), refs = [];
  await walk(job, top, (s) => all.push(s));
  let count = 0;
  const sort = async (tell) => {
    const names = new Map(), next = [];
    for (let i = 0; i < all.length; i++) { if (job.due) await job.turn(0.97); const t = tell(i); if (!names.has(t)) names.set(t, names.size); next.push(names.get(t)); }
    all.forEach((s, i) => group.set(s, next[i]));
    const more = names.size > count;
    count = names.size;
    return more;
  };
  await sort((i) => {
    const s = all[i], to = refs[i] = [];
    return s.each ? sign(s.each, to) : JSON.stringify([...s.fields.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).map((f) => [f.key, f.seen < s.objects, sign(f.place, to)]));
  });
  for (let round = 0; ; round++) {
    if (round === 100) return;    // very long chains stay as they are
    if (!await sort((i) => `${group.get(all[i])} ${refs[i].map((s) => group.get(s)).join()}`)) break;
  }
  const kept = new Map();
  for (const s of all) { const g = group.get(s); if (kept.has(g)) join([kept.get(g), s]); else kept.set(g, s); }
}
// A place in a few letters. Its shapes go to `refs`.
function sign(place, refs) {
  let out = '';
  for (let p = at(place); p; p = p.items && at(p.items)) {
    const n = p.numbers;
    out += `${p.kinds}${p.kinds & K.number ? `n${n & (N.broken | N.far)}${n & N.broken ? '' : n & N.huge || (n & N.wide && n & N.minus) ? 'h' : n & N.wide ? 'w' : ''}` : ''}[`;
    if (p.shape) refs.push(at(p.shape));
  }
  return out;
}

// ---- the result, small and plain, for write.js

// Types are in the order in which a reader meets them. A type is { k: kinds, n: numbers, odd, d: dates,
// date, items, each, ref }, and `ref` is a number in the list.
async function list(job, top, facts) {
  const types = [], numbers = new Map(), waiting = [];
  const type = (place, use, deep = 0) => {
    place = at(place);
    const { kinds: k, numbers: n } = place;
    if (deep > DEEP || k & K.any) return { k: K.any | (k & K.null), n: 0 };
    const out = { k, n: n & N.minus && n & N.wide ? n | N.huge : n };
    if (place.odd) out.odd = place.odd;
    if (k & K.text && place.dates && place.dates < D.other) { out.d = place.dates; out.date = place.date; }
    if (place.items) out.items = type(place.items, { ...use, item: true }, deep + 1);
    const s = place.shape && at(place.shape);
    if (s?.each) out.each = type(s.each, { ...use, item: true }, deep + 1);
    else if (s?.fields.size) {
      if (!numbers.has(s)) { numbers.set(s, types.length); types.push({ uses: [], up: use.up, fields: [] }); waiting.push(s); }
      out.ref = numbers.get(s);
      const { uses } = types[out.ref];
      if (uses.length < 50 && !uses.some((u) => u.key === use.key && u.item === use.item)) uses.push({ ...use });
    }
    return out;
  };
  const root = type(top, { key: null, item: false, up: -1 });
  for (let i = 0; i < waiting.length; i++) {
    if (job.due) await job.turn(0.98);
    for (const f of waiting[i].fields.values()) types[i].fields.push({ key: f.key, may: f.seen < waiting[i].objects, type: type(f.place, { key: f.key, item: false, up: i }) });
  }
  facts.maybe = types.some((t) => t.fields.some((f) => f.may && f.type.k & K.null));
  return { root, types };
}
