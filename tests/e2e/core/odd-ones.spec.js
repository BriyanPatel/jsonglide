// "Check the data" without a page: mistakes put into lists on purpose must be found and counted
// exactly, and lists without any must stay silent.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dice, read, root, start } from './lib.js';

const { Doc } = await import(join(root, 'web/doc.js'));
const { check } = await import(join(root, 'web/tools/odd-ones/work.js'));
const { formOf, lossOf, slip } = await import(join(root, 'web/tools/odd-ones/forms.js'));
const { shop } = await import(join(root, 'web/samples.js'));

const engine = await start();
async function look(data, job = {}) {
  const text = typeof data === 'string' ? data : JSON.stringify(data), facts = read(engine, text);
  expect([facts.ready, facts.broken]).toEqual([true, false]);
  const doc = new Doc(engine), { found } = await check({ doc, due: false, turn() {}, move: (x) => x, ...job });
  return found.map((f) => ({ say: f.line.map((p) => p.code ?? p).join(''), note: f.note, at: [...f.values].map((v) => doc.path(v)) }));
}
const says = async (data) => (await look(data)).map((f) => f.say);

// People as a shop would keep them, with what differs from one to the next for good reasons.
function people(n, seed = 1) {
  const { roll, pick } = dice(seed), two = (k) => String(k).padStart(2, '0');
  return Array.from({ length: n }, (_, i) => ({
    id: 1000 + i, name: `${pick(['Anna', 'Ben', 'Chloë', 'Dan', 'Eva'])} ${pick(['Berg', 'Costa', 'Díaz', 'Évora'])}`, email: `user${i}@example.com`, age: 18 + roll(60), price: roll(9000) / 100,
    joined: `20${10 + roll(14)}-${two(1 + roll(12))}-${two(1 + roll(28))}`, code: `${pick(['AB', 'CD', 'XY'])}-${1000 + roll(9000)}`, status: pick(['active', 'active', 'paused']), nick: roll(3) ? pick(['x', 'yy']) : null, tags: roll(4) ? ['new'] : [],
    address: { city: pick(['Rome', 'Oslo', 'Lima']), zip: String(10000 + roll(80000)) }, ...(roll(2) ? { note: 'Call back later' } : {}),
  }));
}

// Each of these puts one kind of mistake into a list, at the places given.
const mistakes = {
  missing: { put: (u) => { delete u.email; }, say: (n, of) => `${n} of ${of} users ${n > 1 ? 'have' : 'has'} no email` },
  typo: { put: (u) => { u.emial = u.email; delete u.email; }, say: (n, of) => `${n} of ${of} users ${n > 1 ? 'have' : 'has'} emial where the others have email`, at: '.emial' },
  type: { put: (u) => { u.price = String(u.price); }, say: (n, of) => `price is text in ${n} of ${of} users, a number in the others`, at: '.price' },
  null: { put: (u) => { u.name = null; }, say: (n, of) => `name is null in ${n} of ${of} users`, at: '.name' },
  empty: { put: (u) => { u.address.city = ''; }, say: (n, of) => `city is empty in ${n} of ${of} address objects`, at: '.address.city' },
  word: { put: (u) => { u.name = 'undefined'; }, say: (n, of) => `name is the text undefined in ${n} of ${of} users`, at: '.name' },
  day: { put: (u) => { u.joined = '2023-02-30'; }, say: (n, of) => `joined is a day that is not in the calendar in ${n} of ${of} users`, at: '.joined' },
  form: { put: (u) => { u.joined = 'last May'; }, say: (n, of) => `joined is not a date in ${n} of ${of} users, but it is one in the others`, at: '.joined' },
  mail: { put: (u) => { u.email = 'anna at example.com'; }, say: (n, of) => `email is not an e-mail address in ${n} of ${of} users, but it is one in the others`, at: '.email', once: true },
  far: { put: (u) => { u.age = 420; }, say: (n, of) => `age is far from the others in ${n} of ${of} users, which are between 18 and 77`, at: '.age', most: 5 },
  value: { put: (u) => { u.status = 'actve'; }, say: (n, of) => new RegExp(`^status is actve in ${n} of ${of} users, and active in [\\d,]+$`), at: '.status', most: 3 },
  below: { put: (u) => { u.price = -3; }, say: (n, of) => `price is below zero in ${n} of ${of} users`, at: '.price' },
};

test('mistakes put into a list are found, one by one, with exact counts and places', async () => {
  const { roll } = dice(20261230);
  for (const [name, { put, say, at = '', most = 12, once }] of Object.entries(mistakes)) {
    for (const size of [300, 3000]) {
      const users = people(size, roll(1e6)), where = new Set(), many = once ? 1 : 1 + roll(Math.min(most, size / 60));
      while (where.size < many) where.add(roll(size));
      for (const i of where) put(users[i]);
      const found = await look({ users });
      expect(found, `${name}: ${JSON.stringify(found)}`).toHaveLength(1);
      expect(found[0].say).toEqual(typeof say(1, '') === 'string' ? say(many, size.toLocaleString('en-GB')) : expect.stringMatching(say(many, size.toLocaleString('en-GB'))));
      expect(found[0].at).toEqual([...where].sort((a, b) => a - b).map((i) => `$.users[${i}]${at}`));
    }
  }
});

