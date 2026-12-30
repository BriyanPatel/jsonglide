// XML out. A file that came as XML and has only other values gets just these exchanged, and stays as it
// was in everything else. All other documents are written anew.

import { count, several } from '../../bits.js';
import { FALSE, LIST, NULL, NUMBER, OBJECT, STRING, TRUE } from '../../doc.js';
import { nameOf } from './names.js';
import { ATTRIBUTE, CDATA, DEEPEST, EMPTY, ORDER, TEXT } from './parse.js';
import { DATE, Json } from './walk.js';

const PIECE = 1 << 20;
// What no XML file can hold: most control characters, and half surrogate pairs.
const NEVER = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff\ud800-\udfff]/gu;
const SPECIAL = /[&<\r\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff\ud800-\udfff]|\]\]>/u;
const code = (c) => `&#${c.charCodeAt(0)};`;

// Texts as they stand in a file. `lost` counts those that had a sign XML cannot hold.
class Letters {
  constructor() { this.lost = 0; }
  sound(text) { const good = text.replace(NEVER, '\ufffd'); if (good !== text) this.lost++; return good; }
  text(text) { return SPECIAL.test(text) ? this.sound(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\]\]>/g, ']]&gt;').replace(/\r/g, code) : text; }
  // White space alone would be taken for layout. Without others beside it, only a line break makes it so.
  blank(text, others = true) { return text && !/[^ \t\n\r]/.test(text) && (others || text.includes('\n')) ? code(text) + this.text(text.slice(1)) : this.text(text); }
  attribute(text) { return this.sound(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/[\t\n\r]/g, code); }
  comment(text) { return this.sound(text).replace(/\r\n?/g, '\n').replace(/-(?=-|$)/g, '- '); }
  order(text) { return this.sound(text).replace(/\r\n?/g, '\n').replace(/\?>/g, '? >'); }
}

const equal = (a, n, b) => { if (n !== b.length) return false; for (let k = 0; k < n; k++) if (a[k] !== b[k]) return false; return true; };

