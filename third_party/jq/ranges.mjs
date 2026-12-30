// The tables of Unicode in jq are long lists of rising numbers, which pack badly. This writes each as
// its distance to the one before, and all first bytes together, then all second ones, and so on. The
// place of the tables is told in a section of its own, and web/tools/jq/jq.js undoes it at the start.
//   node ranges.mjs MAP FILE
import { readFileSync, writeFileSync } from 'node:fs';

const [, , map, file] = process.argv, data = readFileSync(file);
const lines = [...readFileSync(map, 'utf8').matchAll(/^ *([0-9a-f]+) +[0-9a-f]+ +([0-9a-f]+) .*:\(\.rodata\.(\w+)\)$/gm)].map(([, at, size, name]) => ({ from: parseInt(at, 16), to: parseInt(at, 16) + parseInt(size, 16), name })).sort((a, b) => a.from - b.from);
const first = lines.findIndex((l) => l.name.startsWith('CR_')), last = lines.findLastIndex((l) => l.name.startsWith('CR_'));
if (first < 0 || lines.slice(first, last).some((l) => !l.name.startsWith('CR_'))) throw new Error('The tables do not lie together');
const from = lines[first].from, to = lines[last].to, n = (to - from) / 4;

let at = 8;
const number = () => { let v = 0, by = 0, c; do { c = data[at++]; v += (c & 127) * 2 ** by; by += 7; } while (c > 127); return v; };
while (at < data.length) {
  const kind = data[at++], end = number() + at;
  if (kind === 11) {
    for (let k = number(); k > 0; k--) {
      const flags = number();
      if (flags || data[at++] !== 0x41) throw new Error('A segment this does not know');
      const place = number();      // the addresses are small enough to have no sign
      at++;
      const size = number();
      if (from >= place && to <= place + size) {
        const part = data.subarray(at + from - place, at + to - place), was = Buffer.from(part);
        for (let i = 0, before = 0; i < n; i++) {
          const v = was.readUInt32LE(i * 4), d = (v - before) >>> 0;
          before = v;
          for (let b = 0; b < 4; b++) part[b * n + i] = d >>> (8 * b);
        }
        const about = Buffer.alloc(16);
        about.writeUInt8(0, 0); about.writeUInt8(14, 1); about.writeUInt8(5, 2); about.write('table', 3); about.writeUInt32LE(from, 8); about.writeUInt32LE(to, 12);
        writeFileSync(file, Buffer.concat([data, about]));
        process.exit();
      }
      at += size;
    }
  }
  at = end;
}
throw new Error('The tables were not found');
