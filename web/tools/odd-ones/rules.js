// Decides what is odd and says it in plain words. Every count is exact. A thing is told only when
// nearly all others agree, when the few have nothing else in common that explains it, and never as
// an error: odd is not wrong.

import { LIST, NULL, OBJECT, STRING } from '../../doc.js';
import { count, several } from '../../bits.js';
import { ANY, few, ITEM, LEAST, NTH } from './gather.js';
import { FORMS, slip, tidy } from './forms.js';

const A = ['null', 'true or false', '', 'a number', 'text', 'a list', 'an object'];
const MANY = ['null', 'true or false', '', 'numbers', 'text', 'lists', 'objects'];
// What tells kinds of things apart.
const KIND = /^(@?type|kind|category|class|status|state|mode|variant|format|role|event|action|name)$/i;
// What cannot be less than nothing.
const POSITIVE = /^(price|age|quantity|qty|count|size|width|height|weight|length|duration|stock|population|distance|total|capacity)$/;

const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

// A sentence is a list of texts and of keys or values, which the page sets in another type.
const code = (text) => ({ code: text.length > 60 ? `${text.slice(0, 59)}…` : text });
const has = (n) => (n === 1 ? 'has' : 'have');
const is = (n) => (n === 1 ? 'is' : 'are');
function listed(all) {
  const shown = all.length > 4 ? all.slice(0, 3) : all, out = [];
  shown.forEach((one, k) => { if (k) out.push(k === shown.length - 1 && shown.length === all.length ? ' and ' : ', '); out.push(code(one)); });
  if (shown.length < all.length) out.push(` and ${all.length - shown.length} more keys`);
  return out;
}

export class Rules {
  constructor(gather) {
    const { doc } = gather, about = doc.type(0) === OBJECT ? gather.objects[0] : null;
    Object.assign(this, { g: gather, doc, found: [], waiting: new Map(), sums: new Map() });
    // The description of an API or of other data holds samples of anything.
    this.samples = about && [...about.kids.keys()].some((key) => /^(openapi|swagger|\$schema)$/.test(gather.keys.get(key)));
  }
  isSample(p) { for (; this.samples && p > 0; p = this.g.up[p]) if (this.g.key[p] >= 0 && /^(enum|const|default|examples?)$/.test(this.name(p))) return true; return false; }


  // The rarer among its like, the earlier.
  tell(weight, line, values, { of = values.length, note = '' } = {}) {
    this.found.push({ weight: weight + 5 * Math.max(0, 1 - values.length / (of + 1)), line, values, note });
  }

  name(p) { return this.g.keys.get(this.g.key[p]); }
  // The things at a place, as a person would call them: `users`, or `items in "data"`.
  things(p) {
    const { key } = this.g, list = this.g.listName(p);
    if (key[p] >= 0) return [code(this.name(p)), ' objects'];
    if (list === null) return ['items'];
    if (/^[A-Za-z]+[a-rt-z]s$/.test(list) && key[this.g.up[p]] >= 0) return [code(list)];
    return ['items in ', code(list)];
  }
  // How many things have a value at this place. An object with a repeated key is one of them.
  holders(v) { const { g } = this; return g.key[v] >= 0 ? g.objects[g.up[v]].kids.get(g.key[v]).n : g.count[v]; }
  // `[key] is … in 3 of 50 users`, or `3 of 50 values in [list] are …`. `v` is the place of the
  // values. `what(n)` says it with its verb.
  about(v, n, what, end = [], names = [this.name(v)]) {
    const { g } = this, of = `${count(n)} of ${count(this.holders(v))} `;
    if (g.key[v] >= 0) {
      const owner = g.up[v], all = g.objects[owner].n === this.holders(v);
      return [...listed(names), ' ', ...what(names.length), ' in ', of, ...this.things(owner), ...(all ? [] : [' that have it']), ...end];
    }
    if (g.key[v] <= NTH) return [`Value ${NTH - g.key[v] + 1} `, ...what(1), ' in ', of, 'rows', ...(g.listName(v) === null ? [] : [' of ', code(g.listName(v))]), ...end];
    return [of, ...(g.listName(v) === null ? ['values'] : ['values in ', code(g.listName(v))]), ' ', ...what(n), ...end];
  }

