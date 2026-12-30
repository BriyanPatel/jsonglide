// Edits, history, searching and arranging: random actions on the core against a simple model in JavaScript.
import { isDeepStrictEqual } from 'node:util';
import { expect, test } from '@playwright/test';
import { decode, dice, encode, maker, read, reference, spell, start, textOf, toValue } from './lib.js';

const put = (text, from, to, what) => { const b = encode(text); return decode(b.subarray(0, from)) + what + decode(b.subarray(to)); };
const show = (text) => (text.length > 300 ? text.slice(0, 300) + '…' : text);
// Where and how large every value is on the map, seen from the same spot.
const layout = (engine) => { engine.camera(9, 0, 0, 1, 0); return JSON.stringify([...Array.from({ length: engine.facts().values }, (_, i) => [engine.rect(i), engine.value(i)]), decode(engine.make(2, ''))]); };
// The bridge reads the clock itself, so a made-up clock takes its place while a test runs.
function withClock(run) {
  const real = performance.now;
  const clock = { now: 0 };
  performance.now = () => clock.now;
  try { return run(clock); } finally { performance.now = real; }
}

test('an edited map is the map a fresh read gives, and undo goes all the way back', async () => {
  const [one, two] = [await start(), await start()];
  for (const e of [one, two]) e.camera(8, 1);
  const chance = dice(5);
  const { roll, pick } = chance;
  const make = maker(chance);
  let edits = 0;
  for (let k = 0; k < 4000; k++) {
    const before = make.document();
    read(one, before);
    const n = one.facts().values;
    const i = roll(n), v = one.value(i);
    if (v.type >= 5) continue;
    const plain = pick([null, null, 'Ünï 🌊 "quoted" \\ back\nline\ttab\u0000', '', '12', 'x'.repeat(90)]);
    const raw = pick(['null', 'true', '-0.50e+3', '12345678901234567890123', '"a"', make.whole(make.word())]);
    const refused = plain === null ? one.edit(i, raw, false) : one.edit(i, plain, true);
    expect(refused).toBe('');
    edits++;
    const after = textOf(one);
    if (plain === null) expect(after).toBe(put(before, v.start, v.end, raw));
    else expect(JSON.parse(one.sourceText(v.start, one.value(i).end))).toBe(plain);
    read(two, after);
    if (layout(one) !== layout(two)) expect(JSON.parse(layout(one)), `value ${i} of ${show(before)} became ${show(after)}`).toEqual(JSON.parse(layout(two)));
    one.history(false);
    expect(textOf(one)).toBe(before);
    one.history(true);
    expect(textOf(one)).toBe(after);
  }
  expect(edits).toBeGreaterThan(1500);
});

