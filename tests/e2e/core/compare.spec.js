// The comparison against a reader, an equality and a patch program of its own, which know nothing
// of the core. Numbers are never turned into JavaScript numbers here either.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dice, encode, maker, read, readString, root, start } from './lib.js';

const { Comparison } = await import(join(root, 'web/tools/compare/pair.js'));
const { places, slide } = await import(join(root, 'web/guest.js'));
const wasm = readFileSync(join(root, 'build/parts/compare.wasm'));
const NONE = 0xffffffff;

// ---- the other side: { t: '{' | '[' | 'n' | 's' | 'w', … }, numbered in reading order

function parse(text) {
  let at = 0, n = 0;
  const token = /[ \n\r\t]*(?:([{}[\],:])|("(?:[^"\\]|\\.)*")|(-?\d[\d.eE+-]*)|(true|false|null))/gsy;
  const next = () => { token.lastIndex = at; const m = token.exec(text); at = token.lastIndex; return m; };
  const peek = () => { while (' \n\r\t'.includes(text[at])) at++; return text[at]; };
  const value = () => {
    const [, sign, word, number, name] = next(), i = n++;
    if (word) return { t: 's', i, v: readString(word), raw: word };
    if (number) return { t: 'n', i, raw: number };
    if (name) return { t: 'w', i, raw: name };
    const all = [], end = sign === '{' ? '}' : ']';
    if (peek() === end) { next(); return { t: sign, i, all }; }
    for (;;) {
      const key = sign === '{' ? readString(next()[2]) : null;
      if (key !== null) next();
      all.push({ key, v: value() });
      if (next()[1] === end) return { t: sign, i, all };
    }
  };
  return value();
}

// The amount of a number, exactly: its digits without the noughts at the ends, and where they stand.
function amount(raw) {
  const [, sign, whole, part = '', power = '0'] = raw.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  const digits = (whole + part).replace(/^0+/, ''), cut = digits.replace(/0+$/, '');
  return cut ? `${sign}${cut}e${BigInt(power) - BigInt(part.length) + BigInt(digits.length - cut.length)}` : '0';
}
// One text for everything that counts as equal. Keys in any order, equal keys in theirs.
function same(v, exact) {
  if (v.t === 'n') return exact ? v.raw : amount(v.raw);
  if (v.t === 's') return JSON.stringify(v.v);
  if (v.t === 'w') return v.raw;
  const all = v.all.map((m) => [m.key, same(m.v, exact)]);
  if (v.t === '{') all.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return v.t + all.map(([k, x]) => (k === null ? x : `${JSON.stringify(k)}:${x}`)).join() + (v.t === '{' ? '}' : ']');
}

// RFC 6902 as it stands there. A name that is there twice has no address.
function apply(doc, patch) {
  const copy = (v) => (v.all ? { ...v, all: v.all.map((m) => ({ key: m.key, v: copy(m.v) })) } : { ...v });
  const top = { t: '[', all: [{ key: null, v: copy(doc) }] };
  const find = (box, name, more) => {
    if (box === top) return 0;
    if (box.t === '[') {
      if (name === '-') return box.all.length;
      if (!/^(0|[1-9]\d*)$/.test(name) || Number(name) >= box.all.length + more) throw new Error(`no item ${name}`);
      return Number(name);
    }
    if (box.t !== '{') throw new Error('not a list or an object');
    const at = box.all.flatMap((m, i) => (m.key === name ? [i] : []));
    if (at.length > 1 || (!at.length && !more)) throw new Error(`the name ${name} is there ${at.length} times`);
    return at[0] ?? -1;
  };
  const walk = (path) => {
    if (path !== '' && path[0] !== '/') throw new Error(`bad pointer ${path}`);
    const names = ['', ...path.split('/').slice(1)].map((s) => { if (/~(?![01])/.test(s)) throw new Error(`bad pointer ${path}`); return s.replaceAll('~1', '/').replaceAll('~0', '~'); });
    let box = top;
    names.slice(0, -1).forEach((name, i) => { box = box.all[i ? find(box, name, 0) : 0].v; });
    return [names.length > 1 ? box : top, names.at(-1)];
  };
  const take = (path) => { const [box, name] = walk(path); return box.all.splice(find(box, name, 0), 1)[0].v; };
  const add = (path, v) => {
    const [box, name] = walk(path), at = find(box, name, 1);
    if (box.t === '[') box.all.splice(at, 0, { key: null, v }); else if (at < 0) box.all.push({ key: name, v }); else box.all[at] = { key: name, v };
  };
  for (const op of patch.all) {
    const o = Object.fromEntries(op.v.all.map((m) => [m.key, m.v]));
    if (o.op.v === 'add') add(o.path.v, copy(o.value));
    else if (o.op.v === 'remove') take(o.path.v);
    else if (o.op.v === 'replace') { const [box, name] = walk(o.path.v); box.all[find(box, name, 0)].v = copy(o.value); }
    else if (o.op.v === 'move') add(o.path.v, take(o.from.v));
    else throw new Error(`unknown step ${o.op.v}`);
  }
  return top.all[0].v;
}