  // ---- what explains a difference

  // The few things all have one value in common that hardly any other has: they are of another kind,
  // and lack or have something for that reason.
  explained(values, own) {
    const { g, doc } = this;
    // A few hundred are enough to see it.
    const step = Math.ceil(values.length / 200), some = values.filter((_, k) => k % step === 0), all = values.length;
    let objects = own ? some : some.map((v) => doc.parent(v));
    for (let up = 0; up < 3 && objects[0] >= 0; up++) {
      if (doc.type(objects[0]) === OBJECT) for (const c of doc.members(objects[0])) {
        const p = g.place[c], words = g.stats[p]?.words, type = doc.type(c);
        if (type >= LIST || !words || values.includes(c)) continue;
        const raw = doc.raw(c);
        const w = this.wordOf(words, c);
        if (!w || w.bin.n > all * 1.3) continue;
        if (all < 3 && !KIND.test(doc.key(c) ?? '')) continue;
        if (words.size > g.count[p] / 3) continue;
        const key = doc.rawKey(c);
        if (objects.every((o) => doc.type(o) === OBJECT && [...doc.members(o)].some((k) => doc.rawKey(k) === key && doc.raw(k) === raw))) return true;
      }
      objects = [...new Set(objects.map((o) => doc.parent(o)))];
    }
    return false;
  }
  wordOf(words, i) { const raw = this.doc.raw(i); for (const w of words.values()) if (this.raw(w) === raw) return w; return null; }
  raw(w) { return (w.raw ??= decoder.decode(w.bytes)); }

  // Is what `count` counts at a place common elsewhere, at keys of the same name? Then it is no
  // surprise here. `what` names it.
  elsewhere(p, what, count) {
    const { g } = this, key = g.key[p];
    if (key < 0) return false;
    let all = this.sums.get(what);
    if (!all) { this.sums.set(what, all = new Map()); g.stats.forEach((s, q) => { if (g.key[q] >= 0) all.set(g.key[q], (all.get(g.key[q]) ?? 0) + count(s)); }); }
    const here = count(g.stats[p]), n = all.get(key) - here;
    return n > 2 && n > here * 2;
  }

  // ---- the rules, one method each