for (const seed of [1, 2, 3]) {
  test(`random work with folds, search, typing, edits and undo, seed ${seed}`, async () => {
    const chance = dice(seed * 7919);
    const { roll, pick } = chance;
    const make = maker(chance);
    const engine = await start();
    let steps = 0;
    withClock((clock) => {
      for (let round = 0; round < 60; round++) {
        let text = make.document(), last = '';
        read(engine, text);
        const past = [text], ahead = [];
        const valid = (t) => { try { JSON.parse(t); return true; } catch { return false; } };
        const change = (next) => { if (next === text) return; past.push(next); ahead.length = 0; text = next; };
        for (let k = 0; k < 120; k++, steps++) {
          clock.now += pick([0, 5, 16, 200, 1500]);
          const n = engine.facts().values;
          const i = roll(Math.max(1, n));
          const what = roll(14);
          last = `round ${round}, step ${k}, action ${what}, value ${i}, on ${show(text)}`;
          try {
            if (what === 0) engine.fold(0, i);
            else if (what === 1) engine.fold(1, i);
            else if (what === 2) engine.fold(2, roll(4));
            else if (what === 3) engine.select(pick([i, -1, n + 5]), roll(3));
            else if (what === 4) for (let w = 0; w < 6; w++) engine.walk(roll(4));
            else if (what === 5) { engine.find(pick(['a', '漢', '"', '\\', '$', '\ud83c\udf0a', '1', 'null']), roll(3)); while (!engine.findOn(1 + roll(9))); engine.hit(roll(3)); }
            else if (what === 6) { engine.camera(pick([1, 2, 3, 4, 5, 9]), roll(400) - 200, roll(400) - 200, pick([0.01, 1, 3])); engine.camera(pick([6, 7])); }
            else if (what === 7) { const p = engine.probe(roll(800), roll(600), true); if (p.value >= 0) { engine.rect(p.value); engine.path(p.value); } }
            else if (what < 10) {
              // Typing within a second joins earlier typing, so time is moved on first.
              clock.now += 2000;
              const next = roll(3) ? make.document() : make.whole(make.harm(text));
              const same = next === text;
              engine.retype(next, clock.now);
              while (engine.readOn(1 + roll(300), clock.now) < 2);
              if (!same) change(next);
            } else if (what < 12) {
              const v = engine.value(i);
              if (!v || v.type >= 5 || !valid(text)) continue;
              const raw = pick(['null', '7', '"edited 🌊"', '1.0']);
              expect(engine.edit(i, raw, false)).toBe('');
              change(put(text, v.start, v.end, raw));
            } else {
              const again = roll(3) === 0;
              const how = engine.history(again);
              if (how === 2) while (engine.readOn(1 + roll(300), clock.now) < 2);
              if (again) { if (ahead.length) { text = ahead.pop(); past.push(text); } } else if (past.length > 1) { ahead.push(past.pop()); text = past.at(-1); }
            }
            for (let f = 0; f < roll(3); f++) engine.frame(clock.now += 16);
            engine.overview(200, 100);
          } catch (error) { throw new Error(`${last}: ${error.stack}`); }
          const facts = engine.facts();
          expect(textOf(engine) === text, `the text after ${last}\nis      ${show(textOf(engine))}\nmust be ${show(text)}`).toBe(true);
          expect(!facts.broken, last).toBe(valid(text) || text.startsWith('\ufeff'));
          if (!facts.broken && k % 10 === 0) expect(isDeepStrictEqual(toValue(engine, spell), reference(text.replace(/^\ufeff/, ''))), last).toBe(true);
        }
      }
    });
    test.info().annotations.push({ type: 'counted', description: `${steps} actions` });
  });
}

test('undo, typing and edits while a large text is still being read lose nothing', async () => {
  const engine = await start();
  const big = `[${'1, '.repeat(3000)}2]`;
  const small = big.replaceAll(' ', '');
  read(engine, big);
  engine.retype(small, 0);
  engine.readOn(100, 0);
  engine.history(false);
  while (engine.readOn(1e6, 0) < 2);
  expect(textOf(engine)).toBe(big);
  engine.history(true);
  while (engine.readOn(1e6, 0) < 2);
  expect(textOf(engine)).toBe(small);
  // Typing twice before the first text was read.
  engine.retype(big, 5000);
  engine.readOn(100, 0);
  engine.retype('[5]', 9000);
  while (engine.readOn(1e6, 0) < 2);
  for (const want of [big, small, big]) {
    engine.history(false);
    while (engine.readOn(1e6, 0) < 2);
    expect(textOf(engine)).toBe(want);
  }
  // An edit on the map while the text is read.
  engine.retype('[5, 6]', 20000);
  engine.readOn(1, 0);
  expect(engine.edit(1, '7', false)).toBe('');
  while (engine.readOn(1e6, 0) < 2);
  expect(textOf(engine)).toBe('[7, 6]');
});

test('while the text is broken, values still come from the version on the map', async () => {
  const engine = await start();
  read(engine, '{"a":12345,"b":[true,null]}');
  read(engine, 'oops {"a":12345,"b":[true,null]}', false);
  const v = engine.value(1);
  expect(engine.facts().broken).toBe(true);
  expect(engine.raw(1, 100)).toBe('12345');
  expect(engine.raw(2, 100)).toBe('[true,null]');
  expect(engine.raw(2, 5)).toBe('[true');
  expect(v.end - v.start).toBe(5);
});

