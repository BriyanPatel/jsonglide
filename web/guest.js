// A tool can put a document of its own on the map for a while, on a core of its own. The open
// document waits unchanged in the core it is in. These are the calls of core/compare_calls.blood.

import { NONE } from './engine.js';

const MOST = 400_000;            // MOTION_CAP of core/motion.blood
const give = (engine, data, call) => engine.give(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), (p) => call(p, data.length));

// The place of list items when it is not the one they have on the map: value, place, value, …
export const places = (engine, pairs) => give(engine, pairs, (p, n) => engine.x.atlas_compare_places(engine.h, p, n));

// The value of each card and where it is now. What cannot be seen has the value NONE.
function cards(engine) {
  const n = engine.facts().cards, value = engine.lend(n * 4), at = engine.lend(n * 16);
  try {
    engine.x.atlas_compare_cards(engine.h, value, n, at, n * 4);
    return { value: new Uint32Array(engine.x.memory.buffer, value, n).slice(), at: new Float32Array(engine.x.memory.buffer, at, n * 4).slice() };
  } finally { engine.x.blood_free(value, n * 4); engine.x.blood_free(at, n * 16); }
}

// Lets the cards of `next` come from where they are on `now`, and the view from the one of `now`.
// `of` answers the value on `now` for each value of `next`, or NONE. What is new appears.
export function slide(now, next, of) {
  const t = performance.now(), view = now.frame(t), before = now.facts(), after = next.facts();
  if (Math.max(before.cards, after.cards) > MOST) return;
  const was = cards(now), at = new Map();
  was.value.forEach((v, i) => { if (v !== NONE) at.set(v, i); });
  const { value } = cards(next), from = new Float32Array(value.length * 4).fill(-1);
  value.forEach((v, i) => { const k = v === NONE ? v : at.get(of(v)); if (k >= 0 && k !== NONE) from.set(was.at.subarray(k * 4, k * 4 + 4), i * 4); });
  next.camera(9, view.x, view.y, view.z);
  give(next, from, (p, n) => next.x.atlas_compare_enter(next.h, p, n, performance.now()));
}
