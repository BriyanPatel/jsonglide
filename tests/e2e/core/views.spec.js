// The tree and the table without a page: random documents against a plain and slow reference that
// knows nothing of how the core keeps rows, columns and order.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dice, maker, read, readString, root, start } from './lib.js';

const { Doc } = await import(join(root, 'web/doc.js'));
const tree = await import(join(root, 'web/views/tree/work.js'));
const table = await import(join(root, 'web/views/table/work.js'));
const ALL = 0xffffffff, BY_KEY = 0xfffffffe;

const engine = await start();
const job = { engine, turn() {}, finish() {} };
function document(text) { const facts = read(engine, text); expect([facts.ready, facts.broken]).toEqual([true, false]); return new Doc(engine); }

// The rows of a tree with these branches open.
function lay(doc, open) {
  const out = [], walk = (i, depth, place, among) => {
    const all = doc.type(i) > 4 ? [...doc.members(i)] : [];
    out.push({ value: i, depth, place, among, members: all.length, open: open.has(i) && all.length > 0, name: !depth ? '$' : doc.hasKey(i) ? readString(doc.rawKey(i)) : `[${place}]` });
    if (open.has(i)) all.forEach((k, n) => walk(k, depth + 1, n, all.length));
  };
  walk(0, 0, 0, 1);
  return out;
}
const branches = (doc) => Array.from({ length: doc.size }, (_, i) => i).filter((i) => doc.type(i) > 4 && [...doc.members(i)].length);

test('the tree lists what is open, whatever is folded, and finds every value in it', () => {
  const { roll, pick } = dice(4711), make = maker({ roll, pick });
  let documents = 0;
  while (documents < 140) {
    const doc = document(make.document()), all = branches(doc);
    if (all.length < 3) continue;
    documents++;
    const depth = (i) => { let n = 0; for (let k = doc.parent(i); k >= 0; k = doc.parent(k)) n++; return n; };
    tree.turn(job, { what: 0 });
    let open = new Set();
    for (let step = 0; step < 12; step++) {
      const i = pick(all), what = step ? pick([1, 1, 2, 3, 4]) : 3;
      let a = i;
      if (what === 1) { if (!open.delete(i)) open.add(i); }
      else if (what === 2) { const on = !open.has(i); for (const k of all) if (k >= i && k < doc.next(i)) if (on) open.add(k); else open.delete(k); }
      else if (what === 3) { a = roll(4); open = new Set(all.filter((k) => depth(k) < a)); }
      else { a = roll(doc.size); for (let k = doc.parent(a); k >= 0; k = doc.parent(k)) open.add(k); }
      const want = lay(doc, open), asked = roll(doc.size), { size, at } = tree.turn(job, { what, a, value: asked });
      expect(size).toBe(want.length);
      expect(at, 'the row of a value').toBe(want.findIndex((r) => r.value === asked) < 0 ? -2 : want.findIndex((r) => r.value === asked));
      const from = roll(size), count = 1 + roll(300), got = tree.rows(job, { from, count });
      // Letters that cannot be seen are shown in another way, so only plain names are compared.
      const plain = (name) => (/^[\w[\]$-]*$/.test(name) ? name : ''), line = (r, open, name) => [r.value, r.depth, r.place, r.among, r.members, open, name].join();
      expect(got.length).toBe(Math.min(count, size - from));
      expect(got.map((r, k) => line(r, (r.flags & 32768) > 0, plain(want[from + k].name) && r.name))).toEqual(want.slice(from, from + count).map((w) => line(w, w.open, plain(w.name))));
    }
  }
});

test('what is open stays open when the text changes around it', () => {
  document('{"a":{"x":[1,2]},"b":{"y":{"z":1}},"c":[[1],[2]]}');
  tree.turn(job, { what: 0 });
  tree.turn(job, { what: 3, a: 1 });
  const doc = new Doc(engine), at = (path) => engine.resolve(path);
  tree.turn(job, { what: 1, a: at('$.b') });
  tree.turn(job, { what: 1, a: at('$.c') });
  tree.turn(job, { what: 1, a: at('$.c[1]') });
  expect(doc.size).toBe(13);
  engine.retype('{"new":{"q":1},"b":{"more":0,"y":{"z":1}},"c":[[1],[2]],"a":{"x":[1,2]}}', 0);
  while (engine.readOn(1e6, 0) < 2);
  // Whoever still holds rows of the old text is told so.
  expect(() => tree.rows(job, { from: 0, count: 5 })).toThrow('changed');
  const { size } = tree.turn(job, { what: 0 });
  expect(tree.rows(job, { from: 0, count: size }).map((r) => r.name)).toEqual(['$', 'new', 'b', 'more', 'y', 'c', '[0]', '[1]', '[0]', 'a']);
});

