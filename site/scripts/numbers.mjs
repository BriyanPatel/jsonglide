// Checks src/numbers.json and the text of the page.
//   node scripts/numbers.mjs           recomputes what can be recomputed, finds numbers written by hand
//   node scripts/numbers.mjs --final   also fails while anything is still a draft
//   node scripts/numbers.mjs --write   stores the recomputed values

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLights } from '../src/sample.js';
import { assemble, partNames } from './page.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(site, 'src/numbers.json');
const data = JSON.parse(readFileSync(file, 'utf8'));
const all = { ...data.numbers, ...data.claims };
const wrong = [];

// ---- what can be worked out again

const text = makeLights();
const bytes = new TextEncoder().encode(text);
const wasm = readFileSync(join(site, '.generated/core.wasm'));
const { instance } = await WebAssembly.instantiate(wasm, {});
const x = instance.exports;
x.__wasm_call_ctors?.();
// The core's functions share a first name, which may change with the project's name.
const call = (tail) => x[Object.keys(x).find((k) => k.endsWith(tail))];
const core = call('_new')(), at = x.blood_alloc(bytes.length, 16) >>> 0, info = x.blood_alloc(256, 16) >>> 0;
new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes);
call('_read')(core, at, bytes.length, 1);
while (call('_read_on')(core, 3e6, 0) < 2);
call('_facts')(core, info, 32);
const facts = new Float64Array(x.memory.buffer, info, 8).slice();
const count = (n) => n.toLocaleString('en-GB');
const trip = (t) => JSON.stringify(JSON.parse(t));
const app = JSON.parse(readFileSync(join(site, '.generated/app.json'), 'utf8'));
const lines = JSON.parse(readFileSync(join(site, 'app-copy/lines.json'), 'utf8'));
const worked = {
  loc_blood: count(lines.blood), loc_js: count(lines.js), loc_page: count(lines.page),
  sample_lights: count(Object.values(JSON.parse(text).seas).reduce((n, sea) => n + sea.lights.length, 0)),
  sample_cards: count(facts[4]), sample_values: count(facts[3]), sample_size: `${(bytes.length / 1e6).toFixed(1)} MB`,
  app_size: app.bytes < 1e6 ? `${Math.round(app.bytes / 1000)} KB` : `${(app.bytes / 1e6).toFixed(1)} MB`,
  big_out: trip(all.big_in.value), zero_out: trip(all.zero_in.value), tiny_out: trip(all.tiny_in.value), esc_out: trip(all.esc_in.value),
};
for (const [key, value] of Object.entries(worked)) {
  if (process.argv.includes('--write')) { data.numbers[key].value = value; if (key.startsWith('loc_')) data.numbers[key].lines = lines[key.slice(4)]; }
  else if (all[key].value !== value) wrong.push(`${key} says ${all[key].value}, but it is ${value} now. Run: node scripts/numbers.mjs --write`);
}
if (trip('{"key": "a", "key": "b"}') !== '{"key":"b"}') wrong.push('The repeated key row in the table is not true');
// The buttons of the measurement name a round number that is not larger than what is really there, or by a hair.
for (const [key, volumes] of [['proof_s', 2], ['proof_m', 10], ['proof_l', 19]]) {
  const says = Number(all[key].value.replace(/,/g, '').replace(' million', 'e6').replace(/\s/g, '')), is = facts[4] * volumes;
  if (Math.abs(says / is - 1) > 0.03 || says > is * 1.001) wrong.push(`${key} says ${all[key].value}, but the file has about ${count(is)} cards`);
}
// The demo promises exactly one dark light.
if (text.split('"dark"').length !== 2) wrong.push('lights.json must hold the word "dark" exactly once');
if (process.argv.includes('--write')) writeFileSync(file, JSON.stringify(data, null, 2) + '\n');

// ---- every entry is complete, and every number on the page comes from here

for (const [key, item] of Object.entries(all)) {
  if (!item.source) wrong.push(`${key} has no source`);
  if (!['draft', 'final', 'checked', 'live'].includes(item.status)) wrong.push(`${key} has the unknown status "${item.status}"`);
}
const source = readFileSync(join(site, 'index.html'), 'utf8'), { html: page, wrong: missing } = assemble(source);
wrong.push(...missing);
const used = new Set([...page.matchAll(/\{\{(\w+)/g)].map((m) => m[1]));
for (const key of used) if (key !== 'policy' && !all[key]) wrong.push(`The page uses {{${key}}}, which is not in numbers.json`);
const fixed = ['UTF-16', 'UTF-8', 'WebGL 2', 'lights[214]'];
let seen = page.slice(page.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>|<pre data-from="sample">[\s\S]*?<\/pre>|<svg[\s\S]*?<\/svg>|<!--[\s\S]*?-->/g, ' ');
seen = [...seen.matchAll(/(?:aria-label|placeholder|alt|title)="([^"]*)"/g)].map((m) => m[1]).join(' ') + ' ' + seen.replace(/<[^>]*>/g, ' ');
seen = seen.replace(/\{\{[^}]*\}\}/g, ' ');
for (const t of fixed) seen = seen.replaceAll(t, ' ');
for (const m of seen.matchAll(/.{0,30}\d[\d.,]*.{0,30}/g)) if (!/^\s*100%\s*$/.test(m[0].trim())) wrong.push(`A number is written by hand in index.html, parts/ or features.json: "${m[0].trim()}"`);
for (const word of ['fastest', 'the first ', 'the best', 'best json', 'fast because of Blood', 'always 60', 'perfectly smooth']) if (seen.toLowerCase().includes(word.toLowerCase())) wrong.push(`The page says "${word.trim()}"`);

// The page names no other product, also not where only machines read it. The comparison is in docs/benchmarks.md.
const everywhere = page.replace(/\{\{(\w+)[^}]*\}\}/g, (_, k) => all[k]?.value ?? '');
if (/crack|competitor|popular tool/i.test(everywhere)) wrong.push('The page names or hints at another product');

// ---- drafts

const drafts = Object.entries(all).filter(([, i]) => i.status === 'draft').map(([k]) => k);
if (process.argv.includes('--final') && drafts.length) wrong.push(`Still a draft: ${drafts.join(', ')}`);

for (const w of wrong) console.error(`x ${w}`);
console.log(`${partNames(source).length} parts, ${Object.keys(all).length} entries, ${drafts.length} still draft, ${wrong.length} problem${wrong.length === 1 ? '' : 's'}`);
process.exit(wrong.length ? 1 : 0);
