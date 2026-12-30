// Goes through a document with a schema. An answer is OK, BAD or UNSURE: unsure when a reference has
// nothing behind it, or when finding out would take too long. Nothing unsure is told as a fault.
//
// The functions with a star answer through `yield`: a function they give is run and its answer comes
// back, and PAUSE gives others a turn. So neither depth nor time is limited by the stack.
//
// What is left for `unevaluatedProperties` is only sure when all schemas before it have answered. If
// not (`doubt`), it stays unsure, which also keeps one fault from causing a row of others.

import { LIST, NUMBER, OBJECT, STRING } from '../../doc.js';
import { ANY } from './book.js';
import { compare, multiple, plain, whole } from './numbers.js';

export const BAD = 0;
export const OK = 1;
export const UNSURE = 2;
const PAUSE = 1;
const both = (a, b) => (a === BAD || b === BAD ? BAD : a === UNSURE || b === UNSURE ? UNSURE : OK);

const KEPT = 2000;               // places kept of one rule, and
const MOST = 10_000;             // of all together
const KEYS = 4000;               // keys remembered for one part of a schema
const HOPS = 500;                // schemas for one value, one inside the other
const HUGE = 1 << 24;            // bytes of an item that is still compared with others

// Asks the document. A key is asked for by the number of its value, turned with ~.
export class Ask {
  constructor(doc, formats) { this.doc = doc; this.formats = formats; }
  type(i) { return i < 0 ? STRING : this.doc.type(i); }
  text(i) { return i < 0 ? this.doc.key(~i) : this.doc.text(i); }
  whole(i, draft) { const raw = this.doc.raw(i); return draft === 4 ? /^-?\d+$/.test(raw) : whole(raw); }
  compare(i, raw) { return compare(this.doc.raw(i), raw); }
  multiple(i, raw) { const is = multiple(this.doc.raw(i), raw); return is === null ? this.unsure('a number is too long to divide') : is ? OK : BAD; }
  // Letters as people count them in Unicode: an emoji outside the first plane is one.
  long(i) { const t = this.text(i); let n = t.length; for (let k = 0; k < t.length - 1; k++) { const c = t.charCodeAt(k); if (c >= 0xd800 && c < 0xdc00 && (t.charCodeAt(k + 1) & 0xfc00) === 0xdc00) { n--; k++; } } return n; }
  fits(i, pattern) { const is = pattern.quick(this.text(i)); return is === undefined ? undefined : is ? OK : BAD; }
  form(i, test, draft) {
    // A browser gives up on some expressions when a text has millions of letters.
    try { return test(this.text(i), draft) ? OK : BAD; } catch (error) { if (!(error instanceof RangeError)) throw error; return this.unsure('a text is too long to check its format'); }
  }
  // A simple value as `same` of json.js writes it, or undefined for lists and objects.
  plain(i, t = this.type(i)) { return t === STRING ? JSON.stringify(this.text(i)) : t === NUMBER ? plain(this.doc.raw(i)) : t < NUMBER ? ['null', 'false', 'true'][t] : undefined; }
  among(i, t, known) { return t >= LIST ? undefined : known.has(this.plain(i, t)) ? OK : BAD; }
  unsure(why) { this.doubts.set(why, (this.doubts.get(why) ?? 0) + 1); return UNSURE; }
}

export class Faults {
  constructor() { this.rules = new Map(); this.list = []; this.total = 0; this.deep = 0; }
  add(i, rule, more) {
    this.total++;
    const n = (this.rules.get(rule) ?? 0) + 1;
    this.rules.set(rule, n);
    if (n <= KEPT && this.list.length < MOST) this.list.push({ i, rule, more });
  }
}

export class Check {
  constructor(job, book, ask) { this.job = job; this.book = book; this.ask = ask; this.doc = job.doc; this.left = 64; this.seen = 0; ask.doubts = new Map(); }