// A number as sign, digits and power, compared through whole numbers of any size.
function exact(raw) {
  const [, sign, whole, part = '', power = '0'] = raw.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  return BigInt(whole + part) * 10n ** BigInt(Number(power) - part.length + 1100) * (sign ? -1n : 1n);
}
const SORTS = [3, 4, 1, 2, 0];     // number, text, false, true, null; then lists and objects by size
function against(doc, a, b) {
  const [x, y] = [a, b].map((i) => Math.min(5, SORTS.indexOf(doc.type(i)) < 0 ? 5 : SORTS.indexOf(doc.type(i))));
  if (x !== y) return x - y;
  if (x === 0) { const [p, q] = [exact(doc.raw(a)), exact(doc.raw(b))]; return p < q ? -1 : p > q ? 1 : 0; }
  if (x === 1) { const [p, q] = [a, b].map((i) => readString(doc.raw(i)).toLowerCase()); return p < q ? -1 : p > q ? 1 : 0; }
  return x === 5 ? [...doc.members(a)].length - [...doc.members(b)].length : 0;
}

test('a table keeps every value, sorts exactly, filters and finds, on nasty lists', async () => {
  const { roll, pick } = dice(1234), make = maker({ roll, pick });
  const word = () => `"${Array.from({ length: roll(4) }, () => pick(['a', 'B', 'b', 'z', '1', '10', ' '])).join('')}"`;
  const some = () => pick([make.number, make.number, word, word, () => pick(['true', 'false', 'null', '[]', '[1,[2]]', '{"a":1}', '5', '5.0', '50e-1', '-0'])])();
  const member = () => pick([() => `{${Array.from({ length: roll(6) }, () => `"${pick(['a', 'a', 'b', 'c', '\\u0061', 'd d'])}":${some()}`).join(',')}}`, () => `{"a":${some()}}`, () => `{"a":${some()},"b":${some()}}`, some])();
  for (let round = 0; round < 700; round++) {
    const keyed = roll(4) === 0, doc = document(`{"list":${keyed ? '{' : '['}${Array.from({ length: 1 + roll(40) }, (_, i) => `${keyed ? `"${pick(['k', 'm'])}${roll(30)}":` : ''}${member()}`).join(',')}${keyed ? '}' : ']'}}`);
    const t = await table.read(job, { path: '$.list' }), rows = [...doc.members(1)];
    // Which column a member belongs to, by its key and how often that came before in the same row.
    const want = new Map(), cells = rows.map((r) => {
      const seen = new Map(), out = new Map();
      if (doc.type(r) < 5 || (doc.type(r) === 5 && doc.next(r) === r + 1)) out.set('|4294967295', r);
      else for (const [n, k] of [...doc.members(r)].entries()) { const name = doc.hasKey(k) ? readString(doc.rawKey(k)) : null, nth = name === null ? n : seen.get(name) ?? 0; seen.set(name, nth + 1); out.set(`${name === null ? '' : `"${name}`}|${nth}`, k); }
      for (const id of out.keys()) if (!want.has(id)) want.set(id, want.size);
      return out;
    });
    expect(t.rows).toBe(rows.length);
    expect(t.columns.map((c) => c.id)).toEqual([...want.keys()]);
    const show = () => table.cells(job, { from: 0, count: 100, first: 0, caps: t.columns.map(() => 40), keyed });
    const expected = (order) => order.map((r) => t.columns.map((c) => cells[r].get(c.id) ?? null));
    const is = (order, why) => { const got = show(); expect(got.map((r) => r.value), why).toEqual(order.map((r) => rows[r])); expect(got.map((r) => r.cells.map((v) => v?.value ?? null)), why).toEqual(expected(order)); };
    const all = rows.map((_, i) => i);
    is(all, 'in order');
    if (!t.columns.length) continue;
    const by = roll(t.columns.length), id = t.columns[by].id, down = roll(2) === 1;
    const sorted = all.toSorted((a, b) => { const [x, y] = [a, b].map((r) => cells[r].get(id)); return x === undefined || y === undefined ? (x === undefined) - (y === undefined) : against(doc, x, y) * (down ? -1 : 1); });
    expect(await table.sort(job, { by, down })).toBe(rows.length);
    is(sorted, `sorted ${doc.raw(1)} by ${id} ${down}`);
    // The filter keeps the order. In all columns it looks at simple values however deep, and at the name of a row.
    const letters = pick(['a', 'b', '1', '5', 'tr', 'z1', '0.']), inside = (i) => { for (let k = i; k < doc.next(i); k++) if (doc.type(k) < 5 && (doc.type(k) === 4 ? readString(doc.raw(k)) : doc.raw(k)).toLowerCase().includes(letters)) return true; return false; };
    let left = sorted.filter((r) => inside(rows[r]) || (keyed && doc.key(rows[r]).includes(letters)));
    expect(await table.filter(job, { text: letters, col: ALL, how: 0 })).toBe(left.length);
    is(left, `with ${letters} in ${doc.raw(1)}`);
    const five = exact('5'), how = 1 + roll(6), keeps = (v) => { if (v === undefined || doc.type(v) !== 3) return how === 2; const x = exact(doc.raw(v)); return [x === five, x !== five, x < five, x <= five, x > five, x >= five][how - 1]; };
    left = sorted.filter((r) => keeps(cells[r].get(id)));
    await table.filter(job, { text: '5', col: by, how });
    is(left, `how ${how} than 5 in ${id} of ${doc.raw(1)}`);
    // Every value is found where it is, or told to be hidden.
    const asked = 2 + roll(doc.size - 2), row = rows.findLastIndex((r) => r <= asked);
    const found = table.find(job, { value: asked });
    expect([found.at, found.row]).toEqual([left.indexOf(row), row]);
    if (asked !== rows[row]) expect([...cells[row]].find(([, k]) => k <= asked && doc.next(k) > asked)[0]).toBe(t.columns[found.col].id);
    if (keyed) { await table.filter(job, { text: '', col: ALL, how: 0 }); await table.sort(job, { by: BY_KEY, down: false }); is(all.toSorted((a, b) => (doc.key(rows[a]) < doc.key(rows[b]) ? -1 : doc.key(rows[a]) > doc.key(rows[b]) ? 1 : 0)), 'by key'); }
  }
});

test('the lists offered are lists of things, the longest first', async () => {
  document(JSON.stringify({ few: [{ a: 1 }, { a: 2 }], numbers: [1, 2, 3, 4, 5, 6, 7], points: [[1, 2], [3, 4], [5, 6]], byId: { u1: { n: 1, m: 2 }, u2: { n: 3, m: 4 } }, many: { deep: [{ a: 1, in: [{ z: 1 }] }, { a: 2 }, { b: 3 }, { b: 4 }] }, one: { x: { a: 1 }, y: 2 } }));
  expect((await table.lists(job)).map((l) => `${l.path} ${l.members}`)).toEqual(['$.many.deep 4', '$.few 2', '$.many.deep[0].in 1', '$.byId 2', '$.points 3']);
  // From a value inside, the nearest one.
  const near = (path) => { const v = table.around(job, { value: engine.resolve(path) }); return v < 0 ? null : engine.path(v); };
  expect(['$.many.deep[0].in[0].z', '$.many.deep[3]', '$.numbers[2]', '$.byId.u2.n', '$.points[1][0]'].map(near)).toEqual(['$.many.deep[0].in', '$.many.deep', null, '$.byId', '$.points']);
});

test('a million rows with a wide row among them', async () => {
  test.setTimeout(90_000);
  const { roll } = dice(5), n = 1_000_000, seen = [];
  const rows = Array.from({ length: n }, (_, i) => { const v = roll(1e9); seen.push(v); return i === 777_777 ? `{"id":${i},"v":${v},${Array.from({ length: 20_000 }, (_, k) => `"c${k}":${k}`).join()}}` : `{"id":${i},"v":${v}}`; });
  document(`[${rows.join()}]`);
  const t = await table.read(job, { value: 0 });
  // The core keeps 16,384 columns and counts the values that have none.
  expect([t.rows, t.columns.length, t.left]).toEqual([n, 16_384, 20_002 - 16_384]);
  let longest = 0, last = performance.now();
  await table.sort({ ...job, turn() { const now = performance.now(); longest = Math.max(longest, now - last); last = now; } }, { by: 1, down: false });
  const order = seen.toSorted((a, b) => a - b), at = (from) => table.cells(job, { from, count: 3, first: 0, caps: [20, 20], keyed: false }).map((r) => Number(r.cells[1].text));
  for (const from of [0, 1, 333_333, n - 3]) expect(at(from)).toEqual(order.slice(from, from + 3));
  expect(longest, 'milliseconds that the worker is held').toBeLessThan(250);
  expect(await table.filter(job, { text: '500000000', col: 1, how: 3 })).toBe(order.findIndex((v) => v >= 5e8));
  // The tree of it, with everything open, and a place near its end.
  tree.turn(job, { what: 0 });
  const { size, at: row } = tree.turn(job, { what: 3, a: 9, value: engine.resolve('$[999999].v') });
  expect([size, row]).toEqual([1 + n * 3 + 20_000, n * 3 + 20_000]);
  expect(tree.rows(job, { from: row, count: 9 }).map((r) => [r.name, r.text, r.place])).toEqual([['v', String(seen.at(-1)), 1]]);
});
