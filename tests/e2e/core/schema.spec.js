// JSON Schema without a page: the official test suite, sentences and places on nasty data, what stays
// open when something is missing, patterns that would hang, and schemas made from random documents.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dice, maker, read, root, start } from './lib.js';

const { Doc } = await import(join(root, 'web/doc.js'));
const { check, make, shelve } = await import(join(root, 'web/tools/schema/work.js'));
const { Check, Faults } = await import(join(root, 'web/tools/schema/check.js'));
const { parse, show } = await import(join(root, 'web/tools/schema/json.js'));
const { compare, multiple } = await import(join(root, 'web/tools/schema/numbers.js'));
const { Pattern } = await import(join(root, 'web/tools/schema/pattern.js'));

const engine = await start();
const job = { due: false, turn() {}, mark() {}, bytes: () => readFileSync(join(root, 'third_party/json-schema/page/drafts.json')) };
const on = (text) => { const facts = read(engine, text); if (!facts.ready || facts.broken) return null; return { ...job, doc: new Doc(engine) }; };
const run = (data, schema, more) => check(on(typeof data === 'string' ? data : JSON.stringify(data)), { text: typeof schema === 'string' ? schema : JSON.stringify(schema), ...more });
const says = async (...all) => (await run(...all)).list.map((f) => `${f.path} ${f.text}`);

test('the official JSON Schema Test Suite', async () => {
  test.setTimeout(120_000);
  const suite = (await parse(job, readFileSync(join(root, 'tests/e2e/fixtures/json-schema-test-suite.json'), 'utf8'))).root;
  // As the README of the suite says it.
  const fits = (rule, draft) => { let ok = true; for (const part of rule?.split(',') ?? []) { const [, op, v] = part.match(/^(<=|=)?(\d+)$/); ok = op === '<=' ? draft <= v : op === '=' ? draft === Number(v) : draft >= v; if (draft <= v) break; } return ok; };
  const passed = {}, wrong = [];
  for (const draft of [4, 6, 7, 2019, 2020]) {
    const sum = passed[draft] = { required: '', format: '', optional: '' }, n = {};
    for (const [file, { tests: cases }] of [...suite.get('files')].map(([f, body]) => [f, { tests: body.get('tests') }])) for (const one of cases) {
      if (!fits(one.get('compatibility'), draft)) continue;
      const tags = one.get('tags') ?? [], group = n[file.startsWith('optional/') ? 'optional' : tags.includes('format-assertion') ? 'format' : 'required'] ??= [0, 0];
      const more = [...one.get('externalSchemas') ?? []].map(([at, v]) => ({ at, text: show(v) }));
      for (const t of one.get('tests')) {
        const here = on(show(t.get('data'))), { book, ask, top } = await shelve(here, { text: show(one.get('schema')), more, draft, formats: !tags.includes('format-annotation') });
        const faults = new Faults(), checker = new Check(here, book, ask);
        await checker.all([0], top, faults);
        // Without a list of faults it goes another way, and must come to the same end.
        const short = await checker.drive(checker.run(top, 0, null, null, null, 0)), want = t.get('valid');
        group[1]++;
        if (short === (want ? 1 : 0) && (faults.total === 0) === want) group[0]++; else wrong.push(`${draft} ${file}: ${one.get('description')}: ${t.get('description')}`);
      }
    }
    for (const k in n) sum[k] = n[k].join(' of ');
  }
  // What is inside a text (contentMediaType, contentEncoding) is not looked at. Later drafts forbid it.
  expect(wrong.map((w) => w.split(': ')[0])).toEqual(Array(4).fill('7 optional/content'));
  expect(passed).toEqual({
    4: { required: '723 of 723', format: '247 of 247', optional: '112 of 112' },
    6: { required: '942 of 942', format: '364 of 364', optional: '117 of 117' },
    7: { required: '1036 of 1036', format: '743 of 743', optional: '153 of 157' },
    2019: { required: '1372 of 1372', format: '811 of 811', optional: '192 of 192' },
    2020: { required: '1402 of 1402', format: '823 of 823', optional: '211 of 211' },
  });
});

