// Writes the generated test files: orders of a shop, with nested objects, lists of objects and short
// lists of text. The size is given in nodes as JSON Crack counts them, and hit exactly.
// Usage: node bench/make-files.mjs 100 1000 ...     The same size always gives the same bytes.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { files } from './lib/places.mjs';

const first = ['Ada', 'Bram', 'Chidi', 'Dagný', 'Elif', 'Farid', 'Greta', 'Hana', 'Iñigo', 'Jun', 'Kateřina', 'Luca'];
const last = ['Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Novák', 'Haddad', 'Silva', 'Byrne', 'Kowalski', 'Demir'];
const towns = ['Porto', 'Gdańsk', 'Kyoto', 'Lagos', 'Tromsø', 'Cork', 'Izmir', 'Graz'];
const things = ['kettle', 'lamp', 'notebook', 'rug', 'chair', 'teapot', 'blanket', 'clock', 'vase', 'stool'];
const colours = ['sand', 'ink', 'moss', 'rust', 'cloud', 'plum'];
const words = ['gift', 'repeat', 'express', 'fragile', 'pickup', 'eco'];

export function shop(target) {
  let seed = 20261229;
  const roll = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  const pick = (list) => list[roll(list.length)];
  // In JSON Crack every object, and every item of a list of simple values, is one node.
  let nodes = 2;
  const all = { shop: 'Harbour Goods', exported: '2026-12-29T08:00:00Z', totals: { currency: 'EUR', open: roll(900), closed: roll(90000) }, orders: [] };
  const item = () => { nodes += 2; return { sku: `HG-${100000 + roll(900000)}`, name: `${pick(colours)} ${pick(things)}`, quantity: 1 + roll(6), price: (500 + roll(90000)) / 100, size: { width: 5 + roll(90), height: 5 + roll(90), unit: 'cm' } }; };
  while (nodes + 7 <= target) {
    nodes += 5;
    const order = {
      id: 7000000 + all.orders.length, placed: `2026-${String(1 + roll(12)).padStart(2, '0')}-${String(1 + roll(28)).padStart(2, '0')}`, paid: roll(5) > 0, note: roll(4) ? null : 'leave with the neighbour',
      customer: { name: `${pick(first)} ${pick(last)}`, email: `customer${roll(100000)}@example.com`, address: { street: `${1 + roll(240)} Quay Road`, town: pick(towns), postcode: String(10000 + roll(89999)) } },
      tags: [pick(words), pick(words)],
      items: [item()],
    };
    for (let more = roll(4); more > 0 && nodes + 2 <= target; more--) order.items.push(item());
    all.orders.push(order);
  }
  // The last few nodes, one each.
  if (nodes < target) all.markers = Array.from({ length: target - nodes }, (_, i) => ({ marker: i + 1 }));
  return JSON.stringify(all, null, 2);
}

if (import.meta.main) {
  mkdirSync(files, { recursive: true });
  for (const n of process.argv.slice(2).map(Number)) {
    const text = shop(n);
    writeFileSync(join(files, `shop-${n}.json`), text);
    console.log(`shop-${n}.json  ${(Buffer.byteLength(text) / 1e6).toFixed(2)} MB`);
  }
}
