// How a text or a number is written: dates, addresses, codes, spelling, and what JavaScript loses.

export const AHEAD = new TextEncoder();

// `time` marks those whose days can be compared.
export const FORMS = {
  day: { one: 'a date', like: '2024-05-31', time: true },
  moment: { one: 'a date with a time', time: true },
  mail: { one: 'an e-mail address' },
  link: { one: 'a web address' },
  uuid: { one: 'a UUID' },
  ip: { one: 'an IP address' },
  number: { one: 'a number' },
  gap: { one: 'a web address with a space in it' },
};

const MOMENT = /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:[.,]\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/;
const MAIL = /^[^\s@<>()",;:]+@[^\s@.]+(?:\.[^\s@.]+)*\.[^\s@.\d]{2,}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const IP = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/;
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const formOfBytes = (w, a, b) => formOf(decoder.decode(w.subarray(a, b)));

// A name of FORMS, 'never' for a day that does not exist, or the outline of the text: `AB-1234` and
// `X-7` are both `A-9`. 'long' is a text for reading.
export function formOf(text) {
  if (/^https?:\/\/\S/i.test(text)) return /\s/.test(text) ? 'gap' : 'link';
  if (text.length > 100) return 'long';
  const first = text.charCodeAt(0);
  if (first >= 48 && first <= 57) {
    if (MOMENT.test(text)) return !exists(text) ? 'never' : text.length === 10 ? 'day' : 'moment';
    if (IP.test(text)) return 'ip';
  }
  if (/^-?\d+(?:[.,]\d+)?$/.test(text)) return 'number';
  if (text.includes('@') && MAIL.test(text)) return 'mail';
  if (text.length === 36 && UUID.test(text)) return 'uuid';
  return text.replace(/\p{Lu}+/gu, 'A').replace(/[\p{Ll}\p{Lo}\p{M}]+/gu, 'a').replace(/\d+/g, '9').replace(/\s+/g, ' ');
}

export function exists(text) {
  const [y, m, d] = [text.slice(0, 4), text.slice(5, 7), text.slice(8, 10)].map(Number);
  // Zeros stand for a part that is not known, as in 1987-00-00.
  if (m === 0 || d === 0) return m === 0 && d === 0;
  if (m > 12 || d > [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]) return false;
  return text.length === 10 || (Number(text.slice(11, 13)) <= 24 && Number(text.slice(14, 16)) < 60);
}

// Days since 1970 of a date that starts at `a`.
export function dayOf(w, a) {
  const digit = (k) => w[a + k] - 48;
  const date = new Date(0);
  date.setUTCFullYear(digit(0) * 1000 + digit(1) * 100 + digit(2) * 10 + digit(3), Math.max(0, digit(5) * 10 + digit(6) - 1), digit(8) * 10 + digit(9));
  return date.getTime() / 864e5;
}

// What JavaScript would do to a number: '' when it keeps it, 'far' when it is too large or too
// small, 'whole' when digits of a whole number change, 'fraction' when digits of a fraction are lost.
export function lossOf(raw) {
  const [, digits, , e] = raw.match(/^-?([\d]+(\.\d+)?)(?:[eE]([+-]?\d+))?$/);
  const figures = digits.replace('.', '').replace(/^0+/, '');
  if (!figures) return '';
  if (figures.length <= 15 && (!e || Math.abs(Number(e)) < 280)) return '';
  const x = Number(raw);
  if (!Number.isFinite(x) || x === 0) return 'far';
  const want = normal(raw);
  if (normal(String(x)) === want) return '';
  // A number that some program wrote with all digits of its own is kept as well.
  if (figures.length <= 100 && normal(x.toPrecision(figures.length)) === want) return '';
  return want.split('e')[1] >= 0 ? 'whole' : 'fraction';
}
function normal(text) {
  const [, whole, rest = '', e = '0'] = text.match(/^-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  const all = whole + rest, short = all.replace(/0+$/, '');
  return `${short.replace(/^0+/, '')}e${Number(e) - rest.length + all.length - short.length}`;
}

// A key without the ways to join its words: `first_name`, `firstName` and `First Name` are one.
export const tidy = (key) => key.replace(/[\s_.-]+/g, '').toLowerCase();

// Is `odd` probably meant to be `usual`? One slip of the finger, two in a long word. Digits count:
// `line1` and `line2` are two things.
export function slip(odd, usual) {
  if (odd === usual) return false;
  if (tidy(odd) === tidy(usual)) return true;
  let a = odd.toLowerCase(), b = usual.toLowerCase();
  // Of several words only the one that differs is looked at: `text/csv` is not `text/tsv`.
  const words = [a, b].map((t) => t.split(/[^\p{L}\p{N}]+/u));
  if (words[0].length > 1 && words[0].length === words[1].length) {
    const differ = words[0].map((_, k) => k).filter((k) => words[0][k] !== words[1][k]);
    if (differ.length !== 1) return false;
    [a, b] = words.map((w) => w[differ[0]]);
  }
  if (a.replace(/\D/g, '') !== b.replace(/\D/g, '')) return false;
  const short = Math.min(a.length, b.length), most = short >= 9 ? 2 : 1;
  if (short < 4 || Math.abs(a.length - b.length) > most) return false;
  // One is the plural of the other: another word, not a mistake.
  if (`${a}s` === b || `${b}s` === a || `${a}es` === b || `${b}es` === a) return false;
  return steps([...a], [...b]) <= most;
}
// Letters to add, drop, change or swap with their neighbour.
function steps(a, b) {
  let before = [], last = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let k = 1; k <= b.length; k++) {
      now[k] = Math.min(last[k] + 1, now[k - 1] + 1, last[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
      if (i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) now[k] = Math.min(now[k], before[k - 2] + 1);
    }
    before = last;
    last = now;
  }
  return last[b.length];
}