  async all(roots, c, faults) {
    let n = 0;
    for (const i of roots) { if ((++n & 63) === 0 && this.job.due) await this.job.turn(i / this.doc.size); await this.drive(this.run(c, i, faults, null, null, 0)); }
    return faults;
  }

  async drive(top) {
    const stack = [];
    let give;
    for (;;) {
      const { done, value } = top.next(give);
      if (done) { give = value; if (!stack.length) return give; top = stack.pop(); } else if (value === PAUSE) { this.left = 64; if (this.job.due) await this.job.turn(this.seen / this.doc.size); give = undefined; } else { stack.push(top); top = value; give = undefined; }
    }
  }

  // The rules that look at nothing but the value. Undefined when one needs more time.
  quick(c, i, log) {
    const t = this.ask.type(i);
    let r = OK;
    for (const rule of c.rules) {
      if (!((rule.on >> t) & 1)) continue;
      const v = rule.test(i, t);
      if (v === undefined) return undefined;
      if (v === OK) continue;
      if (v === BAD) { if (!log) return BAD; r = BAD; } else if (r === OK) r = v;
    }
    // Told only when all have answered, so that nothing is told twice.
    if (r === BAD) for (const rule of c.rules) if ((rule.on >> t) & 1 && rule.test(i, t) === BAD) log.add(i, rule);
    return r;
  }

  // Checks value `i`. `log` takes the faults; without one the first fault ends it. `ways` are the
  // schemas that led here, `known` collects the members that somebody has looked at.
  *run(c, i, log, ways, known, hops) {
    const { ask, doc } = this;
    if (!c.ready) this.book.fill(c);
    if (hops > HOPS) throw new Error(`The schema refers to itself without end at ${c.where}`);
    if (i > this.seen) this.seen = i;
    if (--this.left < 0) yield PAUSE;
    if (this.book.moves && c.home && ways?.home !== c.home) ways = { home: c.home, up: ways };
    const t = ask.type(i), mine = known || c.restProps || c.restItems ? { all: false, set: new Set() } : null;
    let r = OK;

    for (const rule of c.rules) {
      if (!((rule.on >> t) & 1)) continue;
      let v = rule.test(i, t);
      if (v === undefined) v = rule.pattern ? yield this.slow(i, rule.pattern) : yield this.among(i, rule.slow);
      if (v === BAD) { if (!log) return BAD; log.add(i, rule); }
      r = both(r, v);
    }

    if (!c.flat) {
      const more = (to) => this.run(to, i, log, ways, mine, hops + 1);
      const quiet = (to, known = null) => this.run(to, i, null, ways, known, hops + 1);
      for (const link of [c.ref, c.moving]) {
        if (!link) continue;
        if (!link.to && mine) mine.doubt = true;
        const v = link.to ? yield more(this.target(link, ways)) : ask.unsure(link.missing === null ? `nothing is at ${link.ref}` : 'a schema is missing');
        if (v === BAD && !log) return BAD;
        r = both(r, v);
      }
      if (c.allOf) for (const to of c.allOf.list) { const v = yield more(to); if (v === BAD && !log) return BAD; r = both(r, v); }
      if (c.anyOf) {
        let v = BAD;
        for (const to of c.anyOf.list) {
          const own = mine && { all: false, set: new Set() }, w = yield quiet(to, own);
          if (w !== BAD && own) join(mine, own);
          if (w === OK) { v = OK; if (!mine) break; } else if (w === UNSURE && v === BAD) v = UNSURE;
        }
        if (v !== OK && mine) mine.doubt = true;
        if (v === BAD) { if (!log) return BAD; yield this.nearest(c.anyOf, i, log, ways, hops); }
        r = both(r, v);
      }
      if (c.oneOf) {
        const fit = [];
        let doubt = false;
        for (const [k, to] of c.oneOf.list.entries()) {
          const own = mine && { all: false, set: new Set() }, w = yield quiet(to, own);
          if (w === BAD) continue;
          if (own) join(mine, own);
          if (w === OK) { fit.push(k + 1); if (fit.length > 1 && !log) return BAD; } else doubt = true;
        }
        if ((fit.length !== 1 || doubt) && mine) mine.doubt = true;
        if (fit.length > 1) { log.add(i, c.oneOf.rule, fit); r = BAD; } else if (!fit.length && !doubt) { if (!log) return BAD; yield this.nearest(c.oneOf, i, log, ways, hops); r = BAD; } else if (doubt) r = both(r, UNSURE);
      }
      if (c.not) { const v = yield quiet(c.not); if (v === OK) { if (!log) return BAD; log.add(i, c.notRule); r = BAD; } else r = both(r, v === BAD ? OK : UNSURE); }
      if (c.if) {
        const own = mine && { all: false, set: new Set() }, v = yield quiet(c.if, own), to = v === OK ? c.then : v === BAD ? c.else : null;
        if (v === UNSURE) { if (mine) mine.doubt = true; if (c.then || c.else) r = both(r, UNSURE); }
        if (v === OK && own) join(mine, own);
        if (to) { const w = yield more(to); if (w === BAD && !log) return BAD; r = both(r, w); }
      }
    }

    if (t === OBJECT && (c.object || c.restProps)) { const v = yield this.members(c, i, log, ways, mine, hops); if (v === BAD && !log) return BAD; r = both(r, v); }
    if (t === LIST && (c.list || c.restItems)) { const v = yield this.items(c, i, log, ways, mine); if (v === BAD && !log) return BAD; r = both(r, v); }
    if (known) join(known, mine);
    return r;

    function join(to, from) { if (from.doubt) to.doubt = true; if (from.all) to.all = true; else for (const k of from.set) to.set.add(k); }
  }

