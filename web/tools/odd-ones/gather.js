// Finds what in the document can be compared, and counts. Values that mean the same get the same
// place: `$.users[*].email` is one place, however many users there are. An object that is used as a
// list, with names or dates for keys, is treated as one.
//
// The first pass goes down level by level, because the keys of a whole level tell what its objects
// are. The second pass looks at every simple value once.

import { FALSE, LIST, NULL, NUMBER, OBJECT, STRING, TRUE } from '../../doc.js';
import { AHEAD, dayOf, FORMS, formOf, formOfBytes, lossOf, tidy } from './forms.js';

export const LEAST = 8;          // fewer things than this say nothing about each other
export const ITEM = -1;          // in place of a key: any item of a list
export const ANY = -2;           // any value of an object that is used as a list
export const NTH = -10;          // and below: an item by its position, for rows of a table
const REPEATED = 64;             // DUP_KEY of core/json.blood
const WORDS = 60;                // different values up to which a place counts as a choice
const SHAPES = 30;
const EDGE = 12;                 // largest and smallest numbers kept
const SAMPLE = 1001;

// How many of `n` may differ and still be the odd ones.
export const few = (n) => (n < LEAST ? 0 : Math.max(1, Math.floor(Math.min(n * 0.05, 4 + n * 0.005))));

const fewer = (n) => (n < 50 ? 0 : Math.max(1, Math.floor(Math.min(n * 0.01, 3 + n * 0.002))));

// Counts, and remembers where as long as there are few.
export class Bin {
  constructor(most) { this.most = most; this.n = 0; this.at = []; }
  add(i) { if (this.n++ < this.most) this.at.push(i); }
}

// The largest and smallest numbers of a place and a fair sample of all.
class Numbers {
  constructor() { this.n = 0; this.high = []; this.low = []; this.sample = []; this.seed = 1; }
  add(x, i) {
    if (this.high.length < EDGE || x > this.high.at(-1).x) insert(this.high, { x, i }, (a, b) => a.x > b.x);
    if (this.low.length < EDGE || x < this.low.at(-1).x) insert(this.low, { x, i }, (a, b) => a.x < b.x);
    if (this.n++ < SAMPLE) this.sample.push(x);
    else {
      this.seed = Math.imul(this.seed, 1664525) + 1013904223 | 0;
      const k = Math.floor((this.seed >>> 0) / 4294967296 * this.n);
      if (k < SAMPLE) this.sample[k] = x;
    }
  }
}
function insert(list, one, before) {
  let k = list.length;
  while (k > 0 && before(one, list[k - 1])) k--;
  list.splice(k, 0, one);
  if (list.length > EDGE) list.pop();
}

export class Gather {
  constructor(job) {
    this.job = job;
    this.doc = job.doc;
    this.keys = new Names();
    // One entry for each place.
    this.up = [-1];
    this.key = [ITEM];
    this.count = [1];
    this.objects = [];           // of a place: its objects, their keys
    this.lists = [];
    this.stats = [];
    this.place = new Int32Array(this.doc.size).fill(-1);
    this.repeated = [];
    this.lost = { far: [], whole: [], fraction: [] };
  }

  add(up, key) { this.up.push(up); this.key.push(key); this.count.push(0); return this.up.length - 1; }

  // Where the bytes a..b of the text are in `doc.window`.
  window(a, b) { const { doc } = this; if (!doc.window || a < doc.from || b > doc.to) doc.bytes(a, b); return a - doc.from; }

  keyOf(i) {
    const { doc } = this, a = doc.number(1, i), b = doc.number(2, i), at = this.window(a, b), w = doc.window;
    for (let k = at + 1, end = at + b - a - 1; k < end; k++) if (w[k] === 92) return this.keys.text(doc.key(i));
    return this.keys.bytes(w, at + 1, at + b - a - 1);
  }

