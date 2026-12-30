// Always the same numbers for the same seed, so a failure can be repeated.
export function dice(seed) {
  let s = seed >>> 0;
  const roll = (n) => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); };
  return { roll, pick: (list) => list[roll(list.length)] };
}
