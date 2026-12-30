// The steps between the bytes of a file and a finished map, in plain JavaScript, to compare with the
// Blood core. `portOf` does what core/json.blood, cards.blood, find.blood (repeated keys) and
// index.blood do, with the same results, on typed arrays. `simple` is what most people would write:
// JSON.parse and one object per card. It does less: no places in the text, no exact numbers, no
// repeated keys.

const NONE = 0xffffffff;
const NULL = 0, FALSE = 1, TRUE = 2, NUMBER = 3, STRING = 4, ARRAY = 5, OBJECT = 6;
const KIND = 15, VAL_ESC = 16, KEY_ESC = 32, DUP_KEY = 64;
const CELL = 7.2, HEAD = 30, ROW = 22, FOOT = 7, PAD = 13, COLUMN = 16, GUTTER = 62, RAIL = 26, SPACING = 16, DROP = 40, PORT_Y = 15, KNOB = 30;
const ROW_CAP = 24, KEY_CELLS = 24, VALUE_CELLS = 40, TITLE_CELLS = 28, HINT_CELLS = 24, ASPECT = 1.5, ONE_COLUMN = 1100;
const HEAD_OF_COLUMN = 8, FAN = 16;

const grow = (a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; };
const digits = (n) => { let k = 1; while (n >= 10) { n = Math.floor(n / 10); k++; } return k; };

// Rounds halves to the even number, like the Blood core.
const roundEven = (x) => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; };

function charWidth(c) {
  if (c < 0x300) return 1;
  if (c < 0x370 || (c >= 0x200b && c <= 0x200f) || (c >= 0xfe00 && c <= 0xfe0f)) return 0;
  if ((c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd)) return 2;
  return 1;
}

const hex = (c) => (c <= 57 ? c - 48 : (c | 32) - 87);
let next = 0;                    // where the character after the last one read starts
function scalar(d, i) {
  const c = d[i];
  if (c === 92) {
    const e = d[i + 1];
    if (e !== 117) { next = i + 2; return e === 110 ? 10 : e === 116 ? 9 : e === 114 ? 13 : e === 98 ? 8 : e === 102 ? 12 : e; }
    const hi = (hex(d[i + 2]) << 12) | (hex(d[i + 3]) << 8) | (hex(d[i + 4]) << 4) | hex(d[i + 5]);
    if (hi >= 0xd800 && hi < 0xdc00 && d[i + 6] === 92 && d[i + 7] === 117) {
      const lo = (hex(d[i + 8]) << 12) | (hex(d[i + 9]) << 8) | (hex(d[i + 10]) << 4) | hex(d[i + 11]);
      if (lo >= 0xdc00 && lo < 0xe000) { next = i + 12; return 0x10000 + ((hi - 0xd800) << 10) + (lo - 0xdc00); }
    }
    next = i + 6;
    return hi >= 0xd800 && hi < 0xe000 ? 0xfffd : hi;
  }
  if (c < 0x80) { next = i + 1; return c; }
  if (c < 0xe0) { next = i + 2; return ((c & 31) << 6) | (d[i + 1] & 63); }
  if (c < 0xf0) { next = i + 3; return ((c & 15) << 12) | ((d[i + 1] & 63) << 6) | (d[i + 2] & 63); }
  next = i + 4;
  return ((c & 7) << 18) | ((d[i + 1] & 63) << 12) | ((d[i + 2] & 63) << 6) | (d[i + 3] & 63);
}
function measure(d, a, b, esc, cap) {
  let n = 0, i = a;
  while (i < b) {
    if (n > cap) return n;
    const c = d[i];
    if (c < 0x80 && (c !== 92 || !esc)) { n++; i++; } else { n += charWidth(scalar(d, i)); i = next; }
  }
  return n;
}

const HINTS = ['name', 'title', 'label', 'id', 'key', 'slug', 'code', 'type', 'kind'].map((s) => new TextEncoder().encode(s));