// Goes along with walk.js and compares the open document with the file. `over` when they are built
// differently, otherwise `changes` are the values that differ.
export class Same {
  constructor(doc, tree, list) {
    Object.assign(this, { doc, tree, list, over: false, changes: [], letters: new Letters(), i: 0 });
    this.stack = [];
    this.scratch = new Json(tree);
  }
  key(text) { return { text, bytes: new TextEncoder().encode(JSON.stringify(text)) }; }
  next(key) {
    const { doc } = this, i = this.i++;
    if (i >= doc.size || doc.hasKey(i) !== !!key) this.over = true;
    else if (key && !equal(key.bytes, key.bytes.length, doc.bytes(doc.number(1, i), doc.number(2, i))) && doc.key(i) !== key.text) this.over = true;
    return i;
  }
  open(key, type) { if (this.over) return; const i = this.next(key); this.stack.push(i); if (!this.over && this.doc.type(i) !== type) this.over = true; }
  close() { if (this.over) return; if (this.doc.next(this.stack.pop()) !== this.i) this.over = true; }
  leaf(key, type, from, to, owner, there = true, as) {
    if (this.over) return;
    const { doc, scratch, list } = this, i = this.next(key);
    if (this.over) return;
    const now = doc.type(i);
    if (now >= LIST) { this.over = true; return; }
    scratch.at = scratch.pieces.length = 0;
    scratch.value(type, from, to, there, as);
    if (!scratch.pieces.length && now === type && equal(scratch.piece, scratch.at, doc.bytes(doc.number(3, i), doc.number(4, i)))) return;
    const { parts, names } = this.tree, what = names[parts.name[owner]], text = now === NULL ? '' : now === STRING ? doc.text(i) : doc.raw(i);
    if (now === STRING && type === STRING) {
      let was = as ?? '';
      if (as === undefined && there) for (let k = from; k < to; k++) was += this.tree.read(k);
      if (was === text) return;
    }
    if (list) {
      // The kind of a value is part of a property list.
      if (type === TRUE || type === FALSE) {
        if ((now === TRUE || now === FALSE) && parts.flag[owner] & EMPTY) this.changes.push({ from: parts.from[owner], to: parts.to[owner], text: `<${text}/>` }); else this.over = true;
        return;
      }
      if (now !== type || (what === 'integer' && !/^-?\d+$/.test(text)) || (what === 'date' && !DATE.test(text)) || (what === 'data' && !/^[\w+/=\s]*$/.test(text))) { this.over = true; return; }
    }
    this.put(from, to, owner, text);
  }
  put(from, to, owner, text) {
    const { parts, names } = this.tree, { letters } = this, kind = parts.kind[owner], tight = this.tree.bytes[parts.from[from] - 1];
    if (kind === ATTRIBUTE) { const now = letters.attribute(text); this.changes.push({ from: parts.from[from], to: parts.to[from], text: tight === 39 ? now.replace(/'/g, '&apos;') : now }); return; }
    if (from === owner) { this.changes.push({ from: parts.from[from], to: parts.to[from], text: kind === ORDER ? (tight > 32 ? ' ' : '') + letters.order(text) : letters.comment(text) }); return; }
    let now = letters.blank(text);
    for (let k = from; k < to; k++) {
      const more = parts.kind[k] === CDATA;
      if (!more && parts.kind[k] !== TEXT) continue;
      this.changes.push({ from: parts.from[k] - (more ? 9 : 0), to: parts.to[k] + (more ? 3 : 0), text: now });
      now = '';
    }
    if (!now) return;
    // There was no text between the tags, or only one tag.
    const end = parts.to[owner];
    this.changes.push(parts.flag[owner] & EMPTY ? { from: end - 2, to: end, text: `>${now}</${names[parts.name[owner]]}>` } : { from: end, to: end, text: now });
  }
  pieces(first = []) {
    const { bytes } = this.tree, out = [];
    let at = 0;
    for (const { from, to, text } of [...first, ...this.changes]) { out.push(bytes.subarray(at, from), text); at = to; }
    out.push(bytes.subarray(at));
    return out;
  }
}

// ---- a document written anew

const ITEM = 'item';
const isRemark = (key) => key === '#comment' || (key[0] === '?' && key.length > 1 && !/^\?xml$/i.test(key) && nameOf(key.slice(1), () => true) === key.slice(1));

export async function anew(job, { before = '<?xml version="1.0" encoding="UTF-8"?>\n', after = '\n', step = '  ' } = {}) {
  const { doc } = job, letters = new Letters(), chunks = [], stack = [], scopes = new Map([['xml', 1], ['xmlns', 1]]);
  const lost = { wrapped: false, kinds: 0, nothing: 0, lists: 0, single: 0, nested: 0 }, renamed = new Map();
  let out = before, begun = false, renames = 0, open = 0, deepest = 0;
  const known = (prefix) => scopes.get(prefix) > 0;
  const named = (key, simple) => {
    const name = /^[A-Za-z_][\w.-]*$/.test(key) && !key.includes('_x') ? key : nameOf(key, known, simple);
    if (name !== key) { renames++; if (renamed.size < 3) renamed.set(key, name); }
    return name;
  };
  const scalar = (i) => doc.type(i) < LIST;
  const word = (i) => {
    const type = doc.type(i);
    if (type === STRING) return doc.text(i);
    if (type === NULL) { lost.nothing++; return ''; }
    lost.kinds++;
    return doc.raw(i);
  };
  // `deep` is how far a line is indented, or -1 where a line break would change the text.
  const line = (deep) => { if (deep >= 0) { if (begun) out += '\n'; out += step.repeat(Math.min(deep, 60)); } begun = true; };
  const inner = (deep) => (deep < 0 ? -1 : deep + 1);

  // Is there text among the values from `at` to `end`? It is `plain` when white space alone is read as
  // text there, by the rule at the top of walk.js.
  function texts(at, end, list) {
    let solid = false, any = false, before = false, after = false, lines = false, elements = 0;
    for (let k = at; k < end; k = doc.next(k)) {
      if (!(scalar(k) && (list || doc.key(k) === '#text'))) {
        if (list && !(doc.type(k) === OBJECT && doc.hasKey(k + 1) && isRemark(doc.key(k + 1)))) { elements++; after = false; }
        continue;
      }
      const t = doc.type(k) === STRING ? doc.text(k) : 'x';
      if (!t) continue;
      any = after = true;
      if (!elements) before = true;
      if (/[^ \t\n\r]/.test(t)) solid = true;
      if (t.includes('\n')) lines = true;
    }
    return { any, plain: solid || !(before || after || lines) };
  }
  const wholeList = (i) => doc.type(i) === LIST && [...doc.members(i)].every(scalar);

  // One value as an element. What lies inside an object or a list is left on the stack.
  function element(i, key, deep, single = true) {
    const type = doc.type(i), end = doc.next(i);
    deepest = Math.max(deepest, open + 1);
    line(deep);
    if (type < LIST) {
      const name = named(key, single), text = word(i);
      out += text ? `<${name}>${letters.blank(text, false)}</${name}>` : `<${name}/>`;
      return;
    }
    if (type === LIST) {
      const name = named(key, single && end === i + 1);
      if (end === i + 1) { lost.nothing++; out += `<${name}/>`; return; }
      lost.nested++;
      out += `<${name}>`;
      open++;
      stack.push({ at: i + 1, end, list: ITEM, single: doc.next(i + 1) === end, name, deep: inner(deep), back: deep });
      return;
    }
    // Attributes first, because they may declare the prefix of the element.
    const mine = new Map(), spaces = [];
    let rest = 0, content = -1, bare = -1;
    for (let k = i + 1; k < end; k = doc.next(k)) {
      const own = doc.key(k);
      if (own[0] === '@' && scalar(k) && !mine.has(own)) { mine.set(own, k); if (own.startsWith('@xmlns:')) spaces.push(own.slice(7)); continue; }
      rest++;
      if (own === '#content' && doc.type(k) === LIST) content = k;
      if (own === '#text' && scalar(k)) bare = k;
    }
    for (const p of spaces) scopes.set(p, (scopes.get(p) ?? 0) + 1);
    const simple = !mine.size && (rest === 0 || (rest === 1 && bare >= 0)), name = named(key, single && simple);
    if (rest === 0 && !mine.size) lost.nothing++;
    out += `<${name}`;
    for (const [own, k] of mine) out += ` ${named(own.slice(1), true)}="${letters.attribute(word(k))}"`;
    const quiet = !rest || (rest === 1 && content >= 0 && doc.next(content) === content + 1);
    if (quiet) { out += '/>'; for (const p of spaces) scopes.set(p, scopes.get(p) - 1); return; }
    out += '>';
    const own = bare >= 0 && texts(i + 1, end, false), keeps = mine.get('@xml:space'), broken = own.any || (keeps && doc.text(keeps) === 'preserve') || (content >= 0 && texts(content + 1, doc.next(content), true).any);
    open++;
    stack.push({ at: i + 1, end, list: null, name, mine, spaces, plain: own.plain, others: rest > 1, back: deep, deep: broken ? -1 : inner(deep) });
  }
  // What stands under a key of an object that is an element.
  function member(k, f) {
    const key = doc.key(k), type = doc.type(k), end = doc.next(k);
    if (key === '#text' && type < LIST) { out += f.plain ? letters.text(word(k)) : letters.blank(word(k), f.others); return; }
    if (key === '#content' && type === LIST) { stack.push({ at: k + 1, end, content: true, deep: f.deep, back: -2, plain: texts(k + 1, end, true).plain }); return; }
    if (isRemark(key) && (type < LIST || (end > k + 1 && wholeList(k)))) {
      for (const one of type < LIST ? [k] : doc.members(k)) {
        line(f.deep);
        out += key === '#comment' ? `<!--${letters.comment(word(one))}-->` : `<?${key.slice(1)}${((t) => t && ` ${t}`)(letters.order(word(one)))}?>`;
      }
      return;
    }
    if (type !== LIST) { element(k, key, f.deep); return; }
    if (end === k + 1) { lost.lists++; return; }
    const single = doc.next(k + 1) === end;
    if (single) lost.single++;
    stack.push({ at: k + 1, end, list: key, single, deep: f.deep, back: -2 });
  }

  // The outermost element: the one key of the document, or one made for it.
  const heads = [];
  let remarks = true;
  if (doc.type(0) === OBJECT) {
    for (let k = 1, end = doc.next(0); k < end && heads.length < 2; k = doc.next(k)) {
      const key = doc.key(k);
      if (key === '#content' && doc.type(k) === LIST && doc.next(0) === doc.next(k) && k === 1) {
        for (const o of doc.members(k)) {
          if (doc.type(o) !== OBJECT || doc.next(o) === o + 1 || doc.next(o + 1) !== doc.next(o)) { remarks = false; break; }
          if (!(isRemark(doc.key(o + 1)) && scalar(o + 1))) heads.push(o + 1);
        }
      } else if (!(isRemark(key) && (scalar(k) || wholeList(k)))) heads.push(k);
    }
  }
  const one = heads[0], sound = remarks && heads.length === 1 && !/^[@#]/.test(doc.key(one)) && (doc.type(one) !== LIST || doc.next(one + 1) === doc.next(one));
  const start = step === null ? -1 : 0;
  if (sound) stack.push({ at: 1, end: doc.next(0), list: null, deep: start, back: -2 });
  else { lost.wrapped = true; element(0, 'root', start); }

  for (let turns = 0; stack.length;) {
    if ((++turns & 63) === 0 && job.due) await job.turn(stack.at(-1).at / doc.size);
    if (out.length > PIECE) { chunks.push(out); out = ''; }
    const f = stack.at(-1), k = f.at;
    if (k >= f.end) {
      stack.pop();
      if (f.back === -2) continue;
      if (f.deep >= 0) line(f.back);
      out += `</${f.name}>`;
      open--;
      for (const p of f.spaces ?? []) scopes.set(p, scopes.get(p) - 1);
      continue;
    }
    f.at = doc.next(k);
    if (f.list === null) { if (f.mine?.get(doc.key(k)) !== k) member(k, f); }
    // Entries of `#content`: texts, and objects with an element each.
    else if (f.content) {
      if (scalar(k)) out += f.plain ? letters.text(word(k)) : letters.blank(word(k));
      else if (doc.type(k) === OBJECT) stack.push({ at: k + 1, end: doc.next(k), list: null, deep: f.deep, back: -2 });
      else element(k, ITEM, f.deep);
    } else element(k, f.list, f.deep, f.single);
  }
  chunks.push(out, after);

  const { repeats } = job.engine.facts(), examples = [...renamed].map(([key, name]) => `${JSON.stringify(key)} is ${name}`);
  return { chunks, lost: letters.lost, notes: [
    deepest > DEEPEST && `This has ${count(deepest)} levels. JSONGlide reads XML up to ${count(DEEPEST)}, and other programs may stop earlier.`,
    lost.wrapped && 'XML needs one outermost element, so all of it stands inside <root>.',
    lost.nested && `XML has no list of its own. The entries of ${several(lost.nested, 'list')} are elements named <${ITEM}>.`,
    lost.kinds && `XML knows only text. ${several(lost.kinds, 'number or truth value', 'numbers and truth values')} will be read back as text, written as now.`,
    lost.nothing && `${several(lost.nothing, 'null or empty value', 'nulls and empty values')} will be read back as empty text.`,
    lost.lists && `${several(lost.lists, 'empty list is', 'empty lists are')} left out, because nothing would stand there.`,
    lost.single && `${several(lost.single, 'list has', 'lists have')} only one entry, and will be read back as that entry alone.`,
    renames && `${several(renames, 'key is not a name', 'keys are not names')} that all XML programs allow, and ${renames === 1 ? 'is' : 'are'} written with codes: ${examples.join(', ')}. JSONGlide and .NET read ${renames === 1 ? 'it' : 'them'} back.`,
    repeats && `${several(repeats, 'key is', 'keys are')} repeated inside an object. In XML that is a list.`,
  ].filter(Boolean) };
}

// ---- property lists

export async function propertyListAnew(job, { before, after, dates }) {
  const { doc } = job, letters = new Letters(), chunks = [], stack = [];
  let out = `${before}<plist version="1.0">\n`, nulls = 0;
  for (let i = 0; i < doc.size || stack.length;) {
    if (job.due) await job.turn(i / doc.size);
    const f = stack.at(-1), pad = '\t'.repeat(stack.length);
    if (f && i >= f.end) { stack.pop(); out += `${pad.slice(1)}</${f.name}>\n`; continue; }
    if (doc.hasKey(i)) out += `${pad}<key>${letters.text(doc.key(i))}</key>\n`;
    const type = doc.type(i), end = doc.next(i);
    if (type >= LIST) {
      const name = type === LIST ? 'array' : 'dict';
      if (end === i + 1) out += `${pad}<${name}/>\n`; else { out += `${pad}<${name}>\n`; stack.push({ end, name }); }
    } else if (type === NUMBER) { const raw = doc.raw(i), name = /^-?\d+$/.test(raw) ? 'integer' : 'real'; out += `${pad}<${name}>${raw}</${name}>\n`; }
    else if (type === STRING || type === NULL) {
      const text = type === NULL ? '' : doc.text(i), name = dates && DATE.test(text) ? 'date' : 'string';
      if (type === NULL) nulls++;
      out += `${pad}<${name}>${letters.text(text)}</${name}>\n`;
    } else out += `${pad}<${doc.raw(i)}/>\n`;
    if (out.length > PIECE) { chunks.push(out); out = ''; }
    i++;
  }
  chunks.push(`${out}</plist>`, after);
  const { repeats } = job.engine.facts();
  return { chunks, lost: letters.lost, notes: [
    nulls && `A property list has no null. ${several(nulls, 'is', 'are')} written as empty text.`,
    repeats && `${several(repeats, 'key is', 'keys are')} repeated inside an object. Most programs read only one of them.`,
  ].filter(Boolean) };
}