  keys(p) {
    const { g, doc } = this, group = g.objects[p], { n, most } = group;
    if (!most) return;
    const common = [...group.kids.values()].filter((k) => k.n > n / 2).map((k) => ({ ...k, name: g.keys.get(k.key) }));
    const missing = (group.wanted ?? []).filter((w) => w.bin.n > 0 && w.bin.n <= most).map((w) => ({ name: g.keys.get(w.key), id: w.id, at: w.bin.at }));

    // A rare key that looks like a common one, in things that lack the common one.
    for (const kid of group.kids.values()) {
      if (kid.n > most || common.length > 200) continue;
      const name = g.keys.get(kid.key);
      const usual = common.filter((k) => k.n >= n * 0.8 && slip(name, k.name));
      for (const k of usual) {
        const lacks = missing.find((m) => m.name === k.name);
        if (!lacks) continue;
        const values = [];
        for (const o of lacks.at) for (const c of doc.members(o)) if (doc.key(c) === name) values.push(c);
        if (values.length !== kid.n) continue;
        this.tell(this.rank(84, p), [`${count(kid.n)} of ${count(n)} `, ...this.things(p), ` ${has(kid.n)} `, code(name), ' where the others have ', code(k.name)], values, { of: most });
        const known = new Set(values.map((v) => doc.parent(v)));
        lacks.at = lacks.at.filter((o) => !known.has(o));
        (lacks.instead ??= []).push(name);
        break;
      }
    }

    // An empty object lacks everything. That is one thing to say, not many.
    const bare = group.empty;
    if (bare?.n && bare.n <= most && group.members >= n - bare.n) {
      if (!this.explained(bare.at, true)) this.tell(this.rank(72, p), [`${count(bare.n)} of ${count(n)} `, ...this.things(p), bare.n === 1 ? ' is an empty object' : ' are empty objects'], bare.at, { of: most });
    }
    const empty = new Set(bare?.n <= most ? bare.at : []);

    // Keys that the same things lack are told together.
    const together = new Map();
    for (const m of missing) {
      const at = m.at.filter((o) => !empty.has(o));
      if (!at.length) continue;
      const s = g.stats[m.id];
      // Where many have no value, having no key means the same.
      if (s && (this.of(s.types[NULL]) + s.empty.n) > g.count[m.id] * 0.05) continue;
      const set = `${m.instead?.join() ?? ''} ${at.join()}`;
      if (!together.has(set)) together.set(set, { at, names: [], instead: m.instead });
      together.get(set).names.push(m.name);
    }
    for (const { at, names, instead } of together.values()) {
      // Another kind of thing: it has keys of its own in place of these.
      if (this.stranger(p, at, common) || (names.length > 2 && names.length > common.length / 2 && at.length > 2)) continue;
      if (this.loose(p)) continue;
      if (g.scattered(p) && names.every((name) => this.absent(name, p) > at.length * 2)) continue;
      if (this.explained(at, true)) continue;
      this.tell(this.rank(70, p), [`${count(at.length)} of ${count(n)} `, ...this.things(p), ` ${has(at.length)} no `, ...listed(names), ...(instead ?? []).flatMap((name, i, all) => [i < all.length - 1 ? ', no ' : ' and no ', code(name)]), ...(empty.size ? [', besides the empty ones'] : [])], at, { of: most });
    }
  }
  // A handful of things where other keys come and go, or are null now and then, says little.
  loose(p) {
    const { g } = this, group = g.objects[p];
    if (group.n >= 20) return false;
    for (const kid of group.kids.values()) if ((kid.n < group.n - 1 && kid.n > 1) || (g.stats[kid.id] && this.of(g.stats[kid.id].types[NULL]) + g.stats[kid.id].empty.n > 1)) return true;
    return false;
  }
  // The same for the values at a place.
  thin(p) { return this.g.key[p] >= 0 ? this.loose(this.g.up[p]) : this.g.count[p] < 20; }
  // How many objects elsewhere lack a key that others beside them have.
  absent(name, p) {
    if (!this.lacking) {
      this.lacking = new Map();
      for (const g of this.g.objects) if (g && g.any < 0 && g.n >= LEAST) for (const kid of g.kids.values()) this.lacking.set(kid.key, (this.lacking.get(kid.key) ?? 0) + g.n - kid.n);
    }
    const group = this.g.objects[p];
    for (const kid of group.kids.values()) if (this.g.keys.get(kid.key) === name) return this.lacking.get(kid.key) - (group.n - kid.n);
    return 0;
  }
  of(bin) { return bin?.n ?? 0; }
  // Has the first of these objects keys that hardly any other has, instead of the common ones?
  stranger(p, at, common) {
    const { g, doc } = this, { kids } = g.objects[p], known = new Set(common.map((k) => k.key));
    let own = 0, shared = 0;
    for (const c of doc.members(at[0])) { const key = g.keyOf(c); if (known.has(key)) shared++; else if ((kids.get(key)?.n ?? 0) <= Math.max(at.length * 1.3, g.objects[p].n * 0.05)) own++; }
    return own > 1 || (own > 0 && shared < known.size / 2);
  }

  // Tells something about the values `at` of a place, see `about`. When the same objects have it at
  // several keys, that is one thing to say, so it waits until all places were seen.
  say(weight, p, at, what, end = [], note = '') {
    const { g, doc } = this, own = g.key[p] >= 0;
    const set = JSON.stringify([what(1), end, own ? g.up[p] : [p], this.holders(p), own ? at.map((v) => doc.parent(v)) : []]);
    if (!this.waiting.has(set)) this.waiting.set(set, { weight, p, what, end, note, all: [], names: [] });
    const one = this.waiting.get(set);
    one.all.push(at);
    if (own) one.names.push(this.name(p));
  }
  sayAll() {
    for (const { weight, p, what, end, note, all, names } of this.waiting.values()) this.tell(this.rank(weight, p), this.about(p, all[0].length, what, end, names), all.length > 1 ? all.flat().sort((a, b) => a - b) : all[0], { of: this.g.stats[p].most * all.length, note });
    this.waiting.clear();
  }
  // What lies scattered over the document is less telling than what is odd in one list.
  rank(weight, p) { return this.g.scattered(p) ? weight - 30 : weight; }

