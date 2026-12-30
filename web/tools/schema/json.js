// Reads the text of a schema. Objects become maps, so that no key is special and the order stays.
// Numbers stay as they are written.

import { plain } from './numbers.js';

export class Num { constructor(raw) { this.raw = raw; } }

const SPACE = /[ \t\n\r]*/y, NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?(?![\w.+-])/y, WORD = /true|false|null/y;
const STRING = /"[^"\\\x00-\x1f]*(?:\\.[^"\\\x00-\x1f]*)*"/y;
const words = { true: true, false: false, null: null };

export async function parse(job, text) {
  let at = 0, tokens = 0;
  const wrong = (what) => { const before = text.slice(0, at), line = before.split('\n').length; throw new Error(`The schema is not JSON. Line ${line}, column ${at - before.lastIndexOf('\n')}: ${what}`); };
  const take = (what) => { what.lastIndex = at; const found = what.exec(text)?.[0]; if (found !== undefined) at += found.length; return found; };
  const string = () => { const raw = take(STRING); if (raw === undefined) wrong('this text has no end, or a line break in it'); try { return JSON.parse(raw); } catch { at -= raw.length; return wrong('this text has a wrong escape'); } };
  const open = [], repeats = new Set();
  let root, top = null, key = null;
  if (text.charCodeAt(0) === 0xfeff) at++;
  for (;;) {
    if ((++tokens & 1023) === 0 && job.due) await job.turn();
    take(SPACE);
    // A value, or the end of an empty list.
    let value;
    const c = text[at];
    if (c === '{') { at++; value = new Map(); }
    else if (c === '[') { at++; value = []; }
    else if (c === '"') value = string();
    else {
      const raw = take(NUMBER) ?? take(WORD);
      if (raw === undefined) wrong(at >= text.length ? 'the text ends too early' : 'a value should be here');
      value = raw in words ? words[raw] : new Num(raw);
    }
    if (!top) root = value; else if (key === null) top.push(value); else { if (top.has(key)) repeats.add(key); top.set(key, value); }
    let empty = false;
    if (value instanceof Map || Array.isArray(value)) {
      open.push([top, key]);
      top = value;
      key = null;
      take(SPACE);
      empty = text[at] === (Array.isArray(top) ? ']' : '}');
    }
    // Then what comes after it.
    let next = top === value && !empty;
    while (!next) {
      if (!top) break;
      take(SPACE);
      const list = Array.isArray(top), d = text[at];
      if (d === ',' && !empty) { at++; next = true; } else if (d === (list ? ']' : '}')) { at++; [top, key] = open.pop(); empty = false; } else wrong(at >= text.length ? 'the text ends too early' : `a comma or ${list ? ']' : '}'} should be here`);
    }
    if (!top) break;
    if (!Array.isArray(top)) {
      take(SPACE);
      if (text[at] !== '"') wrong('a key in double quotes should be here');
      key = string();
      take(SPACE);
      if (text[at++] !== ':') { at--; wrong('a colon should be here'); }
    } else key = null;
  }
  take(SPACE);
  if (at < text.length) wrong('there is more after the end');
  return { root, repeats: [...repeats] };
}

export const kindOf = (v) => (v === null ? 'null' : v instanceof Map ? 'object' : Array.isArray(v) ? 'list' : v instanceof Num ? 'number' : typeof v === 'string' ? 'text' : 'boolean');

// The same letters for values that are the same: 1 and 1.0, and objects whatever their order.
export function same(v) {
  if (v instanceof Num) return plain(v.raw);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(same).join()}]`;
  if (v instanceof Map) return `{${[...v].map(([k, w]) => `${JSON.stringify(k)}:${same(w)}`).sort().join()}}`;
  return String(v);
}
// As JSON on one line, for a message.
export function show(v) {
  if (v instanceof Num) return v.raw;
  if (Array.isArray(v)) return `[${v.map(show).join(', ')}]`;
  if (v instanceof Map) return `{${[...v].map(([k, w]) => `${JSON.stringify(k)}: ${show(w)}`).join(', ')}}`;
  return JSON.stringify(v);
}
