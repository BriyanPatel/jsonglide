// YAML in and out, without a page: against the official test suite, and there and back with random
// documents. Values are compared one by one as they are written, so no number is rounded on the way.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { decode, dice, encode, maker, read, root, start } from './lib.js';

const alone = await import(join(root, 'web/formats/yaml/alone.js'));
const { write } = await import(join(root, 'web/formats/yaml/work.js'));
const { Doc } = await import(join(root, 'web/doc.js'));

const open = (yaml, merge) => { const { json, notes, kept } = alone.read({ data: typeof yaml === 'string' ? encode(yaml).buffer : yaml, merge }); return { json: decode(json), notes, kept }; };
const refused = (yaml) => { try { return { json: open(yaml).json }; } catch (e) { return { message: e.message, line: e.fault?.line, column: e.fault?.column }; } };

// All values of a document in order: what each is, below what, under which key, and as what.
function values(engine, json) {
  const facts = read(engine, json);
  if (!facts.ready) throw new Error(`no JSON: ${json.slice(0, 300)}`);
  const doc = new Doc(engine);
  return Array.from({ length: doc.size }, (_, i) => [doc.type(i), doc.parent(i), doc.key(i), doc.type(i) === 3 ? doc.raw(i) : doc.type(i) === 4 ? doc.text(i) : '']);
}
async function save(engine, json, kept) {
  read(engine, json);
  const { blob, notes } = await write({ due: false, engine, doc: new Doc(engine) }, { kept });
  return { yaml: await blob.text(), notes };
}

test('all 402 cases of the YAML test suite', async () => {
  const { cases } = JSON.parse(readFileSync(join(root, 'tests/e2e/fixtures/yaml-test-suite.json'), 'utf8'));
  expect(cases.length).toBe(402);
  // The JSON of a case is one document after another.
  const all = (text) => { const out = []; let part = ''; for (const line of text.split('\n')) { part += line; try { out.push(JSON.parse(part)); part = ''; } catch { part += '\n'; } } expect(part.trim()).toBe(''); return out; };
  // The suite writes an ordered map as an object, where YAML has a list of pairs.
  const other = { J7PZ: [{ 'Mark McGwire': 65 }, { 'Sammy Sosa': 63 }, { 'Ken Griffy': 58 }] };
  const wrong = [];
  for (const { id, yaml, json, error } of cases) {
    const got = refused(yaml), empty = !got.json && got.line === undefined;
    if (error) { if (got.json) wrong.push(`${id} was not refused`); continue; }
    if (!got.json && !(empty && !json?.trim())) { wrong.push(`${id}: ${got.message}`); continue; }
    if (json === undefined || empty) continue;
    const want = all(json), have = JSON.parse(got.json);
    try { expect(have).toEqual(other[id] ?? (want.length === 1 ? want[0] : want)); } catch { wrong.push(`${id}: ${got.json}`); }
  }
  expect(wrong).toEqual([]);
});

test('numbers, words and dates by YAML 1.2, as they are written', () => {
  const list = (words) => { const { json, notes } = open(`[${words}]`); return [json.replace(/\s+/g, ''), notes]; };
  expect(list('12345678901234567890, 1.500, -0, 1e3, 1E400, -7.0')).toEqual(['[12345678901234567890,1.500,-0,1e3,1E400,-7.0]', []]);
  expect(list('+5, 0644, -007.50, .5, 5., -.5e3, 0xFFFFFFFFFFFFFFFFFF, 0o17')[0]).toBe('[5,644,-7.50,0.5,5.0,-0.5e3,4722366482869645213695,15]');
  expect(list('1_000, 0b1, 1:30, 1.2.3, 2001-12-14, 0x, +, ., e3, -0x1')[0]).toBe('["1_000","0b1","1:30","1.2.3","2001-12-14","0x","+",".","e3","-0x1"]');
  expect(list('~, null, NULL, True, FALSE, yes, No, on, nUll, tRue')[0]).toBe('[null,null,null,true,false,"yes","No","on","nUll","tRue"]');
  expect(list('!!str 1, !!int "7", !!float 1, ! 5, !mine 5, !!null "", "1", \'~\'')[0]).toBe('["1",7,1,"5","5",null,"1","~"]');
  const odd = list('.inf, -.INF, .NaN, 0x1F, no');
  expect(odd).toEqual(['[".inf","-.INF",".NaN",31,"no"]', ['3 values are text now, because JSON has no such numbers, such as .inf.', '1 number is written the way of JSON, with the same value: 0x1F is 31.', 'In YAML 1.2, yes, no, on and off are text. 1 value is such a word.']]);
});