export function portOf(bytes) {
  const d = bytes.slice();       // the core keeps its own copy too
  new TextDecoder('utf-8', { fatal: true }).decode(d);
  const n = d.length;

  // ---- parser: every value as a pair of places in the text
  let room = Math.max(16, n >> 4);
  let kind = new Uint8Array(room), keyA = new Uint32Array(room), keyB = new Uint32Array(room), valA = new Uint32Array(room), valB = new Uint32Array(room), up = new Uint32Array(room), skip = new Uint32Array(room);
  let count = 0, open = NONE, ka = 0, kb = 0, kesc = 0, i = 0;
  if (d[0] === 0xef && d[1] === 0xbb && d[2] === 0xbf) i = 3;
  const add = (k, a, b) => {
    if (count === room) { kind = grow(kind); keyA = grow(keyA); keyB = grow(keyB); valA = grow(valA); valB = grow(valB); up = grow(up); skip = grow(skip); room *= 2; }
    kind[count] = kesc ? k | KEY_ESC : k; keyA[count] = ka; keyB[count] = kb; valA[count] = a; valB[count] = b; up[count] = open; skip[count] = count + 1;
    return count++;
  };
  const wrong = (at) => { throw new SyntaxError(`fault at byte ${at}`); };
  let esc = 0;
  const string = (a) => {
    esc = 0;
    let j = a + 1;
    while (j < n) {
      const c = d[j];
      if (c === 34) return j + 1;
      if (c === 92) {
        esc = 1;
        const e = d[j + 1];
        if (e === 117) {
          for (let k = 2; k < 6; k++) { const h = d[j + k]; if (!((h >= 48 && h <= 57) || (h >= 97 && h <= 102) || (h >= 65 && h <= 70))) wrong(j); }
          j += 6;
        } else if (e === 34 || e === 92 || e === 47 || e === 98 || e === 102 || e === 110 || e === 114 || e === 116) j += 2;
        else wrong(j);
      } else if (c < 32) wrong(j);
      else j++;
    }
    return wrong(a);
  };
  const digit = (c) => c >= 48 && c <= 57;
  const number = (a) => {
    let j = a;
    if (d[j] === 45) j++;
    if (!digit(d[j])) wrong(j);
    if (d[j] === 48) j++; else while (digit(d[j])) j++;
    if (d[j] === 46) { j++; if (!digit(d[j])) wrong(j); while (digit(d[j])) j++; }
    if (d[j] === 101 || d[j] === 69) { j++; if (d[j] === 43 || d[j] === 45) j++; if (!digit(d[j])) wrong(j); while (digit(d[j])) j++; }
    const c = d[j];
    if (digit(c) || c === 46 || c === 95 || c === 43 || c === 45 || (c >= 97 && c <= 122) || (c >= 65 && c <= 90)) wrong(j);
    return j;
  };
  const word = (a, w) => { for (let k = 0; k < w.length; k++) if (d[a + k] !== w.charCodeAt(k)) wrong(a); const c = d[a + w.length]; if (digit(c) || c === 95 || (c >= 97 && c <= 122) || (c >= 65 && c <= 90)) wrong(a); return a + w.length; };
  const close = () => { valB[open] = i + 1; skip[open] = count; open = up[open]; i++; phase = open === NONE ? 5 : 4; };
  let phase = 0;                 // 0 value, 1 first item, 2 first key, 3 key, 4 after, 5 tail
  for (;;) {
    while (i < n && (d[i] === 32 || d[i] === 10 || d[i] === 13 || d[i] === 9)) i++;
    if (i >= n) { if (phase !== 5) wrong(i); break; }
    const c = d[i];
    if (phase <= 1) {
      if (c === 123 || c === 91) { const me = add(c === 123 ? OBJECT : ARRAY, i, i + 1); open = me; phase = c === 123 ? 2 : 1; ka = kb = kesc = 0; i++; }
      else if (c === 93 && phase === 1) close();
      else {
        let k, end;
        if (c === 34) { end = string(i); k = esc ? STRING | VAL_ESC : STRING; }
        else if (c === 45 || digit(c)) { end = number(i); k = NUMBER; }
        else if (c === 116) { end = word(i, 'true'); k = TRUE; }
        else if (c === 102) { end = word(i, 'false'); k = FALSE; }
        else if (c === 110) { end = word(i, 'null'); k = NULL; }
        else wrong(i);
        add(k, i, end);
        i = end;
        phase = open === NONE ? 5 : 4;
      }
    } else if (phase <= 3) {
      if (c === 34) {
        const end = string(i);
        let j = end;
        while (j < n && (d[j] === 32 || d[j] === 10 || d[j] === 13 || d[j] === 9)) j++;
        if (d[j] !== 58) wrong(j);
        ka = i; kb = end; kesc = esc; i = j + 1; phase = 0;
      } else if (c === 125 && phase === 2) close();
      else wrong(i);
    } else if (phase === 4) {
      const object = (kind[open] & KIND) === OBJECT;
      if (c === 44) { i++; ka = kb = kesc = 0; phase = object ? 3 : 0; }
      else if (c === (object ? 125 : 93)) close();
      else wrong(i);
    } else wrong(i);
  }

  // ---- cards
  let many = Math.max(16, count >> 2);
  let val = new Uint32Array(many), cup = new Uint32Array(many), cskip = new Uint32Array(many), depth = new Uint32Array(many), ord = new Uint32Array(many), members = new Uint32Array(many), rows = new Uint32Array(many), prev = new Uint32Array(many), last = new Uint32Array(many), flags = new Uint8Array(many);
  const of = new Uint32Array(count);
  let cards = 0;
  for (let v = 0; v < count; v++) {
    const p = up[v], c = p === NONE ? NONE : of[p];
    const o = c === NONE ? 0 : members[c]++;
    const isCard = p === NONE || ((kind[v] & KIND) >= ARRAY && skip[v] !== v + 1);
    if (c !== NONE && (!isCard || keyB[v] > keyA[v])) rows[c]++;
    if (!isCard) { of[v] = NONE; continue; }
    if (cards === many) { val = grow(val); cup = grow(cup); cskip = grow(cskip); depth = grow(depth); ord = grow(ord); members = grow(members); rows = grow(rows); prev = grow(prev); last = grow(last); flags = grow(flags); many *= 2; }
    const me = cards++;
    of[v] = me; val[me] = v; cup[me] = c; cskip[me] = me + 1; ord[me] = o; last[me] = NONE; prev[me] = NONE;
    if (c !== NONE) { flags[me] = last[c] === NONE ? HEAD_OF_COLUMN : 0; depth[me] = depth[c] + 1; prev[me] = last[c]; last[c] = me; }
  }
  if (count === 1 && (kind[0] & KIND) < ARRAY) rows[0] = members[0] = 1;
  for (let k = cards - 1; k > 0; k--) if (cskip[k] > cskip[cup[k]]) cskip[cup[k]] = cskip[k];

  const hint = new Uint32Array(cards), keyCells = new Uint8Array(cards), w = new Float64Array(cards), h = new Float64Array(cards), x = new Float64Array(cards), y = new Float64Array(cards), sw = new Float64Array(cards), sh = new Float64Array(cards), left = new Uint32Array(cards);
  const cells = (v) => {
    const t = kind[v] & KIND, a = valA[v], b = valB[v];
    if (t === STRING) return Math.min(measure(d, a + 1, b - 1, (kind[v] & VAL_ESC) !== 0, VALUE_CELLS) + 2, VALUE_CELLS);
    if (t >= ARRAY) return of[v] === NONE ? 2 : 2 + digits(members[of[v]]);
    return Math.min(b - a, VALUE_CELLS);
  };
  for (let c = 0; c < cards; c++) {
    const root = val[c], object = (kind[root] & KIND) === OBJECT, end = skip[root];
    let best = NONE;
    if (object && !(keyB[root] > keyA[root])) {
      let rank = HINTS.length, seen = 0;
      for (let k = root + 1; k < end && seen < 16; k = skip[k], seen++) {
        const t = kind[k] & KIND;
        if (t !== STRING && t !== NUMBER) continue;
        const a = keyA[k] + 1, long = keyB[k] - 1 - a;
        for (let j = 0; j < rank; j++) {
          const want = HINTS[j];
          if (want.length !== long) continue;
          let same = true;
          for (let q = 0; q < long; q++) if (d[a + q] !== want[q]) { same = false; break; }
          if (same) { rank = j; best = k; break; }
        }
      }
    }
    hint[c] = best;
    const open = rows[c] <= ROW_CAP + 1 ? rows[c] : ROW_CAP;
    let keys = 0, vals = 0;
    if (open > 0) {
      if (skip[root] === root + 1) vals = cells(root);
      else {
        let k = root + 1;
        while (!object && of[k] !== NONE) k = skip[k];
        for (let r = 0; r < open; r++) {
          if (object) { const m = Math.min(measure(d, keyA[k] + 1, keyB[k] - 1, (kind[k] & KEY_ESC) !== 0, KEY_CELLS), KEY_CELLS); if (m > keys) keys = m; }
          const m = cells(k);
          if (m > vals) vals = m;
          k = skip[k];
          while (!object && k < end && of[k] !== NONE) k = skip[k];
        }
      }
      if ((kind[root] & KIND) === ARRAY) keys = digits(members[c]);
    }
    keyCells[c] = keys;
    let title = root === 0 ? 1 : keyB[root] > keyA[root] ? Math.min(measure(d, keyA[root] + 1, keyB[root] - 1, (kind[root] & KEY_ESC) !== 0, TITLE_CELLS), TITLE_CELLS) : digits(ord[c]);
    if (best !== NONE) title += 1 + Math.min(cells(best), HINT_CELLS);
    const head = (title + 4 + digits(members[c])) * CELL + (cskip[c] > c + 1 ? KNOB : 0);
    const body = (keys + vals) * CELL + (keys > 0 ? COLUMN : 0);
    w[c] = Math.ceil(Math.max(head, body, 92) + PAD * 2);
    const lines = open + (open < rows[c] ? 1 : 0);
    h[c] = HEAD + (lines > 0 ? lines * ROW + FOOT : 0);
  }

  // ---- repeated keys
  let dups = 0;
  const reader = new TextDecoder();
  const key = (k) => ((kind[k] & KEY_ESC) ? JSON.stringify(JSON.parse(reader.decode(d.subarray(keyA[k], keyB[k])))) : null);
  const hash = (k) => {
    let g = 0x811c9dc5;
    if (kind[k] & KEY_ESC) { const t = new TextEncoder().encode(JSON.parse(reader.decode(d.subarray(keyA[k], keyB[k])))); for (const b of t) g = Math.imul(g ^ b, 0x01000193); return g >>> 0; }
    for (let j = keyA[k] + 1, e = keyB[k] - 1; j < e; j++) g = Math.imul(g ^ d[j], 0x01000193);
    return g >>> 0;
  };
  const same = (a, b) => {
    if ((kind[a] | kind[b]) & KEY_ESC) return (key(a) ?? JSON.stringify(reader.decode(d.subarray(keyA[a] + 1, keyB[a] - 1)))) === (key(b) ?? JSON.stringify(reader.decode(d.subarray(keyA[b] + 1, keyB[b] - 1))));
    const long = keyB[a] - keyA[a];
    if (long !== keyB[b] - keyA[b]) return false;
    for (let j = 0; j < long; j++) if (d[keyA[a] + j] !== d[keyA[b] + j]) return false;
    return true;
  };
  const hashes = [], who = [];
  for (let c = 0; c < cards; c++) {
    const root = val[c];
    if ((kind[root] & KIND) !== OBJECT || members[c] < 2) continue;
    if (members[c] > 12) {
      const seen = new Map();
      for (let k = root + 1; k < skip[root]; k = skip[k]) {
        const g = hash(k), list = seen.get(g);
        if (!list) seen.set(g, [k]);
        else if (list.some((f) => same(f, k))) { kind[k] |= DUP_KEY; dups++; } else list.push(k);
      }
      continue;
    }
    let m = 0;
    for (let k = root + 1; k < skip[root]; k = skip[k]) {
      const g = hash(k);
      for (let j = 0; j < m; j++) if (hashes[j] === g && same(who[j], k)) { kind[k] |= DUP_KEY; dups++; break; }
      hashes[m] = g; who[m++] = k;
    }
  }

  // ---- places
  for (let p = cards - 1; p >= 0; p--) {
    sw[p] = w[p]; sh[p] = h[p];
    if (cskip[p] > p + 1) place(p, cskip, w, h, x, y, sw, sh, flags, left);
  }
  x[0] = y[0] = 0;
  for (let k = 1; k < cards; k++) { x[k] += x[cup[k]]; y[k] += y[cup[k]]; }

  // ---- index
  const boxes = [], weight = [], starts = [0];
  for (let a = 0; a < cards; a += FAN) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const e = Math.min(a + FAN, cards);
    for (let k = a; k < e; k++) {
      let rx0 = x[k], ry0 = y[k];
      const rx1 = x[k] + w[k], ry1 = y[k] + h[k], p = cup[k];
      if (p !== NONE) {
        if (flags[k] & HEAD_OF_COLUMN) { rx0 = Math.min(rx0, left[k] === NONE ? x[p] + w[p] : x[left[k]] - RAIL - 12); ry0 = Math.min(ry0, y[p] + PORT_Y); }
        else { rx0 = Math.min(rx0, x[k] - RAIL - 12); ry0 = Math.min(ry0, y[prev[k]] + PORT_Y - 12); }
      }
      x0 = Math.min(x0, rx0); y0 = Math.min(y0, ry0); x1 = Math.max(x1, rx1); y1 = Math.max(y1, ry1);
    }
    boxes.push(x0, y0, x1, y1); weight.push(e - a);
  }
  for (let lo = 0; weight.length - lo > 1;) {
    const hi = weight.length;
    starts.push(hi);
    for (let k = lo; k < hi; k += FAN) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, all = 0;
      for (let j = k; j < Math.min(k + FAN, hi); j++) { x0 = Math.min(x0, boxes[j * 4]); y0 = Math.min(y0, boxes[j * 4 + 1]); x1 = Math.max(x1, boxes[j * 4 + 2]); y1 = Math.max(y1, boxes[j * 4 + 3]); all += weight[j]; }
      boxes.push(x0, y0, x1, y1); weight.push(all);
    }
    lo = hi;
  }
  return { count, cards, kind, keyA, keyB, valA, valB, up, of, val, x, y, w, h, sw, sh, dups, boxes, starts };
}

