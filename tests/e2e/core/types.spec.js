// The types that are made from a document, without a page. What the texts look like is compared with
// the files in fixtures/types, which the real compilers have taken: see types-compilers.spec.js.
// TYPES_WRITE=1 writes these files anew. Run types-compilers.spec.js after that.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dice, maker, readString, root, spell } from './lib.js';
import { shapes, types } from './types.js';

const { K, N } = await import(join(root, 'web/tools/types/shapes.js'));
const { singular, words } = await import(join(root, 'web/tools/types/names.js'));
const folder = join(root, 'tests/e2e/fixtures/types');
const nasty = readFileSync(join(folder, 'nasty.json'), 'utf8');
const ts = async (json, options) => (await types(json, 'typescript', options)).text;

for (const [language, end] of [['typescript', 'ts'], ['go', 'go'], ['rust', 'rs'], ['kotlin', 'kt']]) test(`the nasty document in ${language}`, async () => {
  const { text } = await types(nasty, language, { file: 'nasty' });
  const file = join(folder, `nasty.${end}`);
  if (process.env.TYPES_WRITE) writeFileSync(file, text);
  expect(text).toBe(readFileSync(file, 'utf8'));
});

// A judge of its own: whether a value may stand where a type is.
function misfit(value, t, types, where) {
  if (t.k & K.any) return '';
  const no = (why) => `${where}: ${why}`;
  if (value === null) return t.k & K.null ? '' : no('null');
  if (typeof value === 'string') return t.k & K.text ? '' : no('text');
  if (typeof value === 'boolean') return t.k & K.bool ? '' : no('a yes or no');
  if (value.number) {
    if (!(t.k & K.number)) return no('a number');
    const whole = /^-?(?!0$)\d+$|^0$/.test(value.number);
    if (!whole) return t.n & N.broken ? (Number.isFinite(Number(value.number)) || t.n & N.far ? '' : no('too far')) : no(`${value.number} as a whole number`);
    const n = BigInt(value.number), small = n >= -(2n ** 63n) && n < 2n ** 63n, wide = n >= 0n && n < 2n ** 64n;
    if (!(t.n & N.broken) && !(t.n & N.huge) && !(t.n & N.wide ? wide : small)) return no(`${value.number} is too large`);
    return Number.isSafeInteger(Number(n)) || t.n & N.unsafe ? '' : no(`${value.number} without a word`);
  }
  if (Array.isArray(value)) {
    if (!(t.k & K.list)) return no('a list');
    for (const [i, v] of value.entries()) { const w = misfit(v, t.items, types, `${where}[${i}]`); if (w) return w; }
    return '';
  }
  if (!(t.k & K.object)) return no('an object');
  const keys = Object.keys(value);
  if (t.ref === undefined) { for (const k of keys) { const w = misfit(value[k], t.each, types, `${where}.${k}`); if (w) return w; } return ''; }
  const { fields } = types[t.ref], known = new Map(fields.map((f) => [spell(f.key), f]));
  for (const k of keys) { if (!known.has(k)) return no(`the key ${k}`); const w = misfit(value[k], known.get(k).type, types, `${where}.${k}`); if (w) return w; }
  const lost = fields.find((f) => !f.may && !Object.hasOwn(value, spell(f.key)));
  return lost ? no(`${lost.key} is missing`) : '';
}

test('every random document fits its own types', async () => {
  const { document } = maker(dice(4711)), end = Date.now() + 8000;
  let n = 0;
  for (; n < 4000 && Date.now() < end; n++) {
    const json = document();
    // Keys are spelled out for the reason that lib.js gives.
    const value = JSON.parse(json.replace(/("(?:[^"\\]|\\.)*")([ \n\r\t]*:)?/g, (all, key, colon) => (colon ? `"${spell(readString(key))}"${colon}` : all)), (_, v, { source }) => (typeof v === 'number' ? { number: source ?? String(v) } : v));
    for (const dictionaries of [true, false]) { const { model } = await shapes(json, { dictionaries }), wrong = misfit(value, model.root, model.types, '$'); expect(wrong && `${wrong}\n${json.slice(0, 1500)}`).toBe(''); }
  }
  expect(n).toBeGreaterThan(300);
});

test('dictionaries are told from objects', async () => {
  const kind = async (json, options) => (await ts(json, options)).match(/Root = (.*);/)?.[1] ?? 'object';
  const many = (n, key, value) => JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => [key(i), value(i)])));
  const word = (i) => 'abcdefghij'[Math.floor(i / 10) % 10] + 'klmnopqrst'[i % 10];
  expect(await kind('{"17":{"a":1},"23":{"a":2}}')).toBe('Record<string, RootItem>');
  expect(await kind('{"2024-01-01":1,"2024-01-02":null}')).toBe('Record<string, number | null>');
  expect(await kind(many(8, word, () => ({ a: 1, b: 2 })))).toBe('Record<string, RootItem>');
  expect(await kind(many(5, (i) => `/api/${word(i)}`, () => 'x'))).toBe('Record<string, string>');
  // Alike, but few, or simple, or not of one kind.
  expect(await kind(many(7, word, () => ({ a: 1 })))).toBe('object');
  expect(await kind(many(30, word, () => true))).toBe('object');
  expect(await kind('{"1":"a","2":{"b":1}}')).toBe('object');
  expect(await kind(many(40, word, (i) => (i % 2 ? 'x' : [1])))).toBe('object');
  // Rows of a table have their columns every time, however these are called.
  expect(await kind(JSON.stringify(Array.from({ length: 5 }, () => ({ 'a/b': 1, 'a/c': 2, 'a/d': 3, 'a/e': 4, 'a/f': 5 }))))).toBe('RootItem[]');
  expect(await kind(many(8, word, () => ({ a: 1, b: 2 })), { dictionaries: false })).toBe('object');
  // Above a thousand keys it is one in any case, and that is said.
  const more = await types(many(1500, (i) => `k${i}`, (i) => (i % 2 ? i : 'x')), 'typescript', { dictionaries: false });
  expect([more.text, more.notes]).toEqual(['export type Root = Record<string, string | number>;\n', ['An object with more than 1,000 different keys is a dictionary here.']]);
});