  // A reference that depends on the way: the outermost schema on it that has the name.
  target(link, ways) {
    let to = link.to;
    if (link.name) { for (let w = ways; w; w = w.up) if (w.home.moving.has(link.name)) to = this.book.of(w.home.moving.get(link.name)); } else if (link.back) for (let w = ways; w; w = w.up) if (w.home.recursive) to = this.book.of(w.home.root);
    return to;
  }

  *members(c, i, log, ways, known, hops) {
    const { doc } = this, end = doc.next(i), here = c.watch?.size ? new Uint8Array(c.watch.size) : null;
    let r = OK, count = 0, twice = false;
    if (c.object) for (let k = i + 1; k < end; k = doc.next(k)) {
      if (--this.left < 0) yield PAUSE;
      count++;
      if (doc.number(0, k) & 64) twice = true;
      const key = this.key(c, k) ?? (yield this.newKey(c, k));
      if (key.at >= 0) here[key.at] = 1;
      if (key.doubt) { r = both(r, UNSURE); if (known) known.doubt = true; }
      if (key.list.length && known) known.set.add(k);
      if (c.names) { const v = yield this.run(c.names, ~k, log, ways, null, 0); if (v === BAD && !log) return BAD; r = both(r, v); }
      for (const to of key.list) {
        const v = (to.simple && to.ready ? this.quick(to, k, log) : undefined) ?? (yield this.run(to, k, log, ways, null, 0));
        if (v === BAD && !log) return BAD;
        r = both(r, v);
      }
    }
    if (here) {
      for (const { at, when, rule } of c.needs) if (!here[at] && (when === undefined || here[when])) { if (!log) return BAD; log.add(i, rule); r = BAD; }
      for (const [at, to] of c.follow) if (here[at]) { const v = yield this.run(to, i, log, ways, known, hops + 1); if (v === BAD && !log) return BAD; r = both(r, v); }
    }
    if (c.keys) {
      if (twice) { const all = new Set(); for (const k of doc.members(i)) { if (--this.left < 0) yield PAUSE; all.add(doc.key(k)); } count = all.size; }
      if (count < c.keys.least || count > c.keys.most) { if (!log) return BAD; log.add(i, count < c.keys.least ? c.keys.few : c.keys.many, count); r = BAD; }
    }
    if (c.restProps && known.doubt) r = both(r, UNSURE); else if (c.restProps && !known.all) for (let k = i + 1; k < end; k = doc.next(k)) {
      if (--this.left < 0) yield PAUSE;
      if (known.set.has(k)) continue;
      const v = yield this.run(c.restProps, k, log, ways, null, 0);
      if (v === BAD && !log) return BAD;
      r = both(r, v);
    }
    if (c.restProps) known.all = true;
    return r;
  }