  async structure() {
    const { job, doc, place } = this;
    let level = [];
    if (doc.type(0) >= LIST) { place[0] = 0; level.push(0); }
    let seen = 0;
    while (level.length) {
      const touched = new Set();
      for (const i of level) {
        const p = place[i], end = doc.next(i);
        touched.add(p);
        if (doc.type(i) === OBJECT) {
          const g = (this.objects[p] ??= { n: 0, members: 0, kids: new Map(), any: -1, first: i });
          g.n++;
          for (let c = i + 1; c < end; c = doc.next(c)) {
            if ((++seen & 63) === 0 && job.due) await job.turn(seen / doc.size * 0.25);
            const key = this.keyOf(c);
            let kid = g.kids.get(key);
            if (!kid) g.kids.set(key, kid = { key, n: 0, last: -1, id: -1 });
            if (kid.last !== i) { kid.last = i; kid.n++; }
            g.members++;
            place[c] = key;
          }
        } else {
          const l = (this.lists[p] ??= { n: 0, lengths: new Map(), numbers: false, other: false, item: -1, at: null });
          l.n++;
          let length = 0;
          for (let c = i + 1; c < end; c = doc.next(c)) {
            if ((++seen & 63) === 0 && job.due) await job.turn(seen / doc.size * 0.25);
            const t = doc.type(c);
            if (t >= LIST) l.other = true; else if (t === NUMBER) l.numbers = true;
            length++;
          }
          if (length > 16) length = 17;
          if (!l.lengths.has(length)) l.lengths.set(length, new Bin(200));
          l.lengths.get(length).add(i);
        }
      }
      for (const p of touched) {
        const g = this.objects[p], l = this.lists[p];
        if (g && this.isList(g)) { g.any = this.add(p, ANY); }
        if (l) {
          let most = 0;
          for (const [length, bin] of l.lengths) if (most === 0 || bin.n > l.lengths.get(most).n) most = length;
          l.length = most;
          if (l.n >= 4 && l.numbers && !l.other && most > 1 && most < 17 && l.lengths.get(most).n >= l.n * 0.95) l.at = Array.from({ length: most }, (_, k) => this.add(p, NTH - k));
        }
      }
      const next = [];
      for (const i of level) {
        const p = place[i], end = doc.next(i), g = doc.type(i) === OBJECT ? this.objects[p] : null, l = g ? null : this.lists[p];
        let nth = 0;
        for (let c = i + 1; c < end; c = doc.next(c)) {
          if ((++seen & 63) === 0 && job.due) await job.turn(seen / doc.size * 0.25);
          const deep = doc.type(c) >= LIST;
          let id;
          if (g) {
            if (g.any >= 0) id = g.any;
            else {
              const kid = g.kids.get(place[c]);
              if (kid.id < 0 && (deep || g.n >= LEAST)) kid.id = this.add(p, kid.key);
              id = kid.id;
            }
          } else if (l.at && nth < l.at.length) id = l.at[nth++]; else id = l.item < 0 ? l.item = this.add(p, ITEM) : l.item;
          place[c] = id;
          if (id >= 0) this.count[id]++;
          if (deep) next.push(c);
        }
      }
      level = next;
    }
  }

  // How many at a place may differ. Things in one list, or in a few long ones, are of one kind.
  // Under names of their own, or a few here and there, they are less alike.
  few(p) { return this.scattered(p) ? fewer(this.count[p]) : few(this.count[p]); }
  scattered(p) {
    while (p > 0 && (this.key[p] >= 0 || this.key[p] <= NTH)) p = this.up[p];
    return p > 0 && (this.key[p] === ANY || this.count[p] / this.count[this.up[p]] < 5);
  }

  // Is an object with these keys a list in disguise, such as { "anna": {…}, "ben": {…} }?
  isList(g) {
    const { doc } = this, many = g.kids.size;
    if (many < LEAST) return false;
    if (g.n > 1) {
      if (many < 12) return false;
      let most = 0;
      for (const kid of g.kids.values()) most = Math.max(most, kid.n);
      return most <= g.n / 2;
    }
    const types = new Array(7).fill(0), some = [], end = doc.next(g.first), step = Math.ceil(many / 40);
    let nth = 0;
    for (let c = g.first + 1; c < end; c = doc.next(c)) {
      const t = doc.type(c);
      types[t === TRUE ? FALSE : t]++;
      if (nth++ % step === 0) some.push(c);
    }
    const [type, n] = types.reduce((a, m, t) => (m > a[1] ? [t, m] : a), [0, 0]);
    if (n < nth * 0.95) return false;
    if (type < LIST) return many >= 30;
    // Things of one kind have keys in common.
    const known = new Map(), each = [];
    for (let c of some) {
      if (doc.type(c) === LIST) { if (doc.next(c) === c + 1) continue; c += 1; }
      const mine = [];
      if (doc.type(c) === OBJECT) { let left = 60; for (const k of doc.members(c)) { if (left-- === 0) break; mine.push(this.keyOf(k)); } } else mine.push(-doc.type(c));
      for (const key of new Set(mine)) known.set(key, (known.get(key) ?? 0) + 1);
      each.push(mine);
    }
    let alike = 0;
    for (const mine of each) alike += mine.length ? mine.filter((key) => known.get(key) >= each.length / 2).length / mine.length : 1;
    return each.length > 0 && alike / each.length >= 0.5;
  }

