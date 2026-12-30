// The document as CSV, in two passes: the first collects the columns, the second writes the rows.
import { count, several } from '../../bits.js';
import { FALSE, LIST, NULL, OBJECT, STRING } from '../../doc.js';
import { COMMA, CR, LF, listed, LONG, MOST, numberOf, POWER, QUOTE, SAFE, SPACE, TAB, unique, WORD, wordOf } from './cells.js';

const ROWS = 1048576;            // rows a spreadsheet shows
const CELLS = 3e8;               // more would be nearly all empty
const DEEP = 60;                 // objects inside each other; what is deeper stays JSON
const PIECE = 1 << 20;
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { ignoreBOM: true });

// A place where values of a row can be: under a key, for repeated keys once for each time.
class Spot {
  constructor(name, raw, up) { this.name = name; this.raw = raw; this.up = up; this.kids = []; this.byKey = new Map(); this.column = -1; this.stamp = -1; this.twin = null; this.was = undefined; }
}

const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

// The lists the rows can come from. The largest list of objects is the first choice.
async function sources(job) {
  const { doc } = job, found = [];
  if (doc.type(0) !== OBJECT) return found;
  let level = [0], seen = 0;
  for (let deep = 0; deep < 3 && level.length; deep++) {
    const next = [];
    for (const i of level) for (const k of doc.members(i)) {
      if (job.due) await job.turn();
      if (++seen > 5000) return found;
      if (doc.type(k) === OBJECT) next.push(k);
      else if (doc.type(k) === LIST && doc.next(k) > k + 1) {
        let size = 0, objects = 0;
        for (const m of doc.members(k)) { if (job.due) await job.turn(); size++; if (doc.type(m) === OBJECT) objects++; }
        found.push({ value: k, size, objects });
      }
    }
    level = next;
  }
  return found.sort((a, b) => b.objects - a.objects || b.size - a.size);
}

