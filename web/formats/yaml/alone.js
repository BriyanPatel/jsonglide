// Turns YAML into JSON, in a worker of its own because the parser cannot pause. The parser says where
// everything stands in the text; what it means is decided here, by the core schema of YAML 1.2.

import { several } from '../../bits.js';
import { unreadable } from '../../doc.js';
import { EVENT_ID, SCALAR_STYLE, getScalarValue, parseEvents, tagNameFull } from '../../../third_party/js-yaml/parser.js';

const DEEPEST = 700;             // levels. At 950 some browsers run out of room
const COPIES = 5e7;              // letters that aliases and merge keys may add
const STEP = 20;                 // what looking at one merged entry counts, in letters
const PIECE = 1 << 20;           // letters turned into bytes at once
const YAML = 'tag:yaml.org,2002:';
const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/;
const NUMBER = /^([-+]?)(\d*)(?:(\.)(\d*))?([eE][-+]?\d+)?$/;
const OTHER_BASE = /^0(?:x[\da-fA-F]+|o[0-7]+)$/;
const NO_NUMBER = /^(?:[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const NULLS = new Set(['', '~', 'null', 'Null', 'NULL']);
const TRUTHS = new Map([['true', 'true'], ['True', 'true'], ['TRUE', 'true'], ['false', 'false'], ['False', 'false'], ['FALSE', 'false']]);
const OLD_TRUTH = /^(?:yes|Yes|YES|no|No|NO|on|On|ON|off|Off|OFF)$/;

// What the parser says, in other words. The first that fits counts.
const REASONS = [
  [/multiline key|expected ':' after/, 'A key with a colon was expected here'],
  [/tab characters/, 'Lines cannot be indented with tabs. Use spaces.'],
  [/indentation of a sequence/, 'This entry of a list is not indented like the others'],
  [/indentation of a mapping/, 'This line is not indented like the ones around it'],
  [/deficient indentation/, 'This line has to be indented further. Is a quote or a bracket above it still open?'],
  [/within a double quoted/, 'A text in double quotes does not end'],
  [/within a single quoted/, 'A text in single quotes does not end'],
  [/within a flow collection/, 'A bracket is not closed'],
  [/missed comma/, 'A comma is missing between two entries'],
  [/found ','/, 'There is nothing before this comma'],
  [/unknown escape/, 'This is no escape that YAML knows. Between single quotes a backslash is an ordinary letter.'],
  [/separator is expected/, 'This does not fit what stands before it'],
  [/non-printable|null byte|JSON character/, 'This control character is not allowed here. Between double quotes it can be written as an escape.'],
  [/undeclared tag/, 'This short form of a tag was not declared with %TAG'],
  [/should not have any properties/, 'An alias cannot have an anchor or a tag'],
];

export function read({ data, merge = true }, move = []) {
  const bytes = new Uint8Array(data);
  const text = decode(bytes);
  // A place in the text, as a byte of the file.
  const stop = (message, at) => { throw unreadable(message, bytes, new TextEncoder().encode(text.slice(0, at)).length); };
  try {
    const { pieces, size, ...about } = convert(text, parseEvents(text, { maxDepth: DEEPEST }), merge);
    const json = new Uint8Array(size);
    let at = 0;
    for (const piece of pieces) { json.set(piece, at); at += piece.length; }
    move.push(json.buffer);
    return { json, ...about };
  } catch (error) {
    if ('at' in error ? /^(nesting exceeded )?maxDepth/.test(error.message) : /call stack|recursion/.test(error.message)) throw unreadable(`This is nested too deeply. YAML can be read up to ${DEEPEST} levels.`, ...('at' in error ? [bytes, new TextEncoder().encode(text.slice(0, error.at)).length] : []));
    if (!('at' in error)) throw error;
    stop(error.own ? error.message : slip(text, error) ?? REASONS.find(([is]) => is.test(error.message))?.[1] ?? error.message[0].toUpperCase() + error.message.slice(1), error.at);
  }
}

// The most common slips. The parser calls them all a wrong indentation.
function slip(text, { message, at }) {
  if (/deficient/.test(message) && !text.slice(at).trim()) return 'A quote or a bracket above is not closed';
  if (!/indentation of a mapping/.test(message)) return null;
  const c = text[at], before = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
  if (c === ':') return /: /.test(before) ? 'A colon followed by a space cannot stand inside a text without quotes' : 'This line is indented too far';
  if ('@`%'.includes(c)) return `A text cannot begin with ${c} unless it has quotes`;
  return /["'] *$/.test(before) ? 'Nothing can follow the closing quote' : null;
}

function decode(bytes) {
  const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  try { return strict.decode(bytes); } catch { /* look for the place */ }
  for (let a = 0, b; a < bytes.length; a = b) {
    b = bytes.indexOf(10, a) + 1 || bytes.length;
    const line = bytes.subarray(a, b);
    try { strict.decode(line); } catch {
      // The letters before the first bad one are the same when they are written again.
      const again = new TextEncoder().encode(new TextDecoder('utf-8', { ignoreBOM: true }).decode(line));
      let k = 0;
      while (line[k] === again[k]) k++;
      while (k > 0 && (again[k] & 0xc0) === 0x80) k--;
      throw unreadable('This is not UTF-8 text', bytes, a + k);
    }
  }
}

function convert(text, events, merge) {
  const { DOCUMENT, SEQUENCE, MAPPING, SCALAR, ALIAS } = EVENT_ID;
  const fail = (message, at) => { throw Object.assign(new Error(message), { at, own: true }); };
  const nameOf = (e) => text.slice(e.anchorStart, e.anchorEnd);
  const brief = (s) => (s.length > 40 ? `${s.slice(0, 40)}…` : s);
  const seen = { comments: 0, aliases: 0, tags: 0, numbers: 0, infinite: 0, keys: 0, words: 0 }, first = {};
  let copy = -1;                 // where the alias or merge key is that is being filled in
  // What is filled in a second time is not counted again.
  const note = (what, example) => { if (copy >= 0) return; seen[what]++; first[what] ??= example; };

  // ---- first pass: where each list and object ends, and what each alias stands for

  const goal = new Uint32Array(events.length);
  const documents = [], open = [];
  let anchors, hash = text.indexOf('#');
  // Comments are what begins with # between two values.
  const comments = (until, next) => {
    while (hash >= 0 && hash < until) {
      if (hash === 0 || ' \t\r\n\ufeff'.includes(text[hash - 1])) {
        seen.comments++;
        while (hash < text.length && text[hash] !== '\n' && text[hash] !== '\r') hash++;
      } else hash++;
      hash = text.indexOf('#', hash);
    }
    if (hash >= 0 && hash < next) hash = text.indexOf('#', next);
  };
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.type === DOCUMENT) { anchors = new Map(); documents.push(i); open.push(i); continue; }
    if (e.type === ALIAS) {
      const to = anchors.get(nameOf(e));
      if (to === undefined) fail(`Nothing before this has the anchor &${brief(nameOf(e))}`, e.anchorStart - 1);
      if (events[to].type !== SCALAR && !goal[to]) fail(`*${brief(nameOf(e))} stands inside the part it repeats. JSON cannot hold that.`, e.anchorStart - 1);
      goal[i] = to;
      continue;
    }
    if (e.anchorStart >= 0) anchors.set(nameOf(e), i);
    if (e.type === SCALAR) { if (e.valueStart >= 0) comments(e.valueStart, e.valueEnd); } else if (e.type === SEQUENCE || e.type === MAPPING) open.push(i); else goal[open.pop()] = i;
  }
  comments(text.length, 0);
  const real = (i) => (events[i].type === ALIAS ? goal[i] : i);
  const after = (i) => (events[i].type === SEQUENCE || events[i].type === MAPPING ? goal[i] + 1 : i + 1);

  // ---- second pass: writing

  const pieces = [], encoder = new TextEncoder(), pads = ['\n'];
  let out = '', size = 0, handles = {}, depth = 0;
  let flat = 0;                  // above 0 a key is being written, which is one line
  let copied = 0;
  const flush = () => { const piece = encoder.encode(out); pieces.push(piece); size += piece.length; out = ''; };
  const spend = (n) => { if ((copied += n) > COPIES) fail('The aliases and merge keys in this file repeat its parts so often that the JSON would become too large', copy); };
  const add = (s) => {
    out += s;
    if (copy >= 0 || flat) spend(s.length);
    if (out.length > PIECE && !flat) flush();
  };
  const line = () => { if (!flat) add(pads[depth] ??= `\n${'  '.repeat(depth)}`); };
  const deeper = (i) => { if (++depth > DEEPEST) fail('maxDepth', copy >= 0 ? copy : events[i].start); };
  // Runs with everything it writes counted as a copy.
  const copying = (at, run) => { const was = copy; if (copy < 0) copy = at; run(); copy = was; };

  // What a word without quotes means: its JSON, or null when it is text.
  let kind;
  function resolve(word) {
    kind = 'text';
    if (NULLS.has(word)) { kind = 'null'; return 'null'; }
    const c = word.charCodeAt(0);
    if (c > 57) { if (!TRUTHS.has(word)) return null; kind = 'bool'; return TRUTHS.get(word); }
    if (JSON_NUMBER.test(word)) { kind = /[.eE]/.test(word) ? 'float' : 'int'; return word; }
    if (OTHER_BASE.test(word)) { kind = 'int'; return BigInt(word).toString(); }
    if (NO_NUMBER.test(word)) { kind = 'infinite'; return null; }
    const [, sign, whole, dot, part, power = ''] = NUMBER.exec(word) ?? [];
    if (!whole && !part) return null;
    kind = dot || power ? 'float' : 'int';
    return `${sign === '-' ? '-' : ''}${whole.replace(/^0+(?=\d)/, '') || '0'}${dot ? `.${part || '0'}` : ''}${power}`;
  }

  const tagOf = (e) => (e.tagStart < 0 ? '' : tagNameFull(text.slice(e.tagStart, e.tagEnd), handles));
  // The JSON of a value that is no list and no object.
  function scalar(e) {
    const word = getScalarValue(text, e), tag = tagOf(e), plain = e.style === SCALAR_STYLE.PLAIN;
    if (!tag && !plain) return JSON.stringify(word);
    const type = tag.startsWith(YAML) ? tag.slice(YAML.length) : '';
    if (!tag || ['null', 'bool', 'int', 'float'].includes(type)) {
      const made = resolve(word);
      if (tag && kind !== type && !(type === 'float' && (kind === 'int' || kind === 'infinite'))) fail(`This is marked as !!${type} but is something else`, e.tagStart);
      if (kind === 'infinite') note('infinite', word);
      else if ((kind === 'int' || kind === 'float') && made !== word) note('numbers', `${brief(word)} is ${brief(made)}`);
      else if (kind === 'text' && OLD_TRUTH.test(word)) note('words', word);
      return made ?? JSON.stringify(word);
    }
    if (tag !== '!' && type !== 'str') note('tags', brief(text.slice(e.tagStart, e.tagEnd)));
    if (word === '' && e.valueStart < 0 && ['seq', 'omap', 'pairs'].includes(type)) return '[]';
    if (word === '' && e.valueStart < 0 && ['map', 'set'].includes(type)) return '{}';
    return JSON.stringify(word);
  }

  // A key as text. What is not text stays as it is written, and a list or an object becomes its JSON.
  function key(i) {
    const e = events[real(i)];
    if (e.type === SCALAR) {
      const word = getScalarValue(text, e), tag = tagOf(e);
      if (e.style !== SCALAR_STYLE.PLAIN || tag === '!' || tag === `${YAML}str`) return word;
      if (tag && !tag.startsWith(YAML)) { note('tags', brief(text.slice(e.tagStart, e.tagEnd))); return word; }
      if (resolve(word) !== null) note('keys', brief(word));
      return word || 'null';
    }
    const was = out;
    out = '';
    flat++;
    copying(copy >= 0 ? copy : e.start, () => put(real(i)));
    flat--;
    const made = out;
    out = was;
    note('keys', brief(made));
    return made;
  }

  // ---- merge keys

  const merges = merge && text.includes('<<');
  const filled = new Set();
  const isMerge = (i) => { const e = events[i]; return e.type === SCALAR && e.style === SCALAR_STYLE.PLAIN && e.valueEnd - e.valueStart === 2 && text.startsWith('<<', e.valueStart) && (e.tagStart < 0 || tagOf(e) === `${YAML}merge`); };
  // The objects a merge key takes from, or null when it is an ordinary key.
  function sources(i) {
    const at = real(i), all = [];
    if (events[at].type === MAPPING) return [at];
    if (events[at].type !== SEQUENCE) return null;
    for (let k = at + 1; k < goal[at]; k = after(k)) { if (events[real(k)].type !== MAPPING) return null; all.push(real(k)); }
    return all;
  }
  // The entries of an object with its merge keys filled in. What stands in the object itself wins,
  // then what is merged first.
  function entries(i) {
    const all = [], own = new Set();
    for (let k = i + 1, value; k < goal[i]; k = after(value)) {
      value = after(k);
      const from = isMerge(k) ? sources(value) : null, name = from ? '' : key(k);
      if (from) filled.add(k); else own.add(name);
      all.push({ name, value, from, at: from ? events[k].valueStart : -1 });
    }
    return all.flatMap((entry) => {
      if (!entry.from) return [entry];
      const made = [];
      copying(entry.at, () => {
        for (const from of entry.from) {
          deeper(from);
          spend(STEP);
          const inner = entries(from).filter((e) => { spend(STEP); return !own.has(e.name); });
          depth--;
          for (const e of inner) { own.add(e.name); made.push({ ...e, at: entry.at }); }
        }
      });
      return made;
    });
  }

  function put(i) {
    const e = events[i];
    if (e.type === ALIAS) { note('aliases'); copying(e.anchorStart - 1, () => put(goal[i])); return; }
    if (e.type === SCALAR) { add(scalar(e)); return; }
    const isList = e.type === SEQUENCE, tag = tagOf(e);
    if (tag && tag !== '!' && tag !== `${YAML}${isList ? 'seq' : 'map'}`) note('tags', brief(text.slice(e.tagStart, e.tagEnd)));
    if (goal[i] === i + 1) { add(isList ? '[]' : '{}'); return; }
    deeper(i);
    add(isList ? '[' : '{');
    let some = false;
    const next = () => { if (some) add(','); some = true; line(); };
    if (isList) for (let k = i + 1; k < goal[i]; k = after(k)) { next(); put(k); }
    else if (merges) for (const { name, value, at } of entries(i)) { next(); add(`${JSON.stringify(name)}:${flat ? '' : ' '}`); if (at < 0) put(value); else copying(at, () => put(value)); }
    else for (let k = i + 1; k < goal[i];) { const value = after(k); next(); add(`${JSON.stringify(key(k))}:${flat ? '' : ' '}`); put(value); k = after(value); }
    depth--;
    if (some) line();
    add(isList ? ']' : '}');
  }

  if (!documents.length) throw unreadable(seen.comments ? 'There is nothing in this file but comments' : 'This file is empty');
  const list = documents.length > 1;
  if (list) { out = '['; depth = 1; }
  documents.forEach((at, n) => {
    handles = Object.create(null);
    for (const d of events[at].directives) if (d.kind === 'tag') handles[d.handle] = d.prefix;
    if (list) { add(n ? ',' : ''); line(); }
    put(at + 1);
  });
  if (list) out += '\n]';
  out += '\n';
  flush();

  // ---- what a person should know

  const { comments: c, aliases, tags, numbers, infinite, keys, words } = seen;
  const such = (n, what) => (n === 1 ? `: ${first[what]}` : `, such as ${first[what]}`);
  const notes = [
    list && `It holds ${several(documents.length, 'document')}, which the map shows as a list.`,
    infinite && `${several(infinite, 'value is', 'values are')} text now, because JSON has no such numbers${such(infinite, 'infinite')}.`,
    tags && `${several(tags, 'tag is', 'tags are')} left out${such(tags, 'tags')}.`,
    c && `${several(c, 'comment is', 'comments are')} left out.`,
    aliases && `${several(aliases, 'alias is', 'aliases are')} filled in with what ${aliases === 1 ? 'it stands' : 'they stand'} for.`,
    filled.size && `${several(filled.size, 'merge key is', 'merge keys are')} filled in.`,
    keys && `Keys are always text in JSON. ${several(keys, 'key was', 'keys were')} not${such(keys, 'keys')}.`,
    numbers && `${several(numbers, 'number is', 'numbers are')} written the way of JSON, with the same value${such(numbers, 'numbers')}.`,
    words && `In YAML 1.2, yes, no, on and off are text. ${several(words, 'value is', 'values are')} such a word.`,
  ].filter(Boolean);
  // For saving it as YAML again: what is not in the file then.
  const kept = {
    documents: list,
    left: [tags && `${several(tags, 'tag')} (${tags > 1 ? 'such as ' : ''}${first.tags})`, c && several(c, 'comment')].filter(Boolean),
    filled: [aliases && several(aliases, 'alias', 'aliases'), filled.size && several(filled.size, 'merge key')].filter(Boolean),
    infinite: infinite && several(infinite, 'value'),
  };
  return { pieces, size, notes, kept, without: text.includes('<<') ? [] : ['merge'] };
}