  // Keys that nearly every object of a place has. The second pass looks for those without.
  expected() {
    for (let p = 0; p < this.up.length; p++) {
      const g = this.objects[p];
      if (!g || g.any >= 0 || g.n < LEAST) continue;
      const most = g.most = this.few(p), wanted = [];
      if (!most) continue;
      for (const kid of g.kids.values()) if (kid.n < g.n && g.n - kid.n <= most && kid.id >= 0) wanted.push({ key: kid.key, id: kid.id, bin: new Bin(most), last: -1 });
      if (wanted.length) g.wanted = wanted;
      g.empty = new Bin(most);
    }
  }

  async values() {
    const { job, doc, place, count, objects } = this;
    this.expected();
    const byId = new Map();
    for (const g of objects) for (const w of g?.wanted ?? []) byId.set(w.id, w);
    for (let i = 0; i < doc.size; i++) {
      if ((i & 63) === 0 && job.due) await job.turn(0.5 + i / doc.size * 0.5);
      const kind = doc.number(0, i), type = kind & 15, p = place[i];
      if (kind & REPEATED) this.repeated.push(i);
      let raw = null;
      if (type === NUMBER) {
        const a = doc.number(3, i), b = doc.number(4, i), at = this.window(a, b);
        if (b - a > 14 || powered(doc.window, at, at + b - a)) {
          raw = doc.raw(i);
          const loss = lossOf(raw);
          if (loss) this.lost[loss].push(i);
        }
      }
      if (p < 0) continue;
      if (type === OBJECT) {
        const g = objects[p], end = doc.next(i);
        if (end === i + 1) g.empty?.add(i);
        else if (g.wanted) {
          for (let c = i + 1; c < end; c = doc.next(c)) { const w = byId.get(place[c]); if (w) w.last = i; }
          for (const w of g.wanted) if (w.last !== i) w.bin.add(i);
        }
      }
      if (count[p] < LEAST) continue;
      const s = (this.stats[p] ??= this.begin(p));
      (s.types[type === TRUE ? FALSE : type] ??= new Bin(s.most)).add(i);
      if (type === FALSE || type === TRUE) this.choice(s, i, type === TRUE ? 'true' : 'false');
      else if (type === NUMBER) {
        const a = doc.number(3, i), b = doc.number(4, i), at = this.window(a, b);
        this.word(s, i, at, at + b - a);
        const x = raw ? Number(raw) : plain(doc.window, at, at + b - a);
        if (Number.isFinite(x)) (s.numbers ??= new Numbers()).add(x, i);
        if (s.ids) this.unique(s, i, at, at + b - a, 3);
      } else if (type === STRING) this.letters(s, i, kind);
    }
  }

  begin(p) {
    const most = this.few(p);
    return { most, types: [], numbers: null, days: null, words: new Map(), empty: new Bin(most), spaces: new Bin(most), gone: new Map(), forms: new Map(), judged: 0, long: 0, never: new Bin(1000), ids: this.isName(p) ? new Ids(this.count[p], most) : null };
  }

  // Is this the key by which the things of a list are told apart?
  isName(p) {
    const key = this.key[p], up = this.up[p];
    if (key < 0 || this.key[up] > ITEM || this.key[up] < ANY || up === 0) return false;
    const name = tidy(this.keys.get(key));
    if (/^(id|uid|uuid|guid|key|slug|sku|isbn|ean|email)$/.test(name)) return true;
    const list = this.listName(up);
    return !!list && (name === `${tidy(list).replace(/s$/, '')}id`);
  }
  // The key of the list that the things at a place are in.
  listName(p) {
    while (p > 0 && this.key[p] < 0) p = this.up[p];
    return p > 0 ? this.keys.get(this.key[p]) : null;
  }

  choice(s, i, text) {
    if (!s.words) return;
    let w = s.words.get(text);
    if (!w) s.words.set(text, w = { raw: text, first: i, bin: new Bin(s.most) });
    w.bin.add(i);
  }

  // Counts how often each value comes, as long as there are few different ones. Answers its entry.
  word(s, i, a, b) {
    if (!s.words) return null;
    if (b - a > 60) return s.words = null;
    const w = this.doc.window;
    let h = b - a;
    for (let k = a; k < b; k++) h = Math.imul(h ^ w[k], 16777619);
    let one = s.words.get(h);
    if (!one) {
      if (s.words.size >= WORDS) return s.words = null;
      s.words.set(h, one = { raw: null, bytes: w.slice(a, b), form: null, first: i, bin: new Bin(s.most) });
    } else {
      if (one.bytes.length !== b - a) return s.words = null;
      for (let k = a; k < b; k++) if (one.bytes[k - a] !== w[k]) return s.words = null;
    }
    one.bin.add(i);
    return one;
  }