// Children to the right of their card, in as many columns as make the block about screen shaped.
function place(p, cskip, w, h, x, y, sw, sh, flags, left) {
  const end = cskip[p];
  let total = 0, widest = 0, tallest = 0;
  for (let k = p + 1; k < end; k = cskip[k]) { total += sh[k] + SPACING; widest = Math.max(widest, sw[k]); tallest = Math.max(tallest, sh[k]); }
  const columns = total - SPACING <= ONE_COLUMN ? 1 : Math.max(1, roundEven(Math.sqrt(ASPECT * total / (widest + GUTTER))));
  const limit = columns <= 1 ? Infinity : Math.max(total / columns, tallest, ONE_COLUMN * 0.5) + SPACING;
  const top = total - SPACING > limit ? DROP : 0;
  let cx = w[p] + GUTTER, cy = top, colW = 0, deepest = 0, head = NONE, first = true;
  for (let k = p + 1; k < end; k = cskip[k]) {
    const high = sh[k];
    let fresh = first;
    if (!first && cy - top + high > limit) { cx += colW + GUTTER; cy = top; colW = 0; fresh = true; }
    first = false;
    if (fresh) { flags[k] |= HEAD_OF_COLUMN; left[k] = head; head = k; } else { flags[k] &= ~HEAD_OF_COLUMN; left[k] = NONE; }
    x[k] = cx; y[k] = cy;
    cy += high;
    deepest = Math.max(deepest, cy);
    cy += SPACING;
    colW = Math.max(colW, sw[k]);
  }
  sw[p] = cx + colW;
  sh[p] = Math.max(h[p], deepest);
}