// ---- the part under test

const c = await Comparison.start(wasm);
function compare(a, b, wish = {}) {
  c.load(0, encode(a));
  c.load(1, encode(b));
  return again(wish);
}
function again(wish) {
  c.begin(wish);
  let s;
  while ((s = c.step(5000)) < 2);
  expect(s, 'both can be read').toBe(2);
  const [kinds, at, was, is] = [0, 1, 2, 3].map((n) => [...c.column(n)]);
  return { facts: c.facts(), merged: c.textOf(0), all: kinds.map((k, i) => ({ kind: { 1: '+', 2: '-', 4: '~' }[k], at: at[i], old: was[i], new: is[i] })) };
}
function patch() { let s; while ((s = c.patchStep(5000)) < 2); expect(s, 'the proof').toBe(2); return c.textOf(1); }
const lines = (r) => r.all.map((d) => `${d.kind} ${d.new === NONE ? c.path(0, d.old) : c.path(1, d.new)}${d.old === NONE ? '' : ` ${c.raw(0, d.old)}`}${d.new === NONE ? '' : ` > ${c.raw(1, d.new)}`}`);

// Everything that must hold for any two documents.
function hold(a, b, wish, r) {
  const old = parse(a), fresh = parse(b), exact = wish.exact ?? false, equal = same(old, exact) === same(fresh, exact);
  expect(r.all.length === 0 && !r.facts.moved, 'no differences exactly when they are equal').toBe(equal);
  expect(same(apply(old, parse(patch())), exact), 'the patch gives the new document').toBe(same(fresh, exact));
  // The map without what is only in one of them is the other one.
  const map = new Map(r.all.map((d) => [d.at, d])), olds = new Map(), walk = (v) => { olds.set(v.i, v); v.all?.forEach((m) => walk(m.v)); };
  walk(old);
  const only = (v, gone) => {
    const d = map.get(v.i);
    if (d?.kind === '~' && gone === '+') return olds.get(d.old);
    return v.all ? { ...v, all: v.all.filter((m) => map.get(m.v.i)?.kind !== gone).map((m) => ({ key: m.key, v: only(m.v, gone) })) } : v;
  };
  const whole = parse(r.merged);
  expect(same(only(whole, '-'), true), 'the map without what was removed').toBe(same(fresh, true));
  if (!r.facts.moved) expect(same(only(whole, '+'), exact), 'the map without what was added').toBe(same(old, exact));
}

// ---- tests

const items = (n, more = (i) => ({ i })) => Array.from({ length: n }, (_, i) => more(i));
const text = (v) => JSON.stringify(v);