  letters(s, i, kind) {
    const { doc } = this, from = doc.number(3, i), to = doc.number(4, i);
    if (to - from === 2) { s.empty.add(i); return; }
    const at = this.window(from, to), w = doc.window, a = at + 1, b = at + to - from - 1;
    const known = this.word(s, i, at, b + 1);
    if (b - a > 60) s.long++;
    const plainly = (kind & 16) === 0;
    if (s.ids) { if (plainly) this.unique(s, i, a, b, 4); else { const own = AHEAD.encode(doc.text(i)); this.unique(s, i, 0, own.length, 4, own); } }
    if (b - a <= 100 && (w[a] <= 32 || w[b - 1] <= 32)) { let blank = true; for (let k = a; k < b && blank; k++) blank = w[k] <= 32; (blank ? s.empty : s.spaces).add(i); if (blank) return; }
    if (b - a >= 3 && b - a <= 15) {
      const word = GONE.get(w[a] | 32);
      if (word) { const text = doc.text(i); if (word.includes(text)) { if (!s.gone.has(text)) s.gone.set(text, new Bin(1000)); s.gone.get(text).add(i); return; } }
    }
    if (!s.forms) return;
    const form = known?.form ?? (b - a > 2000 ? 'long' : plainly ? formOfBytes(w, a, b) : formOf(doc.text(i)));
    if (known) known.form = form;
    s.judged++;
    if (form === 'never') { s.never.add(i); return; }
    let bin = s.forms.get(form);
    if (!bin) {
      if (s.forms.size >= SHAPES) { s.forms = null; return; }
      s.forms.set(form, bin = new Bin(s.most));
      bin.first = i;
    }
    bin.add(i);
    if (FORMS[form]?.time) (s.days ??= new Numbers()).add(dayOf(w, a), i);
  }

  // Remembers what was there before, for keys that should be there once in a list. Things in
  // different lists may share a name.
  unique(s, i, a, b, type, bytes = this.doc.window) {
    const object = this.doc.parent(i), before = s.ids.put(i, bytes, a, b, type, this.doc.parent(object));
    if (before < 0) return;
    s.ids.twice.push([before, i]);
    if (s.ids.twice.length > s.ids.most * 4) s.ids = null;
  }
}

const GONE = new Map([['u', ['undefined']], ['n', ['null', 'NaN']], ['[', ['[object Object]']], ['i', ['Invalid Date']]].map(([c, all]) => [c.charCodeAt(0) | 32, all]));

function powered(w, a, b) { for (let k = a; k < b; k++) if ((w[k] | 32) === 101) return true; return false; }
function plain(w, a, b) {
  let k = a, x = 0;
  const minus = w[k] === 45;
  if (minus) k++;
  for (; k < b; k++) { const c = w[k]; if (c < 48 || c > 57) return Number(String.fromCharCode(...w.subarray(a, b))); x = x * 10 + c - 48; }
  return minus ? -x : x;
}

// Keys as small numbers, so that they are compared once.
class Names {
  constructor() { this.known = new Map(); this.list = []; }
  text(text) { const all = AHEAD.encode(text); return this.bytes(all, 0, all.length); }
  bytes(w, a, b) {
    let h = b - a;
    for (let k = a; k < b; k++) h = Math.imul(h ^ w[k], 16777619);
    const same = this.known.get(h);
    if (same) next: for (const id of same) {
      const have = this.list[id];
      if (have.length !== b - a) continue;
      for (let k = a; k < b; k++) if (have[k - a] !== w[k]) continue next;
      return id;
    }
    const id = this.list.push(w.slice(a, b)) - 1;
    if (same) same.push(id); else this.known.set(h, [id]);
    return id;
  }
  get(id) { return new TextDecoder('utf-8', { ignoreBOM: true }).decode(this.list[id]); }
}

// A table of what was seen, as two hashes and the number of the value. Two that agree are compared
// as text later, so a wrong pair cannot get out.
class Ids {
  constructor(n, most) {
    let size = 16;
    while (size < n * 2) size *= 2;
    this.mask = size - 1;
    this.table = new Uint32Array(size * 3);
    this.most = most;
    this.twice = [];
  }
  put(i, w, a, b, type, list) {
    let h = Math.imul(list ^ type, 0x9e3779b1), g = b - a;
    for (let k = a; k < b; k++) { h = Math.imul(h ^ w[k], 16777619); g = Math.imul(g ^ w[k], 0x5bd1e995) ^ (g >>> 13); }
    g = Math.imul(g ^ list, 0x85ebca6b) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
    const { table, mask } = this;
    for (let k = h & mask; ; k = (k + 1) & mask) {
      const at = k * 3;
      if (table[at + 2] === 0) { table[at] = h; table[at + 1] = g; table[at + 2] = i + 1; return -1; }
      if (table[at] === h && table[at + 1] === g) return table[at + 2] - 1;
    }
  }
}