test('each fault has its place and a plain sentence, with numbers as written', async () => {
  const data = '{"id": 12345678901234567891, "id": "x", "price": 1.005, "__proto__": 1, "n": [1, 1.0, "1", {"a": 1, "b": [2]}, {"b": [2.0], "a": 1e0}], "when": "2026-02-30", "a %b": null, "e": "\\ud83d\\ude00"}';
  const schema = '{"properties": {"id": {"maximum": 12345678901234567890, "type": ["integer", "null"]}, "price": {"multipleOf": 0.01}, "n": {"uniqueItems": true, "maxItems": 4}, "when": {"format": "date"}, "e": {"minLength": 2, "pattern": "^.$"}, "a %b": {"enum": [1, "x"]}}, "required": ["name"], "propertyNames": {"maxLength": 5}, "additionalProperties": false}';
  expect(await says(data, schema)).toEqual([
    '$ has no "name"',
    '$.id must be 12345678901234567890 or less, but is 12345678901234567891',
    '$.id must be a whole number or null, but is the text "x"',
    '$.price must be a multiple of 0.01, but is 1.005',
    '$.__proto__ The key must have 5 letters or fewer, but has 9',
    '$.__proto__ has a key that the schema does not allow here',
    '$.n must have 4 items or fewer, but has 5',
    '$.n[1] is the same as $.n[0], and each item may be there only once',
    '$.n[4] is the same as $.n[3], and each item may be there only once',
    '$.when must be a date such as 2026-12-30, but is "2026-02-30"',
    '$[\'a %b\'] must be 1 or "x", but is null',
    '$.e must have 2 letters or more, but has 1',
  ]);
  // Only two different keys, although there are three.
  expect(await says('{"a": 1, "a": 2, "b": 3}', { maxProperties: 2 })).toEqual([]);
  // Numbers that a double cannot hold.
  expect([compare('1e400', '1e399') > 0, compare('-0.0', '0') === 0, compare('1E99999999999999999999', '1e9') > 0, compare('0.1', '0.10000000000000000001') < 0]).toEqual([true, true, true, true]);
  expect([multiple('1e400', '3'), multiple('9e400', '3'), multiple('0.3', '0.1'), multiple('12345678901234567891', '10'), multiple('5', '0.0000000000000000001')]).toEqual([false, true, true, false, true]);
});

test('a choice that can only mean one thing tells what is wrong inside it', async () => {
  const shape = (type, key) => ({ type: 'object', properties: { type: { const: type }, [key]: { type: 'number' } }, required: ['type', key] });
  const schema = { items: { oneOf: [{ type: 'null' }, shape('circle', 'r'), shape('square', 'side')] } };
  expect(await says([{ type: 'circle', r: '5' }, { type: 'line' }, null, { type: 'square' }], schema)).toEqual(['$[0].r must be a number, but is the text "5"', '$[1] fits none of the 3 forms that are allowed', '$[3] has no "side"']);
  expect(await says(5, { oneOf: [{ minimum: 1 }, { type: 'string' }, { type: 'integer' }] })).toEqual(['$ fits 2 forms (1 or 3), but must fit exactly one']);
});

test('what cannot be decided is said, and never told as a fault', async () => {
  const away = { $ref: 'https://example.com/a.json#/x' }, data = { v: 1, w: 2 };
  for (const schema of [away, { not: away }, { oneOf: [away, { type: 'object' }] }, { anyOf: [away, false] }, { allOf: [away], unevaluatedProperties: false }, { if: away, then: false }, { contains: away }, { properties: { v: away }, patternProperties: { v: away } }]) {
    const found = await run(schema.contains ? [1] : data, schema);
    expect([found.total, found.missing.map((m) => m.at), found.doubts], JSON.stringify(schema)).toEqual([0, ['https://example.com/a.json'], ['a schema is missing']]);
  }
  // With the file it is decided, also when the file has another name for itself.
  const more = [{ at: 'https://example.com/a.json', text: '{"$id": "https://example.org/other.json", "x": {"$ref": "#/y"}, "y": {"type": "array"}}' }];
  expect(await says(data, away, { more })).toEqual(['$ must be a list, but is an object']);
  // A real fault beside it is still told.
  expect((await run(data, { allOf: [away], required: ['z'] })).list.map((f) => f.text)).toEqual(['has no "z"']);
});