  types(p) {
    const { g } = this, s = g.stats[p], total = g.count[p];
    const real = s.types.map((bin, t) => [t, bin.n, bin]).filter(([t]) => t !== NULL).sort((a, b) => b[1] - a[1]);
    const nulls = s.types[NULL];
    if (nulls && nulls.n <= s.most && !this.thin(p) && real.length && s.empty.n <= s.most && !this.elsewhere(p, 'null', (s) => this.of(s.types[NULL])) && !this.explained(nulls.at)) this.say(60, p, nulls.at, (n) => [`${is(n)} null`]);
    if (real.length < 2) return;
    const [[usual, n]] = real, others = real.slice(1);
    if (total - this.of(nulls) - n > s.most) return;
    for (const [type, , bin] of others) {
      // PHP writes an object with nothing in it as an empty list.
      if (type === LIST && usual === OBJECT && bin.at.every((i) => this.doc.next(i) === i + 1)) continue;
      if (this.elsewhere(p, `type ${type}`, (s) => this.of(s.types[type])) || this.explained(bin.at)) continue;
      const rest = others.length > 1 || nulls ? 'most others' : 'the others';
      this.say(86, p, bin.at, (k) => [`${is(k)} ${k === 1 ? A[type] : MANY[type]}`], g.key[p] === ITEM || g.key[p] === ANY ? [`, ${rest} are ${MANY[usual]}`] : [`, ${A[usual]} in ${rest}`]);
    }
  }

  texts(p) {
    const { g, doc } = this, s = g.stats[p], texts = this.of(s.types[STRING]);
    if (!texts) return;
    const often = s.most;
    if (s.empty.n && s.empty.n <= often && !this.thin(p) && this.of(s.types[NULL]) <= often && !this.elsewhere(p, 'empty', (s) => s.empty.n) && !this.explained(s.empty.at)) this.say(58, p, s.empty.at, (n) => [`${is(n)} empty`]);
    for (const [text, bin] of s.gone) if (bin.n <= Math.max(often, texts * 0.2) && bin.n <= 1000) this.say(80, p, bin.at, (n) => [`${is(n)} the text `, code(text)], [], 'Often a sign that a program had no value there.');
    if (s.spaces.n && s.spaces.n <= often && s.long < texts * 0.05) this.say(30, p, s.spaces.at, (n) => [`${n === 1 ? 'starts or ends' : 'start or end'} with a space`]);

    // How the texts are written.
    if (s.forms && s.judged >= 10) {
      const all = [...s.forms].sort((a, b) => b[1].n - a[1].n), dates = (s.forms.get('day')?.n ?? 0) + (s.forms.get('moment')?.n ?? 0);
      if (s.never.n && dates >= s.judged / 2 && s.never.n <= 1000) this.say(82, p, s.never.at, (n) => [`${is(n)} a day that is not in the calendar`]);
      const [form, usual] = all[0] ?? ['', { n: 0 }], odd = s.judged - s.never.n - usual.n;
      const known = FORMS[form], at = odd > 0 && odd <= often ? all.slice(1).flatMap(([, bin]) => bin.at).sort((a, b) => a - b) : [];
      // A code or a phone number has an outline. Names and sentences have none to speak of.
      const outline = usual.n >= 30 && all.length <= 3 && /9/.test(form) && /[^9]/.test(form) && !/a.* | .*a/i.test(form);
      // `4.4.3` among numbers such as `4.4` is a version, not a mistake.
      const near = form === 'number' && all.slice(1).every(([other]) => /9/.test(other) && !/a/i.test(other));
      if (at.length && (known ? !near : outline) && !this.elsewhere(p, `not ${form}`, (s) => (s.forms ? s.judged - (s.forms.get(form)?.n ?? 0) : 0)) && !this.explained(at)) {
        if (known) this.say(64, p, at, (n) => [`${is(n)} not ${known.one}`], g.key[p] >= 0 ? [`, but it is one in the others`] : [', the others are']);
        else this.say(50, p, at, (n) => [`${is(n)} written in another way`], [', most look like ', code(doc.text(usual.first))]);
      }
      if (s.days) this.far(p, s.days, 54, true);
    }
    this.spelling(p, s, texts);
  }

