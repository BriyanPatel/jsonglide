// Reading and writing CSV against a reference of its own: letter by letter, on texts, and slow.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { decode, dice, encode, read as load, root, start } from './lib.js';

const { read, write } = await import(join(root, 'web/formats/csv/work.js'));
const { format, guess } = await import(join(root, 'web/formats/csv.js'));
const { Doc } = await import(join(root, 'web/doc.js'));

const given = (options) => Object.fromEntries(options.map((o) => [o.id, o.value]));
const calm = { due: false, turn() {}, move: (b) => b };
const from = async (text, options = {}, more = {}) => {
  const done = await read(calm, { data: typeof text === 'string' ? encode(text).buffer : text.slice().buffer, name: 'a.csv', options: { ...given(format.options), ...options }, ...more });
  return { ...done, json: decode(done.json) };
};
const rows = async (text, options) => { const { json } = await from(text, options); return JSON.parse(json); };
let engine;
test.beforeAll(async () => { engine = await start(); });
const to = async (json, saving = {}, options = {}, kept) => {
  expect(load(engine, json).ready, json.slice(0, 200)).toBe(true);
  const done = await write({ ...calm, doc: new Doc(engine) }, { name: kept ? 'a.csv' : 'a.json', kept, options: { ...given(format.options), ...options }, saving: { ...given(format.saving), ...saving } });
  return { ...done, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(await done.blob.arrayBuffer()) };
};

// Splits as the rules of RFC 4180 say, and keeps what is wrong with quotes.
function reference(text, separator) {
  const all = [];
  let row = [], cell = '', state = 'start', any = false;
  const endCell = () => { row.push(cell); cell = ''; state = 'start'; };
  const endRow = () => { if (any) { endCell(); all.push(row); } row = []; any = false; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (state === 'quoted') { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else state = 'open'; continue; }
    if (c === '\r' && text[i + 1] === '\n') continue;
    if (c === '\n' || c === '\r') { endRow(); continue; }
    any = true;
    if (c === separator) endCell();
    else if (c === '"' && state === 'start') state = 'quoted';
    else { cell += c; state = 'open'; }
  }
  if (state === 'quoted') return null;
  endRow();
  return all;
}

test('random text is cut into the same cells as the reference does', async () => {
  const { roll, pick } = dice(41);
  let refused = 0;
  for (let round = 0; round < 6000; round++) {
    const separator = pick([',', ';', '\t', '|']);
    const bits = [separator, separator, separator, '"', '"', '""', '\n', '\n', '\r\n', '\r', ' ', 'a', '\\', 'é', '漢', '🌊', '\u0000', '\u001f', '0', '12', ',', ';', '\t'];
    const text = `x${Array.from({ length: roll(40) }, () => pick(bits)).join('')}`;
    const want = reference(text, separator);
    const got = await from(text, { separator, header: 'no', values: 'text' }).then(({ json }) => JSON.parse(json).map(Object.values), (error) => { if (error.message !== 'This quote is never closed') throw error; return null; });
    expect(got, JSON.stringify(text)).toEqual(want);
    if (!want) refused++;
  }
  expect(refused).toBeGreaterThan(300);
});