test('mistakes in a schema are told and left out', async () => {
  const found = await run({ a: 'x' }, { $schema: 'https://json-schema.org/draft/2020-12/schema', properties: { a: { type: 'strng', minLength: '3', pattern: '(', maxLength: 0 }, b: { $ref: '#/$defs/no' }, c: 5 }, required: 'a' });
  expect(found.wrong.map(([where]) => where).sort()).toEqual(['#/properties/a/minLength', '#/properties/a/pattern', '#/properties/a/type', '#/properties/b/$ref', '#/properties/c', '#/required']);
  expect(found.list.map((f) => f.text)).toEqual(['must have 0 letters or fewer, but has 1']);
  await expect(run(1, '{"type": "number",\n "x" 1}')).rejects.toThrow('The schema is not JSON. Line 2, column 6: a colon should be here');
  for (const other of ['[]', '{"users": []}']) await expect(run(1, other)).rejects.toThrow('is not a JSON Schema');
  await expect(run(1, { $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }, $ref: '#/$defs/a' })).rejects.toThrow('refers to itself without end');
  // Draft 7 looks at nothing beside $ref, which many do not know.
  const old = await run({ a: 1 }, { $schema: 'http://json-schema.org/draft-07/schema#', properties: { a: { $ref: '#/definitions/n', maximum: 0 }, b: { $ref: '#/definitions/n', title: 'B' } }, definitions: { n: { type: 'number' } } });
  expect([old.total, old.beside]).toEqual([0, [1, '#/properties/a']]);
  // The draft of a schema that does not say is found out by its words.
  expect([(await run(1, { items: [{}] })).draft, (await run(1, { minimum: 1, exclusiveMinimum: true })).draft, (await run(1, { minimum: 1 })).draft]).toEqual([7, 4, 2020]);
});

test('depth, and schemas made to take forever, do not harm', async () => {
  const deep = 60_000;
  expect((await run('[{"a":'.repeat(deep) + '[5]' + '}]'.repeat(deep), { $defs: { n: { type: ['object', 'array'], items: { $ref: '#/$defs/n' }, additionalProperties: { $ref: '#/$defs/n' } } }, $ref: '#/$defs/n' })).total).toBe(1);
  // 2 ** 60 ways through the schema: it goes on until somebody stops it.
  const twice = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`d${i}`, { allOf: [{ $ref: `#/$defs/d${i + 1}` }, { $ref: `#/$defs/d${i + 1}` }] }]));
  let turns = 0;
  const here = Object.create(on('1'), { due: { get: () => true }, turn: { value() { if (++turns > 200) throw new Error('hand'); } } });
  await expect(check(here, { text: JSON.stringify({ $defs: { ...twice, d60: true }, $ref: '#/$defs/d0' }) })).rejects.toThrow('hand');
});

