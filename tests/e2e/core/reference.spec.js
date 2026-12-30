// The core against JSON.parse of V8 in Node: same verdict, same data, right place of the fault.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { expect, test } from '@playwright/test';
import { decode, dice, encode, firstImpossible, maker, read, reference, spell, start, textOf, toValue, toValueAt } from './lib.js';

const js = (text) => { try { return { value: JSON.parse(text) }; } catch (error) { return { error: error.message }; } };
const show = (text) => (text.length > 400 ? text.slice(0, 400) + '…' : text);

for (const seed of [101, 202, 303, 404]) {
  test(`6,000 generated documents, seed ${seed}`, async () => {
    const engine = await start();
    const chance = dice(seed);
    const make = maker(chance);
    const seen = { valid: 0, invalid: 0, sameSpot: 0, earlier: 0 };
    for (let k = 0; k < 6000; k++) {
      let text = make.document();
      if (chance.roll(2)) for (let i = 1 + chance.roll(2); i; i--) text = make.whole(make.harm(text));
      // A mark at the very start is accepted on purpose.
      if (text.startsWith('\ufeff')) text = ' ' + text;
      const want = js(text);
      const facts = read(engine, text);
      expect(!facts.broken, `verdict on ${show(text)}\ncore: ${engine.fault()}\nJSON.parse: ${want.error ?? 'fine'}`).toBe('value' in want);
      expect(textOf(engine) === text, 'the source stays as it was').toBe(true);
      if ('value' in want) {
        seen.valid++;
        const same = reference(text);
        if (!isDeepStrictEqual(toValue(engine, spell), same)) expect(toValue(engine, spell), show(text)).toEqual(same);
        continue;
      }
      seen.invalid++;
      const first = firstImpossible(text);
      const mine = decode(encode(text).subarray(0, facts.byte)).length;
      const lines = text.slice(0, mine).split(/\r\n|\n|\r/);
      expect([facts.line, facts.column], `place in ${show(text)}`).toEqual([lines.length, [...lines.at(-1)].length + 1]);
      if (mine === first) { seen.sameSpot++; continue; }
      // Some faults are shown at the start of the bad token, which reads better.
      seen.earlier++;
      const why = engine.fault();
      const bad = `core says "${why}" at ${mine}, the first impossible letter is at ${first}: ${show(text)}`;
      expect(mine < first, bad).toBe(true);
      expect(why, bad).toMatch(/closing quote|backslash|four hex digits|without quotes|not a valid JSON number|comments/);
    }
    test.info().annotations.push({ type: 'counted', description: JSON.stringify(seen) });
    expect(seen.valid).toBeGreaterThan(2500);
    expect(seen.invalid).toBeGreaterThan(1500);
  });
}

test('the 318 files of JSONTestSuite', async () => {
  const engine = await start();
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../fixtures/JSONTestSuite/test_parsing');
  const files = readdirSync(dir);
  expect(files.length).toBe(318);
  const wrong = [], free = [];
  for (const file of files) {
    const bytes = readFileSync(join(dir, file));
    const accepted = !read(engine, bytes).broken;
    let text = null;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { /* not UTF-8 */ }
    const parsed = text === null ? null : js(text);
    if (file[0] === 'y' && !accepted) wrong.push(`${file} was refused`);
    if (file[0] === 'n' && accepted) wrong.push(`${file} was accepted`);
    if (file[0] === 'i') free.push(`${file}: ${accepted ? 'accepted' : 'refused'}`);
    if (accepted !== !!(parsed && 'value' in parsed) && file !== 'i_structure_UTF-8_BOM_empty_object.json') wrong.push(`${file}: JSON.parse decides otherwise`);
    if (accepted && parsed && 'value' in parsed && !isDeepStrictEqual(toValue(engine, spell), reference(text))) wrong.push(`${file}: other data`);
  }
  test.info().annotations.push({ type: 'free to choose', description: free.join('; ') });
  expect(wrong).toEqual([]);
});

