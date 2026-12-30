// The bridge to parts/compare, see its calls.blood. Two documents go in as bytes. What comes out is
// one document with everything of both, a list of the differences, and a patch.

import { Blood } from '../../engine.js';

const FACTS = ['bad', 'byte', 'line', 'column', 'bytes', 'values', 'size', 'added', 'removed', 'changed', 'rewritten', 'firstRewritten', 'moved', 'id', '_id', 'uuid', 'key', 'name', 'asked', 'without', 'ops', 'whole', 'oldValues', 'newValues', 'oldBytes', 'newBytes'];
export const KINDS = { added: 1, removed: 2, changed: 4 };
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export class Comparison extends Blood {
  constructor(exports) {
    super(exports);
    this.h = exports.compare_new(...crypto.getRandomValues(new Uint32Array(2)));
    this.info = this.lend(32 * 8);
  }

  load(which, bytes) { this.give(bytes, (p, n) => this.x.compare_load(this.h, which, p, n)); }
  swap() { this.x.compare_swap(this.h); }
  // `by`: 0 an id, key or name, 1 the key `key`, 2 only the place.
  begin({ exact = false, by = 0, key = '' } = {}) { this.give(key, (p, n) => this.x.compare_start(this.h, exact ? 1 : 0, by, p, n)); }
  // The share done, 2 at the end, 3 when a document cannot be read. The patch: 3 when it is wrong.
  step(budget) { return this.x.compare_step(this.h, budget); }
  patchStep(budget) { return this.x.compare_patch(this.h, budget); }

  facts() {
    this.x.compare_facts(this.h, this.info, 32);
    const f = new Float64Array(this.x.memory.buffer, this.info, 32);
    return Object.fromEntries(FACTS.map((name, i) => [name, f[i]]));
  }

  // 0 the merged document, 1 the patch, 2 the keys of list items, 3 what is wrong with a document.
  bytesOf(what) {
    const parts = [];
    for (let at = 0; ;) {
      const n = this.x.compare_text(this.h, what, at, this.scratch, this.scratchSize) >>> 0;
      if (!n) break;
      parts.push(this.bytes(this.scratch, n).slice());
      at += n;
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  textOf(what) { return decoder.decode(this.bytesOf(what)); }

  numbers(call) {
    const n = call(this.scratch, 0) >>> 0, at = this.lend(Math.max(4, n * 4));
    try { call(at, n); return new Uint32Array(this.x.memory.buffer, at, n).slice(); } finally { this.x.blood_free(at, Math.max(4, n * 4)); }
  }
  // 0 kind, 1 value on the map, 2 old and 3 new value of each difference, 4 places of list items,
  // 5 where each value of the map comes from, with the top bit when only the old document has it, 6
  // its value in the old document or NONE.
  column(what) { return this.numbers((p, n) => this.x.compare_column(this.h, what, p, n)); }
  marks(kind) { return this.numbers((p, n) => this.x.compare_marks(this.h, kind, p, n)); }

  // About a value on the map: the value on either side, and the difference it belongs to.
  value(value) {
    if (!this.x.compare_value(this.h, value, this.info, 32)) return null;
    const f = new Float64Array(this.x.memory.buffer, this.info, 9);
    const side = (at, from) => (f[at] < 0 ? null : { value: f[at], type: f[from], members: f[from + 1], bytes: f[from + 2] });
    return { change: f[2], old: side(0, 3), new: side(1, 6) };
  }
  path(side, value) { return this.text((p, n) => this.x.compare_path(this.h, side, value, p, n)); }
  // The bytes of a value as it is written, from `from` on. They are good until the next call.
  piece(side, value, from, most = this.scratchSize) { return this.bytes(this.scratch, this.x.compare_raw(this.h, side, value, from, this.scratch, Math.min(most, this.scratchSize)) >>> 0); }
  // The same as text, at most `most` bytes, cut between characters.
  raw(side, value, most, from = 0) {
    const b = this.piece(side, value, from, most).slice();
    let k = 0;
    while (from && (b[k] & 0xc0) === 0x80) k++;
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(b.subarray(k), { stream: true });
  }
  // How many bytes an old and a new value have in common at the start.
  shared(a, b) {
    for (let at = 0; ;) {
      const x = this.piece(0, a, at).slice(), y = this.piece(1, b, at), n = Math.min(x.length, y.length);
      for (let k = 0; k < n; k++) if (x[k] !== y[k]) return at + k;
      at += n;
      if (!n || x.length !== y.length) return at;
    }
  }
}