test('what JSON lacks is filled in or said', () => {
  const both = open('# one\n--- # two\na: &x {p: 1, q: "# no"}\nb: *x\nc: !Ref x#y\n--- |\n  # text\n...\n# three\n');
  expect(JSON.parse(both.json)).toEqual([{ a: { p: 1, q: '# no' }, b: { p: 1, q: '# no' }, c: 'x#y' }, '# text\n']);
  expect(both.notes).toEqual(['It holds 2 documents, which the map shows as a list.', '1 tag is left out: !Ref.', '3 comments are left out.', '1 alias is filled in with what it stands for.']);
  // Keys that are not text, and repeated ones.
  const keys = open('1: a\n0x10: b\n~: c\n? [1, {k: "v"}]\n: d\n"1": e\n? \n: f\n');
  expect(keys.json).toBe('{\n  "1": "a",\n  "0x10": "b",\n  "~": "c",\n  "[1,{\\"k\\":\\"v\\"}]": "d",\n  "1": "e",\n  "null": "f"\n}\n');
  expect(keys.notes).toEqual(['Keys are always text in JSON. 5 keys were not, such as 1.']);
});

test('merge keys: what stands in the object wins, then what comes first', () => {
  const text = 'a: &a {x: 1, y: 1}\nb: &b {y: 2, z: 2, <<: *a}\nc:\n  z: 3\n  <<: [*b, {w: 4, z: 4}]\n  x: 3\n"<<": *a\nd: {<<: 5}\n';
  const { json, notes } = open(text);
  expect(json.replace(/\s+/g, '')).toBe('{"a":{"x":1,"y":1},"b":{"y":2,"z":2,"x":1},"c":{"z":3,"y":2,"w":4,"x":3},"<<":{"x":1,"y":1},"d":{"<<":5}}');
  expect(notes).toEqual(['1 alias is filled in with what it stands for.', '2 merge keys are filled in.']);
  expect(JSON.parse(open(text, false).json).c['<<'][1]).toEqual({ w: 4, z: 4 });
});

test('files made to explode or to nest without end are refused in time', () => {
  const lines = (n, line) => Array.from({ length: n }, (_, i) => line(i)).join('\n');
  const ten = (i, sign) => Array(10).fill(`${sign}a${i}`).join(', ');
  const laughs = refused(`a0: &a0 [lol]\n${lines(30, (i) => `a${i + 1}: &a${i + 1} [${ten(i, '*')}]`)}`);
  expect(laughs.message).toContain('repeat its parts so often');
  expect(laughs.line).toBeGreaterThan(5);
  // Merging the same again and again gives nothing new, and must not take forever either.
  expect(refused(`a0: &a0 {k: 1}\n${lines(40, (i) => `a${i + 1}: &a${i + 1} {<<: [${ten(i, '*')}]}`)}`).message).toContain('repeat its parts so often');
  expect(refused(`a0: &a0 {}\n${lines(40, (i) => `a${i + 1}: &a${i + 1} {<<: [${ten(i, '*')}]}`)}`).message).toContain('repeat its parts so often');
  // Each level of keys within keys doubles the backslashes.
  expect(refused(`${'? '.repeat(60)}"a"`).message).toContain('repeat its parts so often');
  expect(refused('a: &a\n  b: [*a]')).toEqual({ message: '*a stands inside the part it repeats. JSON cannot hold that.', line: 2, column: 7 });
  for (const text of ['['.repeat(1e5), '- '.repeat(1e5), lines(3000, (i) => `${' '.repeat(i)}k:`)]) expect(refused(text).message).toContain('nested too deeply');
});

test('a text without a telling name is taken for YAML only when it looks like it', async () => {
  const { format } = await import(join(root, 'web/formats/yaml.js'));
  const like = (text) => format.fits(text, true) >= 0.5;
  for (const text of ['---\na: 1', '# ports\nweb: 80\nlist:\n  - a\n  - "b"\n', '- one\n- two\n', 'name: x', '"quoted key": 1\nurl: http://a.b\n', 'on:\n  push:\n    branches: [main]\n']) expect(like(text), text).toBe(true);
  for (const text of ['', 'just a sentence.', 'a,b,c\n1,2,3\n', '<a>\n  <b>x: y</b>\n</a>', '"a": 1, "b": 2', '# A title\n\nSome words, and more.\nNote: this is prose.\nIt goes on.\n', 'http://a.b/c\n', '12:30 started\n12:31 done\n', '# only a comment']) expect(like(text), text).toBe(false);
});

test('a broken file is told by line and reason', () => {
  const cases = [
    ['a: 1\nüb: b: c', 'A colon followed by a space cannot stand inside a text without quotes', 2, 6],
    ['a: 1\nb\nc: 2', 'A key with a colon was expected here', 3, 2],
    ['a: 1\r\n  b: 2', 'This line is indented too far', 2, 4],
    ['a:\n\tb: 1', 'Lines cannot be indented with tabs. Use spaces.', 2, 1],
    ['a: @b', 'A text cannot begin with @ unless it has quotes', 1, 4],
    ['a: "b" c', 'Nothing can follow the closing quote', 1, 8],
    ['a: "b', 'A text in double quotes does not end', 1, 6],
    ['a: "b\n', 'A quote or a bracket above is not closed', 2, 1],
    ['a: [1, 2', 'A bracket is not closed', 1, 9],
    ['a: *recursion', 'Nothing before this has the anchor &recursion', 1, 4],
    ['a: !!int b', 'This is marked as !!int but is something else', 1, 4],
    ['# only', 'There is nothing in this file but comments', undefined, undefined],
  ];
  for (const [text, message, line, column] of cases) expect(refused(text), text).toEqual({ message, line, column });
  expect(refused(Uint8Array.of(97, 58, 32, 0xc3, 0xa9, 10, 98, 58, 32, 0xc3, 0xa9, 0xc3, 10).buffer)).toEqual({ message: 'This is not UTF-8 text', line: 2, column: 5 });
});

