// The Blood core in Node, without a page. Set ATLAS_ROOT to test another build of the project.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = process.env.ATLAS_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '../../..');
const { Engine } = await import(pathToFileURL(join(root, 'web/engine.js')).href);
const wasm = readFileSync(join(root, 'build/atlas.wasm'));
export const encode = (text) => new TextEncoder().encode(text);
export const decode = (bytes) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);

export const start = () => Engine.start(wasm);
export function read(engine, data, fresh = true) {
  engine.read(typeof data === 'string' ? encode(data) : data, fresh);
  while (engine.readOn(4_000_000, 0) < 2);
  return engine.facts();
}
export const textOf = (engine) => engine.sourceText(0, engine.facts().bytes);

export { dice } from './dice.js';

// A value and all it holds as the core sees it, made into what JSON.parse gives. Without recursion.
// Answers the value and the number of the next one after it.
export function toValueAt(engine, first, name = (key) => key) {
  const made = [];
  const stop = engine.value(first).end;
  const total = engine.facts().values;
  let i = first;
  for (; i < total; i++) {
    const v = engine.value(i);
    if (v.start >= stop) break;
    const raw = v.type === 3 || v.type === 4 ? engine.sourceText(v.start, v.end) : '';
    const now = v.type === 0 ? null : v.type < 3 ? v.type === 2 : v.type === 3 ? Number(raw) : v.type === 4 ? readString(raw) : v.type === 5 ? [] : {};
    made.push(now);
    if (i === first) continue;
    const up = made[v.parent - first];
    if (Array.isArray(up)) up.push(now);
    else Object.defineProperty(up, name(readString(engine.sourceText(v.keyStart, v.keyEnd))), { value: now, enumerable: true, configurable: true, writable: true });
  }
  return [made[0], i];
}
export const toValue = (engine, name) => toValueAt(engine, 0, name)[0];

