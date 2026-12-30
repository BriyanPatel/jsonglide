// Numbers as they are written, compared without turning them into JavaScript numbers where that could
// change them.

const SHORT = 15;                // letters of a number that a double surely keeps
const LONG = 20_000;             // digits that are still worth dividing
const short = (raw) => raw.length <= SHORT && !/e/i.test(raw);
const plus = (e, n) => (typeof e === 'bigint' ? e + BigInt(n) : e + n);

// Sign, digits without zeros at the ends, and the power of ten behind them. Zero has no digits.
export function parts(raw) {
  const [, minus, whole, broken = '', power = '0'] = raw.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([-+]?\d+))?$/);
  const all = whole + broken;
  let a = 0, b = all.length;
  while (a < b && all[a] === '0') a++;
  while (b > a && all[b - 1] === '0') b--;
  if (a === b) return { minus: false, digits: '', e: 0 };
  return { minus: minus !== '', digits: all.slice(a, b), e: plus(power.length > SHORT ? BigInt(power) : Number(power), all.length - b - broken.length) };
}
// The same text for the same number: 1.0, 1 and 10e-1.
export function plain(raw) {
  if (/^-?[1-9]\d{0,14}$/.test(raw) && !raw.endsWith('0')) return `${raw}e0`;
  const { minus, digits, e } = parts(raw);
  return `${minus ? '-' : ''}${digits}e${e}`;
}

export const whole = (raw) => (/^-?\d+$/.test(raw) ? true : parts(raw).e >= 0);

// Below zero, zero or above, like a - b.
export function compare(a, b) {
  if (short(a) && short(b)) return a - b;
  const x = parts(a), y = parts(b);
  if (!x.digits || !y.digits || x.minus !== y.minus) return (x.digits ? (x.minus ? -1 : 1) : 0) - (y.digits ? (y.minus ? -1 : 1) : 0);
  const p = plus(x.e, x.digits.length), q = plus(y.e, y.digits.length);
  // One may be a BigInt and the other not, so not ===.
  const more = p == q ? (x.digits === y.digits ? 0 : x.digits < y.digits ? -1 : 1) : p < q ? -1 : 1;
  return x.minus ? -more : more;
}

// Whether `a` is a multiple of `b`, or null when finding out would take too long.
export function multiple(a, b) {
  const x = parts(a), y = parts(b);
  if (!x.digits) return true;
  const more = Number(BigInt(x.e) - BigInt(y.e));
  // The last digit of x is not zero, so it must reach as far down as y does.
  if (more < 0 && -more + y.digits.length > x.digits.length + 1) return false;
  if (more >= 0 ? x.digits.length + more <= SHORT && y.digits.length <= SHORT : y.digits.length - more <= SHORT && x.digits.length <= SHORT) {
    return more >= 0 ? Number(x.digits + '0'.repeat(more)) % Number(y.digits) === 0 : Number(x.digits) % Number(y.digits + '0'.repeat(-more)) === 0;
  }
  if (x.digits.length > LONG || y.digits.length > LONG || !Number.isSafeInteger(more)) return null;
  const n = BigInt(x.digits), by = BigInt(y.digits) * (more < 0 ? 10n ** BigInt(-more) : 1n);
  if (more <= 0) return n % by === 0n;
  let rest = n % by, base = 10n % by;
  for (let k = more; k > 0; k = Math.floor(k / 2)) { if (k % 2) rest = rest * base % by; base = base * base % by; }
  return rest === 0n;
}
