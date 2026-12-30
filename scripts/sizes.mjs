// Prints what each part of the built page weighs, in bytes as they are in the file.
//   node scripts/sizes.mjs [build/sizes.json] [KB]     fails when the page is larger than KB

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const most = Number(args.find((a) => /^\d+$/.test(a)) ?? Infinity);
const { total, start, parts } = JSON.parse(readFileSync(args.find((a) => a.endsWith('.json')) ?? join(import.meta.dirname, '../build/sizes.json'), 'utf8'));
const kb = (n) => (n / 1000).toFixed(1).padStart(8);
const known = [...start, ...parts].reduce((a, [, n]) => a + n, 0);
console.log('      KB  in the page from the start');
for (const [name, n] of start) console.log(`${kb(n)}  ${name}`);
if (parts.length) console.log('      KB  packed, unpacked on first use');
for (const [name, n, from] of parts) console.log(`${kb(n)}  ${name}, ${(from / 1000).toFixed(1)} KB unpacked`);
console.log(`${kb(total - known)}  the rest\n${kb(total)}  together`);
if (total > most * 1000) { console.error(`The page is larger than ${most} KB.`); process.exit(1); }
