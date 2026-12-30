// The bridge to the Blood core: it lends memory, passes numbers, and reads answers back.
// No rule about JSON or the map lives here.

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const NONE = 0xffffffff;
const BOXES = 320000;
const RUNS = 24000;

// WebAssembly made from Blood: the core, or a package of parts/.
export class Blood {
  static async start(bytes) {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new this(instance.exports);
  }

  constructor(exports) {
    this.x = exports;
    exports.__wasm_call_ctors?.();
    this.scratchSize = 1 << 16;
    this.scratch = this.lend(this.scratchSize);
  }

  lend(size) {
    const at = this.x.blood_alloc(size, 16) >>> 0;
    if (!at) throw new Error('out of memory');
    return at;
  }

  // Memory can grow in any call, so views are made fresh each time.
  bytes(at, n) { return new Uint8Array(this.x.memory.buffer, at, n); }

  // Puts text or bytes in memory for one call.
  give(data, call) {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    const at = this.lend(Math.max(bytes.length, 1));
    this.bytes(at, bytes.length).set(bytes);
    try { return call(at, bytes.length); } finally { this.x.blood_free(at, Math.max(bytes.length, 1)); }
  }

  // Runs a call that fills a byte buffer and answers how long the text is. The first try uses the
  // shared scratch space; a longer text gets its own.
  take(call) {
    let n = call(this.scratch, this.scratchSize) >>> 0;
    const flag = n & 0x80000000;
    n &= 0x7fffffff;
    this.flag = flag !== 0;
    if (n <= this.scratchSize) return this.bytes(this.scratch, n).slice();
    const at = this.lend(n);
    try { call(at, n); return this.bytes(at, n).slice(); } finally { this.x.blood_free(at, n); }
  }

  text(call) { return decoder.decode(this.take(call)); }
}

export class Engine extends Blood {
  constructor(exports) {
    super(exports);
    this.h = exports.atlas_new();
    this.info = this.lend(32 * 8);
    this.boxesAt = this.lend(BOXES * 32);
    this.runsAt = this.lend(RUNS * 32);
  }

  numbers(n = 32) { return new Float64Array(this.x.memory.buffer, this.info, n); }

  // `fresh` is false for a change of this document, true for new JSON, or 2 for JSON that may turn
  // out to be JSON Lines, 3 for lines that may turn out to be JSON, 4 for lines.
  read(bytes, fresh) { this.give(bytes, (p, n) => this.x.atlas_read(this.h, p, n, Number(fresh))); }
  retype(text, now) { this.give(text, (p, n) => this.x.atlas_retype(this.h, p, n, now)); }
  readOn(budget, now) { return this.x.atlas_read_on(this.h, budget, now); }

  frame(now) {
    this.x.atlas_frame(this.h, now, this.boxesAt, BOXES * 8, this.runsAt, RUNS * 8, this.info, 32);
    const f = this.numbers(10);
    const buffer = this.x.memory.buffer;
    return {
      boxes: new Float32Array(buffer, this.boxesAt, f[0] * 8), boxCount: f[0],
      runs: new Float32Array(buffer, this.runsAt, f[1] * 8), ids: new Uint32Array(buffer, this.runsAt, f[1] * 8), runCount: f[1],
      busy: f[2] === 1, x: f[3], y: f[4], z: f[5], w: f[6], h: f[7], fit: f[8], morphing: f[9] === 1,
    };
  }

  // The overview goes to the same space as the frame, so it must be used before the next one.
  overview(w, h) {
    const n = this.x.atlas_overview(this.h, w, h, this.boxesAt, BOXES * 8) >>> 0;
    return { boxes: new Float32Array(this.x.memory.buffer, this.boxesAt, n * 8), count: n };
  }

  camera(what, a = 0, b = 0, c = 0, now = performance.now()) { this.x.atlas_camera(this.h, what, a, b, c, now); }

  facts() {
    this.x.atlas_facts(this.h, this.info, 32);
    const f = this.numbers(21);
    return {
      ready: f[0] === 1, broken: f[1] === 1, bytes: f[2], values: f[3], cards: f[4], shown: f[5], levels: f[6], repeats: f[7],
      selection: f[8], undo: f[9], redo: f[10], hits: f[11], hit: f[12], searched: f[13], line: f[14], column: f[15], byte: f[16], rows: f[17],
      lines: f[18] === 1, wrong: f[19], spoiled: f[20] === 1,
    };
  }

  letters(id, role) { return this.text((p, n) => this.x.atlas_letters(this.h, id, role, p, n)); }
  fault() { return this.text((p, n) => this.x.atlas_fault(this.h, p, n)); }
  path(value) { return this.text((p, n) => this.x.atlas_path(this.h, value, p, n)); }
  resolve(path) { return this.give(path, (p, n) => this.x.atlas_resolve(this.h, p, n)); }

  // The decoded text of a string value. `clean` is false when it cannot be written as plain text.
  plain(value) {
    const text = this.text((p, n) => this.x.atlas_plain(this.h, value, p, n));
    return { text, clean: !this.flag };
  }

  // Bytes a..b of the source.
  source(a, b) {
    const n = b - a;
    if (n <= 0) return new Uint8Array(0);
    const at = n <= this.scratchSize ? this.scratch : this.lend(n);
    const got = this.x.atlas_text(this.h, a, at, n) >>> 0;
    const out = this.bytes(at, got).slice();
    if (at !== this.scratch) this.x.blood_free(at, n);
    return out;
  }
  sourceText(a, b) { return decoder.decode(this.source(a, b)); }