  // A rare value that looks like a frequent one: "actve" among many "active".
  spelling(p, s, texts) {
    const { g } = this;
    if (!s.words || texts < 20 || s.words.size > texts / 5) return;
    const all = [...s.words.values()].map((w) => ({ type: this.doc.type(w.first), bin: w.bin, first: w.first })).filter((w) => w.type === STRING).map((w) => ({ ...w, text: this.doc.text(w.first) }));
    for (const odd of all) {
      if (odd.bin.n > Math.min(s.most, 3)) continue;
      const usual = all.find((w) => w.bin.n >= 20 * odd.bin.n && w.text.length >= 5 && slip(odd.text, w.text));
      if (usual) this.say(66, p, odd.bin.at, (n) => [is(n), ' ', code(odd.text)], g.key[p] === ITEM || g.key[p] === ANY ? [`, ${count(usual.bin.n)} are `, code(usual.text)] : [', and ', code(usual.text), ` in ${count(usual.bin.n)}`]);
    }
  }

  numbers(p) {
    const s = this.g.stats[p];
    if (!s.numbers || s.numbers.n < 20) return;
    const key = this.g.key[p] >= 0 ? tidy(this.name(p)) : '';
    const below = s.numbers.low.filter((e) => e.x < 0);
    if (below.length && below.length <= Math.min(s.most, 11) && POSITIVE.test(key)) { this.say(68, p, below.map((e) => e.i).sort((a, b) => a - b), (n) => [`${is(n)} below zero`]); return; }
    // The items of a list count only when they are one list or the column of a table: the first
    // point of a line on a map, for one, is far from the steps that follow it.
    const { g } = this, k = g.key[p], up = g.up[p];
    if (/id$/.test(key) || k === ANY || (k === ITEM && g.count[up] > 1) || (k <= NTH && (g.lists[up].length < 3 || g.count[g.up[up]] > 1))) return;
    this.far(p, s.numbers, 56, false);
  }

  // Numbers that stand alone: the gap to the next one is more than twice as wide as all others
  // together, and out of proportion to how the others thin out towards the end.
  far(p, numbers, weight, days) {
    const { high, low, sample, n } = numbers, most = Math.min(this.g.stats[p].most, 5);
    if (n < 20 || !most) return;
    const sorted = [...sample].sort((a, b) => a - b), middle = sorted[sorted.length >> 1];
    const side = (ends, other) => {
      for (let k = 1; k <= most; k++) {
        const inner = ends[k].x, range = Math.abs(inner - other[0].x), gap = Math.abs(ends[k - 1].x - inner);
        if (range === 0 || gap <= range * 2) continue;
        const away = (e) => Math.abs(e.x - middle);
        const last = ends[Math.min(k + 8, ends.length - 1)];
        if (away(last) <= 0 || Math.log(away(ends[k - 1]) / away(ends[k])) <= 3 * Math.log(away(ends[k]) / away(last))) continue;
        if (new Set(sorted.filter((x) => (ends === high ? x <= inner : x >= inner))).size < 5) continue;
        return ends.slice(0, k);
      }
      return null;
    };
    for (const [ends, other] of [[high, low], [low, high]]) {
      const odd = side(ends, other);
      if (!odd || this.explained(odd.map((e) => e.i))) continue;
      const [from, to] = [ends[odd.length].i, other[0].i], [a, b] = ends === high ? [to, from] : [from, to];
      const show = (i) => (days ? this.doc.text(i).slice(0, 10) : this.doc.raw(i));
      this.say(weight, p, odd.map((e) => e.i).sort((a, b) => a - b), (k) => [`${is(k)} far from the others`], [`, which are between ${show(a)} and ${show(b)}`]);
    }
  }

