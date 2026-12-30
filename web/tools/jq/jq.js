// jq itself: the WebAssembly of third_party/jq, and the little it asks of an operating system. It
// finds no files, no environment and no network here, only a clock and random numbers.

const PAGE = 65536;
const kinds = { 1: 'compile', 2: 'failed', 3: 'stopped', 4: 'message', 5: 'broken' };
export const RAW = 1, COMPACT = 2, SLURP = 4, NONE = 8, LIST = 16;
const LETTERS = 2000;            // told of a message
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { ignoreBOM: true });

// The start of a message, which can be the whole document.
function brief(bytes) {
  const start = [...decoder.decode(bytes.slice(0, LETTERS * 4))];
  if (start.length <= LETTERS) return start.join('');
  let all = 0;
  for (let i = 0; i < bytes.length; i++) if ((bytes[i] & 0xc0) !== 0x80) all++;
  return `${start.slice(0, LETTERS).join('')}\n… ${LETTERS.toLocaleString('en-GB')} of ${all.toLocaleString('en-GB')} letters are shown`;
}

export class Jq {
  // `most` is how large its memory may become, in bytes.
  constructor(wasm, most = 4 * 2 ** 30) {
    const module = new WebAssembly.Module(wasm);
    this.memory = new WebAssembly.Memory({ initial: 256, maximum: Math.min(65535, Math.floor(most / PAGE)) });
    const nothing = () => 8;     // no such file
    const system = {
      fd_write: (file, list, count, done) => {
        const v = new DataView(this.memory.buffer);
        let all = 0;
        for (let i = 0; i < count; i++) {
          const at = v.getUint32(list + i * 8, true), n = v.getUint32(list + i * 8 + 4, true);
          if (file === 1) this.wrote(this.bytes(at, n)); else this.last = brief(this.bytes(at, n));
          all += n;
        }
        v.setUint32(done, all, true);
        return 0;
      },
      fd_fdstat_get: (file, at) => { if (file > 2) return 8; this.bytes(at, 24).fill(0); this.bytes(at, 1)[0] = 2; return 0; },
      environ_sizes_get: (a, b) => { const v = new DataView(this.memory.buffer); v.setUint32(a, 0, true); v.setUint32(b, 0, true); return 0; },
      environ_get: () => 0,
      clock_time_get: (_, __, at) => { new DataView(this.memory.buffer).setBigUint64(at, BigInt(Math.round((performance.timeOrigin + performance.now()) * 1000)) * 1000n, true); return 0; },
      random_get: (at, n) => { crypto.getRandomValues(this.bytes(at, n)); return 0; },
      proc_exit: () => { throw new WebAssembly.RuntimeError('exit'); },
    };
    const asked = (from) => Object.fromEntries(WebAssembly.Module.imports(module).filter((i) => i.module === from).map(({ name }) => [name, system[name] ?? nothing]));
    this.x = new WebAssembly.Instance(module, {
      env: { memory: this.memory },
      page: { says: (kind, input, at, n) => this.says?.(kinds[kind], input, brief(this.bytes(at, n))), wants: () => this.wants() },
      wasi_snapshot_preview1: asked('wasi_snapshot_preview1'),
    }).exports;
    this.unpack(new Uint32Array(WebAssembly.Module.customSections(module, 'table')[0]));
    this.x._initialize();
    this.rest = new Uint8Array(0);
  }

  bytes(at, n) { return new Uint8Array(this.memory.buffer, at >>> 0, n); }

  // See third_party/jq/ranges.mjs.
  unpack([from, to]) {
    const n = (to - from) / 4, p = this.bytes(from, to - from).slice(), out = new Uint32Array(this.memory.buffer, from, n);
    for (let i = 0, sum = 0; i < n; i++) out[i] = sum += p[i] | (p[n + i] << 8) | (p[2 * n + i] << 16) | (p[3 * n + i] << 24);
  }

  put(data) {
    const at = this.x.room(data.length + 1) >>> 0;
    if (!at) throw new WebAssembly.RuntimeError('cannot allocate memory');
    const to = this.bytes(at, data.length + 1);
    to.set(data);
    to[data.length] = 0;
    return at;
  }

  // The next piece of the document. The text may be cut anywhere.
  feed(data, last) {
    let all = data;
    if (this.rest.length) { all = new Uint8Array(this.rest.length + data.length); all.set(this.rest); all.set(data, this.rest.length); }
    // The first half of a letter such as \uD83D\uDE00 has to come together with what follows it.
    const text = (a, b) => String.fromCharCode(...all.subarray(Math.max(0, a), b));
    let end = all.length;
    if (!last) {
      end -= /(\\(u[0-9a-f]{0,3})?)?$/i.exec(text(end - 5, end))[0].length;
      while (all[end - 1] === 92) end--;
      while (/^\\ud[89ab]..$/i.test(text(end - 6, end))) end -= 6;
    }
    this.rest = all.slice(end);
    all = all.subarray(0, end);
    return this.x.feed(this.put(all), all.length, last ? 1 : 0) === 1;
  }

  facts() {
    const [values, numbers, rounded, rewritten, lost, halves] = new Uint32Array(this.memory.buffer, this.x.facts() >>> 0, 6);
    return { values, numbers, rounded, rewritten, lost, halves };
  }

  // Runs a filter on the document. `wrote` gets the bytes of the result, which are good only until it
  // returns, `says` everything else that jq says. `wants` is asked at every result: 0 ends it, 1
  // writes the result, 2 only counts it. Answers false when jq does not understand the filter.
  run(filter, how, { wrote, says, wants = () => 1 }) {
    Object.assign(this, { wrote, says, wants, last: '' });
    return this.x.run(this.put(encoder.encode(filter)), how) === 1;
  }
}

// What to say when jq came to a sudden end. It cannot be used any more then.
export function ending(error, last) {
  const text = `${last} ${error.message}`;
  if (/allocate memory/.test(text)) return 'jq has used all the memory it may have here';
  if (/call stack|out of bounds|recursion/i.test(text)) return 'This is nested too deeply for jq in a browser';
  return `jq stopped inside: ${last.trim() || error.message}`;
}
