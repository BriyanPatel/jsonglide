// The comparison in the worker. It stays between the calls, until the tool closes.

import { STRING } from '../../doc.js';
import { NONE } from '../../engine.js';
import { Comparison, KINDS } from './pair.js';
import { report as page } from './report.js';

const BUDGET = 400_000;          // bytes per step
const OLD = 0x80000000;          // see `column` of pair.js
const PREVIEW = 160;             // bytes of a value in the list
const FULL = 20_000;             // and side by side
const LISTED = 5000;             // differences in a report

const names = Object.keys(KINDS);
let pair = null;
let turned = false;              // the open document is the new one
let wrong = [0, 0];              // broken lines of the open document and of the second one, when they are JSON Lines
let kinds, at, was, is;          // of each difference: its kind, its value on the map, the old and the new value

// The document in a core as JSON. JSON Lines become a list, in which all values keep their numbers.
async function json(job, core, which) {
  const { lines, bytes, values } = core.facts();
  wrong[which] = lines ? core.facts().wrong : -1;
  if (!lines) return core.source(0, bytes);
  const some = [Uint8Array.of(91)];
  for (let from = 0; from < values;) { const part = core.items(1, from); some.push(part.bytes); from = part.next; await job.turn(); }
  some.push(Uint8Array.of(93));
  const out = new Uint8Array(some.reduce((n, p) => n + p.length, 0));
  let n = 0;
  for (const p of some) { out.set(p, n); n += p.length; }
  return out;
}

// `data` is a second file, with `lines` in JSON Lines, or nothing when it is still the one of before. `again` reads the open
// document anew. `exact`, `by` and `key` are for pair.js.
export async function compare(job, { data, lines, again, swap, ...wish }) {
  if (data) { pair = await Comparison.start(await job.bytes('parts/compare.wasm')); turned = false; }
  const mine = pair, { engine } = job;
  if (data) {
    let text = new Uint8Array(data);
    wrong[1] = -1;
    if (lines) {
      const core = await job.core();
      core.read(text, 3);
      while (core.readOn(2_000_000, 0) < 2) await job.turn();
      text = await json(job, core, 1);
    }
    job.outside(() => mine.load(1, text));
  }
  if (swap) { job.outside(() => mine.swap()); turned = !turned; }
  if (data || again) { const text = await json(job, engine, 0); job.outside(() => mine.load(turned ? 1 : 0, text)); }
  job.outside(() => mine.begin(wish));
  for (let share = 0; share < 2;) {
    await job.turn(share * 0.8);
    share = job.outside(() => mine.step(BUDGET));
    if (share === 3) {
      const { bad, line, column } = mine.facts();
      job.back();
      return { bad: { second: (bad === 1) !== turned, line, column, text: mine.textOf(3) } };
    }
  }
  const facts = mine.facts();
  [kinds, at, was, is] = [0, 1, 2, 3].map((n) => mine.column(n));
  const answer = { facts, turned, wrong, keys: JSON.parse(mine.textOf(2)), written: facts.firstRewritten < 0 ? '' : mine.path(1, mine.value(facts.firstRewritten).new.value), kinds: Uint8Array.from(kinds) };
  if (!facts.size) { job.back(); return answer; }
  await job.turn(0.8);
  const home = mine.column(turned ? 5 : 6);
  if (turned) home.forEach((v, i) => { if (v >= OLD) home[i] = NONE; });
  await job.show(mine.bytesOf(0), { home, places: mine.column(4) });
  mark(job, { names });
  return answer;
}

export function mark(job, { names }) { job.mark(Object.fromEntries(names.map((k) => [k, pair.marks(KINDS[k])]))); }

// Both sides of a value, each at most `most` bytes. Of texts that are longer, the part where they
// differ is shown, with `lead` bytes before it. `cut` says that there is more before that, `more` after.
function sides({ old, new: fresh }, most, lead) {
  const long = old?.type === STRING && fresh?.type === STRING && Math.max(old.bytes, fresh.bytes) > most;
  const from = long ? Math.max(0, pair.shared(old.value, fresh.value) - lead) : 0;
  return [old, fresh].map((s, which) => s && { ...s, raw: pair.raw(which, s.value, most, from), cut: from > 0, more: s.bytes > from + most });
}
function difference(i, most, lead) {
  const a = was[i], b = is[i], [old, fresh] = sides(pair.value(at[i]), most, lead);
  return { kind: names.find((k) => KINDS[k] === kinds[i]), value: at[i], path: b === NONE ? pair.path(0, a) : pair.path(1, b), old: a === NONE ? null : old, new: b === NONE ? null : fresh };
}

// What the list shows of some differences.
export function rows(job, { ids }) { return ids.map((i) => difference(i, PREVIEW, 12)); }

// A value on the map: the difference it is in, or -1, and what it is on both sides.
export function look(job, { value }) {
  const v = pair.value(value);
  if (!v) return null;
  const [old, fresh] = sides(v, FULL, 2000).map((s, which) => s && { ...s, path: pair.path(which, s.value) });
  return { change: v.change, old, new: fresh };
}

// The patch as a file, once it is proven: read anew and applied to the old document it gives the
// new one.
export async function patch(job) {
  let share = 0;
  while (share < 2) { await job.turn(share); share = job.outside(() => pair.patchStep(BUDGET)); }
  if (share === 3) throw new Error('The patch was tried on the old file and did not give the new one, so it is not saved. Please report this as a mistake in JSONGlide.');
  const { ops, whole } = pair.facts();
  return { bytes: job.move(pair.bytesOf(1)), ops, whole };
}

export async function report(job, about) {
  const some = [];
  for (let i = 0; i < Math.min(kinds.length, LISTED); i++) { await job.turn(i / LISTED); some.push(difference(i, 600, 60)); }
  return page({ ...about, some, facts: pair.facts() });
}

// The open document comes back to the map.
export function back(job) { job.back(); }

export function forget() { pair = kinds = at = was = is = null; }