test('saved YAML looks like people write it', async () => {
  const engine = await start();
  const json = '{"name":"Aft hold","port":1.50,"on":"no","list":[1,{"a":"b","c":[]},[2,[3]],"x: y"],"deep":{"er":{}},"text":"one\\n\\n  two\\n","kept":"a\\n\\n","last":"a\\nb"}';
  const { yaml, notes } = await save(engine, json);
  expect(yaml).toBe('name: Aft hold\nport: 1.50\n"on": "no"\nlist:\n  - 1\n  - a: b\n    c: []\n  - - 2\n    - - 3\n  - "x: y"\ndeep:\n  er: {}\ntext: |\n  one\n\n    two\nkept: |+\n  a\n\nlast: |-\n  a\n  b\n');
  expect(notes).toEqual([]);
  // Several documents go back as several, with what was lost when they were opened.
  const first = open('--- {a: 1} # c\n--- |+\n  x\n\n--- [~]\n---\n');
  const back = await save(engine, first.json, first.kept);
  expect(back).toEqual({ yaml: '---\na: 1\n---\n|+\n  x\n\n---\n- null\n---\nnull\n', notes: ['The file you opened had 1 comment. It is not in this one.'] });
  expect(open(back.yaml).json).toBe(first.json);
  expect((await save(engine, '{"a":1,"a":{"b":1,"b":2}}')).notes[0]).toContain('2 keys are repeated inside an object');
});

test('saved YAML reads back to the same data: dangerous texts and random documents', async () => {
  test.setTimeout(60_000);
  const engine = await start(), { roll, pick } = dice(20261230);
  const dangerous = ['no', 'Yes', 'y', 'null', '~', '', ' ', 'true', '1e3', '0x1F', '0o7', '012', '1_0', '+1', '.5', '5.', '.inf', '-.INF', '.nan', '1:30', '2001-12-14', '2001-12-14 21:59:43', '<<', '=', '-', '- a', '-a', '---', '--- a', '...', '... a', '?', '? a', ':', ': ', 'a: b', 'a:', 'a :b', 'a #b', 'a# b', '#a', ' a', 'a ', '\ta', 'a\t', '&a', '*a', '!a', '|', '>', '|-', '%a', '@a', '`a', '"', "'", "'a'", '"a"', '[a', '{a}', 'a, b', ',', 'a]', '\\', '\\n', 'a\\', '\n', '\n\n', 'a\n', 'a\n\n', '\na', '\n a', ' \na', 'a\n b', 'a\n ', 'a\n \n', 'a\n \nb', 'a \nb', 'a\n\tb', 'a\n---\nb', 'a\n...', 'a\n# b', 'a: b\nc: d', '\r', 'a\r\nb', 'a\rb', '\u0000', '\u0007', '\u001b', '\u007f', '\u0085', 'a\u0085b', '\u00a0', '\u2028', 'a\n\u2029', '\ufeff', 'a\n\ufeffb', '\ufffe', '\uffff', '\ud800', 'a\n\udc00', '👩🏽‍🚀', '\u202e', '漢字: x', 'é', '__proto__', 'x'.repeat(1023), 'y '.repeat(600) + 'z', '"'.repeat(700), 'long\n'.repeat(400)];
  const same = async (json, about) => {
    const want = values(engine, json), { yaml } = await save(engine, json);
    let got;
    try { got = open(yaml).json; } catch (e) { throw new Error(`${about}: ${e.message}\n${yaml.slice(0, 600)}`); }
    expect(values(engine, got), `${about}\n${yaml.slice(0, 600)}`).toEqual(want);
  };
  const q = JSON.stringify;
  // Each text in every place it can stand.
  for (const t of dangerous) await same(`[${q(t)},{${q(t)}:${q(t)},"n":[[${q(t)}],${q(t)}],${q(t)}:{${q(t)}:[]}},[{${q(t)}:[${q(t)}]}],${q(t)}]`, q(t));
  for (const t of dangerous) await same(q(t), `alone: ${q(t)}`);
  const make = maker({ roll, pick });
  // A word is dangerous now and then, and sometimes two are joined.
  const spoil = (json) => json.replace(/"(?:[^"\\]|\\.)*"/g, (s) => (roll(3) ? s : q(pick(dangerous) + (roll(3) ? '' : pick(dangerous)))));
  for (let n = 0; n < 2000; n++) await same(make.whole(spoil(make.document())), `document ${n}`);
});