test('each difference is told once and in the right place', () => {
  const people = items(400, (i) => ({ name: `n${i}`, at: { x: i * 7 % 31, y: i % 13 }, tags: ['a', `t${i % 5}`] }));
  const said = (a, b, wish) => { const r = compare(typeof a === 'string' ? a : text(a), typeof b === 'string' ? b : text(b), wish); return lines(r); };
  // One item put in, one taken out, one changed: three differences in four hundred items, by any way.
  const changed = structuredClone(people);
  changed.splice(100, 0, { name: 'new', at: { x: 1, y: 1 }, tags: [] });
  changed.splice(300, 1);
  changed[350].at.x = 99;
  for (const by of [0, 2]) {
    const r = compare(text(people), text(changed), { by });
    expect(lines(r).map((l) => l.slice(0, 14)), `by ${by}`).toEqual(['+ $[100] > {"n', '- $[299] {"nam', '~ $[350].at.x ']);
    expect(r.facts.name, 'lists matched by name').toBe(by === 0 ? 1 : 0);
  }
  // Without a name to go by, and with neighbours that are nearly alike.
  const rows = items(60, (i) => ({ kind: 'row', v: i, w: i % 3 })), moved = structuredClone(rows);
  moved.unshift({ kind: 'row', v: 777, w: 0 });
  moved[31].w = 9;
  expect(said(rows, moved)).toEqual(['+ $[0] > {"kind":"row","v":777,"w":0}', '~ $[31].w 0 > 9']);
  expect(said([5, 5, 5, 6], [5, 5, 6])).toEqual(['- $[2] 5']);
  // By a key the order does not count, by place it does.
  const a = [{ id: 1, v: 1 }, { id: 2, v: 2 }, { id: 3, v: 3 }], b = [{ id: 3, v: 3 }, { id: 1, v: 5 }, { id: 2, v: 2 }];
  expect(said(a, b)).toEqual(['~ $[1].v 1 > 5']);
  expect(c.facts().moved).toBe(1);
  expect(said(a, b, { by: 2 }).length).toBeGreaterThan(1);
  // A key a person asks for, also where an id would say something else. Where it is there twice, the place counts.
  expect(said('[{"id":1,"sku":"x"},{"id":2,"sku":"y"}]', '[{"id":2,"sku":"x"},{"id":1,"sku":"y"}]', { by: 1, key: 'sku' })).toEqual(['~ $[0].id 1 > 2', '~ $[1].id 2 > 1']);
  said('[{"sku":1},{"sku":1}]', '[{"sku":1}]', { by: 1, key: 'sku' });
  expect([c.facts().asked, c.facts().without]).toEqual([0, 1]);
  // 1 and 1.0 are one id. A text and a number are not.
  expect(said('[{"id":1,"v":0},{"id":2}]', '[{"id":2},{"id":1.0,"v":1}]')).toEqual(['~ $[1].v 0 > 1']);
  expect(said('{"b":1,"a":2}', '{ "a": 2, "b": 1 }')).toEqual([]);
  expect(said('{"\\u0061":1}', '{"a":"1"}')).toEqual(['~ $.a 1 > "1"']);
  expect(said('{"a":1,"a":2,"b":0}', '{"a":2,"b":0}')).toEqual(['- $.a 1']);
  expect(said('[1]', '{"0":1}')).toEqual(['~ $ [1] > {"0":1}']);
});

test('numbers are compared as they are written or by their amount, never as floats', () => {
  const pairs = [['1', '1.0', true], ['1500', '1.5e3', true], ['-0', '0.00', true], ['100e-2', '1', true], ['12345678901234567890', '12345678901234567891', false], ['0.1', '0.1000000000000000055511151231257827', false], ['1e400', '1e401', false], ['1e-400', '0', false], ['-1', '1', false], ['0e9', '0', true]];
  for (const [a, b, equal] of pairs) {
    const r = compare(`{"x":${a}}`, `{"x":${b}}`);
    expect(r.all.length, `${a} and ${b}`).toBe(equal ? 0 : 1);
    expect(r.facts.rewritten, `${a} and ${b}`).toBe(equal ? 1 : 0);
    expect(again({ exact: true }).all.length, `${a} and ${b} as written`).toBe(1);
    expect(again({}).all.length).toBe(equal ? 0 : 1);
  }
  compare('{"a":[1.500],"n":12345678901234567890}', '{"a":[1.500,12345678901234567891.50],"n":1E+2}');
  expect(patch()).toContain('12345678901234567891.50');
});

test('a mistake is told for the file it is in, and a mark at the start is no mistake', () => {
  c.load(0, encode('{"a":1}'));
  c.load(1, encode('{"a":1,\n "b":}'));
  c.begin({});
  let s;
  while ((s = c.step(1000)) < 2);
  expect([s, c.facts().bad, c.facts().line, c.facts().column]).toEqual([3, 1, 2, 6]);
  expect(c.textOf(3)).not.toBe('');
  expect(compare('\ufeff{"a":1}', '{"a":1}').all).toEqual([]);
});

