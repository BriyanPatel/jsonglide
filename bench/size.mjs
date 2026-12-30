// What a new visitor downloads until the first file of their own is on screen: every file the page
// and its workers ask for, compressed here in the same way for both. No server compresses anything
// during the test, so this does not depend on a hosting company.
// Usage: node bench/size.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { files, results } from './lib/places.mjs';
import { start, wait } from './lib/stage.mjs';

const out = {};
for (const which of ['atlas', 'crack']) {
  const asked = new Map();
  const s = await start(which, { headless: true, record: (path, file) => asked.set(path, file) });
  let open;
  try {
    await wait(2000);
    open = await s.open(join(files, 'shop-100.json'), 100);
    if (!open.full) throw new Error(`${which} did not open the file`);
  } finally { await s.close(); }
  const list = [...asked].map(([path, file]) => {
    const data = readFileSync(file);
    // Fonts in woff2 are compressed already; servers send them as they are.
    const packed = file.endsWith('.woff2');
    return { path, plain: data.length, gzip: packed ? data.length : gzipSync(data, { level: 9 }).length, brotli: packed ? data.length : brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length };
  }).sort((a, b) => b.brotli - a.brotli);
  const sum = (part, of = list) => of.reduce((n, f) => n + f[part], 0);
  const editor = list.filter((f) => f.path.includes('monaco-editor'));
  out[which] = { files: list.length, plain: sum('plain'), gzip: sum('gzip'), brotli: sum('brotli'), editor: { files: editor.length, plain: sum('plain', editor), gzip: sum('gzip', editor), brotli: sum('brotli', editor) }, outside: [...new Set(s.outside)], list };
  console.log(which, { ...out[which], list: undefined });
}
writeFileSync(join(results, 'size.json'), JSON.stringify(out, null, 1));