test('lists without a mistake stay silent', async () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) for (const size of [8, 40, 700]) expect(await says({ users: people(size, seed) }), `${size} people, seed ${seed}`).toEqual([]);
  expect(await says(shop(3000, 7))).toEqual([]);
  // Two kinds in one list: what a kind lacks is explained by its name.
  const mixed = Array.from({ length: 400 }, (_, i) => (i % 80 === 7 ? { type: 'group', name: `g${i}`, size: null } : { type: 'person', name: `p${i}`, size: i, email: `a${i}@b.org` }));
  expect(await says(mixed)).toEqual([]);
  // Populations: a few are far larger, as always.
  const { roll } = dice(5);
  expect(await says(Array.from({ length: 900 }, (_, i) => ({ town: `t${i}`, people: Math.round(1000 / (0.002 + roll(1e6) / 1e6)) })))).toEqual([]);
  // One in each of many places, now this and now that: a description, not a table.
  expect(await says({ parts: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`p${i}`, { kind: 'x', value: i === 3 ? 'text' : i, extra: i === 9 ? {} : { a: 1 } }])) })).toEqual([]);
  // Lines on a map: a first point and then small steps.
  expect(await says({ arcs: [Array.from({ length: 300 }, (_, i) => (i ? [i % 7 - 3, i % 5 - 2] : [4000, 9000]))] })).toEqual([]);
  // The empty list with which PHP writes an empty object, one or many, ids that only another list has too.
  expect(await says(Array.from({ length: 60 }, (_, i) => ({ meta: i === 4 ? [] : { a: i % 3 }, orders: [{ id: 1, n: i }, { id: 2, n: 5 }] })))).toEqual([]);
});

test('repeated keys and names, and texts that say the same in another spelling', async () => {
  const users = people(50).map((u) => JSON.stringify(u));
  // The same key, written with an escape, is not missing. The same id with an escape is the same.
  users[3] = users[3].replace('"email"', '"\\u0065mail"');
  users[9] = users[9].replace('"name"', '"name":"first","name"');
  users[30] = users[30].replace(/"name":"[^"]*"/, '"name":null');
  let found = await look(`{"users":[${users.join()}]}`);
  expect(found).toEqual([{ say: '1 value has a key that its object already has', note: 'Many programs keep only the last one.', at: ['$.users[9].name'] }, { say: 'name is null in 1 of 50 users', note: '', at: ['$.users[30].name'] }]);
  const list = (ids) => `[${ids.map((id) => `{"id":${id},"__proto__":1,"constructor":2}`).join()}]`;
  const ids = Array.from({ length: 30 }, (_, i) => `"k${i}"`);
  expect(await look(list(ids))).toEqual([]);
  ids[20] = '"\\u006b4"';
  ids[25] = '"k4"';
  ids[7] = '7';                  // a number is not the text of the same digits
  ids[8] = '"7"';
  found = await look(list(ids));
  expect(found.map((f) => f.say)).toEqual(['3 of 30 items share their id with another one', 'id is a number in 1 of 30 items, text in the others']);
  expect(found[0].at).toEqual(['$[4].id', '$[20].id', '$[25].id']);
});

test('rows of a table, lists in disguise and what several keys share', async () => {
  const rows = Array.from({ length: 200 }, (_, i) => [`r${i}`, i % 9, i * 0.5]);
  rows[14] = ['r14', 3];
  rows[90][1] = 'x';
  expect(await says({ rows })).toEqual(['Value 2 is text in 1 of 200 rows of rows, a number in the others', '1 of 200 rows of rows has 2 values, the others have 3']);
  const byName = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`user-${i}`, { email: `u${i}@b.org`, seen: i, a: i, b: i }]));
  delete byName['user-77'].email;
  expect(await says([...Array.from({ length: 60 }, (_, i) => `word ${i}`), null])).toEqual(['1 of 61 values is null']);
  byName['user-5'].a = byName['user-5'].b = null;
  byName['user-9'].emial = byName['user-9'].email;
  delete byName['user-9'].email;
  const found = await look({ byName });
  expect(found.map((f) => f.say)).toEqual(['1 of 200 items in byName has emial where the others have email', '1 of 200 items in byName has no email and no emial', 'a and b are null in 1 of 200 items in byName']);
  expect(found[2].at).toEqual(["$.byName['user-5'].a", "$.byName['user-5'].b"]);
});