  ids(p) {
    const { g } = this, s = g.stats[p], up = g.up[p];
    if (!s.ids || !s.ids.twice.length || this.g.count[p] < 10) return;
    const groups = new Map();
    for (const [first, i] of s.ids.twice) if (this.same(first, i)) { if (!groups.has(first)) groups.set(first, [first]); groups.get(first).push(i); }
    const values = [...groups.values()].flat();
    if (!values.length || groups.size > s.most) return;
    const email = tidy(this.name(p)) === 'email';
    this.tell(this.rank(email ? 62 : 90, p), [`${count(values.length)} of ${count(this.holders(p))} `, ...this.things(up), g.objects[up].n > this.holders(p) ? ' with this key' : '', ' share their ', code(this.name(p)), ' with another one'], values, { of: s.most, note: groups.size > 1 ? `${count(groups.size)} different values come more than once.` : '' });
  }
  same(a, b) { const { doc } = this, t = doc.type(a); return t === doc.type(b) && (t === STRING ? doc.text(a) === doc.text(b) : doc.raw(a) === doc.raw(b)); }

  rows(p) {
    const l = this.g.lists[p];
    if (!l.at || l.n < 20) return;
    const others = [...l.lengths].filter(([length]) => length !== l.length), odd = others.reduce((n, [, bin]) => n + bin.n, 0);
    if (!odd || odd > few(l.n) || others.some(([, bin]) => bin.n > bin.at.length)) return;
    const at = others.flatMap(([, bin]) => bin.at).sort((a, b) => a - b);
    if (this.explained(at)) return;
    const list = this.g.listName(p);
    this.tell(this.rank(74, p), [`${count(odd)} of ${count(l.n)} rows`, ...(list === null ? [] : [' of ', code(list)]), others.length === 1 ? ` ${has(odd)} ${others[0][0] > 16 ? 'more than 16 values' : several(others[0][0], 'value')}` : ` ${has(odd)} another number of values`, `, the others have ${l.length}`], at, { of: few(l.n) });
  }

  everywhere() {
    const { g, doc } = this, { far, whole, fraction } = g.lost;
    if (g.repeated.length) this.tell(100, [`${several(g.repeated.length, 'value')} ${has(g.repeated.length)} a key that its object already has`], g.repeated, { note: 'Many programs keep only the last one.' });
    const js = (i) => String(Number(doc.raw(i)));
    if (whole.length) this.tell(96, [`${several(whole.length, 'whole number')} ${is(whole.length)} too long for JavaScript`], whole, { note: `It would read ${doc.raw(whole[0])} as ${js(whole[0])}.` });
    if (far.length) this.tell(94, [`${several(far.length, 'number')} ${is(far.length)} too large or too small for JavaScript`], far, { note: `It would read ${doc.raw(far[0]).slice(0, 40)} as ${js(far[0])}.` });
    if (fraction.length) this.tell(20, [`${several(fraction.length, 'number')} ${has(fraction.length)} more digits than JavaScript keeps`], fraction, { note: `It would read ${doc.raw(fraction[0]).slice(0, 60)} as ${js(fraction[0])}.` });
  }

  async all(job) {
    const { g } = this;
    this.everywhere();
    for (let p = 0; p < g.up.length; p++) {
      if (job.due) await job.turn(1);
      if (this.isSample(p)) continue;
      if (g.objects[p] && g.objects[p].any < 0) this.keys(p);
      if (g.lists[p]) this.rows(p);
      if (g.stats[p]) { this.types(p); this.texts(p); this.numbers(p); this.ids(p); }
    }
    this.sayAll();
    return this.found.sort((a, b) => b.weight - a.weight);
  }
}