test('patterns answer as in the browser, and none can hang', async () => {
  const end = (steps) => { for (;;) { const { done, value } = steps.next(); if (done) return value; } };
  const { roll, pick } = dice(20261230);
  const one = (d) => (d < 4 && roll(3) === 0 ? pick(['(', '(?:', '(?=', '(?!', '(?<=', '(?<!', '(?<n>']) + ways(d + 1) + ')' : pick(['a', 'b', 'c', '.', '\\w', '\\d', '\\s', '[ab]', '[^a]', '\\b', '\\B', '^', '$', '\\u0061', '[\\]a-c]', '\\1', '\\2', '\\k<n>', '\\.', '-', 'é', '😀', '\\p{L}', '\\x61']));
  const ways = (d) => Array.from({ length: pick([1, 1, 1, 2, 3]) }, () => Array.from({ length: roll(4) }, () => { const a = one(d); return /^(\\b|\\B|\^|\$|\(\?[=!<])/.test(a) && !a.startsWith('(?<n>') ? a : a + pick(['', '', '', '*', '+', '?', '{2}', '{1,3}', '*?', '+?']); }).join('')).join('|');
  let compared = 0;
  for (let i = 0; i < 12_000; i++) {
    const p = new Pattern(ways(0));
    if (p.wrong || !p.tree) continue;
    const text = Array.from({ length: roll(8) }, () => pick(['a', 'a', 'b', 'c', '1', ' ', '-', '.', 'é', '😀', ']'])).join(''), got = end(p.slow(text, 0));
    if (got === null) continue;
    compared++;
    expect(got, `${p.source} on ${JSON.stringify(text)}`).toBe(p.own.test(text));
  }
  expect(compared).toBeGreaterThan(3000);

  const slow = { '^(a+)+$': 'a'.repeat(5000) + '!', '(x+x+)+y': 'x'.repeat(3000), '^(\\w+\\s?)*$': 'word '.repeat(2000) + '!', '(.*a){25}': 'b'.repeat(300), 'a{1,99999}b': 'a'.repeat(900), '^(?=(a+)+$)': 'a'.repeat(3000) + '!' };
  const from = Date.now();
  expect(await says(Object.values(slow), { prefixItems: Object.keys(slow).map((pattern) => ({ pattern })) })).toHaveLength(6);
  const open = await run(['a'.repeat(300) + 'b'], { items: { pattern: '^(a|a)*\\1$' } });
  expect([open.total, open.doubts]).toEqual([0, ['the pattern ^(a|a)*\\1$ takes too long']]);
  expect(Date.now() - from).toBeLessThan(5000);
});

test('a made schema: merged lists, trees, dictionaries and forms', async () => {
  const data = { users: [{ id: 1, mail: 'a@b.org', role: 'admin', zip: null }, { id: 2, mail: 'c@d.org', role: 'user', zip: '1', note: 'x' }, { id: 3.5, mail: 'e@f.org', role: 'user', zip: '2' }], tree: { name: 'r', kids: [{ name: 'a', kids: [{ name: 'b', kids: [] }] }] }, days: { '2026-01-01': { n: 1 }, '2026-01-02': { n: 2 }, '2026-01-03': { n: 3 } }, mixed: [1, 'a'], none: [], on: '2026-12-30' };
  const { text } = await make(on(JSON.stringify(data)), {}), made = JSON.parse(text), { users, tree, days, mixed, none, on: day } = made.properties;
  expect(users.items).toEqual({ type: 'object', properties: { id: { type: 'number' }, mail: { type: 'string', format: 'email' }, role: { type: 'string' }, zip: { type: ['string', 'null'] }, note: { type: 'string' } }, required: ['id', 'mail', 'role', 'zip'] });
  expect(tree).toEqual({ $ref: '#/$defs/tree' });
  expect(made.$defs.tree.properties.kids).toEqual({ type: 'array', items: { $ref: '#/$defs/tree' } });
  expect(days).toEqual({ type: 'object', additionalProperties: { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'] } });
  expect([mixed, none, day]).toEqual([{ type: 'array', items: { type: ['string', 'integer'] } }, { type: 'array' }, { type: 'string', format: 'date' }]);
  // Each line of JSON Lines is a document of its own. Few values are listed only when they repeat.
  const lines = Array.from({ length: 12 }, (_, i) => `{"level":"${i % 3 ? 'info' : 'warn'}","text":"t${i}"}`).join('\n');
  read(engine, lines, 4);
  const here = { ...job, doc: new Doc(engine) }, of = JSON.parse((await make(here, { values: true, open: false, required: false })).text);
  expect(of).toEqual({ $schema: made.$schema, type: 'object', properties: { level: { type: 'string', enum: ['warn', 'info'] }, text: { type: 'string' } }, additionalProperties: false });
  expect((await check(here, { text: JSON.stringify({ required: ['id'] }) })).list.map((f) => f.path)).toEqual(Array.from({ length: 12 }, (_, i) => `$[${i}]`));
});

test('a made schema is sound and accepts its document, whatever is in it', async () => {
  const { document } = maker(dice(20261230)), { roll } = dice(7);
  let n = 0;
  while (n < 1200) {
    const text = document(), here = on(text);
    if (!here) continue;
    n++;
    const how = { values: roll(2) === 1, open: roll(2) === 1, required: roll(2) === 1 }, made = await make(here, how), found = await check(here, { text: made.text });
    expect([found.total, found.wrong, found.doubts], `${text} ${JSON.stringify(how)} ${made.text}`).toEqual([0, [], []]);
    if (n % 10 === 0) { const meta = 'https://json-schema.org/draft/2020-12/schema'; expect((await run(made.text, { $schema: meta, $ref: meta })).list, made.text).toEqual([]); }
  }
});

test('a very long text is checked by its form, and does not end the check', async () => {
  const photo = `data:image/png;base64,${'AAAA'.repeat(3e6)}`, { list, doubts } = await run({ photo, bad: `${photo} `, age: -1 }, { properties: { photo: { format: 'uri' }, bad: { format: 'uri' }, age: { minimum: 0 } } });
  expect(list.map((f) => f.path)).toEqual(['$.bad', '$.age']);
  expect(doubts).toEqual([]);
  // Where a browser gives up, the value is undecided and the rest is checked.
  const long = 'a/'.repeat(8e6);
  for (const format of ['uri-reference', 'iri', 'uri-template', 'json-pointer', 'email', 'idn-email', 'hostname', 'idn-hostname', 'regex', 'uuid', 'date-time', 'duration', 'ipv6']) {
    const { list } = await run({ long, age: -1 }, { properties: { long: { format }, age: { minimum: 0 } } });
    expect(list.map((f) => f.path), format).toContain('$.age');
  }
  expect((await make(on(JSON.stringify({ photo })), { required: true, open: true })).text).toContain('"photo"');
});
