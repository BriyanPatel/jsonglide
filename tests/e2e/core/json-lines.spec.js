// JSON Lines in the core, against a plain reading of each line by itself.
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { expect, test } from '@playwright/test';
import { decode, dice, encode, firstImpossible, maker, read, reference, root, spell, start, textOf, toValueAt } from './lib.js';

const { Doc } = await import(join(root, 'web/doc.js'));
const LINES = 4, AUTO = 2;
const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const join_bytes = (list) => Buffer.concat(list.map((x) => (typeof x === 'string' ? encode(x) : x)));

// What is on each line: { line, from, to, value } or { line, from, to, at } for one that cannot be read.
function plainly(bytes) {
  const out = [];
  let from = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  for (let line = 1; from < bytes.length; line++) {
    let to = bytes.indexOf(10, from);
    if (to < 0) to = bytes.length;
    const raw = bytes.subarray(from, to);
    let text = null;
    try { text = strict.decode(raw); } catch { /* not UTF-8 */ }
    if (text === null) out.push({ line, from, to, at: null });
    else if (/[^ \t\r]/.test(text)) {
      try { JSON.parse(text); out.push({ line, from, to, value: reference(text) }); } catch { out.push({ line, from, to, at: from + encode(text.slice(0, firstImpossible(text))).length }); }
    }
    from = to + 1;
  }
  return out;
}

// Much faster than `toEqual`, which only has to tell the difference.
const same = (got, want, told) => { if (!isDeepStrictEqual(got, want)) expect(got, told).toEqual(want); };

const wrongOf = (engine) => {
  const n = engine.facts().wrong, at = engine.lend(Math.max(n, 1) * 20);
  engine.x.atlas_lines_wrong(engine.h, 0, at, n * 5);
  const all = new Uint32Array(engine.x.memory.buffer, at, n * 5).slice();
  return Array.from({ length: n }, (_, i) => [...all.subarray(i * 5, i * 5 + 4)]);
};
const written = (engine, what) => { const out = []; for (let from = 0; from < engine.facts().values;) { const part = engine.items(what, from, 50); out.push(part.bytes); from = part.next; } return decode(join_bytes(out)); };

test('random files give the items and the wrong lines that each line gives by itself', async () => {
  const engine = await start(), twin = await start(), chance = dice(11), { roll, pick } = chance, make = maker(chance);
  const flat = (text) => text.replace(/[\n\r]/g, ' ');
  let good = 0, bad = 0, edits = 0;
  for (let k = 0; k < 700; k++) {
    const line = () => { let t; do t = flat(make.document()); while (t.length > 3000); return roll(5) ? t : flat(make.harm(t)).replace(/[\ud800-\udfff]/gu, '\ufffd'); };
    const pieces = [pick(['', '', '\ufeff'])];
    for (let n = roll(7); n >= 0; n--) pieces.push(pick([line, line, line, line, () => pick(['', '  ', '\t']), () => Uint8Array.of(34, 0xff, 34), () => Uint8Array.of(0xe2, 0x82)])(), n ? pick(['\n', '\n', '\r\n', '\n\n']) : pick(['', '\n', '\r\n']));
    const bytes = join_bytes(pieces), all = plainly(bytes), items = all.filter((l) => 'value' in l), wrong = all.filter((l) => !('value' in l));
    const told = JSON.stringify(decode(bytes));
    engine.read(bytes, LINES);
    while (engine.readOn(pick([0, 1, 9, 1e6]), 0) < 2);
    const facts = engine.facts();
    expect([facts.ready, facts.wrong], told).toEqual([items.length > 0, wrong.length]);
    wrongOf(engine).forEach(([l, from, to, at], i) => {
      const w = wrong[i];
      expect([l, from, to], told).toEqual([w.line, w.from, w.to]);
      // The core points at the whole word, string or escape. The reference points into it.
      if (w.at !== null) expect(at <= w.at && at >= w.from, `${told}: ${at}, not ${w.at}`).toBe(true);
    });
    bad += wrong.length;
    if (!items.length) continue;
    good += items.length;
    let value = 1;
    for (const item of items) {
      expect(engine.line(item.line), told).toEqual({ value, wrong: -1 });
      const [got, next] = toValueAt(engine, value, spell);
      same(got, item.value, told);
      value = next;
    }
    expect(value).toBe(facts.values);
    // Written anew, both ways, nothing of the values changes.
    const list = `[\n${written(engine, 1)}\n]\n`;
    const values = items.map((i) => i.value);
    same(reference(list), values, told);
    same(reference(engine.raw(0)), values, told);
    read(twin, list);
    same(written(twin, 0).split('\n').slice(0, -1).map(reference), values, told);
    // One value changed: every other byte stays, and all places are those of a fresh read.
    let at = 1 + roll(facts.values - 1);
    while (at > 1 && engine.value(at).type >= 5) at--;
    const v = engine.value(at);
    if (v.type >= 5) continue;
    const put = pick(['null', '-0.50e+3', '"longer text"']);
    expect(engine.edit(at, put, false)).toBe('');
    const after = join_bytes([bytes.subarray(0, v.start), put, bytes.subarray(v.end)]);
    expect(Buffer.from(engine.source(0, engine.facts().bytes)).equals(after), told).toBe(true);
    read(twin, after, LINES);
    const places = (e) => [wrongOf(e), ...[0, 1, 2, 3, 4, 5, 6].map((what) => e.docColumn(what, 0, e.facts().values))];
    same(places(engine), places(twin), told);
    engine.history(false);
    expect(Buffer.from(engine.source(0, engine.facts().bytes)).equals(bytes)).toBe(true);
    edits++;
  }
  expect([good > 1000, bad > 500, edits > 300], `${good} ${bad} ${edits}`).toEqual([true, true, true]);
});

test('tools read the list of a JSON Lines file like any other', async () => {
  const engine = await start();
  read(engine, '{"a":1.500}\nno\n\n[2, 3]\n', AUTO);
  expect(engine.facts()).toMatchObject({ lines: true, wrong: 1, ready: true, values: 6 });
  const doc = new Doc(engine);
  expect([...doc.members(0)].map((i) => [doc.raw(i), doc.path(i)])).toEqual([['{"a":1.500}', '$[0]'], ['[2, 3]', '$[1]']]);
  expect(JSON.parse(doc.raw(0))).toEqual([{ a: 1.5 }, [2, 3]]);
  expect(engine.resolve('$[1][0]')).toBe(4);
  // Without white space between the parts, and with the line that cannot be read.
  expect(decode(engine.make(1))).toBe('{"a":1.500}\nno\n\n[2,3]\n');
  expect(textOf(engine)).toContain('[2, 3]');
});
