// Goes over a parsed file in the order of the JSON it becomes, and tells `out` about each list, object
// and text. `out` writes JSON, or compares with the open document. Answers whether #content was needed.
// How things are shown:
//   <a>x</a>                "a": "x"
//   <a id="1">x</a>         "a": { "@id": "1", "#text": "x" }
//   <a><b/><b/><c/></a>     "a": { "b": ["", ""], "c": "" }
//   <a>x <b>y</b></a>       "a": { "#content": ["x ", { "b": "y" }] }, also when elements take turns
//   <!-- x -->  <?a x?>     "#comment": " x ",  "?a": "x"
// White space alone that has a line break is layout. So is all white space alone inside an element
// that begins or ends with it. Next to other text, and with xml:space="preserve", it is text.

import { LIST, NUMBER, OBJECT, STRING, TRUE, FALSE } from '../../doc.js';
import { keyOf } from './names.js';
import { ATTRIBUTE, BLANK, CDATA, ELEMENT, LINE, ORDER, RAW, REMARK, TEXT } from './parse.js';

const isText = (kind) => kind === TEXT || kind === CDATA;

export async function walk(job, tree, out) {
  const { parts, names, read, root } = tree, { kind, flag, name, from, to, next, size } = parts;
  const space = names.indexOf('xml:space');
  // Keys as `out` wants them, each made once: of an element with text alone, of others, of an
  // attribute, of an instruction.
  const made = [[], [], [], []];
  const key = (i, simple) => {
    const k = kind[i], id = name[i], set = k === ATTRIBUTE ? 2 : k === ELEMENT ? (simple ? 0 : 1) : 3;
    return made[set][id] ??= out.key(k === REMARK ? '#comment' : (set === 2 ? '@' : set === 3 ? '?' : '') + (set === 3 ? names[id] : keyOf(names[id], set !== 1)));
  };
  const TEXT_KEY = out.key('#text'), CONTENT = out.key('#content');
  // Elements of one name are a group, and so are comments, and instructions of one name.
  const group = (i) => name[i] * 2 + (kind[i] === ELEMENT ? 0 : 1);
  const last = new Uint32Array(names.length * 2);
  const stack = [];
  let stamp = 0, mixed = false;

  // What stands directly inside a part, from `at` to `end`.
  function look(at, end, keep) {
    let inside = 0, elements = 0, before = -1, run = 0, lines = false, solid = false, edge = false, inner = false, turns = false, words = false;
    stamp++;
    for (; at < end; at = next[at]) {
      if (isText(kind[at])) { if (from[at] === to[at]) continue; words = true; run = 1; if (flag[at] & LINE) lines = true; if (!(flag[at] & BLANK)) solid = true; continue; }
      if (kind[at] === ELEMENT) {
        if (run) { if (!elements) edge = true; else if (!lines) inner = true; }
        run = 0; lines = false; elements++;
      }
      inside++;
      const g = group(at);
      if (g !== before) { if (last[g] === stamp) turns = true; last[g] = stamp; before = g; }
    }
    if (run && elements) edge = true;
    const text = words && (solid || keep || (inside ? inner && !edge : !lines));
    return { inside, text, content: turns || (inside > 0 && text) };
  }
  const list = (at, end) => { let to = at; while (to < end && isText(kind[to])) to = next[to]; return to; };

  // A part under a key, which is its own when `called` is undefined, or none when null. `closes` is how many lists and objects end with it.
  function value(i, called, closes, keep) {
    if (kind[i] !== ELEMENT) { out.leaf(called === undefined ? key(i) : called, STRING, i, i + 1, i); while (closes--) out.close(); return; }
    let at = i + 1;
    const end = next[i];
    while (at < end && kind[at] === ATTRIBUTE) {
      if (name[at] === space) keep = read(at) === 'preserve';
      at++;
    }
    const { inside, text, content } = look(at, end, keep), simple = at === i + 1 && !inside;
    if (called === undefined) called = key(i, simple);
    if (simple) out.leaf(called, STRING, at, end, i, text);
    else {
      out.open(called, OBJECT);
      closes++;
      for (let a = i + 1; a < at; a++) out.leaf(key(a), STRING, a, a + 1, a);
      if (content) { out.open(CONTENT, LIST); closes++; mixed = true; }
      if (inside) { stack.push({ at, end, content, text, keep, closes, list: -1 }); return; }
      if (text) out.leaf(TEXT_KEY, STRING, at, end, i, true);
    }
    while (closes--) out.close();
  }

  const { content } = look(0, size, false);
  out.open(null, OBJECT);
  if (content) out.open(CONTENT, LIST);
  stack.push({ at: 0, end: size, content, text: false, keep: false, closes: content ? 2 : 1, list: -1 });
  for (let turns = 0; stack.length;) {
    if ((++turns & 127) === 0 && job.due) await job.turn(0.6 + (stack.at(-1).at / size) * 0.4);
    if (out.over) return;
    const f = stack.at(-1);
    if (f.at >= f.end) {
      stack.pop();
      if (f.list >= 0) out.close();
      for (let k = f.closes; k--;) out.close();
      continue;
    }
    const i = f.at;
    if (isText(kind[i])) {
      f.at = list(i, f.end);
      if (f.content && f.text && (from[i] < to[i] || f.at > i + 1)) out.leaf(null, STRING, i, f.at, root, true);
      continue;
    }
    f.at = next[i];
    if (f.content) { out.open(null, OBJECT); value(i, undefined, 1, f.keep); continue; }
    const g = group(i);
    let called;
    if (f.list === g) called = null;
    else {
      if (f.list >= 0) { out.close(); f.list = -1; }
      const other = list(f.at, f.end);
      if (other < f.end && group(other) === g) { out.open(key(i, false), LIST); f.list = g; called = null; }
    }
    value(i, called, 0, f.keep);
  }
  return mixed;
}

