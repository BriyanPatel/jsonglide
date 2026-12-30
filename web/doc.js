// The open document as a tool or a file format in the worker reads it: by the number of a value, in
// reading order. The descendants of value `i` are `i + 1` up to `next(i)`. Nothing is converted
// unless asked for, so numbers stay as they are written.

export const NULL = 0;
export const FALSE = 1;
export const TRUE = 2;
export const NUMBER = 3;
export const STRING = 4;
export const LIST = 5;
export const OBJECT = 6;
const NONE = 0xffffffff;
const BLOCK = 8192;              // values fetched at once
const BLOCKS = 64;               // blocks kept
const WINDOW = 1 << 18;          // bytes of text fetched at once
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export class Doc {
  constructor(engine) {
    this.engine = engine;
    const { values, lines } = engine.facts();
    this.size = values;
    this.lines = lines;          // JSON Lines: value 0 is a list without brackets in the text
    this.blocks = new Map();
    this.from = this.to = 0;
  }

  // Column 0 kind, 1 key start, 2 key end, 3 start, 4 end, 5 parent, 6 next sibling.
  number(what, i) {
    const at = i >>> 13;
    if (at !== this.at) {
      this.at = at;
      this.block = this.blocks.get(at);
      if (!this.block) {
        if (this.blocks.size >= BLOCKS) this.blocks.delete(this.blocks.keys().next().value);
        this.blocks.set(at, this.block = []);
      }
    }
    return (this.block[what] ??= this.engine.docColumn(what, at * BLOCK, BLOCK))[i & (BLOCK - 1)];
  }

  type(i) { return this.number(0, i) & 15; }
  next(i) { return this.number(6, i); }
  parent(i) { const up = this.number(5, i); return up === NONE ? -1 : up; }
  hasKey(i) { return this.number(2, i) > this.number(1, i); }
  *members(i) { for (let k = i + 1, end = this.next(i); k < end; k = this.next(k)) yield k; }

  // The bytes a..b of the text. They are only good until the next call.
  bytes(a, b) {
    if (a < this.from || b > this.to) {
      this.window = this.engine.docText(a, Math.max(b - a, WINDOW));
      this.from = a;
      this.to = a + this.window.length;
    }
    return this.window.subarray(a - this.from, b - this.from);
  }
  // As written: `1.500`, `"a\u00e9"`, `[1, 2]`.
  raw(i) { return i === 0 && this.lines ? this.engine.raw(0) : decoder.decode(this.bytes(this.number(3, i), this.number(4, i))); }
  rawKey(i) { return decoder.decode(this.bytes(this.number(1, i), this.number(2, i))); }
  // The letters of a text value or of a key.
  text(i) { return letters(this.raw(i)); }
  key(i) { return this.hasKey(i) ? letters(this.rawKey(i)) : null; }
  path(i) { return this.engine.path(i); }
}

const letters = (raw) => (raw.includes('\\') ? JSON.parse(raw) : raw.slice(1, -1));

// What a file format throws when a file cannot be read. With `at`, a byte of `bytes`, the page shows
// the line and the lines around it.
export function unreadable(message, bytes, at) {
  const error = new Error(message);
  if (!bytes) return error;
  const LF = 10, text = (a, b) => decoder.decode(bytes.subarray(a, b)).replace(/\r$/, '');
  at = Math.max(0, Math.min(at, bytes.length));
  const before = (k) => bytes.lastIndexOf(LF, k - 1) + 1, after = (k) => { const n = bytes.indexOf(LF, k); return n < 0 ? bytes.length : n; };
  const start = at ? before(at) : 0;
  let line = 1;
  for (let k = bytes.indexOf(LF); k >= 0 && k < start; k = bytes.indexOf(LF, k + 1)) line++;
  let first = start, number = line;
  for (let k = 0; k < 2 && first > 0; k++) { first = first > 1 ? before(first - 1) : 0; number--; }
  const lines = [];
  for (let k = first; lines.length < 5 && (k < bytes.length || k === start); k = after(k) + 1) {
    const left = k === start ? Math.max(k, at - 60) : k;
    lines.push({ line: number++, text: text(left, Math.min(after(k), left + 160)), mark: k === start ? decoder.decode(bytes.subarray(left, at)).length : -1, cut: left > k });
  }
  error.fault = { message, line, column: [...decoder.decode(bytes.subarray(start, at))].length + 1, lines };
  return error;
}
