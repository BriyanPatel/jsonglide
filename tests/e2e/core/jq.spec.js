// jq without a page: it must say exactly what jq 1.8.2 on a computer says, keep digits, count what
// it changes, and survive what ends it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { decode, dice, encode, maker, read, root, start } from './lib.js';

const { COMPACT, Jq, LIST, NONE, RAW, SLURP, ending } = await import(join(root, 'web/tools/jq/jq.js'));
const { examples, piece, way } = await import(join(root, 'web/tools/jq/work.js'));
const { hint } = await import(join(root, 'web/tools/jq/hints.js'));
const { Doc } = await import(join(root, 'web/doc.js'));
const wasm = readFileSync(join(root, 'third_party/jq/page/jq.wasm'));
const flags = { '': 0, '-c': COMPACT, '-r': RAW, '-cr': COMPACT | RAW, '-s': SLURP, '-n': NONE };

function feed(text, size = Infinity) {
  const jq = new Jq(wasm), data = typeof text === 'string' ? encode(text) : text;
  let why = '';
  jq.says = (_, __, t) => { why = t; };
  for (let at = 0, good = true; good && (at < data.length || at === 0); at += size) good = jq.feed(data.subarray(at, at + size), at + size >= data.length);
  jq.why = why;
  return jq;
}
function ask(jq, filter, how = 0) {
  const parts = [], said = [];
  const good = jq.run(filter, how, { wrote: (b) => parts.push(b.slice()), says: (kind, input, text) => said.push({ kind, input, text }) });
  return { good, text: decode(Buffer.concat(parts)), said };
}

test('176 filters say what jq 1.8.2 says, word by word', () => {
  const { docs, cases } = JSON.parse(readFileSync(join(root, 'tests/e2e/fixtures/jq.json'), 'utf8'));
  const jq = Object.fromEntries(Object.entries(docs).map(([name, text]) => [name, feed(text)]));
  for (const { doc, filter, flags: f, out, err } of cases) {
    const { text, said } = ask(jq[doc], filter, flags[f]);
    expect.soft({ filter, text, err: said.map((s) => s.text.trimEnd()).join('\n') }).toEqual({ filter, text: out, err: err.trimEnd() });
  }
});

test('a document comes through unchanged but for what is counted, wherever its pieces are cut', async () => {
  const { roll, pick } = dice(20261230), make = maker({ roll, pick });
  const engine = await start(), end = performance.now() + 8000;
  let seen = 0;
  while (performance.now() < end) {
    const text = make.document(), facts = read(engine, text);
    expect(facts.ready).toBe(true);
    const jq = feed(text, 1 + roll(pick([3, 40, 4000])));
    expect(jq.why, text).toBe('');
    const told = jq.facts(), back = ask(jq, '.', COMPACT).text, again = read(engine, back);
    expect(again.ready, back).toBe(true);
    // Every number and text as before, one after the other, unless something was counted. Of repeated keys jq keeps the last.
    if (facts.repeats) continue;
    seen++;
    const numbers = (t) => t.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/-?\d[\d.eE+-]*/g) ?? [];
    const was = numbers(text), is = numbers(back);
    expect(is.length).toBe(was.length);
    expect(was.filter((n, i) => n !== is[i]).length, text).toBe(told.rewritten + told.lost);
    const texts = (t) => (t.match(/"(?:[^"\\]|\\.)*"/g) ?? []).map((s) => JSON.parse(s));
    expect(texts(back), text).toEqual(texts(text).map((s) => s.toWellFormed()));
    expect(told.halves, text).toBe(texts(text).reduce((n, s) => n + [...s].filter((c) => /^[\ud800-\udfff]$/.test(c)).length, 0));
  }
  expect(seen).toBeGreaterThan(300);
});

test('results of any number make one valid list, and texts stay texts in it', () => {
  const jq = feed('{"a":["x\\ny",1.500,null]}');
  expect(ask(jq, '.a[]', LIST | COMPACT).text).toBe('["x\\ny"\n,1.500\n,null\n]');
  expect(ask(jq, 'empty', LIST).text).toBe('[]');
  expect(JSON.parse(ask(jq, '.a[], error("late")', LIST).text)).toEqual(['x\ny', 1.5, null]);
});