test('a path typed by hand never stops the core', async () => {
  const engine = await start();
  read(engine, '{"a":[1,{"b c":2}],"é\\ud83c\\udf0a":3,"":4,"it\'s":5}');
  for (const [path, value] of [['$', 0], ['$.a', 1], ['$.a[1]["b c"]', 4], ["$['é🌊']", 5], ["$['\\u00e9\\ud83c\\udf0a']", 5], ["$['']", 6], ["$['it\\'s']", 7]]) expect(engine.resolve(path), path).toBe(value);
  const { roll, pick } = dice(9);
  const bits = ['$', '.', '[', ']', "'", '"', '\\', '\\u', '\\ud83c', '\\u!!!!', '\\ud83c\\u!!!!', '\\ud83c\\udf0a', '0', '1', '99999999999', '-1', 'a', 'b c', 'é', '🌊', '*', '..', '?', ' ', '\u0000'];
  for (let k = 0; k < 30000; k++) {
    const path = '$' + Array.from({ length: roll(8) }, () => pick(bits)).join('');
    let at;
    try { at = engine.resolve(path); } catch (error) { throw new Error(`${JSON.stringify(path)}: ${error.message}`); }
    expect(at >= -1 && at < 8).toBe(true);
  }
});

test('search finds what a plain search over the decoded data finds', async () => {
  const engine = await start();
  const chance = dice(31);
  const make = maker(chance);
  for (let k = 0; k < 400; k++) {
    read(engine, make.document());
    const needle = chance.pick(['a', 'z', '0', '漢', 'é', 'É', '"', '\\', ' ', '🌊', '1', 'null', 'e', '$', 'ß', '\n']);
    for (const scope of [0, 1, 2]) {
      const want = [];
      for (let i = 0; i < engine.facts().values; i++) {
        const v = engine.value(i);
        // Half a pair is shown and searched as the replacement character.
        const clean = (raw) => JSON.parse(raw).toWellFormed().toLowerCase();
        const key = v.keyEnd > v.keyStart ? clean(engine.sourceText(v.keyStart, v.keyEnd)) : null;
        const value = v.type === 4 ? clean(engine.sourceText(v.start, v.end)) : v.type < 5 ? engine.sourceText(v.start, v.end).toLowerCase() : null;
        const low = needle.toLowerCase();
        if ((scope !== 2 && key?.includes(low)) || (scope !== 1 && value?.includes(low))) want.push(i);
      }
      engine.find(needle, scope);
      while (!engine.findOn(1 + chance.roll(50)));
      expect(engine.facts().hits, `${JSON.stringify(needle)} in scope ${scope}`).toBe(want.length);
      engine.select(-1, 0);
      const got = [];
      for (let i = 0; i < want.length; i++) got.push(engine.hit(i ? 0 : 2));
      expect(got).toEqual(want);
      if (want.length) expect(engine.hit(0)).toBe(want[0]);
      if (want.length) expect(engine.hit(1)).toBe(want.at(-1));
    }
  }
});

test('a drawing is well formed whatever the text holds', async () => {
  const engine = await start();
  read(engine, '{"<a & \\"b\\">":"]]>\\uFFFE\\uFFFF\\u0000\\u0008\\u000b\\u001f\\u007f\\ud83d","x":["\uffff","\ufffe"]}');
  const svg = decode(engine.make(2, ''));
  // XML 1.0 allows only these characters.
  expect(svg).toMatch(/^[\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]*$/u);
});

test('the place of bytes that are not UTF-8 is their first byte', async () => {
  const engine = await start();
  for (const [bytes, column] of [[[0x5b, 0x22, 0x61, 0xff, 0x22, 0x5d], 4], [[0x5b, 0x22, 0x61, 0xe2, 0x82, 0x22, 0x5d], 4], [[0x5b, 0x22, 0xc3, 0xa9, 0x80, 0x22], 4], [[0x22, 0xf0, 0x9f, 0x8c], 2], [[0x22, 0xed, 0xa0, 0x80, 0x22], 2], [[0x22, 0xc0, 0x80, 0x22], 2], [[0x22, 0xc3, 0xa9, 0xc3, 0x22], 3]]) {
    const facts = read(engine, Uint8Array.from(bytes));
    expect([engine.fault(), facts.line, facts.column], bytes.map((b) => b.toString(16)).join(' ')).toEqual(['This byte is not valid UTF-8 text', 1, column]);
  }
});