// JSON.parse of V8 has a fault of its own, seen in Node 24.13.1 and Chromium 153: once an object
// {"k1":1,"\\":1} was read, {"k1":1,"\/":1} comes back with the key \ in place of /. A key with an
// escape can be taken for an earlier key that ends in a backslash. So the reference reads the text
// with every key spelled in plain hexadecimal, and the core's keys are spelled the same way.
export const spell = (key) => 'k' + Array.from({ length: key.length }, (_, i) => key.charCodeAt(i).toString(16)).join('_');
export const reference = (text) => JSON.parse(text.replace(/("(?:[^"\\]|\\.)*")([ \n\r\t]*:)?/g, (whole, key, colon) => (colon ? `"${spell(readString(key))}"${colon}` : whole)));

// A decoder of its own, so strings are not handed to the very function they are compared with.
export function readString(raw) {
  const short = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' };
  return raw.slice(1, -1).replace(/\\(u([0-9a-fA-F]{4})|.)/g, (_, one, hex) => (hex ? String.fromCharCode(parseInt(hex, 16)) : short[one]));
}

// Documents of a kind people have, with the values that parsers get wrong mixed in.
export function maker({ roll, pick }) {
  const letters = ['a', 'Z', '0', ' ', '_', '-', '.', '/', '\\"', '\\\\', '\\/', '\\n', '\\t', '\\b', '\\f', '\\r', '\\u0000', '\\u001f', '\\u00e9', '\\uD83D\\uDE00', '\\ud83d', '\\uDE00', '\\uFFFF', 'é', 'ß', '漢', '字', 'ع', '👩🏽‍🚀', '🌊', '\u2028', '\u2029', '\u007f', '\u0085', '\ufeff', '\u202e', '$', "'", '[', ']', '{', '}', ':', ',', '<', '&'];
  const word = () => `"${Array.from({ length: roll(9) }, () => pick(letters)).join('')}"`;
  const digits = (n) => Array.from({ length: 1 + roll(n) }, () => roll(10)).join('');
  const number = () => `${pick(['', '', '-'])}${pick(['0', `${1 + roll(9)}${roll(2) ? digits(24) : ''}`])}${roll(3) ? '' : `.${digits(20)}`}${roll(4) ? '' : `${pick(['e', 'E'])}${pick(['', '+', '-'])}${digits(3)}`}`;
  const key = () => pick([word, word, () => '"id"', () => '"name"', () => '"__proto__"', () => '"constructor"', () => '"n\\u0061me"', () => '""', () => `"k${roll(5)}"`])();
  const gap = () => pick(['', '', '', '', ' ', '\n', '\r\n', '\t', ' \n  ', '\r']);
  const value = (deep) => {
    const what = roll(deep > 6 ? 4 : 9);
    if (what === 0) return pick(['true', 'false', 'null']);
    if (what === 1) return number();
    if (what < 4) return word();
    const n = pick([0, 1, 2, 3, 3, 5, 14]);
    const parts = Array.from({ length: n }, () => `${gap()}${what % 2 ? '' : `${key()}${gap()}:${gap()}`}${value(deep + 1)}${gap()}`);
    const [a, b] = what % 2 ? '[]' : '{}';
    return a + (parts.join(',') || gap()) + b;
  };
  const harm = (text) => {
    const at = roll(text.length + 1);
    const put = pick(['', '', ',', ',,', '"', '\\', '\\x', '\\u12g4', '{', '}', '[', ']', ':', '0', '00', '-', '+', '.', 'e', 'E5', 'tru', 'nul', 'NaN', 'Infinity', 'undefined', "'", ' ', '\n', '\u0000', '\u0001', '\u00a0', '\u2003', '\u000b', '//', '/* */', '#', '\ufeff', '0x1F', '1_000']);
    return text.slice(0, at) + put + text.slice(at + pick([0, 0, 1, 2, 7]));
  };
  // A cut through a pair leaves a half that UTF-8 cannot hold.
  const whole = (text) => text.replace(/[\ud800-\udfff]/gu, '\ufffd');
  return { word, number, value, gap, harm, whole, document: () => whole(gap() + value(0) + gap()) };
}

// The first character that no JSON text could have there, or the length when only the end is missing.
// A reference for the place of a fault: it goes letter by letter and knows nothing of tokens.
export function firstImpossible(t) {
  const open = [];
  let want = 'value', i = 0;
  const digit = (c) => c >= '0' && c <= '9';
  while (i < t.length) {
    const c = t[i];
    if (' \n\r\t'.includes(c)) { i++; continue; }
    if (want === 'value' || want === 'first item') {
      if (c === ']' && want === 'first item') { open.pop(); want = 'after'; i++; }
      else if (c === '{') { open.push(c); want = 'first key'; i++; }
      else if (c === '[') { open.push(c); want = 'first item'; i++; }
      else if (c === '"') { const [ok, at] = text(i); if (!ok) return at; i = at; want = 'after'; }
      else if (c === '-' || digit(c)) {
        if (c === '-') i++;
        if (!digit(t[i])) return i;
        if (t[i] === '0') i++; else while (digit(t[i])) i++;
        if (t[i] === '.') { i++; if (!digit(t[i])) return i; while (digit(t[i])) i++; }
        if (t[i] === 'e' || t[i] === 'E') { i++; if (t[i] === '+' || t[i] === '-') i++; if (!digit(t[i])) return i; while (digit(t[i])) i++; }
        want = 'after';
      } else {
        const word = { t: 'true', f: 'false', n: 'null' }[c];
        if (!word) return i;
        for (const l of word) { if (t[i] !== l) return i; i++; }
        want = 'after';
      }
    } else if (want === 'first key' || want === 'key') {
      if (c === '}' && want === 'first key') { open.pop(); want = 'after'; i++; continue; }
      if (c !== '"') return i;
      const [ok, at] = text(i);
      if (!ok) return at;
      i = at; want = 'colon';
    } else if (want === 'colon') { if (c !== ':') return i; i++; want = 'value'; }
    else {
      const top = open.at(-1);
      if (c === ',' && top) { want = top === '{' ? 'key' : 'value'; i++; }
      else if (top && c === (top === '{' ? '}' : ']')) { open.pop(); i++; }
      else return i;
    }
  }
  return t.length;
  function text(at) {
    for (let k = at + 1; k < t.length;) {
      if (t[k] === '"') return [true, k + 1];
      if (t[k] < ' ') return [false, k];
      if (t[k] !== '\\') { k++; continue; }
      k++;
      if (k >= t.length) break;
      if (t[k] === 'u') { for (let h = 1; h < 5; h++) if (k + h >= t.length) return [false, t.length]; else if (!/[0-9a-f]/i.test(t[k + h])) return [false, k + h]; k += 5; }
      else if ('"\\/bfnrt'.includes(t[k])) k++;
      else return [false, k];
    }
    return [false, t.length];
  }
}
