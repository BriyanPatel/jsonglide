// What tools and formats read the document with, against the core's own answers, one value at a time.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { decode, encode, read, root, start } from './lib.js';

const { Doc, unreadable } = await import(join(root, 'web/doc.js'));
const { shop } = await import(join(root, 'web/samples.js'));

test('every value reads the same as from the core', async () => {
  const engine = await start();
  const tricky = '{"a\\n":1.500,"":{"x":[],"x":{}},"\\u00e9":["\\ud83d\\ude00",null,true,false,-0,12345678901234567890],"é":"ü"}';
  for (const text of [tricky, '7', '[]', shop(300, 7)]) {
    read(engine, text);
    const doc = new Doc(engine);
    expect(doc.size).toBe(engine.facts().values);
    for (let i = 0; i < doc.size; i++) {
      const v = engine.value(i);
      expect([doc.type(i), doc.parent(i), doc.hasKey(i)], `value ${i}`).toEqual([v.type, i ? v.parent : -1, v.keyEnd > v.keyStart]);
      expect(doc.raw(i)).toBe(text === tricky || i ? decode(encode(text).subarray(v.start, v.end)) : text.trim());
      if (v.type >= 5) expect([...doc.members(i)].length).toBe(v.members);
    }
  }
  read(engine, tricky);
  const doc = new Doc(engine);
  expect([...doc.members(0)].map((i) => doc.key(i))).toEqual(['a\n', '', 'é', 'é']);
  expect([doc.raw(1), doc.rawKey(1), doc.text(6), doc.raw(11)]).toEqual(['1.500', '"a\\n"', '\u{1f600}', '12345678901234567890']);
});

test('marks reach what is folded away, and go', async () => {
  const engine = await start();
  read(engine, shop(300, 7));
  engine.camera(0, 1000, 800, 1);
  // The styles of all boxes, near the end of time so that nothing moves any more.
  let now = 1e6;
  const styles = () => { const { boxes, boxCount } = engine.frame(now += 1e4); return Array.from({ length: boxCount }, (_, i) => boxes[i * 8 + 5] % 64); };
  const marked = (all) => all.filter((s) => s >= 32 && s < 48).length;
  const before = styles();
  expect(marked(before)).toBe(0);
  engine.marksPut(Uint32Array.of(engine.facts().values - 1), 1);
  engine.marksShow();
  expect(marked(styles())).toBeGreaterThan(0);
  // Folded to one card, that card still says that something is below it.
  engine.fold(2, 1);
  expect(marked(styles())).toBeGreaterThan(0);
  engine.fold(2, 0xffffffff);
  // Numbers that no value has do no harm.
  engine.marksPut(Uint32Array.of(0xffffffff, engine.facts().values), 8);
  engine.marksShow();
  engine.marksClear();
  expect(styles()).toEqual(before);
});

test('a place that cannot be read is told by line and column', () => {
  const at = (text, byte) => { const { fault } = unreadable('No', encode(text), byte); return [fault.line, fault.column, fault.lines.map((l) => [l.line, l.text, l.mark])]; };
  expect(at('', 0)).toEqual([1, 1, [[1, '', 0]]]);
  expect(at('a\r\nüb\nc', 5)).toEqual([2, 2, [[1, 'a', -1], [2, 'üb', 1], [3, 'c', -1]]]);
  expect(at('a\n\n\nb', 99)[0]).toBe(4);
  expect(at('a\n', 2).slice(0, 2)).toEqual([2, 1]);
  const long = unreadable('No', encode('x'.repeat(5000)), 3000).fault;
  expect([long.column, long.lines[0].mark, long.lines[0].cut]).toEqual([3001, 60, true]);
  expect(unreadable('No').fault).toBeUndefined();
});
