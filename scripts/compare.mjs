// Checks the built core against the browser's own JSON.parse on many random documents, good and
// damaged: same verdict, same values, paths that lead back, rewrites and edits that change nothing else.
// Usage: node scripts/compare.mjs [rounds] [seed]

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Engine } from '../web/engine.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rounds = Number(process.argv[2] ?? 20000);
let seed = Number(process.argv[3] ?? 1);
const roll = (n) => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); };
const pick = (list) => list[roll(list.length)];

const numbers = ['0', '-0', '1', '-17', '3.25', '1e5', '1E-7', '2.50e+3', '12345678901234567890', '-0.0', '1e400', '1e-400', '0.1000000000000000055'];
const strings = ['""', '"a"', '"name"', '"é"', '"\\u00e9"', '"\\ud83c\\udf0a"', '"🌊"', '"\\ud83d"', '"\\udf0a x"', '"a\\\\\\"b\\/\\b\\f\\n\\r\\t"', '"__proto__"', '"日本"', '"a.b"', '"it\'s"', '"[0]"', '"\u2028"', '"\\u0000"', '"$"'];
const space = () => pick(['', '', '', ' ', '\n', '\r\n', '\t ', '  ']);
function text(depth) {
  const what = roll(depth > 5 ? 4 : 8);
  if (what === 0) return pick(['true', 'false', 'null']);
  if (what === 1) return pick(numbers);
  if (what < 4) return pick(strings);
  const n = roll(5);
  const items = Array.from({ length: n }, () => space() + (what % 2 ? '' : `${pick(strings)}${space()}:${space()}`) + text(depth + 1) + space());
  return what % 2 ? `[${items.join(',') || space()}]` : `{${items.join(',') || space()}}`;
}
function damage(t) {
  const at = roll(t.length + 1);
  const bit = pick(['', ',', '"', '\\', '{', '}', '[', ']', ':', '0', '-', '.', 'e', 't', ' ', '\n', '\u0001', '\ufeff', 'null', '//']);
  return t.slice(0, at) + bit + t.slice(at + roll(3));
}

const engine = await Engine.start(readFileSync(join(root, 'build/atlas.wasm')));
const encoder = new TextEncoder();
const read = (t) => { engine.read(encoder.encode(t), true); while (engine.readOn(1 + roll(40), 0) < 2); return engine.facts(); };

// The value tree as the core sees it, turned into what JSON.parse would give.
function build(at, next) {
  const v = engine.value(at);
  if (v.type === 0) return null;
  if (v.type < 3) return v.type === 2;
  if (v.type === 3) return Number(engine.sourceText(v.start, v.end));
  if (v.type === 4) return JSON.parse(engine.sourceText(v.start, v.end));
  const out = v.type === 5 ? [] : {};
  for (let i = 0; i < v.members; i++) {
    const at = next.i++;
    const kid = engine.value(at);
    const value = build(at, next);
    if (v.type === 5) out.push(value);
    else Object.defineProperty(out, JSON.parse(engine.sourceText(kid.keyStart, kid.keyEnd)), { value, enumerable: true, configurable: true, writable: true });
  }
  return out;
}

const parse = (t) => { try { return { value: JSON.parse(t) }; } catch { return null; } };
const plainText = (t) => t.replace(/[\ud800-\udfff]/gu, '\ufffd');
let good = 0, bad = 0, paths = 0, edits = 0;
const stop = (why, t) => { console.error(`DIFFERENT: ${why}\n${JSON.stringify(t)}`); process.exit(1); };

for (let r = 0; r < rounds; r++) {
  let t = space() + text(0) + space();
  if (roll(2)) for (let k = 1 + roll(2); k > 0; k--) t = damage(t);
  t = plainText(t);
  // One wanted difference: a byte order mark at the very start is allowed, as RFC 8259 permits.
  const want = parse(t.replace(/^\ufeff/, ''));
  const f = read(t);
  if (!!want === f.broken) stop(want ? `refused valid text: ${engine.fault()}` : 'accepted invalid text', t);
  if (engine.sourceText(0, f.bytes) !== t) stop('the source changed', t);
  if (!want) {
    bad++;
    if (!engine.fault() || f.line < 1 || f.column < 1) stop('no message or place', t);
    continue;
  }
  good++;
  const got = build(0, { i: 1 });
  if (!isDeepStrictEqual(got, want.value)) stop('another value', t);
  for (const what of [0, 1]) {
    const again = new TextDecoder('utf-8', { ignoreBOM: true }).decode(engine.make(what));
    if (!isDeepStrictEqual(JSON.parse(again.replace(/^\ufeff/, '')), want.value)) stop('a rewrite changed the data', t);
  }
  const at = roll(f.values);
  const v = engine.value(at);
  // A repeated key has a path too, but it leads to one of the copies.
  let single = true;
  for (let k = at; k >= 0; k = engine.value(k).parent) if (engine.value(k).repeated) single = false;
  if (single && !/\\ud83d"|\\udf0a x/.test(t)) {
    paths++;
    const back = engine.resolve(engine.path(at));
    if (back !== at) stop(`${engine.path(at)} leads to ${back}, not ${at}`, t);
  }
  if (v.type < 5) {
    edits++;
    const put = pick([['a "new"\n\u0007 value é🌊', true], ['-12.5e3', false], ['null', false], ['', true]]);
    const json = put[1] ? null : put[0];
    const wrong = engine.edit(at, put[0], put[1]);
    if (wrong) stop(`an edit was refused: ${wrong}`, t);
    const now = engine.sourceText(0, engine.facts().bytes);
    const bytes = encoder.encode(t);
    const head = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(0, v.start)), tail = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(v.end));
    if (!now.startsWith(head) || !now.endsWith(tail)) stop('an edit changed other text', t);
    const mid = now.slice(head.length, now.length - tail.length);
    if (json !== null ? mid !== json : JSON.parse(mid) !== put[0]) stop(`an edit wrote ${mid}`, t);
    JSON.parse(now.replace(/^\ufeff/, ''));
    engine.history(false);
    if (engine.sourceText(0, engine.facts().bytes) !== t) stop('undo did not bring the text back', t);
  }
}
console.log(`${rounds} documents agree with JSON.parse: ${good} valid, ${bad} invalid, ${paths} paths followed back, ${edits} edits made and undone`);