// ---- property lists

const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/;
const LEAVES = ['string', 'integer', 'real', 'date', 'data', 'true', 'false'];
export const DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;

// What a property list holds, or null when it is none or not a sound one.
export function propertyList({ parts, names, read, root }) {
  const { kind, flag, name, next, size } = parts;
  if (names[name[root]] !== 'plist') return null;
  const about = { data: 0, dates: 0, like: 0, odd: 0 };
  let top = -1;
  const stack = [];
  for (let i = root + 1; i < size; i++) {
    while (stack.length && i >= stack.at(-1).end) if (stack.pop().key) return null;
    const f = stack.at(-1);
    if (kind[i] === ATTRIBUTE) { if (i > top && top >= 0) return null; continue; }
    if (isText(kind[i])) { if (flag[i] & BLANK) continue; return null; }
    if (kind[i] !== ELEMENT) continue;
    const what = names[name[i]], container = what === 'dict' || what === 'array';
    if (!f) { if (top >= 0) return null; top = i; }
    if (f?.dict) {
      if ((what === 'key') === f.key) return null;
      f.key = what === 'key';
    }
    if (what === 'key' ? !f?.dict : !container && !LEAVES.includes(what)) return null;
    if (container) { stack.push({ end: next[i], dict: what === 'dict', key: false }); continue; }
    let text = '';
    for (let k = i + 1; k < next[i]; k++) { if (isText(kind[k])) text += read(k); else if (kind[k] !== REMARK && kind[k] !== ORDER) return null; }
    if (what === 'data') about.data++;
    if (what === 'date') { about.dates++; if (!DATE.test(text.trim())) about.odd++; }
    if (what === 'string' && DATE.test(text)) about.like++;
    if ((what === 'integer' || what === 'real') && !JSON_NUMBER.test(text.trim())) about.odd++;
    i = next[i] - 1;
  }
  while (stack.length) if (stack.pop().key) return null;
  return top < 0 ? null : { top, ...about };
}

export async function walkList(job, { parts, names, read }, { top }, out) {
  const { kind, name, next } = parts, stack = [], keys = new Map();
  const written = (i) => { let all = ''; for (let k = i + 1; k < next[i]; k++) if (isText(kind[k])) all += read(k); return all; };
  let called = null;
  for (let i = top, end = next[top], turns = 0; i < end;) {
    if ((++turns & 127) === 0 && job.due) await job.turn(0.6 + (i / end) * 0.4);
    if (out.over) return;
    while (stack.length && i >= stack.at(-1)) { stack.pop(); out.close(); }
    if (kind[i] !== ELEMENT) { i++; continue; }
    const what = names[name[i]];
    if (what === 'key') {
      const text = written(i);
      if (!(called = keys.get(text))) { called = out.key(text); if (keys.size < 1e4) keys.set(text, called); }
      i = next[i];
      continue;
    }
    if (what === 'dict' || what === 'array') { out.open(called, what === 'dict' ? OBJECT : LIST); stack.push(next[i]); i++; }
    else {
      if (what === 'true' || what === 'false') out.leaf(called, what === 'true' ? TRUE : FALSE, i + 1, i + 1, i);
      else if (what === 'string') out.leaf(called, STRING, i + 1, next[i], i, true);
      else {
        const text = written(i), short = what === 'data' ? text.replace(/\s+/g, '') : text.trim();
        out.leaf(called, what !== 'data' && what !== 'date' && JSON_NUMBER.test(short) ? NUMBER : STRING, i + 1, next[i], i, true, short);
      }
      i = next[i];
    }
    called = null;
  }
  while (stack.length) { stack.pop(); out.close(); }
}