export async function write(job, { name, options: read, saving, kept }) {
  const { doc } = job;
  const { nested, header } = saving, notes = [], sign = saving.separator.charCodeAt(0);

  // ---- where the rows are

  const lists = await sources(job);
  const places = [...lists.slice(0, 20).map(({ value, size }) => [doc.path(value), `${doc.path(value)}, ${several(size, 'row')}`]), ...(lists.length ? [['$', 'The whole document, one row']] : [])];
  const from = places.find(([p]) => p === saving.rows)?.[0] ?? (lists[0]?.objects ? places[0][0] : '$');
  const base = from === '$' ? 0 : lists[places.findIndex(([p]) => p === from)].value;
  const table = doc.type(base) === LIST;
  const firstRow = table ? base + 1 : base, end = doc.next(base);
  if (base) notes.push(`Only the list ${from} is written. The rest of the document is left out.`);

  // ---- columns

  const root = new Spot('', null, null);
  let columns = 0, rows = 0, stamp = 0, folded = 0, cut = 0, objects = 0;
  const cells = [], stamps = [];
  // Columns of a file from CSV that stay text when it is read again, whatever quotes it has.
  const { back } = saving, byColumn = back && read.values === 'safe', stays = [];
  let first = byColumn;
  const spotOf = (up, at, i, name) => {
    let spot = up.kids[at];
    if (name === undefined) {
      const raw = doc.bytes(doc.number(1, i), doc.number(2, i));
      if (!spot || !same(spot.raw, raw)) {
        const key = doc.key(i);
        spot = up.byKey.get(key);
        if (!spot) { up.byKey.set(key, spot = new Spot(key, raw.slice(), up)); up.kids.push(spot); }
      }
      // A key that comes again in the same object gets a place of its own.
      while (spot.stamp === stamp) { if (!spot.twin) up.kids.splice(up.kids.indexOf(spot) + 1, 0, spot.twin = new Spot(spot.name, NEVER, up)); spot = spot.twin; }
    } else {
      spot = up.byKey.get(name);
      if (!spot) { up.byKey.set(name, spot = new Spot(name, NEVER, up)); up.kids.push(spot); }
    }
    spot.stamp = stamp;
    return spot;
  };
  const leaf = (spot, i) => {
    if (spot.column < 0) { spot.column = columns++; if (columns > MOST) throw new Error(`This would need more than ${count(MOST)} columns, and a spreadsheet has no more. ${nested === 'json' ? 'It is not a table.' : 'JSON text in a cell needs fewer.'}`); }
    cells[spot.column] = i;
    stamps[spot.column] = stamp;
    if (first && !stays[spot.column] && !(doc.type(i) === NULL && saving.null === 'empty')) {
      const b = doc.bytes(doc.number(3, i), doc.number(4, i)), text = doc.type(i) === STRING ? 1 : 0;
      if (b.length > 2 * text) stays[spot.column] = numberOf(b, text, b.length - text) !== SAFE;
    }
  };
  const walk = (spot, i, deep) => {
    const type = doc.type(i), end = doc.next(i), list = type === LIST;
    if (deep && (type < LIST || end === i + 1 || nested === 'json' || (list && nested === 'objects') || deep > DEEP)) { leaf(spot, i); return; }
    let at = 0;
    for (let k = i + 1; k < end; k = doc.next(k)) { walk(spotOf(spot, at, k, list ? at : undefined), k, deep + 1); at++; }
  };
  const over = async (each, share) => {
    for (let i = firstRow; i < end; i = doc.next(i)) {
      if (job.due) await job.turn(share + 0.5 * (i - base) / (end - base));
      stamp++;
      if (doc.type(i) >= LIST) walk(root, i, 0); else leaf(spotOf(root, -1, i, -1), i);
      each(i);
    }
  };
  await over((i) => { rows++; if (doc.type(i) === OBJECT) objects++; }, 0);
  first = false;
  const file = saving.back && table && !base && kept ? restore(root, kept.columns) : null;
  for (const spot of file ?? []) if (spot.column < 0 && !spot.kids.length) spot.column = columns++;
  if (!columns) throw new Error(rows ? 'There are no values to put into columns.' : 'This list is empty, so there are no rows.');
  if (rows * columns > CELLS) throw new Error(`${count(rows)} rows with ${count(columns)} columns would be nearly all empty cells. JSON text in a cell needs fewer columns.`);

  // Columns in the order of the keys. A name is the path, and each name is there once.
  const order = [], names = [], taken = new Set(file?.map((s) => s.was)), changed = [];
  let inner = '';                 // a column for a value inside another
  const clean = (text) => decoder.decode(encoder.encode(text));
  const label = (spot, above) => (typeof spot.name === 'number' ? (spot.name < 0 ? 'value' : above ? `${above}[${spot.name}]` : `column${spot.name + 1}`) : above ? `${above}.${spot.name}` : spot.name);
  const gather = (spot, above) => {
    const name = spot === root ? '' : label(spot, above);
    if (spot.column >= 0) {
      const own = clean(name), made = spot.was === null ? '' : spot.was ?? unique(own, taken);
      if (made !== own && spot.was === undefined) changed.push(made);
      order.push(spot.column);
      names.push(made);
      if (spot.up !== root && !folded++) inner = made;
    }
    for (const kid of spot.kids) gather(kid, name);
  };
  gather(root, '');

  // ---- cells

  const parts = [];
  let out = new Uint8Array(PIECE), n = 0;
  const need = (more) => { if (n + more > out.length) { parts.push(out.subarray(0, n)); out = new Uint8Array(Math.max(PIECE, more)); n = 0; } };
  // Text that came from CSV as text without quotes may go back the same way.
  const plainEmpty = back && read.empty === 'text', plainNumbers = back && read.values === 'text';
  let formulas = 0, halves = 0, nulls = 0, gone = 0, empty = 0, likely = 0;

  // `b` holds the letters a..z of a text or of a name, or something that is written as it is.
  const TEXT = 1, NAME = 2;
  const put = (b, a, z, what, column) => {
    let quote = false, before = false;
    if (what === TEXT) {
      if (a === z) { empty++; quote = !plainEmpty || columns === 1; }
      else {
        const kind = numberOf(b, a, z);
        if (kind !== WORD) likely++;
        // Without quotes this would be read as a number, or as true, false or null.
        if (!plainNumbers && ((kind === SAFE && !stays[column]) || ((!back || read.values === 'all') && (kind === LONG || kind === POWER || wordOf(b, a, z))))) quote = true;
      }
    }
    if (what && a < z) {
      if (numberOf(b, a, z) === WORD && risky(b, a, z)) { formulas++; before = saving.harmless; }
      if (b[a] === SPACE || b[z - 1] === SPACE || (!parts.length && n === start && special(b, a, z))) quote = true;
    }
    for (let k = a; !quote && k < z; k++) { const c = b[k]; quote = c === sign || c === QUOTE || c === LF || c === CR || c === TAB; }
    need((z - a) * 2 + 4);
    if (quote) out[n++] = QUOTE;
    if (before) out[n++] = 39;
    if (quote) for (let k = a; k < z; k++) { const c = b[k]; if (c === QUOTE) out[n++] = QUOTE; out[n++] = c; }
    else for (let k = a; k < z; k++) out[n++] = b[k];
    if (quote) out[n++] = QUOTE;
  };
  const value = (i, column) => {
    const type = doc.type(i), a = doc.number(3, i), z = doc.number(4, i);
    if (type === NULL && saving.null === 'empty') { nulls++; hollow(); return; }
    const raw = doc.bytes(a, z);
    if (type === STRING) {
      if (raw.indexOf(92) < 0) { put(raw, 1, raw.length - 1, TEXT, column); return; }
      const text = doc.text(i), b = encoder.encode(text);
      if (/\\u[dD]/.test(decoder.decode(raw)) && decoder.decode(b) !== text) halves++;
      put(b, 0, b.length, TEXT, column);
    } else if (type >= LIST) { const b = tight(raw); put(b, 0, b.length, 0); if (b.length > 2) cut++; }
    else put(raw, 0, raw.length, 0);
  };
  // A row of nothing would be an empty line, which readers skip.
  const hollow = () => { if (columns === 1) { need(2); out[n++] = QUOTE; out[n++] = QUOTE; } };
  const next = (last) => { need(2); if (!last) out[n++] = sign; else { if (saving.line[0] === '\r') out[n++] = CR; if (saving.line !== '\r') out[n++] = LF; } };

  if (saving.mark) { out[n++] = 0xef; out[n++] = 0xbb; out[n++] = 0xbf; }
  const start = n;
  // A line of names that was shorter than the rows stays so.
  const nameless = new Set(file?.filter((s) => s.was === null).map((s) => s.column));
  let named = columns;
  while (named > 1 && nameless.has(order[named - 1])) named--;
  if (header) names.slice(0, named).forEach((t, i) => { const b = encoder.encode(t); if (t) put(b, 0, b.length, NAME); else hollow(); next(i === named - 1); });
  await over(() => {
    for (let c = 0; c < columns; c++) {
      const at = order[c];
      if (stamps[at] === stamp) value(cells[at], at); else { gone++; hollow(); }
      next(c === columns - 1);
    }
  }, 0.5);
  parts.push(out.subarray(0, n));

  // ---- what CSV cannot hold. What was so in the CSV file it came from is no news.

  if (!table && from === '$') notes.push(`The document is one ${doc.type(0) === OBJECT ? 'object' : 'single value'}, so there is one row.`);
  if (table && objects && objects < rows) notes.push(`${several(rows - objects, 'item is', 'items are')} not an object. ${rows - objects === 1 ? 'It is' : 'They are'} in ${root.byKey.has(-1) && root.byKey.has(0) ? 'columns' : 'a column'} of ${rows - objects === 1 ? 'its' : 'their'} own.`);
  if (folded) notes.push(`Values inside other values are in columns such as ${inner}.`);
  if (cut) notes.push(`${several(cut, nested === 'json' ? 'nested value is' : 'list is', nested === 'json' ? 'nested values are' : 'lists are')} JSON text in a cell.`);
  if (changed.length) notes.push(`Two columns would have the same name, so there ${changed.length === 1 ? 'is' : 'are'} ${listed(changed)}.`);
  if (nulls && gone && !back) notes.push(`${several(nulls, 'value is', 'values are')} null and ${count(gone)} ${gone === 1 ? 'is' : 'are'} missing. Both become empty cells, which cannot be told apart later.`);
  else if (nulls) notes.push(`${several(nulls, 'value is', 'values are')} null. ${nulls === 1 ? 'It becomes an empty cell' : 'They become empty cells'}.`);
  else if (gone && !back) notes.push(`${several(gone, 'value is', 'values are')} missing in some rows. The cells stay empty.`);
  if (empty && !back) notes.push(`${several(empty, 'text is', 'texts are')} empty and written as "". Many programs read that like an empty cell.`);
  if (likely && !back) notes.push(`${several(likely, 'text looks', 'texts look')} like a number. A spreadsheet may change ${likely === 1 ? 'it' : 'them'}, for example 0123 to 123.`);
  if (formulas) notes.push(saving.harmless ? `${several(formulas, 'cell begins', 'cells begin')} like a formula and ${formulas === 1 ? 'gets' : 'get'} an apostrophe in front.` : `${several(formulas, 'cell begins', 'cells begin')} with =, +, - or @. A spreadsheet may run ${formulas === 1 ? 'it' : 'them'} as a formula, which can be harmful when the data is not yours.`);
  if (halves) notes.push(`${several(halves, 'text holds', 'texts hold')} half of a character pair. It becomes the sign \ufffd.`);
  if (!header && !back) notes.push('The names of the columns are left out.');
  if (rows + (header ? 1 : 0) > ROWS) notes.push(`A spreadsheet shows only the first ${count(ROWS)} rows. The file has them all.`);

  const hide = [];
  if (!places.length) hide.push('rows');
  if (!folded && !cut) hide.push('nested');
  if (!nulls && saving.null === 'empty') hide.push('null');
  if (!formulas) hide.push('harmless');
  const sample = decoder.decode(parts[0].subarray(start, start + 4000));
  return {
    blob: new Blob(parts, { type: sign === TAB ? 'text/tab-separated-values' : 'text/csv' }), notes, hide, choices: { rows: places }, now: { rows: from },
    // With the separator of the file its name keeps its ending too.
    end: saving.back && kept?.separator === saving.separator && /\.(csv|tsv|tab)$/i.test(name) ? undefined : sign === TAB ? (/\.tab$/i.test(name) ? 'tab' : 'tsv') : 'csv', head: sample.split(/\r\n|\r|\n/).slice(0, 4).join('\n'),
  };
}