const nasty = {
  'big and small numbers': '[12345678901234567890,-9007199254740993,1e400,-1e400,1e-400,0.1000000000000000055511151231257827,-0,-0.0,1E+2,1.50]',
  'lone and paired surrogates': '["\\ud83d","\\ude00","\\ude00\\ud83d","\\ud83d\\ud83d\\ude00","\\uD83D\\u0041","\\ud83d\\\\u"]',
  'repeated keys': '{"a":1,"a":{"a":2},"\\u0061":3,"b":0,"a":null}',
  'keys of Object.prototype': '{"__proto__":{"x":1},"constructor":1,"toString":2,"hasOwnProperty":3}',
  'nothing inside': '[[],{},[[]],[{}],{"":{}},{"":[]}]',
  'white space of every kind': '\r\n\t [ \r 1 \n , \t 2 \r\n ] \t\r\n',
  'one value': ' "only" ',
  'zero bytes in text': '["\\u0000\\u0000"]',
  'raw line separators': '["\u2028\u2029\u0085\u00a0"]',
  'a long key': `{"${'k'.repeat(100000)}":1}`,
  'numbers with 100,000 digits': `[${'9'.repeat(100000)}]`,
};
for (const [name, text] of Object.entries(nasty)) {
  test(`nasty: ${name}`, async () => {
    const engine = await start();
    expect(read(engine, text).broken).toBe(false);
    expect(toValue(engine, spell)).toEqual(reference(text));
    expect(textOf(engine)).toBe(text);
    for (const [what, make] of [['indented', 0], ['minified', 1]]) {
      const again = decode(engine.make(make));
      const other = await start();
      read(other, again);
      const bits = (e) => Array.from({ length: e.facts().values }, (_, i) => { const v = e.value(i); return [e.sourceText(v.keyStart, v.keyEnd), v.type < 5 ? e.sourceText(v.start, v.end) : v.type]; });
      expect(bits(other), `${what} keeps every key and value letter for letter`).toEqual(bits(engine));
    }
    engine.frame(0);
    expect(engine.make(2, '')).not.toBeNull();
  });
}

test('empty input and input of white space say so', async () => {
  const engine = await start();
  for (const [text, line, column] of [['', 1, 1], ['   ', 1, 4], ['\n\n', 3, 1], ['\ufeff', 1, 1]]) {
    const facts = read(engine, text);
    expect([facts.broken, facts.ready, facts.line, facts.column, engine.fault()], JSON.stringify(text)).toEqual([true, false, line, column, 'There is nothing here to read']);
    engine.frame(0);
  }
});

test('10,000 levels, and 1,000,000 levels, closed and not closed', async () => {
  const engine = await start();
  for (const n of [10_000, 1_000_000]) {
    let facts = read(engine, '['.repeat(n) + ']'.repeat(n));
    expect([facts.broken, facts.levels, facts.values]).toEqual([false, n, n]);
    engine.frame(0);
    engine.select(n - 1, 2);
    engine.frame(16);
    expect(engine.path(n - 1)).toBe('$' + '[0]'.repeat(n - 1));
    facts = read(engine, '['.repeat(n));
    expect([facts.broken, facts.line, facts.column]).toEqual([true, 1, n + 1]);
  }
  const n = 10_000;
  const objects = '{"a":'.repeat(n) + '1' + '}'.repeat(n);
  read(engine, objects);
  let mine = toValue(engine), theirs = JSON.parse(objects), depth = 0;
  while (typeof mine === 'object') { expect(Object.keys(mine)).toEqual(['a']); mine = mine.a; theirs = theirs.a; depth++; }
  expect([mine, theirs, depth]).toEqual([1, 1, n]);
});

test('50 MB of mixed data gives the same values as JSON.parse', async () => {
  test.setTimeout(180_000);
  const make = maker(dice(77));
  const parts = [];
  for (let size = 0; size < 50e6;) { const part = make.whole(make.value(1)); parts.push(part); size += part.length + 1; }
  const text = `[${parts.join(',')}]`;
  const bytes = encode(text);
  expect(bytes.length).toBeGreaterThan(50e6);
  const engine = await start();
  const facts = read(engine, bytes);
  expect(facts.broken).toBe(false);
  const theirs = reference(text);
  let at = 1, part = 0;
  while (at < facts.values) {
    const [mine, next] = toValueAt(engine, at, spell);
    if (!isDeepStrictEqual(mine, theirs[part])) expect(mine, `part ${part}`).toEqual(theirs[part]);
    part++;
    at = next;
  }
  test.info().annotations.push({ type: 'counted', description: `${(bytes.length / 1e6).toFixed(1)} MB, all ${facts.values} values in ${part} parts compared` });
  expect(part).toBe(theirs.length);
  expect(Buffer.compare(engine.source(0, facts.bytes), bytes)).toBe(0);
});