  // What a part of a schema says about a key. Objects of a list mostly have the same keys in the same
  // order, so the bytes are compared with those of the last one first.
  key(c, k) {
    if (!c.props && !c.patterns.length && !c.watch.size) return (c.each ??= { at: -1, list: c.extra ? [c.extra] : [] });
    c.byName ??= new Map();
    c.order ??= [];
    const { doc } = this, raw = doc.bytes(doc.number(1, k), doc.number(2, k)), at = c.next ?? 0, likely = c.order[at] ?? c.order[0];
    if (likely && equal(likely.raw, raw)) { c.next = likely.place + 1; return likely; }
    const key = c.byName.get(doc.key(k));
    if (key) c.next = key.place + 1;
    return key;
  }
  *newKey(c, k) {
    const name = this.doc.key(k), list = [], raw = this.doc.bytes(this.doc.number(1, k), this.doc.number(2, k)).slice();
    let doubt = false;
    if (c.props?.has(name)) list.push(c.props.get(name));
    for (const [pattern, to] of c.patterns) { const v = this.ask.fits(~k, pattern) ?? (yield this.slow(~k, pattern)); if (v === OK) list.push(to); else if (v === UNSURE) doubt = true; }
    if (!list.length && !doubt && c.extra) list.push(c.extra);
    const key = { raw, list, doubt, at: c.watch.get(name) ?? -1, place: c.order.length };
    if (c.byName.size < KEYS) { c.byName.set(name, key); c.order.push(key); c.next = key.place + 1; }
    return key;
  }

  *items(c, i, log, ways, known) {
    const { doc } = this, end = doc.next(i);
    let r = OK, n = 0, found = 0, doubt = false;
    if (c.list) for (let k = i + 1; k < end; k = doc.next(k), n++) {
      if (--this.left < 0) yield PAUSE;
      const to = c.first[n] ?? c.rest;
      if (to) {
        if (known) known.set.add(k);
        const v = (to.simple && to.ready ? this.quick(to, k, log) : undefined) ?? (yield this.run(to, k, log, ways, null, 0));
        if (v === BAD && !log) return BAD;
        r = both(r, v);
      }
      if (c.contains) {
        const v = yield this.run(c.contains, k, null, ways, null, 0);
        if (v === OK) { found++; if (known && c.home.draft === 2020) known.set.add(k); } else if (v === UNSURE) { doubt = true; if (known) known.doubt = true; }
      }
    }
    if (c.contains) {
      if (found > c.most || (found < c.least && !doubt)) { if (!log) return BAD; log.add(i, found > c.most ? c.manyRule : c.fewRule, found); r = BAD; } else if (doubt) r = both(r, UNSURE);
    }
    if (c.size && (n < c.size.least || n > c.size.most)) { if (!log) return BAD; log.add(i, n < c.size.least ? c.size.few : c.size.many, n); r = BAD; }
    if (c.unique) { const v = yield this.twins(c, i, log); if (v === BAD && !log) return BAD; r = both(r, v); }
    if (c.restItems && known.doubt) r = both(r, UNSURE); else if (c.restItems && !known.all) for (let k = i + 1; k < end; k = doc.next(k)) {
      if (--this.left < 0) yield PAUSE;
      if (known.set.has(k)) continue;
      const v = yield this.run(c.restItems, k, log, ways, null, 0);
      if (v === BAD && !log) return BAD;
      r = both(r, v);
    }
    if (c.restItems) known.all = true;
    return r;
  }

