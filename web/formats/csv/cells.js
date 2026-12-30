// What reading and writing CSV share.

export const COMMA = 44;
export const QUOTE = 34;
export const LF = 10;
export const CR = 13;
export const SPACE = 32;
export const TAB = 9;
export const MOST = 16384;       // columns a spreadsheet has room for

// What a cell is as a number.
export const WORD = 0;           // none
export const SAFE = 1;           // every program reads it and writes it again with the same value
export const ZEROS = 2;          // 0123 or +49
export const LONG = 3;           // more than 15 digits
export const POWER = 4;          // 1e5, which may as well be a code, and -0

const digit = (c) => c >= 48 && c <= 57;
export function numberOf(b, from, to) {
  let k = from, zeros = false;
  if (b[k] === 45) k++; else if (b[k] === 43) { k++; zeros = true; }
  const first = k;
  while (k < to && digit(b[k])) k++;
  if (k === first) return WORD;
  if (b[first] === 48 && k > first + 1) zeros = true;
  const whole = k;
  if (k < to && b[k] === 46) { k++; while (k < to && digit(b[k])) k++; if (k === whole + 1) return WORD; }
  const end = k;
  let power = false;
  if (k < to && (b[k] === 101 || b[k] === 69)) {
    k++;
    if (b[k] === 43 || b[k] === 45) k++;
    const start = k;
    while (k < to && digit(b[k])) k++;
    if (k === start) return WORD;
    power = true;
  }
  if (k < to) return WORD;
  if (zeros) return ZEROS;
  let from1 = first;
  while (from1 < end && (b[from1] === 48 || b[from1] === 46)) from1++;
  const digits = end - from1 - (from1 <= whole && whole < end ? 1 : 0);
  return power || (digits <= 0 && b[from] === 45) ? POWER : digits > 15 ? LONG : SAFE;
}

const words = ['true', 'false', 'null'].map((w) => new TextEncoder().encode(w));
export const wordOf = (b, from, to) => (to - from === 4 || to - from === 5) && words.some((w) => w.length === to - from && w.every((c, i) => b[from + i] === c));

// A name that no other column has. The numbers go on where they stopped for the same name.
const numbers = new WeakMap();
export function unique(name, taken) {
  let made = name;
  if (taken.has(name)) {
    if (!numbers.has(taken)) numbers.set(taken, new Map());
    const last = numbers.get(taken);
    let n = last.get(name) ?? 2;
    while (taken.has(made = `${name}_${n}`)) n++;
    last.set(name, n + 1);
  }
  taken.add(made);
  return made;
}

// Names for a sentence, not too many and not too long.
export function listed(names, most = 4) {
  const some = names.slice(0, most).map((n) => (n.length > 40 ? `${n.slice(0, 40)}…` : n));
  return names.length > most ? `${some.join(', ')} and ${(names.length - most).toLocaleString('en-GB')} more` : some.length > 1 ? `${some.slice(0, -1).join(', ')} and ${some.at(-1)}` : some[0];
}
