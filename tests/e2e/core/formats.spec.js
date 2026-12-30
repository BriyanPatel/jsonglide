// What the page itself does with the start of a file, before a worker has it: it must never take long.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { root } from './lib.js';

const folder = join(root, 'web/formats');
const formats = await Promise.all(readdirSync(folder).filter((f) => f.endsWith('.js')).map(async (f) => (await import(join(folder, f))).format));

test('no start of a file holds up the page while its format is found', () => {
  const comment = '<!-- a -->\n', bits = ['<!-- a -->', '<!--', '-->', '-', '- ', ' ', '\n', '\t', ',', '"', '""', '"a"', "'", ':', ': ', 'a:', '#', '\\', '[', '{', '{"', '<', '<a ', '%', ';', '|', '/', '0', 'x', ', ', '":', '"a": , '];
  const heads = [comment.repeat(32) + 'hello', comment.repeat(32) + '{"a":1}', comment.repeat(32) + '<html>'];
  for (const a of bits) for (const b of ['', ...bits]) heads.push((a + b).repeat(Math.ceil(16384 / (a + b).length)), `"a": 1\n"a":${(a + b).repeat(3000)}x\n`);
  let longest = 0, worst = '';
  for (const head of heads) {
    const start = performance.now();
    for (const f of formats) f.fits(head.slice(0, 16384), false);
    const took = performance.now() - start;
    if (took > longest) { longest = took; worst = head.slice(0, 40); }
  }
  // Wide, for a busy computer: what this keeps away took from many seconds to for ever.
  expect(longest, JSON.stringify(worst)).toBeLessThan(1000);
  // And it still knows XML by what follows the comments.
  const { fits } = formats.find((f) => f.id === 'xml');
  expect([`${comment}  ${comment}<a b="1">`, `${comment}<html>`, '<!-- a', `${comment}<!-- <a> -->`, '<a:b/>', `${comment}<!DOCTYPE a>`, '<!DOCTYPE html>'].map((t) => fits(t, true))).toEqual([0.8, 0, 0, 0, 0.8, 0, 0]);
});
