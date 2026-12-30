// What the worker asks the core for the tree and the table, see core/views_calls.blood.

export const NONE = 0xffffffff;

const lent = (engine, count, call) => {
  const at = engine.lend(Math.max(count, 1) * 4);
  try { return call(at, () => new Uint32Array(engine.x.memory.buffer, at, count)); } finally { engine.x.blood_free(at, Math.max(count, 1) * 4); }
};
// The numbers that the last call left behind.
export const numbers = (engine, most) => lent(engine, most, (at, all) => { const n = engine.x.atlas_views_out(engine.h, at, most) >>> 0; return all().slice(0, n); });
// Turns values into their flags, in place.
export const signs = (engine, values) => lent(engine, values.length, (at, all) => { all().set(values); engine.x.atlas_views_signs(engine.h, at, values.length); values.set(all()); return values; });
// 0 the key of a value, 1 short for the table, 2 for the tree with what is in it, 3 without.
export const words = (engine, value, role, cap = 60) => engine.text((p, n) => engine.x.atlas_views_text(engine.h, value, role, cap, p, n));
// The core answers -1 when values have other numbers now. The page then begins again.
export function sure(job, n) {
  if (n !== -1) return n;
  job.finish('changed');
  throw new Error('changed');
}