test('what is written comes back the same, with types, for random lists of objects', async () => {
  const { roll, pick } = dice(7);
  const letters = ['a', 'Z', ' ', ',', ';', '\t', '|', '"', '""', '\n', '\r\n', '\r', '\\', '\u0000', 'é', '漢', '👩🏽‍🚀', '\u2028', '\ufeff', "'", '=', '-', '0', '.', '[', '{', 'sep='];
  const word = () => pick([() => '', () => pick(['0123', '12', '-5', '1e5', '1.500', '12345678901234567890', 'true', 'null', '+49 1', '2024-01-02', '=1+1']), () => Array.from({ length: roll(7) }, () => pick(letters)).join('')])();
  const scalar = () => pick([() => JSON.stringify(word()), () => JSON.stringify(word()), () => pick(['0', '-0', '1.500', '-12', '12345678901234567890', '1E+400', '0.10']), () => pick(['true', 'false', 'null'])])();
  for (let round = 0; round < 2500; round++) {
    const keys = [...new Set(Array.from({ length: roll(6) }, () => word().replace(/[.[]/g, '')))].filter((k) => k && k !== 'id' && k !== 'in');
    const saving = { separator: pick([',', ';', '\t', '|']), null: 'word', nested: pick(['all', 'objects', 'json']), line: pick(['\n', '\r\n', '\r']) };
    const list = Array.from({ length: 1 + roll(5) }, (_, i) => `{${[`"id":${i}`, ...keys.filter(() => roll(4)).map((k) => `${JSON.stringify(k)}: ${scalar()}`), ...(roll(3) ? [] : [`"in":{"a b":${scalar()},"list":[${scalar()}, {"x" : ${scalar()}}],"none":{}}`])].join(', ')}}`);
    const json = `[${list.join(',\n')}]`;
    const { text } = await to(json, saving);
    const back = await from(text, { separator: saving.separator, header: 'yes', values: 'all', empty: 'out' });
    // The same places and values, with every number as it was written.
    expect(leaves(back.json), `${json}\n${text}`).toEqual(leaves(json, saving.nested));
  }
});

// Each row as its columns: `path` to the value as written, with one way to spell texts.
function leaves(json, nested) {
  load(engine, json);
  const doc = new Doc(engine), all = [];
  const spelled = (i) => (doc.type(i) === 4 ? JSON.stringify(doc.text(i)) : doc.raw(i));
  const tight = (i) => (doc.type(i) === 5 ? `[${[...doc.members(i)].map(tight).join(',')}]` : doc.type(i) === 6 ? `{${[...doc.members(i)].map((k) => `${doc.rawKey(k)}:${tight(k)}`).join(',')}}` : doc.raw(i));
  const into = (row, i, path) => {
    const kind = doc.type(i), empty = doc.next(i) === i + 1;
    if (kind < 5) row[path] = spelled(i);
    else if (empty || nested === 'json' || (kind === 5 && nested === 'objects')) row[path] = JSON.stringify(tight(i));
    else [...doc.members(i)].forEach((k, n) => into(row, k, kind === 5 ? `${path}[${n}]` : `${path}.${doc.key(k)}`));
  };
  for (const i of doc.members(0)) { const row = {}; for (const k of doc.members(i)) into(row, k, doc.key(k)); all.push(row); }
  return all;
}

test('the separator is recognised, also when others occur in the cells', async () => {
  const cases = {
    'name;price\nTea, green;1,50\nMilk;2,30\n': ';',
    '1,5;2,5\n3,5;4,5\n': ';',
    'a\tb, c\td\n1\t2, 3\t4\n': '\t',
    'id|text\n1|"a|b,c,d"\n2|x;y\n': '|',
    'id,text\n1,"many;semi;colons\nin;two;lines"\n2,b\n3\n': ',',
    '"a, b","c"\r\n"1;2","3;4"': ',',
    'a,b,c\n1\n2\n3\n': ',',
  };
  for (const [text, separator] of Object.entries(cases)) expect(guess(text, true).separator, text).toBe(separator);
  // A line for Excel says it, and is no row. A person knows better than both.
  expect(await rows('sep=^\r\na^b,c\r\n1^2\r\n')).toEqual([{ a: 1, 'b,c': 2 }]);
  expect(await rows('sep=;\na;b,c\n1;2,3\n', { separator: ',' })).toEqual([{ 'a;b': '1;2', c: 3 }]);
  // What is not CSV is not taken for it. Plain sentences and other formats have commas too.
  for (const text of ['Dear all,\nthank you, and see you soon.\nBye', '[1, 2,\n3, 4]', '- a, b\n- c, d\n- e, f\n', 'x: a, b\ny: c, d\nz: e, f\n', '<a b="1,2">\n<c d="1,2">\n<e f="1,2">', '{"a":1,"b":2}\n{"a":1,"b":2}\n{"a":3,"b":4}\n']) expect(format.fits(text, true), text).toBe(0);
  expect(format.fits('a,b\n1,2\n3,4\n5,', false)).toBeGreaterThan(0.5);
});

test('numbers only where nothing is lost, for a column as a whole', async () => {
  const { json, notes } = await from('zip,price,long,part,code,date,sum,mixed,quoted,nothing\n01234,1.50,12345678901234567890,2,1E5,2024-01-02,-3,7,"5",\n94110,20,1,,12,2024-01-03,0.25,n/a,6,\n');
  expect(json).toBe(`[
  {"zip": "01234", "price": 1.50, "long": "12345678901234567890", "part": 2, "code": "1E5", "date": "2024-01-02", "sum": -3, "mixed": "7", "quoted": "5", "nothing": ""},
  {"zip": "94110", "price": 20, "long": "1", "part": "", "code": "12", "date": "2024-01-03", "sum": 0.25, "mixed": "n/a", "quoted": "6", "nothing": ""}
]\n`);
  expect(notes).toContain('Kept as text: zip (leading zeros or plus signs), long (long numbers) and code (powers such as 1e5).');
  // 15 digits are safe for every program, 16 are not. A zero with a minus loses it.
  const { json: edge } = await from('a,b,c,d\n0.00123456789012345,1234567890.123456,-0,.5\n1,1,1,1\n', { header: 'yes' });
  expect(edge.split('\n')[1]).toBe('  {"a": 0.00123456789012345, "b": "1234567890.123456", "c": "-0", "d": ".5"},');
  // Everything in quotes: then they tell nothing.
  expect(await rows('"n","t"\n"1","a"\n"2",""\n', { empty: 'null' })).toEqual([{ n: 1, t: 'a' }, { n: 2, t: null }]);
  expect((await from('n,t,e\n01,true,\n12345678901234567890,null,x\n', { values: 'all', empty: 'out' })).json).toBe('[\n  {"n": "01", "t": true},\n  {"n": 12345678901234567890, "t": null, "e": "x"}\n]\n');
});

test('names: none, repeated, empty, and years', async () => {
  expect(await rows('id,2023,2024\nx,1,2\n')).toEqual([{ id: 'x', 2023: 1, 2024: 2 }]);
  const none = await from('Ann,3,ann@example.org\nBob,4,bob@example.org\n');
  expect(JSON.parse(none.json)[0]).toEqual({ column1: 'Ann', column2: 3, column3: 'ann@example.org' });
  expect(none.saving.header).toBe(false);
  const { json, notes } = await from('a,,a,a_2,\n1,2,3,4,5\n');
  expect(json).toContain('{"a": 1, "column2": 2, "a_3": 3, "a_2": 4, "column5": 5}');
  expect(notes).toEqual(['Names used twice got a number: a_3.', '2 columns have no name and are called by position, such as column2.', '1 row and 5 columns, separated by commas. The first row gives the names.']);
  // One row alone is never swallowed as names without a word.
  expect(await rows('a,b\n')).toEqual([{ column1: 'a', column2: 'b' }]);
  expect((await from('a,b\n', { header: 'yes' })).json).toBe('[]\n');
});

test('uneven rows are kept and told with their line', async () => {
  const { json, notes } = await from('a,b,c\n"1\n1",2,3\n1\n\n4,5,6,7,8\n1,2\n\n');
  expect(JSON.parse(json)).toEqual([{ a: '1\n1', b: 2, c: 3 }, { a: '1' }, { a: '4', b: 5, c: 6, column4: 7, column5: 8 }, { a: '1', b: 2 }]);
  expect(notes.slice(0, 3)).toEqual(['Line 6 has more cells than there are names. The cells are kept as column4 and column5.', '2 rows, the first at line 4, have fewer than 3 cells. What is missing is left out.', '1 empty line was left out.']);
});

test('what cannot be read is told with its place, and old encodings are read', async () => {
  const error = await from('a,b\n1,2\n3,"open\nand,on\n').catch((e) => e);
  expect([error.message, error.fault.line, error.fault.column, error.fault.instead.options]).toEqual(['This quote is never closed', 3, 3, { quotes: false }]);
  expect(await rows('a,b\n3,"open\nand,on\n', { quotes: false })).toEqual([{ a: '3', b: '"open' }, { a: 'and', b: 'on' }]);
  const old = await from(Uint8Array.from('name,price\nCaf\xe9,5\x80\n', (c) => c.charCodeAt(0)));
  expect(JSON.parse(old.json)).toEqual([{ name: 'Café', price: '5€' }]);
  expect(old.notes[0]).toContain('Windows-1252');
  await expect(from('\n\n')).rejects.toThrow('This file has no rows');
  await expect(from(`a${','.repeat(20000)}`)).rejects.toThrow('more than 16,384 cells');
  expect(await rows(' a , " b,c " \n 1 , 2 \n', { trim: true })).toEqual([{ column1: 'a', column2: ' b,c ' }, { column1: '1', column2: '2' }].slice(1).map(() => ({ a: 1, ' b,c ': 2 })));
});

test('writing says what is lost: null, missing, empty, formulas, halves and names that clash', async () => {
  const { text, notes, hide } = await to('[{"a":null,"b":"","=k":"=1+1","x.y":1},{"b":"-5","=k":" @x","x":{"y":2},"b":"\\ud83d"},{"a":"-","b":"+1-2","=k":"-"}]');
  expect(text).toBe('a,b,b_2,=k,x.y,x.y_2\n,"",,=1+1,1,\n,"-5",\ufffd," @x",,2\n-,+1-2,,-,,\n');
  expect(notes).toEqual([
    'Values inside other values are in columns such as x.y_2.',
    'Two columns would have the same name, so there are b_2 and x.y_2.',
    '1 value is null and 7 are missing. Both become empty cells, which cannot be told apart later.',
    '1 text is empty and written as "". Many programs read that like an empty cell.',
    '1 text looks like a number. A spreadsheet may change it, for example 0123 to 123.',
    '4 cells begin with =, +, - or @. A spreadsheet may run them as a formula, which can be harmful when the data is not yours.',
    '1 text holds half of a character pair. It becomes the sign \ufffd.',
  ]);
  expect(hide).toEqual(['rows']);
  expect((await to('[{"=k":"=1+1","n":-5,"t":"\\t=1","w":"＝1","s":"a=1"}]', { harmless: true })).text).toBe("'=k,n,t,w,s\n'=1+1,-5,\"'\t=1\",'＝1,a=1\n");
});

test('the rows come from the list one would expect, and other documents still give a table', async () => {
  const wrapped = '{"page":1,"tags":["a","b","c","d"],"data":{"items":[{"n":1},{"n":2}]}}';
  const first = await to(wrapped);
  expect([first.text, first.now.rows, first.notes[0]]).toEqual(['n\n1\n2\n', '$.data.items', 'Only the list $.data.items is written. The rest of the document is left out.']);
  expect((await to(wrapped, { rows: '$' })).text).toBe('page,tags,data.items\n1,"[""a"",""b"",""c"",""d""]","[{""n"":1},{""n"":2}]"\n');
  expect((await to(wrapped, { rows: '$.tags', header: false })).text).toBe('a\nb\nc\nd\n');
  expect((await to('[[1,"a"],[2],7,{"value":8}]')).text).toBe('column1,column2,value,value_2\n1,a,,\n2,,,\n,,7,\n,,,8\n');
  // An empty cell alone in its row would be an empty line, which readers skip.
  expect((await to('[{"a":null},{},{"a":""}]')).text).toBe('a\n""\n""\n""\n');
  await expect(to('[]')).rejects.toThrow('This list is empty');
  await expect(to('[{}]')).rejects.toThrow('no values');
  await expect(to(`[{"a":[${'1,'.repeat(17000)}1]}]`, { nested: 'all' })).rejects.toThrow('more than 16,384 columns');
  // Very deep values do no harm.
  expect((await to(`[${'{"a":'.repeat(5000)}1${'}'.repeat(5000)}]`)).text.length).toBeGreaterThan(25000);
});

test('a file that was only looked at goes back as it was', async () => {
  for (const text of ['zip;name;n\r\n01234;"a;b";1,5\r\n94110;;2\r\n', 'Ann\t3\nBob\t\n', 'a,b\n1,"x\ny"\n']) {
    const { json, saving, notes } = await from(text, {}, { marked: true });
    const back = await to(json, saving);
    expect([back.text, back.notes], notes.join()).toEqual([`\ufeff${text}`, []]);
  }
});

test('a file that goes back keeps its columns, their order and their names', async () => {
  // text, options, an edit of the JSON, and what the file is then. Nothing of it is worth a question.
  const cases = [
    ['1,,Ann\n2,Q,Bob\n', { empty: 'out' }, ['Bob', 'Rob'], '1,,Ann\n2,Q,Rob\n'],
    ['id,middle,name\n1,,Ann\n2,Q,Bob\n', { empty: 'out' }, ['Bob', 'Rob'], 'id,middle,name\n1,,Ann\n2,Q,Rob\n'],
    ['id,middle,name\n1,,Ann\n2,,Bob\n', { empty: 'out' }, ['Bob', 'Rob'], 'id,middle,name\n1,,Ann\n2,,Rob\n'],
    ['a,b,c\n1,2\n3,4\n', {}, ['1', '9'], 'a,b,c\n9,2,\n3,4,\n'],
    ['a,,a\n1,2,3\n', {}, ['1', '9'], 'a,,a\n9,2,3\n'],
    // More cells than names: the line of names stays as short as it was.
    ['a,b\n1,2,3\n4,5\n', {}, ['5', '6'], 'a,b\n1,2,3\n4,6,\n'],
    ['id,code\n1,\n2,"5"\n', { empty: 'null' }, ['1', '9'], 'id,code\n9,\n2,"5"\n'],
    ['id,flag\n1,null\n2,true\n', { values: 'all' }, ['1', '9'], 'id,flag\n9,null\n2,true\n'],
    ['a,b\n', { header: 'yes' }, ['', ''], 'a,b\n'],
    // A column that a person renames keeps its place, and one that is taken out goes.
    ['a,b,c\n1,2,3\n', {}, ['"b"', '"new"'], 'a,new,c\n1,2,3\n'],
    ['a,b,c\n1,2,3\n', {}, ['"b": 2, ', ''], 'a,c\n1,3\n'],
  ];
  for (const [text, options, [was, now], want] of cases) {
    const { json, saving, kept } = await from(text, options), back = await to(json.replace(was, now), saving, options, kept);
    expect([back.text, back.notes.filter((n) => !/null\. /.test(n))], text).toEqual([want, []]);
  }
  // The name of the file stays too, unless another separator is chosen.
  const { json, saving, kept } = await from('a\tb\n1\t2\n');
  expect([(await to(json, saving, {}, kept)).end, (await to(json, { ...saving, separator: ';' }, {}, kept)).end, (await to('[{"a":1}]', { separator: '\t' })).end]).toEqual([undefined, 'csv', 'tsv']);
  expect((await to('12')).notes).toEqual(['The document is one single value, so there is one row.']);
});

test('a first row made to be slow is read at once', async () => {
  const start = performance.now();
  for (const first of ['a@.'.repeat(1e4), '1'.repeat(1e5), '1.'.repeat(5e4), 'a@a.'.repeat(1e4)]) await from(`${first} ,b\n1,2\n`);
  const { json } = await from(`${Array(16000).fill('a').join()}\n1\n`, { header: 'yes' });
  expect(json).toContain('{"a": 1}');
  expect((await from(`${Array(16000).fill('a').join()}\n${Array(16000).fill('1').join()}\n`)).json).toContain('"a_16000": 1}');
  expect(performance.now() - start).toBeLessThan(3000);
  // They still tell names from values.
  for (const [cell, is] of [['ann@example.org', 'no'], ['https://a.b/c', 'no'], ['1,234.50 %', 'no'], ['...', 'yes'], ['ann @ home', 'yes'], ['2024', 'yes']]) expect((await from(`"${cell}",b\n1,2\n`)).saving.header, cell).toBe(is === 'yes');
});
