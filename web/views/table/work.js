// The rows, the columns and the order of a table, from core/table.blood.
import { NONE, numbers, signs, sure, words } from '../../stage/ask.js';

const STEP = 20000;
const LISTS = 200, COLUMNS = 16384;

// Goes through one of the long works: 0 looking for lists, 1 reading, 2 sorting, 3 filtering.
async function through(job, what) {
  const { x, h } = job.engine;
  for (;;) {
    const share = sure(job, x.atlas_table_step(h, what, STEP));
    if (share === 2) return;
    await job.turn(share);
  }
}
const ask = (job, what, a = 0) => sure(job, job.engine.x.atlas_table_ask(job.engine.h, what, a));
const begin = (job, what, a, b = 0) => sure(job, job.engine.x.atlas_table_begin(job.engine.h, what, a, b));

// The lists that make good tables, the best first.
export async function lists(job) {
  begin(job, 0, 0);
  await through(job, 0);
  const n = numbers(job.engine, LISTS * 2), out = [];
  for (let k = 0; k < n.length; k += 2) out.push({ value: n[k], members: n[k + 1], path: job.engine.path(n[k]) });
  return out;
}

// Reads a table: of `value`, or of what lies at `path` when values have other numbers now.
export async function read(job, { value, path }) {
  const { engine } = job;
  if (path !== undefined) value = engine.resolve(path);
  if (value < 0 || value >= engine.facts().values) return null;
  begin(job, 1, value);
  await through(job, 1);
  ask(job, 0);
  const [rows, , , left] = numbers(engine, 4);
  ask(job, 1);
  const n = numbers(engine, COLUMNS * 5), columns = [];
  for (let k = 0; k < n.length; k += 5) {
    const [key, nth, most, filled, types] = n.subarray(k, k + 5), place = key === NONE;
    // `id` finds the column again after a change.
    const name = place ? (nth === NONE ? 'Value' : `[${nth}]`) : words(engine, key, 0, 80);
    columns.push({ name, id: `${place ? '' : `"${name}`}|${nth}`, again: !place && nth > 0, most, filled, types });
  }
  const { type } = engine.value(value);
  return { value, path: engine.path(value), rows, left, columns, keyed: type === 6, simple: type < 5, lines: engine.facts().lines && value === 0 };
}

const kept = (job) => { ask(job, 0); return numbers(job.engine, 4)[2]; };
export async function sort(job, { by, down }) { begin(job, 2, by, down ? 1 : 0); await through(job, 2); return kept(job); }
export async function filter(job, { text, col, how }) {
  const { engine } = job;
  sure(job, engine.give(text, (p, n) => engine.x.atlas_table_filter(engine.h, p, n, col, how)));
  await through(job, 3);
  return kept(job);
}

// Rows `from` on, with the columns from `first` on. `caps` says how many letters fit into each.
export function cells(job, { from, count, first, caps, keyed }) {
  const { engine } = job, wide = caps.length, each = wide + 2;
  sure(job, engine.x.atlas_table_cells(engine.h, from, count, first, wide));
  const n = numbers(engine, count * each), out = [];
  const seen = signs(engine, n.map((v, k) => (k % each === 1 ? NONE : v)));
  for (let k = 0; k < n.length; k += each) {
    const all = [];
    for (let c = 0; c < wide; c++) { const value = n[k + 2 + c]; all.push(value === NONE ? null : { value, flags: seen[k + 2 + c], text: words(engine, value, 1, caps[c]) }); }
    out.push({ value: n[k], flags: seen[k], number: n[k + 1], name: keyed ? words(engine, n[k], 0, 60) : null, first, cells: all });
  }
  return out;
}

// Where a value is: its position, its row and its column, or -1 for each. When it is not in this
// table, the nearest list around it.
export function find(job, { value }) {
  const { engine } = job, away = (n) => (n === undefined || n === NONE ? -1 : n);
  const there = ask(job, 2, value);
  if (there !== -2) { const [at, row, col] = numbers(engine, 3); return { at: away(at), row: away(row), col: away(col) }; }
  // The list itself is no place in it.
  return { row: -1, list: Math.max(-1, engine.x.atlas_table_ask(engine.h, 3, value)) };
}
export function around(job, { value }) { return Math.max(-1, job.engine.x.atlas_table_ask(job.engine.h, 3, value)); }
// Whether values still have the numbers that the table knows.
export const same = (job) => job.engine.x.atlas_table_ask(job.engine.h, 0, 0) !== -1;