test('what is the same is there once, and what is not stays apart', async () => {
  // A tree that is known only from its depth, a place that two objects share, and one name for two shapes.
  expect(await ts('{"files":{"name":"a","sub":[{"name":"b","sub":[{"name":"c","size":1}]}]},"from":{"x":1,"y":2},"to":{"y":3,"x":4,"z":5}}')).toBe(`export interface Root {
  files: Files;
  from: From;
  to: To;
}

export interface Files {
  name: string;
  sub?: Files[];
  size?: number;
}

export interface From {
  x: number;
  y: number;
}

export interface To {
  y: number;
  x: number;
  z: number;
}
`);
  const twice = await ts('{"a":{"box":{"w":1}},"b":{"box":{"w":"wide"}},"home_address":{"zip":"1"},"work_address":{"zip":"2"}}');
  expect(twice).toContain('home_address: Address;\n  work_address: Address;');
  expect(twice).toMatch(/interface Box \{\n {2}w: number;[^]*interface BBox \{\n {2}w: string;/);
  // Equal but for the order in which the objects inside them stand.
  const order = await ts('{"p":{"a":{"x":1},"b":{"y":"1"}},"q":{"b":{"x":1},"a":{"y":"1"}}}');
  expect(order.match(/interface/g).length).toBe(5);
  // An id next to an object with an id is no tree.
  expect(await ts('{"id":1,"owner":{"id":2}}')).toContain('owner: Owner;');
});

test('numbers at the edges, and the names of things', async () => {
  const rust = async (list) => (await types(`[${list}]`, 'rust')).text.match(/Root = Vec<(.*)>/)[1];
  expect(await rust('9223372036854775807, -9223372036854775808')).toBe('i64');
  expect(await rust('9223372036854775808, 0')).toBe('u64');
  expect(await rust('18446744073709551616')).toBe('serde_json::Number');
  expect(await rust('18446744073709551615, -1')).toBe('serde_json::Number');
  expect(await rust('1, 2.0')).toBe('f64');
  expect(await rust('-0')).toBe('f64');
  expect(await rust('1e400')).toBe('serde_json::Number');
  // Only what a double really changes is marked.
  const told = async (n) => (await ts(`{"n":${n}}`)).includes('JavaScript');
  for (const n of ['9007199254740991', '0.12345678901234568', '1.10000000000000000', '1.7976931348623157e308']) expect(await told(n), n).toBe(false);
  for (const n of ['9007199254740993', '0.12345678901234567890123', '1e309']) expect(await told(n), n).toBe(true);
  const one = (w) => singular(words(w)).join(' ');
  expect(['orderItems', 'categories', 'addresses', 'boxes', 'houses', 'status', 'statuses', 'movies', 'people', 'analysis', 'news', 'IDs', 'HTTPServers'].map(one)).toEqual(['order item', 'category', 'address', 'box', 'house', 'status', 'status', 'movie', 'person', 'analysis', 'news', 'id', 'HTTP server']);
});

test('a value, lines, and documents that are too much', async () => {
  const json = '{"shops":[{"rooms":[{"m":1},{"m":null}]}]}';
  expect(await ts(json, { value: 4 })).toBe('export interface Room {\n  m: number;\n}\n');
  expect(await ts(json, { value: 3 })).toContain('export type Rooms = Room[];');
  const lines = await types('{"id":1}\nbroken\n{"id":2,"x":"y"}\n', 'go', { fresh: 4, file: 'events' });
  expect(lines.text).toContain('type Event struct {\n\tID int64   `json:"id"`\n\tX  *string `json:"x,omitempty"`\n}');
  expect(lines.notes).toContain('Each line of the file is one value of the first type.');
  // Half of a character: a key that only some languages can name.
  const half = '{"\\ud800":1,"ok":"\\udc00"}';
  expect((await types(half, 'rust')).notes.join()).toContain('serde_json refuses them. 1 key is left out');
  expect(await ts(half)).toContain('"\\ud800": number;');
  // Deep, without a stack that ends, and stopped half way.
  const deep = 20_000;
  expect(await ts(`${'['.repeat(deep)}${']'.repeat(deep)}`)).toContain('unknown');
  expect(await ts(`${'{"a":{"b":'.repeat(deep)}1${'}}'.repeat(deep)}`)).toBe('export interface Root {\n  a: A;\n}\n\nexport interface A {\n  b: number | Root;\n}\n');
  // More different places than it keeps apart: those that came last are open, and that is said.
  const wide = await types(JSON.stringify(Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`a${i}b`, Object.fromEntries(Array.from({ length: 400 }, (_, k) => [`c${k}d${i}`, k % 2 ? 1 : 'x']))]))), 'typescript', { dictionaries: false });
  expect([wide.text.includes('a0b: A0b;'), wide.text.includes('a899b: unknown;'), wide.notes.length]).toEqual([true, true, 1]);
  let turns = 0;
  await expect(shapes(JSON.stringify(Array.from({ length: 1000 }, (_, i) => ({ i }))), { turn: async () => { if (++turns > 500) throw new Error('hand'); } })).rejects.toThrow('hand');
});
