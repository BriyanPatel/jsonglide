// Checks that the JavaScript port in lib/js-core.mjs gives the same map as the Blood core, value by
// value and card by card. Without this the speed comparison would mean nothing.
// Usage: node bench/check-js-core.mjs file.json ...

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { Engine } from '../web/engine.js';
import { portOf, simple } from './lib/js-core.mjs';
import { root } from './lib/places.mjs';

const wasm = readFileSync(`${root}/build/atlas.wasm`);
let bad = 0;
for (const path of process.argv.slice(2)) {
  const bytes = new Uint8Array(readFileSync(path));
  const engine = await Engine.start(wasm);
  engine.camera(0, 2000, 2000, 1);
  engine.read(bytes, true);
  while (engine.readOn(1 << 28, 0) < 2);
  const facts = engine.facts();
  const js = portOf(bytes);
  const all = engine.frame(0);
  engine.camera(9, 0, 0, 1);
  const wrong = [];
  const same = (what, a, b) => { if (a !== b && wrong.length < 5) wrong.push(`${what}: core ${a}, JavaScript ${b}`); };
  same('values', facts.values, js.count);
  same('cards', facts.cards, js.cards);
  same('repeated keys', facts.repeats, js.dups);
  same('width', all.w, js.sw[0]);
  same('height', all.h, js.sh[0]);
  const none = (n) => (n === 0xffffffff ? -1 : n);
  let compared = 0;
  // Asking the core for the place of a late item of a very long list is slow, so of large files a share is compared.
  const step = Math.max(1, Math.floor(js.count / 40000));
  for (let v = 0; v < js.count; v += step) {
    const c = engine.value(v);
    same(`type of ${v}`, c.type, js.kind[v] & 15);
    same(`key of ${v}`, `${c.keyStart}-${c.keyEnd}`, `${js.keyA[v]}-${js.keyB[v]}`);
    same(`place of ${v}`, `${c.start}-${c.end}`, `${js.valA[v]}-${js.valB[v]}`);
    same(`parent of ${v}`, c.parent, none(js.up[v]));
    same(`card of ${v}`, c.card, none(js.of[v]));
    same(`repeat of ${v}`, c.repeated, (js.kind[v] & 64) !== 0);
    if (c.card >= 0) {
      const r = engine.rect(v);
      same(`x of card ${c.card}`, r.x - 1000, js.x[c.card] - 0);
      same(`y of card ${c.card}`, r.y - 1000, js.y[c.card] - 0);
      same(`width of card ${c.card}`, r.w, js.w[c.card]);
    }
    compared++;
  }
  console.log(`${wrong.length ? 'DIFFERENT' : 'same'}  ${basename(path)}  ${facts.values} values, ${facts.cards} cards, ${compared} compared; the short way finds ${simple(bytes).cards} cards`);
  for (const w of wrong) console.log(`   ${w}`);
  bad += wrong.length;
}
process.exit(bad ? 1 : 0);