  // Items that are the same. Of long ones only a number is kept, and they are compared when it is equal.
  *twins(c, i, log) {
    const { doc, ask } = this, seen = new Map();
    let r = OK;
    for (const k of doc.members(i)) {
      if (--this.left < 0) yield PAUSE;
      if (doc.number(4, k) - doc.number(3, k) > HUGE) { r = both(r, ask.unsure('an item is too large to be compared with the others')); continue; }
      const text = ask.plain(k) ?? (yield this.same(k)), short = text.length > 60 ? hash(text) : text;
      let twin;
      for (const other of seen.get(short) ?? []) if (text.length <= 60 || (ask.plain(other) ?? (yield this.same(other))) === text) { twin = other; break; }
      if (twin === undefined) { if (seen.has(short)) seen.get(short).push(k); else seen.set(short, [k]); continue; }
      if (!log) return BAD;
      log.add(k, c.unique, twin);
      r = BAD;
    }
    return r;
  }

  // A value of any size as `same` of json.js writes it.
  *same(i) {
    const { doc, ask } = this, list = doc.type(i) === LIST, out = [];
    for (const k of doc.members(i)) {
      if (--this.left < 0) yield PAUSE;
      const text = ask.plain(k) ?? (yield this.same(k));
      out.push(list ? text : `${JSON.stringify(doc.key(k))}:${text}`);
    }
    return list ? `[${out.join()}]` : `{${out.sort().join()}}`;
  }
  *among(i, known) { return known.has(yield this.same(i)) ? OK : BAD; }

  *slow(i, pattern) {
    const is = yield* pattern.slow(this.ask.text(i), PAUSE);
    return is === null ? this.ask.unsure(`the pattern ${pattern.source} takes too long`) : is ? OK : BAD;
  }

  // A value fits none of several schemas. When only one of them can be meant, its faults are told.
  *nearest(choice, i, log, ways, hops) {
    const near = [];
    if (log.deep < 3) for (const to of choice.list) if (this.meant(to, i)) near.push(to);
    if (near.length !== 1) { log.add(i, choice.rule); return; }
    log.deep++;
    yield this.run(near[0], i, log, ways, null, hops + 1);
    log.deep--;
  }
  // Whether the type is right, and the values of the keys that name a kind, such as "type": "circle".
  meant(c, i, hops = 0) {
    if (hops > 20) return true;
    this.book.fill(c);
    const t = this.ask.type(i);
    for (const rule of c.rules) if ((rule.key === 'type' || rule.key === 'const' || rule.key === 'enum' || rule.key === 'false') && rule.test(i, t) === BAD) return false;
    if (c.ref?.to && !this.meant(c.ref.to, i, hops + 1)) return false;
    if (c.allOf && !c.allOf.list.every((to) => this.meant(to, i, hops + 1))) return false;
    if (t !== OBJECT || !c.props) return true;
    let n = 0;
    for (const k of this.doc.members(i)) {
      if (++n > 50) break;
      const to = c.props.get(this.doc.key(k)), type = this.ask.type(k);
      if (to && this.book.fill(to).rules.some((rule) => (rule.key === 'const' || (rule.key === 'enum' && rule.want.length === 1)) && rule.test(k, type) === BAD)) return false;
    }
    return true;
  }
}

const equal = (a, b) => { if (a.length !== b.length) return false; for (let k = a.length - 1; k >= 0; k--) if (a[k] !== b[k]) return false; return true; };
// 53 bits of a text.
function hash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let k = 0; k < text.length; k++) { const c = text.charCodeAt(k); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
