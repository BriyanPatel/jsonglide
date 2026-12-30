// Regular expressions that cannot hang. The browser's own are fast, but for some patterns the time
// doubles with every letter. So the work is estimated first, and where it could be too much, a matcher
// of our own goes on: it never tries the same place twice, can pause, and gives up in the end.

const CHEAP = 100_000;           // steps the browser may take, in the worst case
const STEPS = 20_000_000;        // steps after which we give up, and
const AGAIN = 1_000_000;         // when places cannot be remembered, because \1 looks back
const SIZE = 40_000;             // instructions of a pattern, and
const TABLE = 200_000_000;       // places to remember, at most
const units = (text, u) => (u ? [...text] : text.split(''));

// ---- reading a pattern the browser has accepted

const GROUP = /\\[^]|\[(?:\\[^]|[^\]\\])*\]|\((?!\?)|\(\?<(?![=!])([^>]*)>/g;
class Reader {
  constructor(source, u) {
    this.u = u;
    this.s = units(source, u);
    this.at = 0;
    this.names = [];
    this.count = 0;
    for (const m of source.matchAll(GROUP)) if (m[0][0] === '(') { this.count++; if (m[1]) (this.names[m[1]] ??= []).push(this.count); }
    this.group = this.widest = 0;
    this.sets = new Map();
  }
  all() { const tree = this.either(); if (this.at < this.s.length) throw new Error('rest'); return tree; }
  is(text) { for (let k = 0; k < text.length; k++) if (this.s[this.at + k] !== text[k]) return false; this.at += text.length; return true; }
  either() {
    const ways = [this.row()];
    while (this.is('|')) ways.push(this.row());
    return ways.length > 1 ? { t: 'either', ways } : ways[0];
  }
  row() {
    const list = [];
    while (this.at < this.s.length && this.s[this.at] !== '|' && this.s[this.at] !== ')') { const from = this.group; list.push(this.times(this.one(), from)); }
    return { t: 'row', list };
  }
  times(body, from) {
    let min, max;
    if (this.is('*')) [min, max] = [0, Infinity]; else if (this.is('+')) [min, max] = [1, Infinity]; else if (this.is('?')) [min, max] = [0, 1];
    else {
      const m = this.s[this.at] === '{' && this.s.slice(this.at, this.at + 40).join('').match(/^\{(\d+)(,(\d*))?\}/);
      if (!m) return body;
      this.at += m[0].length;
      min = Number(m[1]);
      max = m[2] ? (m[3] ? Number(m[3]) : Infinity) : min;
    }
    if (max < Infinity) this.widest = Math.max(this.widest, max);
    this.is('?');                // which way is tried first does not change whether it fits
    return { t: 'times', body, min, max, groups: this.group > from ? [from + 1, this.group] : null };
  }
  set(text) {
    if (!this.sets.has(text)) {
      // One letter against one set: that is always quick.
      const re = new RegExp(`^(?:${text})$`, this.u ? 'u' : ''), known = new Map();
      this.sets.set(text, (c) => { let is = known.get(c); if (is === undefined) { is = re.test(c); if (known.size < 5000) known.set(c, is); } return is; });
    }
    return { t: 'set', has: this.sets.get(text) };
  }
  one() {
    if (this.is('^')) return { t: 'start' };
    if (this.is('$')) return { t: 'end' };
    for (const [open, no, behind] of [['(?=', false, false], ['(?!', true, false], ['(?<=', false, true], ['(?<!', true, true]]) if (this.is(open)) {
      const from = this.at, body = this.close();
      // The browser reads these from right to left, and then a group can keep something else.
      if (behind && /\((?!\?)|\(\?<(?![=!])|\\[1-9k]/.test(this.s.slice(from, this.at).join(''))) this.odd = true;
      return { t: 'look', no, behind, body };
    }
    if (this.is('(?:')) return this.close();
    if (this.is('(?<')) { while (this.s[this.at++] !== '>'); return this.kept(); }
    if (this.is('(?')) throw new Error('unknown group');
    if (this.is('(')) return this.kept();
    const c = this.s[this.at++];
    if (c === '[') {
      const from = this.at - 1;
      while (this.s[this.at] !== ']') this.at += this.s[this.at] === '\\' ? 2 : 1;
      this.at++;
      return this.set(this.s.slice(from, this.at).join(''));
    }
    if (c === '.') return this.set('.');
    if (c !== '\\') return { t: 'set', has: (d) => d === c };
    const d = this.s[this.at++];
    if (d === 'b' || d === 'B') return { t: 'edge', no: d === 'B' };
    if (/[1-9]/.test(d)) {
      let n = d;
      while (/^\d$/.test(this.s[this.at] ?? '')) n += this.s[this.at++];
      if (n > this.count) throw new Error('octal');
      return { t: 'again', groups: [Number(n)] };
    }
    if (d === 'k' && Object.keys(this.names).length) { let name = ''; for (this.at++; this.s[this.at] !== '>'; this.at++) name += this.s[this.at]; this.at++; return { t: 'again', groups: this.names[name] }; }
    const rest = this.s.slice(this.at, this.at + 80).join('');
    const more = { x: /^[\da-f]{2}/i, u: this.u ? /^(?:\{[\da-f]+\}|d[89ab][\da-f]{2}\\ud[c-f][\da-f]{2}|[\da-f]{4})/i : /^[\da-f]{4}/i, c: /^[a-z]/i, p: this.u ? /^\{[^}]*\}/ : /^(?!)/, P: this.u ? /^\{[^}]*\}/ : /^(?!)/, 0: this.u ? /^/ : /^(?!\d)/ }[d];
    const tail = more ? rest.match(more)?.[0] : '';
    if (tail === undefined && d === '0') throw new Error('octal');
    this.at += (tail ?? '').length;
    return this.set(`\\${d}${tail ?? ''}`);
  }
  close() { const body = this.either(); if (!this.is(')')) throw new Error('group'); return body; }
  kept() { const n = ++this.group, body = this.close(); return { t: 'kept', n, body }; }
}

// ---- how much work the browser could have, for a text of n letters: ways to go on, and steps

function cost(x, n) {
  if (x.t === 'row') { let ways = 1, work = 1; for (const y of x.list) { const [w, k] = cost(y, n); work += ways * k; ways *= w; } return [ways, work]; }
  if (x.t === 'either') return x.ways.map((y) => cost(y, n)).reduce(([a, b], [w, k]) => [a + w, b + k]);
  if (x.t === 'kept') return cost(x.body, n);
  if (x.t === 'look') return [1, cost(x.body, n)[1] * (x.behind ? n + 1 : 1)];
  if (x.t === 'again') return [1, n];
  if (x.t !== 'times') return [1, 1];
  const [w, k] = cost(x.body, n), m = Math.min(x.max, Math.max(x.min, n) + 1);
  const ways = w === 1 ? m - Math.min(x.min, m) + 1 : w ** m * 2;
  return [ways, k * m * (w === 1 ? 1 : w ** m)];
}
const anchored = (x) => (x.t === 'row' ? x.list.length > 0 && anchored(x.list[0]) : x.t === 'either' ? x.ways.every(anchored) : x.t === 'kept' ? anchored(x.body) : x.t === 'start');

// ---- our own matcher: a list of instructions, and the places still to try

// `long` is the length of the text: a loop that may go as often as that needs no counting.
function build(tree, long) {
  const code = [];
  let again = false;
  const put = (...line) => { if (code.length >= SIZE) throw new Error('too large'); code.push(line); return code.length - 1; };
  const add = (x) => {
    if (x.t === 'row') x.list.forEach(add);
    else if (x.t === 'either') {
      const ends = [];
      x.ways.forEach((y, k) => { const fork = k < x.ways.length - 1 ? put('fork', code.length + 1, 0) : -1; add(y); if (fork >= 0) { ends.push(put('go', 0)); code[fork][2] = code.length; } });
      for (const e of ends) code[e][1] = code.length;
    } else if (x.t === 'times') {
      const once = () => { if (x.groups) put('forget', ...x.groups); add(x.body); };
      for (let k = 0; k < x.min; k++) once();
      if (x.max >= long) { const fork = put('loop', code.length + 1, 0); once(); put('back', fork); code[fork][2] = code.length; }
      else { const forks = []; for (let k = x.min; k < x.max; k++) { forks.push(put('fork', code.length + 1, 0)); once(); } for (const f of forks) code[f][2] = code.length; }
    } else if (x.t === 'kept') { put('from', x.n); add(x.body); put('to', x.n); }
    else if (x.t === 'look') { const at = put('look', x.no, x.behind, 0); add(x.body); put('done'); code[at][3] = code.length; }
    else { if (x.t === 'again') again = true; put(x.t, x.has ?? x.no ?? x.groups); }
  };
  add(tree);
  put('done');
  return { code, again };
}

const word = (c) => c !== undefined && /^\w$/.test(c);

export class Pattern {
  constructor(source) {
    this.source = source;
    for (const flags of ['u', '']) { try { this.own = new RegExp(source, flags); this.u = flags === 'u'; break; } catch { /* the other way */ } }
    if (!this.own) return;
    try { const reader = new Reader(source, this.u); this.tree = reader.all(); this.widest = reader.widest; this.odd = reader.odd; } catch { this.tree = null; }
    this.costs = new Map();
  }
  get wrong() { return !this.own; }

  // The answer of the browser, or undefined when that could take long.
  quick(text) {
    if (!this.tree) return undefined;
    // For all lengths up to the next power of two.
    const n = 2 ** Math.ceil(Math.log2(text.length + 1));
    let work = this.costs.get(n);
    if (work === undefined) this.costs.set(n, work = cost(this.tree, n)[1] * (anchored(this.tree) ? 1 : n + 1));
    if (!(work <= CHEAP)) return undefined;
    try { return this.own.test(text); } catch { return undefined; }
  }

  // Our answer: true, false, or null for "it takes too long". It gives a turn with each `yield`.
  *slow(text, pause) {
    if (!this.tree || this.odd) return null;
    const s = units(text, this.u), long = s.length > this.widest ? Infinity : s.length;
    try { if (this.made?.long !== long) this.made = { ...build(this.tree, long), long }; } catch { return null; }
    const { code, again } = this.made, left = { steps: again ? AGAIN : STEPS };
    if (code.length * (s.length + 1) > TABLE) return null;
    const tried = again ? null : new Uint8Array(Math.ceil(code.length * (s.length + 1) / 8));
    for (let from = 0; from <= (anchored(this.tree) ? 0 : s.length); from++) {
      const end = yield* this.run(0, from, s, tried, again ? [] : null, -1, left, pause);
      if (end === null) return null;
      if (end) return true;
    }
    return false;
  }

  // Answers what was kept (or true) when the instructions from `pc` on fit at `p`, false, or null.
  *run(pc, p, s, tried, kept, until, left, pause) {
    const { code } = this.made, n = s.length, open = [pc, p, kept];
    while (open.length) {
      kept = open.pop();
      p = open.pop();
      pc = open.pop();
      for (;;) {
        if (--left.steps < 0) return null;
        if ((left.steps & 16383) === 0) yield pause;
        if (tried) { const bit = pc * (n + 1) + p; if (tried[bit >> 3] & (1 << (bit & 7))) break; tried[bit >> 3] |= 1 << (bit & 7); }
        const [op, a, b, c] = code[pc];
        if (op === 'set') { if (p >= n || !a(s[p])) break; p++; pc++; }
        else if (op === 'fork') { open.push(b, p, kept); pc = a; }
        // Without a table, a round of a loop that has taken nothing must not start another one.
        else if (op === 'loop') { if (kept && kept[-1 - pc] === p) { pc = b; continue; } open.push(b, p, kept); if (kept) { kept = Object.assign([], kept); kept[-1 - pc] = p; } pc = a; }
        else if (op === 'go' || op === 'back') pc = a;
        else if (op === 'start') { if (p !== 0) break; pc++; }
        else if (op === 'end') { if (p !== n) break; pc++; }
        else if (op === 'edge') { if ((word(s[p - 1]) !== word(s[p])) === a) break; pc++; }
        else if (op === 'from' || op === 'to') { if (kept) { kept = Object.assign([], kept); kept[a] = op === 'from' ? [p, -1] : [kept[a][0], p]; } pc++; }
        else if (op === 'forget') { if (kept) { kept = Object.assign([], kept); for (let k = a; k <= b; k++) kept[k] = undefined; } pc++; }
        else if (op === 'again') {
          const g = a.map((k) => kept[k]).find((k) => k && k[1] >= 0), long = g ? g[1] - g[0] : 0;
          let k = 0;
          while (k < long && s[g[0] + k] === s[p + k]) k++;
          if (k < long) break;
          p += long;
          pc++;
        } else if (op === 'look') {
          let found = false;
          if (tried) left.steps -= tried.length >> 6;
          for (let from = p; from >= (b ? 0 : p) && !found; from--) {
            found = yield* this.run(pc + 1, from, s, tried && new Uint8Array(tried.length), kept, b ? p : -1, left, pause);
            if (found === null) return null;
          }
          if (!!found === a) break;
          if (!a && kept) kept = found;
          pc = c;
        } else { if (until >= 0 && p !== until) break; return kept ?? true; }
      }
    }
    return false;
  }
}