test('lines go to the filter one by one, without the broken ones, and errors tell the item', async () => {
  const engine = await start();
  engine.read(encode('{"a":1}\n{"a":\n\n"x"\n{"a":2.0}\n'), 3);
  while (engine.readOn(4_000_000, 0) < 2);
  const { text, last } = piece({ engine, move: (x) => x }, { from: 0 });
  expect(last).toBe(true);
  const jq = feed(text), { text: out, said } = ask(jq, '.a');
  expect(out).toBe('1\n2.0\n');
  expect(said).toEqual([{ kind: 'failed', input: 1, text: 'Cannot index string with string ("a")' }]);
  // The way to a value begins at its line.
  expect(way({ doc: new Doc(engine) }, { value: 2 })).toBe('.a');
});

test('what ends jq is told, and a long filter is asked at every result', () => {
  const end = (filter, most) => { const jq = new Jq(wasm, most); jq.feed(encode('1'), true); try { ask(jq, filter); return 'went on'; } catch (error) { return ending(error, jq.last); } };
  expect(end('[range(1e9)]', 64e6)).toBe('jq has used all the memory it may have here');
  expect(end('reduce range(9999) as $i (1; [.]) | tojson', 1e9)).toBe('This is nested too deeply for jq in a browser');
  const jq = feed('1');
  let n = 0;
  jq.run('repeat(1)', 0, { wrote() {}, says() {}, wants: () => (++n < 1000 ? 1 : 0) });
  expect(n).toBe(1000);
  expect(ask(jq, '. + 1').text).toBe('2\n');
});

test('examples made from any document run without an error', async () => {
  const { roll, pick } = dice(7), make = maker({ roll, pick }), engine = await start();
  const table = JSON.stringify({ 'my shop': { 'user-list': Array.from({ length: 9 }, (_, i) => ({ id: i, 'full name': `A ${i}`, '\\(1)"': i % 2 ? 'x\\(2)' : 'y', price: i * 2.5, ok: i % 3 === 0 })) } });
  const docs = [table, '[{"a":1,"b":"x"},{"a":2,"b":"y"}]', '5', '[]', '{}', '[1,2]', ...Array.from({ length: 150 }, () => make.document())];
  for (const text of docs) {
    const { repeats } = read(engine, text), doc = new Doc(engine), jq = feed(text);
    // Of repeated keys the page shows all and jq the last, so the first way may lead elsewhere.
    if (repeats) continue;
    for (const { filter } of examples({ doc })) expect(ask(jq, filter).said, `${filter}\n${text}`).toEqual([]);
    // The way to a value leads there.
    const value = roll(doc.size);
    if (doc.size > 1 && value && !jq.facts().halves) expect(ask(jq, `[${way({ doc }, { value })}] | length`).text, text).toBe('1\n');
  }
  read(engine, table);
  const all = examples({ doc: new Doc(engine) }), jq = feed(table);
  expect(all.map((e) => e.filter)).toEqual(expect.arrayContaining(['."my shop"."user-list" | map(select(.price > 10))', '."my shop"."user-list"[] | ."full name"']));
  expect(ask(jq, all.find((e) => e.say.startsWith('Those where')).filter, COMPACT).text).toContain('"full name":"A 0"');
});

test('hints fit the mistakes people make, and what they advise works', () => {
  const jq = feed('{"users":[{"name":"A","my-key":2}],"n":null}');
  const said = (filter) => { const all = ask(jq, filter).said; expect(all.length, filter).toBeGreaterThan(0); return hint(all[0].text, filter); };
  expect(said('.users | .name')).toContain('`.[] | .name`');
  expect(said('.users[] | .my-key')).toContain('`."my-key"`');
  expect(said('.n[]')).toContain('`[]?`');
  expect(said('jq .users')).toContain('without jq');
  expect(said("'.users'")).toContain('Leave out the quotes');
  expect(said(".users[] | select(.name == 'A')")).toContain('double quotes');
  expect(said('.users[] | select(.name')).toContain('ends too early');
  expect(said('.users[] | name')).toContain('`.name`');
  expect(said('$x')).toContain('as $x');
  expect(said('.users[] | .name + 1')).toContain('`tostring`');
  expect(said('1 / 0')).toContain('zeros');
  expect(said('.users[0] | @csv')).toContain('for each row');
  expect(ask(jq, '.users | .[] | .name, ."my-key"').text).toBe('"A"\n2\n');
});