// Puts the columns of the file the document came from in their old order, each with its old name.
// What is new stays behind the column it follows in the document. A column that some rows did not
// have is kept when no row has it now.
function restore(root, columns) {
  const mine = columns.map(({ name, was, gaps }) => {
    let spot = root.byKey.get(name);
    if (!spot && gaps) { spot = new Spot(name, NEVER, root); root.byKey.set(name, spot); }
    if (spot) spot.was = was;
    return spot;
  }).filter(Boolean);
  const own = new Set(mine), after = new Map([[null, []]]);
  let last = null;
  for (const kid of root.kids) if (own.has(kid)) last = kid; else if (after.has(last)) after.get(last).push(kid); else after.set(last, [kid]);
  root.kids = [...after.get(null), ...mine.flatMap((spot) => [spot, ...(after.get(spot) ?? [])])];
  return mine;
}

const NEVER = Uint8Array.of(0);  // no key is written like this

// Spreadsheets take a text that begins like this for a formula, also after white space.
function risky(b, a, z) {
  let k = a;
  while (k < z && (b[k] <= SPACE || (b[k] === 0xc2 && b[k + 1] === 0xa0 && ++k))) k++;
  // The same signs in full width: EF BC 9D, 8B, 8D and A0.
  const wide = b[k] === 0xef && b[k + 1] === 0xbc && [0x9d, 0x8b, 0x8d, 0xa0].includes(b[k + 2]);
  // A sign that stands alone is often used for "nothing".
  return wide || (k < z && (b[k] === 61 || b[k] === 64 || ((b[k] === 43 || b[k] === 45) && z - k > 1)));
}
// What means something else at the very start of a file.
const special = (b, a, z) => b[a] === 0xef || decoder.decode(b.subarray(a, Math.min(z, a + 4))).toLowerCase() === 'sep=';

// JSON without the white space between its parts.
function tight(raw) {
  const out = new Uint8Array(raw.length);
  let n = 0, inside = false;
  for (let k = 0; k < raw.length; k++) {
    const c = raw[k];
    if (inside) { out[n++] = c; if (c === 92) out[n++] = raw[++k]; else if (c === QUOTE) inside = false; }
    else if (c > SPACE) { out[n++] = c; inside = c === QUOTE; }
  }
  return out.subarray(0, n);
}
