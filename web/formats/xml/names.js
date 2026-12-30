// Keys that are no names in XML, and back: `first name` is `first_x0020_name`, as .NET and SQL Server
// write it. A name that only looks encoded stays the same in both directions. Letters beyond the first
// 65,536, such as 😀, are allowed in names, but many programs refuse them, so they are written as codes.

const FIRST = 'A-Z_a-z\\u00c0-\\u00d6\\u00d8-\\u00f6\\u00f8-\\u02ff\\u0370-\\u037d\\u037f-\\u1fff\\u200c\\u200d\\u2070-\\u218f\\u2c00-\\u2fef\\u3001-\\ud7ff\\uf900-\\ufdcf\\ufdf0-\\ufffd\\u{10000}-\\u{effff}';
const LATER = `${FIRST}\\-.0-9\\u00b7\\u0300-\\u036f\\u203f\\u2040`;
export const NAME = new RegExp(`^[:${FIRST}][:${LATER}]*$`, 'u');
const isFirst = new RegExp(`^[${FIRST}]$`, 'u'), isLater = new RegExp(`^[${LATER}]$`, 'u');
const CODE = /^_x([0-9A-F]{4}|[0-9A-F]{8})_/;
const hex = (c) => { const n = c.codePointAt(0); return `_x${n.toString(16).toUpperCase().padStart(n > 0xffff ? 8 : 4, '0')}_`; };

// The sign that is encoded at `at`, or ''. It is only one when that sign could not stand there itself.
// `first` is for the start of a name, and `simple` for one whose element holds only text: a key such
// as `@id` would then become an attribute.
function signAt(name, at, first, simple) {
  if (first && name.slice(at) === '_x_') return '_';
  const code = CODE.exec(name.slice(at, at + 11))?.[1], n = parseInt(code, 16);
  if (!code || n > 0x10ffff || (code.length === 8 && n < 0x10000)) return '';
  const c = String.fromCodePoint(n);
  // `_x005F_` keeps what follows from being read as a code.
  if (c === '_') return signAt(name, at + 6, first, simple) && c;
  return n < 0x10000 && ((first ? isFirst : isLater).test(c) || (first && (c === '#' || c === '?' || (c === '@' && simple)))) ? '' : c;
}

// The key for a name.
export function keyOf(name, simple = true) {
  if (!name.includes('_x')) return name;
  if (name === '_x_') return '';
  let key = '';
  for (let at = 0; at < name.length;) {
    const c = name[at] === '_' ? signAt(name, at, at === 0, simple) : '';
    key += c || name[at];
    at += c.length > 1 ? 11 : c ? 7 : 1;
  }
  return key;
}

// The name for a key. `known` says whether the prefix before a colon is declared.
export function nameOf(key, known, simple = true) {
  if (key === '') return '_x_';
  const colon = key.indexOf(':');
  const cut = colon > 0 && isFirst.test(String.fromCodePoint(key.codePointAt(colon + 1) ?? 32)) && known(key.slice(0, colon)) ? colon : -1;
  // From the end, because what follows decides whether a `_` would be taken for the start of a code.
  let name = '';
  for (let at = key.length; at > 0;) {
    const pair = key.codePointAt(at - 2) > 0xffff && at > 1, c = pair ? key.slice(at - 2, at) : key[at - 1];
    at -= c.length;
    const good = at === cut || (!pair && (at ? isLater : isFirst).test(c) && !(c === '_' && signAt(c + name, 0, at === 0, simple)));
    name = (good ? c : hex(c)) + name;
  }
  return name;
}