// ---- writing JSON

const PIECE = 1 << 20;
const encoder = new TextEncoder(), QUOTE = 34;
const SHORT = { 8: 'b', 9: 't', 10: 'n', 12: 'f', 13: 'r', 34: '"', 92: '\\' };
const ESCAPES = Array.from({ length: 93 }, (_, c) => (c > 31 && c !== 34 && c !== 92 ? null : encoder.encode(SHORT[c] ? `\\${SHORT[c]}` : `\\u00${c.toString(16).padStart(2, '0')}`)));

export class Json {
  constructor({ parts, bytes, read }) {
    Object.assign(this, { parts, bytes, read });
    this.pieces = [];
    this.size = this.at = 0;
    this.piece = new Uint8Array(PIECE);
    this.ends = [];             // the closing brackets to come
    this.first = true;
  }
  room(n) {
    if (this.at + n <= this.piece.length) return;
    this.flush();
    if (n > this.piece.length) this.piece = new Uint8Array(n);
  }
  flush() {
    this.pieces.push(this.piece.subarray(0, this.at));
    this.size += this.at;
    this.piece = new Uint8Array(PIECE);
    this.at = 0;
  }
  put(bytes) { this.room(bytes.length); this.piece.set(bytes, this.at); this.at += bytes.length; }
  // A new line, not indented further than a person would follow.
  line() {
    const deep = Math.min(this.ends.length, 60) * 2;
    this.room(deep + 2);
    if (!this.first) this.piece[this.at++] = 44;
    if (this.size + this.at) this.piece[this.at++] = 10;
    this.piece.fill(32, this.at, this.at += deep);
    this.first = false;
  }
  key(text) { return encoder.encode(`${JSON.stringify(text)}: `); }
  open(key, type) {
    this.line();
    if (key) this.put(key);
    this.room(1);
    this.piece[this.at++] = type === LIST ? 91 : 123;
    this.ends.push(type === LIST ? 93 : 125);
    this.first = true;
  }
  close() {
    const c = this.ends.pop();
    if (!this.first) { this.first = true; this.line(); }
    this.first = false;
    this.room(1);
    this.piece[this.at++] = c;
  }
  // The texts of the parts `from` to `to`, joined, unless `there` is false. `as` is the text itself.
  leaf(key, type, from, to, owner, there = true, as) {
    this.line();
    if (key) this.put(key);
    this.value(type, from, to, there, as);
  }
  value(type, from, to, there, as) {
    if (type !== STRING) { this.put(encoder.encode(type === TRUE ? 'true' : type === FALSE ? 'false' : as)); return; }
    if (as !== undefined) { this.put(encoder.encode(JSON.stringify(as))); return; }
    this.room(1);
    this.piece[this.at++] = QUOTE;
    if (there) for (let i = from; i < to; i++) if (this.parts.flag[i] & RAW) this.put(encoder.encode(JSON.stringify(this.read(i)).slice(1, -1))); else if (this.parts.kind[i] !== ELEMENT) this.copy(this.parts.from[i], this.parts.to[i]);
    this.room(1);
    this.piece[this.at++] = QUOTE;
  }
  copy(from, to) {
    const { bytes } = this;
    this.room((to - from) * 2);
    let { piece, at } = this;
    for (let k = from; k < to; k++) {
      const c = bytes[k], other = c < 93 ? ESCAPES[c] : null;
      if (other === null) piece[at++] = c; else for (const o of other) piece[at++] = o;
    }
    this.at = at;
  }
  done() {
    this.room(1);
    this.piece[this.at++] = 10;
    this.flush();
    const json = new Uint8Array(this.size);
    let at = 0;
    for (let k = 0; k < this.pieces.length; k++) { json.set(this.pieces[k], at); at += this.pieces[k].length; this.pieces[k] = null; }
    return json;
  }
}