test('items on the map of both keep the place they have in their own file, and come from where they were', async () => {
  const old = { l: items(9, (i) => ({ id: i, v: [i] })) }, fresh = structuredClone(old);
  fresh.l.splice(2, 1);
  fresh.l.splice(5, 0, { id: 50, v: [] });
  fresh.l[7].v = [70];
  const r = compare(text(old), text(fresh)), [home, map] = [await start(), await start()];
  read(home, text(old));
  read(map, r.merged);
  places(map, c.column(4));
  for (const d of r.all) {
    const path = d.new === NONE ? c.path(0, d.old) : c.path(1, d.new);
    expect(map.path(d.at)).toBe(path);
    if (d.new !== NONE) expect(map.resolve(path), `${path} leads to the new one`).toBe(d.at);
  }
  const was = c.column(6), last = r.merged.length && map.resolve('$.l[8]'), rect = (e, v) => { e.frame(0); return e.rect(v); };
  expect(home.path(was[last])).toBe('$.l[8]');
  // Its opening flight is over, however young this process is.
  home.frame(1e7);
  slide(home, map, (v) => was[v]);
  const [a, b] = [rect(home, was[last]), rect(map, last)];
  expect([b.x, b.y].map(Math.round), 'a card starts where it was').toEqual([a.x, a.y].map(Math.round));
});

test('the patch and the map are right for documents of any kind', () => {
  test.setTimeout(90_000);
  const { roll, pick } = dice(20261), { value } = maker({ roll, pick }), start = performance.now();
  const show = (v) => (v.all ? v.t + v.all.map((m) => pick(['', ' ', '\n']) + (m.key === null ? '' : `${JSON.stringify(m.key)}:`) + show(m.v)).join() + (v.t === '{' ? '}' : ']') : v.raw);
  // Changes of the kind people make, a few at a time.
  const change = (v) => {
    if (!v.all) return roll(3) ? parse(value(5)) : v.t === 'n' && !/[.e]/i.test(v.raw) ? { ...v, raw: `${v.raw}.0` } : v;
    const all = v.all.slice(), i = roll(all.length || 1), some = () => ({ key: v.t === '{' ? pick(['id', 'a/b', '~0', '', 'k1', 'k2']) : null, v: parse(value(4)) });
    const what = roll(9);
    if (what === 0 || !all.length) all.splice(roll(all.length + 1), 0, some());
    else if (what === 1) all.splice(i, 1);
    else if (what === 2) all.push(...all.splice(i, 1));
    else if (what === 3) all.splice(i, 0, all[roll(all.length)]);
    else if (what === 4) all.reverse();
    else all[i] = { ...all[i], v: change(all[i].v) };
    return { ...v, all };
  };
  const withIds = () => `{"list":[${Array.from({ length: 1 + roll(9) }, (_, i) => `{"id":${roll(9) ? i : `"${i}"`},"v":${value(5)}}`).join()}]}`;
  let runs = 0, moved = 0, repeated = 0, keyed = 0;
  while (performance.now() - start < 20_000 || runs < 1000) {
    const a = roll(3) ? value(3) : withIds();
    let v = parse(a);
    for (let k = roll(5); k > 0; k--) v = change(v);
    const b = roll(12) ? show(v) : value(3), wish = { exact: roll(2) === 0, by: pick([0, 0, 1, 2]), key: pick(['id', 'v', 'name']) };
    try {
      const r = compare(a, b, wish);
      hold(a, b, wish, r);
      moved += r.facts.moved > 0;
      keyed += r.facts.id + r.facts.asked > 0;
      repeated += c.facts().whole > 0;
      // The other way round holds too, with the numbers that are there already.
      if (roll(4) === 0) { c.swap(); hold(b, a, wish, again(wish)); }
    } catch (error) { error.message += `\nold: ${a}\nnew: ${b}\n${JSON.stringify(wish)}`; throw error; }
    runs++;
  }
  // The dice did reach the hard kinds.
  expect(Math.min(moved, keyed, repeated), `${runs} pairs: ${moved} moved, ${keyed} by a key, ${repeated} with repeated keys`).toBeGreaterThan(5);
});
