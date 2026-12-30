// The rows of the tree, from core/tree.blood.
import { numbers, sure, words } from '../../stage/ask.js';

const EACH = 7;

// 0 begins or goes on after a change, 1 opens or closes `a`, 2 with all below it, 3 opens all above
// level `a`, 4 opens what hides `a`. Then how many rows there are, and the row of `value`.
export function turn(job, { what, a = 0, value = -1 }) {
  const { x, h } = job.engine;
  const size = sure(job, x.atlas_tree(h, what, a, 0));
  return { size, at: value < 0 ? -2 : x.atlas_tree(h, 5, value, 0) };
}

export function rows(job, { from, count }) {
  const { engine } = job, { lines } = engine.facts();
  sure(job, engine.x.atlas_tree(engine.h, 6, from, count));
  const n = numbers(engine, count * EACH), out = [];
  for (let k = 0; k < n.length; k += EACH) {
    const [value, depth, place, number, among, members, flags] = n.subarray(k, k + EACH);
    const name = words(engine, value, 0);
    // A key may be empty text, so what has none is told apart by its parent.
    const keyed = depth > 0 && ((v) => v.keyEnd > v.keyStart)(engine.value(value));
    out.push({ value, depth, place, among, members, flags, keyed, name: !depth ? '$' : keyed ? name : lines && depth === 1 ? `Line ${number.toLocaleString('en-GB')}` : `[${number}]`, text: words(engine, value, flags & 32768 ? 3 : 2, 120) });
  }
  return out;
}
export const parent = ({ engine }, { value }) => engine.value(value)?.parent ?? -1;
