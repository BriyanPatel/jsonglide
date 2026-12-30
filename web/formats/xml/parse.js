// A small strict XML parser. It goes over the bytes once and notes what stands where; nothing is
// copied. It asks for nothing outside the file, and what a document type may add has a limit.

import { count } from '../../bits.js';
import { unreadable } from '../../doc.js';
import { NAME } from './names.js';

export const ELEMENT = 1;
export const ATTRIBUTE = 2;
export const TEXT = 3;
export const CDATA = 4;
export const REMARK = 5;
export const ORDER = 6;          // a processing instruction
export const RAW = 1;            // has references or line ends to turn into others
export const BLANK = 2;          // white space alone
export const LINE = 4;           // has a line break
export const EMPTY = 8;          // <a/>

export const DEEPEST = 5000;     // levels. Browsers stop there too
const COPIES = 1e7;              // letters that entities may add
const CHAIN = 40;                // entities within entities
const GIVEN = Object.assign(Object.create(null), { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" });
const DECLARATION = /^<\?xml\s+version\s*=\s*(?:"1\.\d+"|'1\.\d+')(?:\s+encoding\s*=\s*(?:"([A-Za-z][\w.-]*)"|'([A-Za-z][\w.-]*)'))?(?:\s+standalone\s*=\s*(?:"(?:yes|no)"|'(?:yes|no)'))?\s*\?>/;
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

// What each byte means in a text: 1 blank, 2 line break, 3 carriage return, 4 <, 5 &, 6 ], 7 the start
// of U+FFFE and U+FFFF, 8 not allowed.
const MEANS = new Uint8Array(256), NAMED = new Uint8Array(256);
for (let c = 0; c < 32; c++) MEANS[c] = 8;
for (const [c, m] of [[32, 1], [9, 1], [10, 2], [13, 3], [60, 4], [38, 5], [93, 6], [0xef, 7]]) MEANS[c] = m;
for (let c = 0; c < 256; c++) NAMED[c] = c > 127 || /[\w.:-]/.test(String.fromCharCode(c)) ? 1 : 0;
const blank = (c) => c === 32 || c === 10 || c === 9 || c === 13;

// What is noted about each part of the file, in reading order. The parts inside part `i` are `i + 1`
// up to `next[i]`. `from` and `to` are the text of a text, an attribute or a remark. For an element
// they are its first tag.
class Parts {
  constructor() {
    this.size = 0;
    this.kind = new Uint8Array(4096);
    this.flag = new Uint8Array(4096);
    this.name = new Uint32Array(4096);
    this.from = new Uint32Array(4096);
    this.to = new Uint32Array(4096);
    this.next = new Uint32Array(4096);
  }
  add(kind, name, from, to, flag) {
    const i = this.size++;
    if (i === this.kind.length) for (const key of ['kind', 'flag', 'name', 'from', 'to', 'next']) { const more = new this[key].constructor(i * 2); more.set(this[key]); this[key] = more; }
    this.kind[i] = kind; this.flag[i] = flag; this.name[i] = name; this.from[i] = from; this.to[i] = to; this.next[i] = i + 1;
    return i;
  }
}

// Checks that the bytes are UTF-8, and turns other encodings into it. `label` is what the file says.
export async function plain(job, data) {
  let bytes = new Uint8Array(data);
  const mark = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  if (mark) bytes = bytes.subarray(3);
  const wide = bytes[0] === 60 && bytes[1] === 0 ? 'utf-16le' : bytes[0] === 0 && bytes[1] === 60 ? 'utf-16be' : '';
  const start = decoder.decode(bytes.subarray(0, 400)), said = DECLARATION.exec(start), label = (said?.[1] ?? said?.[2] ?? '').toLowerCase();
  let name = wide || label;
  if (!wide && /^(utf-?8|utf-?16.*|ucs-2|(us-)?ascii|)$/.test(label)) name = '';       // the page has turned UTF-16 into UTF-8
  let other = null;
  if (name) {
    try { other = new TextDecoder(name, { fatal: true }); } catch { throw new Error(`The file says it is written in ${label}. This browser does not know that encoding.`); }
    try { bytes = new TextEncoder().encode(other.decode(bytes)); } catch { throw new Error(`This file says it is written in ${name}, but it is not.`); }
  } else {
    const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    for (let at = 0; at < bytes.length || at === 0; at += 1 << 20) {
      if (job.due) await job.turn(at / bytes.length / 10);
      try { strict.decode(bytes.subarray(at, at + (1 << 20)), { stream: at + (1 << 20) < bytes.length }); } catch { throw unreadable('This is not UTF-8 text. If it is written in another encoding, the first line has to say so.', bytes, firstBad(bytes, Math.max(0, at - 4))); }
    }
  }
  return { bytes, mark, label };
}
function firstBad(bytes, at) {
  while (at && (bytes[at] & 0xc0) === 0x80) at--;
  const strict = new TextDecoder('utf-8', { fatal: true });
  for (;;) {
    const c = bytes[at], long = c < 0x80 ? 1 : c < 0xe0 ? 2 : c < 0xf0 ? 3 : 4;
    try { strict.decode(bytes.subarray(at, at + long)); } catch { return at; }
    at += long;
  }
}

export async function parse(job, b, { remarks = false } = {}) {
  const n = b.length, parts = new Parts();
  const stop = (message, at) => { throw unreadable(message, b, at); };
  const text = (from, to) => decoder.decode(b.subarray(from, to));
  const row = (at) => { let line = 1; for (let k = b.indexOf(10); k >= 0 && k < at; k = b.indexOf(10, k + 1)) line++; return count(line); };
  const is = (at, word) => { for (let k = 0; k < word.length; k++) if (b[at + k] !== word.charCodeAt(k)) return false; return true; };
  const find = (word, at) => { for (let k = b.indexOf(word.charCodeAt(0), at); k >= 0; k = b.indexOf(word.charCodeAt(0), k + 1)) if (is(k, word)) return k; return -1; };
  const skip = (at) => { while (blank(b[at])) at++; return at; };
  const shown = (at) => (at < n ? `“${String.fromCodePoint(text(at, at + 4).codePointAt(0))}”` : 'the end of the file');

  // ---- names, each stored once. Number 0 is no name.
  const names = ['#comment'], nameFrom = [0], nameTo = [0], prefix = [0], declares = [0], prefixes = new Map([['', 0], ['xml', 1], ['xmlns', 2]]), inForce = [1, 1, 1];
  let slots = new Int32Array(1024);
  const code = (from, to) => { let h = to - from; for (let k = from; k < to; k++) h = Math.imul(h ^ b[k], 0x01000193); return h ^ (h >>> 15); };
  const prefixNumber = (p) => { let i = prefixes.get(p); if (i === undefined) { prefixes.set(p, i = prefixes.size); inForce[i] = 0; } return i; };
  function nameAt(from, what) {
    let to = from, h = 0;
    while (NAMED[b[to]] === 1) { h = Math.imul(h ^ b[to], 0x01000193); to++; }
    if (to === from) stop(what(shown(from)), from);
    h = (h ^ (h >>> 15)) >>> 0;
    const mask = slots.length - 1;
    let slot = h & mask;
    for (let id; (id = slots[slot]) !== 0; slot = (slot + 1) & mask) {
      const start = nameFrom[id];
      if (nameTo[id] - start !== to - from) continue;
      let k = 0;
      while (from + k < to && b[start + k] === b[from + k]) k++;
      if (from + k === to) { end = to; return id; }
    }
    const name = text(from, to), id = names.length, colon = name.indexOf(':');
    if (!NAME.test(name)) stop(what(`“${name.length > 60 ? `${name.slice(0, 60)}…` : name}”`), from);
    names.push(name); nameFrom.push(from); nameTo.push(to);
    prefix.push(colon > 0 ? prefixNumber(name.slice(0, colon)) : 0);
    declares.push(name.startsWith('xmlns:') ? prefixNumber(name.slice(6)) : -1);
    slots[slot] = id;
    if (names.length * 2 > slots.length) {
      const old = slots;
      slots = new Int32Array(old.length * 4);
      const wide = slots.length - 1;
      for (const id of old) if (id) { let h = 0; for (let k = nameFrom[id]; k < nameTo[id]; k++) h = Math.imul(h ^ b[k], 0x01000193); let s = ((h ^ (h >>> 15)) >>> 0) & wide; while (slots[s]) s = (s + 1) & wide; slots[s] = id; }
    }
    end = to;
    return id;
  }
  let end = 0;                   // where the last name or reference ended

  // ---- references and entities
  const entities = new Map(), outside = new Set();
  let beyond = false;            // more is declared in a place that is not looked at
  let added = 0, filled = 0;
  const legal = (c) => c === 9 || c === 10 || c === 13 || (c >= 32 && c < 0xd800) || (c > 0xdfff && c < 0xfffe) || (c > 0xffff && c < 0x110000);
  const REFERENCE = /&(?:#(\d+)|#x([\da-fA-F]+)|([^\s&;<>"'#]+));/g;
  const number = (ten, sixteen) => { const c = ten ? Number(ten) : parseInt(sixteen, 16); return legal(c) ? String.fromCodePoint(c) : null; };
  // The text an entity stands for. Each is worked out once.
  function worth(name, at, deep = 0) {
    if (name in GIVEN) return GIVEN[name];
    const e = entities.get(name);
    if (!e || e.outside) {
      if (!e && !beyond) stop(`XML does not know &${name}; here. Only &amp; &lt; &gt; &quot; and &apos; are known without a document type.`, at);
      return `&${name};`;
    }
    if (e.busy) stop(`The entity &${name}; stands for itself, so it has no end`, at);
    if (deep > CHAIN) stop(`Entities stand for entities more than ${CHAIN} times over. This is refused.`, at);
    if (e.text === undefined) {
      e.busy = true;
      if (e.value.includes('<')) stop(`The entity &${name}; stands for tags. Only entities that stand for text can be read.`, at);
      if (/&/.test(e.value.replace(REFERENCE, ''))) stop(`The entity &${name}; stands for a text with an & that has no meaning`, at);
      e.text = e.value.replace(REFERENCE, (all, ten, sixteen, other) => {
        const is = other ? worth(other, at, deep + 1) : number(ten, sixteen);
        if (is === null) stop(`${all} is no letter that XML allows`, at);
        grow(is.length, at);
        return is;
      });
      e.busy = false;
    }
    return e.text;
  }
  const grow = (by, at) => { added += by; if (added > COPIES) stop(`The entities of this file repeat its parts so often that it would become very large. More than ${count(COPIES)} added letters are refused.`, at); };
  function reference(at) {
    let to = at + 1;
    while (to < n && to - at < 1000 && b[to] !== 59 && MEANS[b[to]] !== 4 && b[to] !== 38 && !blank(b[to])) to++;
    const all = b[to] === 59 ? text(at, to + 1) : '', [is, ten, sixteen, name] = [...all.matchAll(REFERENCE)][0] ?? [];
    if (is !== all || !is || (name && !NAME.test(name))) stop('An & has to be written as &amp; here', at);
    end = to + 1;
    if (!name) { if (number(ten, sixteen) === null) stop(`${all} is no letter that XML allows`, at); return; }
    if (name in GIVEN) return;
    const e = entities.get(name);
    if (e && !e.outside) filled++;
    const now = worth(name, at);
    if (!e || e.outside) outside.add(name); else grow(now.length, at);
  }
  const put = (all) => all.replace(REFERENCE, (_, ten, sixteen, name) => (name ? worth(name, 0) : number(ten, sixteen)));
  // The letters of a text, an attribute or a remark.
  const read = (i) => {
    const all = text(parts.from[i], parts.to[i]), kind = parts.kind[i];
    if (!(parts.flag[i] & RAW)) return all;
    if (kind !== ATTRIBUTE) return kind === TEXT ? put(all.replace(/\r\n?/g, '\n')) : all.replace(/\r\n?/g, '\n');
    // A line break in the file is a space. One written as &#10; stays.
    return all.replace(/\r\n|[\t\n\r]/g, ' ').replace(REFERENCE, (one, ten, sixteen, name) => (name ? worth(name, 0).replace(/[\t\n\r]/g, ' ') : number(ten, sixteen)));
  };
  // Control characters are not allowed anywhere, not even in a comment.
  function checked(from, to) {
    let flag = 0;
    for (let k = from; k < to; k++) {
      const m = MEANS[b[k]];
      if (m === 3) flag |= RAW;
      else if (m >= 7 && (m === 8 || (b[k + 1] === 0xbf && b[k + 2] >= 0xbe))) bad(k);
    }
    return flag;
  }
  const bad = (at) => stop(`The control character U+${text(at, at + 3).codePointAt(0).toString(16).toUpperCase().padStart(4, '0')} is not allowed in XML`, at);

  // ---- comments, instructions and the document type
  let deep = 0;
  const about = { comments: 0, orders: 0, inside: { comments: 0, orders: 0 }, cdata: 0, defaults: false };
  const strange = new Set();
  function comment(at) {
    const close = find('--', at + 4);
    if (close < 0) stop('This comment has no end. It ends with -->', at);
    if (b[close + 2] !== 62) stop('Two dashes (--) cannot stand inside a comment', close);
    const flag = checked(at + 4, close);
    if (!inType) { about.comments++; if (deep) about.inside.comments++; if (remarks) parts.add(REMARK, 0, at + 4, close, flag); }
    return close + 3;
  }
  function order(at) {
    const id = nameAt(at + 2, (what) => `The name of an instruction (<?name …?>) was expected here, not ${what}`), from = end;
    if (names[id].toLowerCase() === 'xml') stop(names[id] === 'xml' && !at ? 'The first line is not right. It has to be like <?xml version="1.0" encoding="UTF-8"?>' : 'The XML declaration (<?xml …?>) can only stand at the very start of the file', at);
    const close = find('?>', from), start = skip(from);
    if (close < 0) stop('This instruction has no end. It ends with ?>', at);
    if (start === from && start !== close) stop(`${shown(from)} cannot stand here`, from);
    const flag = checked(from, close);
    if (!inType) { about.orders++; if (deep) about.inside.orders++; if (remarks) parts.add(ORDER, id, Math.min(start, close), close, flag); }
    return close + 2;
  }
  let inType = false;
  const quoted = (at, what) => {
    if (b[at] !== 34 && b[at] !== 39) stop(`${what} in quotes was expected here, not ${shown(at)}`, at);
    const close = b.indexOf(b[at], at + 1);
    if (close < 0) stop('This quote is not closed', at);
    checked(at + 1, close);
    return close + 1;
  };
  // SYSTEM "a" or PUBLIC "a" "b". Where that is does not matter: nobody goes there.
  function place(at, both = true) {
    const open = is(at, 'PUBLIC');
    at = quoted(skip(at + 6), 'An address');
    if (!open) return at;
    const more = skip(at);
    return both || b[more] === 34 || b[more] === 39 ? quoted(more, 'An address') : at;
  }
  function doctype(start) {
    let at = skip(start + 9);
    if (at === start + 9) stop('A space is missing after <!DOCTYPE', at);
    nameAt(at, (what) => `The name of the outermost element was expected here, not ${what}`);
    at = skip(end);
    if (is(at, 'SYSTEM') || is(at, 'PUBLIC')) { beyond = true; at = skip(place(at)); }
    if (b[at] === 91) {
      inType = true;
      let blind = false;         // after a part from outside, what is declared here may not count
      for (at = skip(at + 1); b[at] !== 93; at = skip(at)) {
        if (at >= n) stop('The document type has no end', start);
        if (is(at, '<!--')) at = comment(at);
        else if (is(at, '<?')) at = order(at);
        else if (b[at] === 37) { nameAt(at + 1, () => 'A % has no meaning here'); if (b[end] !== 59) stop('A ; is missing here', end); beyond = blind = true; at = end + 1; }
        else if (is(at, '<!ENTITY') && blank(b[at + 8])) at = entity(at, blind);
        else if (is(at, '<!ELEMENT') || is(at, '<!ATTLIST') || is(at, '<!NOTATION')) {
          const list = is(at, '<!ATTLIST');
          for (at += 9; b[at] !== 62; at++) {
            if (at >= n) stop('The document type has no end', start);
            if (b[at] === 34 || b[at] === 39) { if (list) about.defaults = true; at = quoted(at, '') - 1; } else if (b[at] === 60) stop('A > is missing before this', at);
          }
          at++;
        } else stop(`${shown(at)} cannot stand here in a document type`, at);
      }
      inType = false;
      at = skip(at + 1);
    }
    if (b[at] !== 62) stop(at < n ? `${shown(at)} cannot stand here in a document type` : 'The document type has no end', at < n ? at : start);
    return at + 1;
  }
  function entity(start, blind) {
    let at = skip(start + 8), part = false;
    if (b[at] === 37) { part = true; at = skip(at + 1); }
    const name = names[nameAt(at, (what) => `The name of an entity was expected here, not ${what}`)];
    at = skip(end);
    let made;
    if (is(at, 'SYSTEM') || is(at, 'PUBLIC')) {
      made = { outside: true };
      at = skip(place(at));
      if (is(at, 'NDATA')) { nameAt(skip(at + 5), (what) => `A name was expected here, not ${what}`); at = skip(end); }
    } else {
      const from = at + 1;
      at = quoted(at, 'What the entity stands for');
      const value = text(from, at - 1).replace(/\r\n?/g, '\n');
      made = { value: value.replace(/&#(?:(\d+)|x([\da-fA-F]+));/g, (all, ten, sixteen) => number(ten, sixteen) ?? stop(`${all} is no letter that XML allows`, from)) };
      if (value.includes('%')) made.outside = !part && /%[^\s;%]+;/.test(value);
      at = skip(at);
    }
    if (b[at] !== 62) stop(`A > was expected here, not ${shown(at)}`, at);
    // The first one counts.
    if (!part && !entities.has(name)) { if (blind) made = { outside: true }; entities.set(name, made); }
    return at + 1;
  }

  // ---- elements
  let open = new Uint32Array(64), root = -1, rootEnd = 0, typed = null, seen = new Uint32Array(1024), stamp = 0, turns = 0;
  const name = (at) => nameAt(at, (what) => (what[0] === '“' && NAMED[b[at]] ? `${what} is no name that XML allows` : 'A < has to be written as &lt; here, unless a tag begins'));
  function tag(start) {
    const id = name(start + 1), i = parts.add(ELEMENT, id, start, 0, 0);
    stamp++;
    let at = end, declared = false, odd = prefix[id] !== 0;
    for (;;) {
      const gap = at;
      at = skip(at);
      const c = b[at];
      if (c === 62) { at++; break; }
      if (c === 47) { if (b[at + 1] !== 62) stop('A > was expected after this /', at + 1 < n ? at + 1 : at); parts.flag[i] = EMPTY; at += 2; break; }
      if (at >= n) stop(`The tag <${names[id]}> has no end`, start);
      if (at === gap) stop(NAMED[c] ? 'A space is missing before this attribute' : `${shown(at)} cannot stand inside a tag`, at);
      const from = at, a = nameAt(at, (what) => (c === 60 ? `A > is missing: the tag <${names[id]}> is still open` : `The name of an attribute was expected here, not ${what}`));
      if (seen.length <= a) { const more = new Uint32Array(names.length * 2); more.set(seen); seen = more; }
      if (seen[a] === stamp) stop(`The attribute ${names[a]} stands here twice`, from);
      seen[a] = stamp;
      at = skip(end);
      if (b[at] !== 61) stop(`The attribute ${names[a]} has no value. It has to be like ${names[a]}="…"`, from);
      at = skip(at + 1);
      const quote = b[at];
      if (quote !== 34 && quote !== 39) stop(`The value of an attribute needs quotes: ${names[a]}="…"`, at);
      const first = ++at;
      let flag = 0;
      while (b[at] !== quote) {
        if (at >= n) stop('This quote is not closed', first - 1);
        const m = MEANS[b[at]];
        if (m === 0 || m === 6 || b[at] === 32) at++;
        else if (m <= 3) { flag |= RAW; at++; }
        else if (m === 5) { flag |= RAW; reference(at); at = end; }
        else if (m === 4) stop('A < has to be written as &lt; here. Is a quote before it not closed?', at);
        else if (m === 8 || (b[at + 1] === 0xbf && b[at + 2] >= 0xbe)) bad(at);
        else at++;
      }
      parts.add(ATTRIBUTE, a, first, at, flag);
      at++;
      if (declares[a] > 0) { declared = true; inForce[declares[a]]++; } else if (prefix[a] !== 0) odd = true;
    }
    parts.to[i] = at;
    if (odd) for (let k = i; k < parts.size; k++) { const p = prefix[parts.name[k]]; if (inForce[p] < 1 && strange.size < 50) strange.add(names[parts.name[k]].split(':')[0]); }
    if (parts.flag[i] & EMPTY) { leave(i, declared); return at; }
    if (deep === DEEPEST) stop(`This is nested too deeply. XML can be read up to ${count(DEEPEST)} levels.`, start);
    if (deep === open.length) { const more = new Uint32Array(deep * 2); more.set(open); open = more; }
    open[deep++] = declared ? i + 0x80000000 : i;
    return at;
  }
  function leave(i, declared) {
    parts.next[i] = parts.size;
    if (declared) for (let k = i + 1; parts.kind[k] === ATTRIBUTE && k < parts.size; k++) if (declares[parts.name[k]] > 0) inForce[declares[parts.name[k]]]--;
  }
  function close(start) {
    const id = name(start + 2), at = skip(end), mine = open[deep - 1] & 0x7fffffff;
    if (b[at] !== 62) stop(at < n ? `A > was expected here, not ${shown(at)}` : `The tag </${names[id]}> has no end`, at < n ? at : start);
    if (parts.name[mine] !== id) stop(`</${names[id]}> does not fit here: <${names[parts.name[mine]]}> from line ${row(parts.from[mine])} is still open`, start);
    leave(mine, open[deep - 1] > 0x7fffffff);
    deep--;
    return at + 1;
  }
  // Text up to the next tag.
  function words(start) {
    let at = start, flag = BLANK;
    for (; at < n; at++) {
      const m = MEANS[b[at]];
      if (m === 0) flag &= ~BLANK;
      else if (m === 1) continue;
      else if (m === 2) flag |= LINE;
      else if (m === 3) flag |= LINE | RAW;
      else if (m === 4) break;
      else {
        flag &= ~BLANK;
        if (m === 5) { flag |= RAW; reference(at); at = end - 1; }
        else if (m === 6) { if (b[at + 1] === 93 && b[at + 2] === 62) stop(']]> cannot stand in a text. Write ]]&gt;', at); }
        else if (m === 8 || (b[at + 1] === 0xbf && b[at + 2] >= 0xbe)) bad(at);
      }
    }
    parts.add(TEXT, 0, start, at, flag);
    return at;
  }

  let at = DECLARATION.exec(text(0, 400))?.[0].length ?? 0;
  while (at < n) {
    if ((++turns & 255) === 0 && job.due) await job.turn(0.1 + (at / n) * 0.5);
    if (b[at] !== 60) {
      if (deep) { at = words(at); continue; }
      const from = at;
      at = skip(at);
      if (at < n && b[at] !== 60) stop(MEANS[b[at]] === 8 ? `The control character U+${b[at].toString(16).toUpperCase().padStart(4, '0')} is not allowed in XML` : root < 0 && !from ? 'This is not XML. It has to begin with a tag.' : `Text cannot stand ${root < 0 ? 'before' : 'after'} the outermost element`, at);
      continue;
    }
    const c = b[at + 1];
    if (c === 47) { if (!deep) stop('This closes an element that was never opened', at); at = close(at); if (!deep) rootEnd = at; }
    else if (c === 63) at = order(at);
    else if (c !== 33) {
      if (!deep) { if (root >= 0) stop(`There can be only one outermost element, and that was <${names[parts.name[root]]}>, from line ${row(parts.from[root])}`, at); root = parts.size; }
      at = tag(at);
      if (!deep) rootEnd = at;
    } else if (is(at, '<!--')) at = comment(at);
    else if (deep && is(at, '<![CDATA[')) {
      const from = at + 9, close = find(']]>', from);
      if (close < 0) stop('This CDATA section has no end. It ends with ]]>', at);
      about.cdata++;
      parts.add(CDATA, 0, from, close, checked(from, close) | (close === from ? BLANK | LINE : 0));
      at = close + 3;
    } else if (root < 0 && !typed && is(at, '<!DOCTYPE')) { const from = at; at = doctype(at); typed = [from, at]; }
    else stop(is(at, '<!DOCTYPE') ? 'A document type can stand only once, before the outermost element' : 'This begins like a comment, but is none. A comment is written <!-- … -->', at);
  }
  if (deep) { const i = open[deep - 1] & 0x7fffffff; stop(`<${names[parts.name[i]]}> from line ${row(parts.from[i])} is never closed`, n); }
  if (root < 0) throw new Error('There is no element in this file');
  return { bytes: b, parts, names, read, text, root, rootEnd, typed, about, outside, strange, filled };
}