  // A value as it is written in the version on the map, which is older than the source while the
  // source is broken. At most `most` bytes, cut between characters.
  raw(value, most = Infinity) {
    const v = this.value(value);
    if (!v) return '';
    // The list of a JSON Lines document has no brackets in the text.
    if (value === 0 && v.type === 5 && this.facts().lines) {
      let out = '[';
      for (let from = 0; from < this.facts().values && out.length < most;) { const part = this.items(1, from, Math.min(most, 1 << 22)); out += decoder.decode(part.bytes); from = part.next; }
      return `${out}]`.slice(0, most).replace(/[\ud800-\udbff]$/, '');
    }
    const n = Math.min(v.end - v.start, most);
    const at = n <= this.scratchSize ? this.scratch : this.lend(n);
    const got = this.x.atlas_raw(this.h, value, 0, at, n) >>> 0;
    const out = this.bytes(at, got).slice();
    if (at !== this.scratch) this.x.blood_free(at, n);
    // A cut character at the end stays out.
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(out, { stream: n < v.end - v.start });
  }

  probe(x, y, mark) {
    const changed = this.x.atlas_probe(this.h, x, y, mark ? 1 : 0, this.info, 32) === 1;
    const f = this.numbers(3);
    return { value: f[0], part: f[1], card: f[2], changed };
  }

  rect(value) {
    if (!this.x.atlas_rect(this.h, value, this.info, 32)) return null;
    const f = this.numbers(5);
    return { x: f[0], y: f[1], w: f[2], h: f[3], row: f[4] === 1 };
  }

  value(value) {
    if (!this.x.atlas_value(this.h, value, this.info, 32)) return null;
    const f = this.numbers(12);
    return {
      type: f[0], card: f[1], members: f[2], keyStart: f[3], keyEnd: f[4], start: f[5], end: f[6], repeated: f[7] === 1,
      ordinal: f[8], parent: f[9], folded: f[10] === 1, level: f[11],
    };
  }

  select(value, show) { this.x.atlas_select(this.h, value < 0 ? NONE : value, show, performance.now()); }
  walk(dir) { this.x.atlas_walk(this.h, dir, performance.now()); }
  fold(what, arg) { this.x.atlas_fold(this.h, what, arg, performance.now()); }

  // Answers an empty string, or what is wrong with the text.
  edit(value, text, quote) {
    return this.give(text, (p, n) => this.text((q, m) => this.x.atlas_edit(this.h, value, p, n, quote ? 1 : 0, performance.now(), q, m)));
  }
  history(again) { return this.x.atlas_history(this.h, again ? 1 : 0, performance.now()); }

  find(text, scope) { this.give(text, (p, n) => this.x.atlas_find(this.h, p, n, scope)); }
  findOn(count) { return this.x.atlas_find_on(this.h, count) === 1; }
  hit(how) { return this.x.atlas_hit(this.h, how, performance.now()); }

  rows(wrap) { return this.x.atlas_rows(this.h, wrap) >>> 0; }
  rowOf(byte) { return this.x.atlas_row_of(this.h, byte) >>> 0; }
  rowSpans(from, to) {
    const n = this.x.atlas_row_spans(this.h, from, to, this.scratch, this.scratchSize >> 2) >>> 0;
    return new Uint32Array(this.x.memory.buffer, this.scratch, n * 3).slice();
  }
  tokens(a, b) {
    const n = this.x.atlas_tokens(this.h, a, b, this.scratch, this.scratchSize >> 2) >>> 0;
    return new Uint32Array(this.x.memory.buffer, this.scratch, n * 3).slice();
  }
  valueAt(byte) { return this.x.atlas_value_at(this.h, byte); }

  // The document in bulk, see doc.js.
  docColumn(what, from, count) {
    const at = this.lend(count * 4);
    try {
      const n = this.x.atlas_doc_column(this.h, what, from, at, count) >>> 0;
      return new Uint32Array(this.x.memory.buffer, at, n).slice();
    } finally { this.x.blood_free(at, count * 4); }
  }
  docText(from, count) {
    const at = this.lend(count);
    try {
      const n = this.x.atlas_doc_text(this.h, from, at, count) >>> 0;
      return this.bytes(at, n).slice();
    } finally { this.x.blood_free(at, count); }
  }

  // JSON Lines, see core/lines_calls.blood. Items from value `from` on: 0 as lines, 1 as the inside of a list.
  items(what, from, budget = 1 << 22) {
    const n = this.x.atlas_lines_write(this.h, what, from, budget, this.info, 32) >>> 0;
    return { next: this.numbers(1)[0], bytes: this.outbox(n) };
  }
  // The value on a line, and its number among the lines that cannot be read. -1 for none.
  line(line) { this.x.atlas_lines_at(this.h, line, 1, this.info, 32); const [value, wrong] = this.numbers(2); return { value, wrong }; }

  isWrong(line) { this.x.atlas_lines_at(this.h, line, 0, this.info, 32); return this.numbers(2)[1] >= 0; }

  // Marks on the map. `values` is a Uint32Array, `meaning` a number of core/marks.blood.
  marksPut(values, meaning) { this.give(new Uint8Array(values.buffer, values.byteOffset, values.byteLength), (p) => this.x.atlas_marks_put(this.h, p, values.length, meaning)); }
  marksShow() { this.x.atlas_marks_show(this.h); }
  marksClear() { this.x.atlas_marks_clear(this.h); }

  // 0 formatted text, 1 minified text, 2 SVG. Null when it cannot be made.
  make(what, arg = '') {
    const n = this.give(arg, (p, len) => this.x.atlas_make(this.h, what, p, len)) >>> 0;
    return n ? this.outbox(n) : null;
  }
  outbox(n) {
    const at = this.lend(Math.max(n, 1));
    this.x.atlas_take(this.h, at, n);
    const out = this.bytes(at, n).slice();
    this.x.blood_free(at, Math.max(n, 1));
    return out;
  }
}