// ---- the short way

const isCard = (v) => v !== null && typeof v === 'object' && (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0);
export function simple(bytes) {
  const root = JSON.parse(new TextDecoder().decode(bytes));
  const make = (value, name, parent) => ({ value, name, parent, children: [], rows: [], x: 0, y: 0, w: 0, h: 0, sw: 0, sh: 0 });
  const cards = [make(root, '$', null)];
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i], list = Array.isArray(card.value);
    const members = card.value !== null && typeof card.value === 'object' ? Object.entries(card.value) : [['', card.value]];
    let keys = 0, vals = 0;
    for (const [key, value] of members) {
      const nested = isCard(value);
      if (nested) { const child = make(value, key, card); card.children.push(child); cards.push(child); }
      if (nested && list) continue;
      const text = nested ? `{${Object.keys(value).length}}` : typeof value === 'string' ? `"${value}"` : String(JSON.stringify(value));
      card.rows.push([key, text]);
      if (card.rows.length > ROW_CAP) continue;
      keys = Math.max(keys, Math.min(key.length, KEY_CELLS)); vals = Math.max(vals, Math.min(text.length, VALUE_CELLS));
    }
    const lines = Math.min(card.rows.length, ROW_CAP + 1);
    card.w = Math.ceil(Math.max((Math.min(card.name.length, TITLE_CELLS) + 6) * CELL, (keys + vals) * CELL + COLUMN, 92) + PAD * 2);
    card.h = HEAD + (lines ? lines * ROW + FOOT : 0);
  }
  for (let i = cards.length - 1; i >= 0; i--) {
    const card = cards[i];
    card.sw = card.w; card.sh = card.h;
    if (!card.children.length) continue;
    let total = 0, widest = 0, tallest = 0;
    for (const k of card.children) { total += k.sh + SPACING; widest = Math.max(widest, k.sw); tallest = Math.max(tallest, k.sh); }
    const columns = total <= ONE_COLUMN ? 1 : Math.max(1, Math.round(Math.sqrt(ASPECT * total / (widest + GUTTER))));
    const limit = columns === 1 ? Infinity : Math.max(total / columns, tallest, ONE_COLUMN / 2) + SPACING;
    let cx = card.w + GUTTER, cy = 0, colW = 0, deepest = 0;
    for (const k of card.children) {
      if (cy > 0 && cy + k.sh > limit) { cx += colW + GUTTER; cy = 0; colW = 0; }
      k.x = cx; k.y = cy; cy += k.sh; deepest = Math.max(deepest, cy); cy += SPACING; colW = Math.max(colW, k.sw);
    }
    card.sw = cx + colW; card.sh = Math.max(card.h, deepest);
  }
  for (const card of cards) if (card.parent) { card.x += card.parent.x; card.y += card.parent.y; }
  return { cards: cards.length, w: cards[0].sw, h: cards[0].sh };
}