test('numbers that JavaScript changes, against exact arithmetic', async () => {
  // Exact value of a decimal and of a double, as a fraction of whole numbers.
  const decimal = (raw) => { const [, sign, a, b = '', e = '0'] = raw.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/); const k = Number(e) - b.length, n = BigInt(sign + a + b); return k >= 0 ? [n * 10n ** BigInt(k), 1n] : [n, 10n ** BigInt(-k)]; };
  const same = ([a, b], [c, d]) => a * d === c * b;
  const wrong = [], { roll, pick } = dice(99), digits = (n) => Array.from({ length: n }, () => roll(10)).join('');
  for (let k = 0; k < 20000; k++) {
    const raw = `${pick(['', '-'])}${pick(['0', `${1 + roll(9)}${digits(roll(22))}`])}${roll(2) ? `.${digits(1 + roll(24))}` : ''}${roll(3) ? '' : `e${pick(['', '-', '+'])}${roll(30)}`}`;
    // Kept means: it is what JavaScript writes for it, or what that double is to as many digits.
    const x = Number(raw), kept = same(decimal(raw), decimal(String(x))) || (!raw.includes('e') && raw.replace(/^-?0*\.?0*|\./g, '').length <= 100 && same(decimal(raw), decimal(x.toFixed(raw.split('.')[1]?.length ?? 0).replace(/^(-?\d+)$/, (n) => (Math.abs(x) >= 1e21 ? String(BigInt(x)) : n)))));
    if (raw.includes('e') && !kept) continue;       // no simple second opinion for these
    if ((lossOf(raw) === '') !== kept) wrong.push(raw);
  }
  expect(wrong).toEqual([]);
  expect(['1e400', '-1e999', '1e-400', '0e999', '0.0', '-0', '1.500', '9007199254740993', '12345678901234567890', '1E400', '0.30000000000000004', '3.14159265358979323846'].map(lossOf)).toEqual(['far', 'far', 'far', '', '', '', '', 'whole', 'whole', 'far', '', 'fraction']);
  const found = await look('{"a":12345678901234567890,"b":[1e999,1.500],"c":3.14159265358979323846}');
  expect(found.map((f) => [f.say, f.note, f.at])).toEqual([
    ['1 whole number is too long for JavaScript', 'It would read 12345678901234567890 as 12345678901234567000.', ['$.a']],
    ['1 number is too large or too small for JavaScript', 'It would read 1e999 as Infinity.', ['$.b[0]']],
    ['1 number has more digits than JavaScript keeps', 'It would read 3.14159265358979323846 as 3.141592653589793.', ['$.c']],
  ]);
});

test('spelling and forms', () => {
  for (const [a, b] of [['emial', 'email'], ['first_name', 'firstName'], ['adress', 'address'], ['Email', 'email'], ['descripton', 'description']]) expect(slip(a, b), `${a} ${b}`).toBe(true);
  for (const [a, b] of [['line1', 'line2'], ['tag', 'tags'], ['id', 'ip'], ['text/csv', 'text/tsv'], ['Based on Toy', 'Based on TV'], ['start', 'end'], ['match', 'matches']]) expect(slip(a, b), `${a} ${b}`).toBe(false);
  expect(['2024-02-29', '2023-02-29', '1987-00-00', '2024-05-31T10:00:00Z', '2024-13-01', '10.0.0.255', '10.0.0.256', 'a@b.co', 'a@b', 'HTTP://x.y/z', 'https://x.y/a b', 'AB-1234', '12,5', '６'].map(formOf)).toEqual(['day', 'never', 'day', 'moment', 'never', 'ip', '9.9.9.9', 'mail', 'a@a', 'link', 'gap', 'A-9', 'number', '６']);
});

test('shapes that are hard to go through, and the stop', async () => {
  for (const text of ['7', '""', '[]', '{}', '[[],[],{},{}]', `${'['.repeat(5000)}${']'.repeat(5000)}`, `${'{"a":'.repeat(3000)}1${'}'.repeat(3000)}`]) expect(await says(text)).toEqual([]);
  expect(await says(`{${Array.from({ length: 5000 }, (_, i) => `"k${i}":${i % 3 ? i : i % 2 ? '[{"a":1}]' : '"x"'}`).join()}}`)).toEqual([]);
  // Every loop asks for its turn, and a stop in any of them ends the work.
  let turns = 0;
  await look({ users: people(200) }, { get due() { return true; }, turn() { turns++; } });
  for (const stop of [1, Math.floor(turns / 3), Math.floor(turns / 2), turns - 1]) {
    let left = stop;
    await expect(look({ users: people(200) }, { get due() { return true; }, async turn() { if (--left === 0) throw new Error('hand'); } })).rejects.toThrow('hand');
  }
});

test('two misspellings of one key are both named where a third thing has neither', async () => {
  const users = Array.from({ length: 60 }, (_, i) => ({ id: i, price: i % 7, tag: 'a' }));
  users[5] = { id: 5, pric: 1, tag: 'a' }; users[9] = { id: 9, pricx: 1, tag: 'a' }; delete users[20].price;
  expect(await look({ users })).toEqual([
    { say: '1 of 60 users has pric where the others have price', note: '', at: ['$.users[5].pric'] },
    { say: '1 of 60 users has pricx where the others have price', note: '', at: ['$.users[9].pricx'] },
    { say: '1 of 60 users has no price, no pric and no pricx', note: '', at: ['$.users[20]'] },
  ]);
});
