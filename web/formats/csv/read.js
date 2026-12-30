// CSV to JSON in two passes over the bytes: the first finds the columns and what is in them, the
// second writes. A column holds numbers only when every filled cell in it is one, so that a postcode
// 01234 does not leave its neighbours as numbers.
import { count, several } from '../../bits.js';
import { unreadable } from '../../doc.js';
import { guess } from '../csv.js';
import { COMMA, CR, LF, listed, LONG, MOST, numberOf, POWER, QUOTE, SAFE, SPACE, TAB, unique, WORD, wordOf, ZEROS } from './cells.js';

const HEAD = 1 << 16;            // bytes looked at to recognise the separator
const STEP = 1 << 16;            // bytes between two looks at the clock
const LARGEST = 400e6;           // of JSON, as in app.js
const PIECE = 1 << 22;
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { ignoreBOM: true });
const separators = { ',': 'commas', ';': 'semicolons', '\t': 'tabs', '|': 'pipes' };

// Goes through the cells. `cell` gets the column, the bytes from..to inside the quotes, where the
// cell ends when something follows its closing quote (else -1), whether it had quotes and whether
// there are doubled ones in it.
async function each(job, b, from, { separator, quotes, trim }, cell, row, part) {
  const size = b.length;
  let at = from, line = 1, pause = 0;
  for (let k = 0; k < from; k++) if (b[k] === LF) line++;
  while (at < size) {
    const start = line, blank = b[at] === LF || b[at] === CR;
    let column = 0;
    for (;!blank;) {
      if (at >= pause) { pause = at + STEP; if (job.due) await job.turn((part + at / size) / 2); }
      let a = at;
      if (trim) while (b[a] === SPACE || (b[a] === TAB && separator !== TAB)) a++;
      const quoted = quotes && b[a] === QUOTE;
      let doubled = false, close = -1, k = a;
      if (quoted) {
        for (k = a + 1; ; k++) {
          const c = b[k];
          if (c === QUOTE) { if (b[k + 1] !== QUOTE) break; doubled = true; k++; }
          else if (c === LF || (c === CR && b[k + 1] !== LF)) line++;
          else if (c === undefined) {
            const error = unreadable('This quote is never closed', b, a);
            error.fault.instead = { label: 'Read quotes as ordinary letters', options: { quotes: false } };
            throw error;
          }
        }
        close = k++;
        a++;
      }
      while (k < size) { const c = b[k]; if (c === separator || c === LF || c === CR) break; k++; }
      let end = k;
      if (trim) while (end > (quoted ? close + 1 : a) && (b[end - 1] === SPACE || b[end - 1] === TAB)) end--;
      if (quoted) cell(column, a, close, end > close + 1 ? end : -1, true, doubled); else cell(column, a, end, -1, false, false);
      column++;
      at = k;
      if (b[k] !== separator) break;
      if (column >= MOST) throw unreadable(`This row has more than ${count(MOST)} cells. Another separator may be right`, b, k);
      at++;
    }
    row(column, start);
    if (at < size) { at += b[at] === CR && b[at + 1] === LF ? 2 : 1; line++; }
  }
}

// Text that is not UTF-8 comes from older programs on Windows, most of the time.
async function utf8(job, bytes) {
  const PART = 1 << 22, turn = async () => { if (job.due) await job.turn(); };
  try {
    const strict = new TextDecoder('utf-8', { fatal: true });
    for (let at = 0; at < bytes.length; at += PART) { strict.decode(bytes.subarray(at, at + PART), { stream: true }); await turn(); }
    strict.decode();
    return null;
  } catch (error) { if (!(error instanceof TypeError)) throw error; }
  const parts = [];
  for (let at = 0; at < bytes.length; at += PART) { parts.push(encoder.encode(new TextDecoder('windows-1252').decode(bytes.subarray(at, at + PART)))); await turn(); }
  return join(parts);
}
function join(parts) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (let i = 0; i < parts.length; i++) { all.set(parts[i], at); at += parts[i].length; parts[i] = null; }
  return all;
}

// In a first row of names there are no numbers, dates or addresses, except years.
const VALUE = /^([-+]?(?=[.,]*\d)[\d.,]+\s?%?|\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b.*|true|false|null|https?:\/\/\S*|[^\s@]+@[^\s@.]+(\.[^\s@.]+)+)$/i;
const isName = (text) => !VALUE.test(text) || /^(1[89]|20)\d\d$/.test(text);

export async function read(job, { data, marked, name, options }) {
  const old = await utf8(job, new Uint8Array(data)), b = old ?? new Uint8Array(data);
  const head = new TextDecoder('latin1').decode(b.subarray(0, HEAD));
  // Excel lets a file say its separator in a line of its own.
  const own = head.match(/^sep=([\t !#-/:-@[-`{-~])(\r\n|\r|\n|$)/i);
  const from = own ? own[0].length : 0;
  const sign = options.separator || own?.[1] || guess(head.slice(from), b.length <= HEAD).separator || (/\.(tsv|tab)$/i.test(name) ? '\t' : ',');
  const about = { separator: sign.charCodeAt(0), quotes: options.quotes, trim: options.trim };

  const text = (a, end, tail, doubled) => {
    const inside = decoder.decode(b.subarray(a, end));
    return (doubled ? inside.replaceAll('""', '"') : inside) + (tail < 0 ? '' : decoder.decode(b.subarray(end + 1, tail)));
  };

  // ---- the first pass

  // For each column, what its cells are: a bit for each kind of number, one for a number in quotes.
  const INQUOTES = 32, first = [], widths = new Map();   // number of cells: how many rows, and the line of one
  let kinds = [], firstKinds = [], firstLine = 1;
  let rows = 0, blanks = 0, waiting = 0, tails = 0, bare = false, widest = 0;
  await each(job, b, from, about, (column, a, end, tail, quoted, doubled) => {
    if (!rows) first.push(text(a, end, tail, doubled));
    if (tail >= 0) tails++;
    if (end === a && tail < 0) return;
    if (!quoted) bare = true;
    const kind = tail < 0 ? numberOf(b, a, end) : WORD;
    kinds[column] |= 1 << kind | (quoted && kind ? INQUOTES : 0);
  }, (cells, line) => {
    if (!cells) { if (rows) waiting++; else blanks++; return; }
    blanks += waiting;
    waiting = 0;
    if (cells > widest) widest = cells;
    const seen = widths.get(cells);
    if (!rows) { firstLine = line; firstKinds = kinds; kinds = []; }
    else if (seen) seen.rows++; else widths.set(cells, { rows: 1, line });
    rows++;
  }, 0);
  if (!rows) throw unreadable('This file has no rows');

  const single = rows === 1;
  const header = options.header ? options.header === 'yes' : !single && first.some((t) => t) && first.every(isName);
  // Without names in it, the first row is a row like the others.
  if (!header) {
    widths.set(first.length, { rows: (widths.get(first.length)?.rows ?? 0) + 1, line: firstLine });
    firstKinds.forEach((k, i) => { kinds[i] |= k; });
  }
  const width = header ? first.length : widest;
  const taken = new Set(header ? first : []), used = new Set(), renamed = [];
  let nameless = 0, word = false;
  const columns = Array.from({ length: widest }, (_, i) => {
    const own = header ? first[i] : '';
    if (own && !used.has(own)) { used.add(own); return own; }
    const made = unique(own || `column${i + 1}`, taken);
    if (own) renamed.push(made); else if (header && i < width) nameless++;
    return made;
  });

  // Quotes tell a text from a number only in a file that does not put everything in quotes.
  const all = options.values === 'all', safe = options.values === 'safe', telling = bare;
  const numbers = kinds.map((k) => safe && (k & 63) === 1 << SAFE || safe && !telling && (k & 31) === 1 << SAFE);
  const kept = [];
  if (safe) kinds.forEach((k, i) => {
    if (!k || numbers[i] || k & 1 << WORD || k & INQUOTES && telling) return;
    const why = [k & 1 << ZEROS && 'leading zeros or plus signs', k & 1 << LONG && 'long numbers', k & 1 << POWER && 'powers such as 1e5'].filter(Boolean);
    kept.push(`${columns[i]} (${listed(why)})`);
  });

  // ---- the second pass

  const roomy = b.length < 2e5;
  const parts = [], filled = new Uint32Array(widest);
  let out = new Uint8Array(PIECE), n = 0, done = 0, index = 0, members = 0;
  const need = (more) => {
    if (n + more <= out.length) return;
    parts.push(out.subarray(0, n));
    done += n;
    if (done > LARGEST) throw new Error(`${name} becomes more than ${count(LARGEST / 1e6)} MB of JSON, which is the limit.`);
    out = new Uint8Array(Math.max(PIECE, more));
    n = 0;
  };
  const put = (bytes) => { out.set(bytes, n); n += bytes.length; };
  const keys = columns.map((c) => encoder.encode(`${JSON.stringify(c)}:${roomy ? ' ' : ''}`));
  const longest = keys.reduce((m, k) => Math.max(m, k.length), 0) + 24;
  const HEX = '0123456789abcdef';
  const letters = (a, end, doubled) => {
    for (let k = a; k < end; k++) {
      const c = b[k];
      if (c >= SPACE && c !== QUOTE && c !== 92) { out[n++] = c; continue; }
      out[n++] = 92;
      if (c === QUOTE) { out[n++] = QUOTE; if (doubled) k++; } else if (c === 92) out[n++] = 92;
      else if (c === LF) out[n++] = 110; else if (c === CR) out[n++] = 114; else if (c === TAB) out[n++] = 116;
      else { out[n++] = 117; out[n++] = 48; out[n++] = 48; out[n++] = HEX.charCodeAt(c >> 4); out[n++] = HEX.charCodeAt(c & 15); }
    }
  };
  const NULL = encoder.encode('null');
  const open = encoder.encode(roomy ? '\n  {' : '\n{');
  out[n++] = 91;
  await each(job, b, from, about, (column, a, end, tail, quoted, doubled) => {
    if (header && !index) return;
    const nothing = end === a && tail < 0, plain = !quoted || !telling;
    need((end - a + (tail < 0 ? 0 : tail - end)) * 6 + longest);
    if (!column) { if (index > (header ? 1 : 0)) out[n++] = COMMA; put(open); members = 0; }
    if (nothing && plain && options.empty === 'out') return;
    filled[column]++;
    if (members++) { out[n++] = COMMA; if (roomy) out[n++] = SPACE; }
    put(keys[column]);
    if (nothing && plain && options.empty === 'null') { put(NULL); return; }
    let as = !nothing && tail < 0 && numbers[column];
    if (all && plain && !nothing && tail < 0) { const kind = numberOf(b, a, end); as = kind === SAFE || kind === LONG || kind === POWER || wordOf(b, a, end); word ||= as && b[a] === 110; }
    if (as) { for (let k = a; k < end; k++) out[n++] = b[k]; return; }
    out[n++] = QUOTE;
    letters(a, end, doubled);
    if (tail >= 0) letters(end + 1, tail, false);
    out[n++] = QUOTE;
  }, (cells) => {
    if (!cells) return;
    if (!header || index) { need(4); out[n++] = 125; }
    index++;
  }, 1);
  need(4);
  if (rows > (header ? 1 : 0)) out[n++] = LF;
  out[n++] = 93; out[n++] = LF;
  parts.push(out.subarray(0, n));
  const json = join(parts);

  // ---- what to say about it

  const notes = [];
  let short = 0, long = 0, shortAt = Infinity, longAt = Infinity;
  for (const [cells, { rows, line }] of widths) {
    if (cells < width) { short += rows; shortAt = Math.min(shortAt, line); }
    if (cells > width) { long += rows; longAt = Math.min(longAt, line); }
  }
  const where = (n, line) => (n === 1 ? `Line ${count(line)}` : `${count(n)} rows, the first at line ${count(line)},`);
  if (long) notes.push(`${where(long, longAt)} ${long === 1 ? 'has' : 'have'} more cells than there are names. The cells are kept as ${listed(columns.slice(width), 3)}.`);
  if (short) notes.push(`${where(short, shortAt)} ${short === 1 ? 'has' : 'have'} fewer than ${several(width, 'cell')}. What is missing is left out.`);
  if (old) notes.push('The file is not UTF-8. It was read as Windows-1252, so check letters such as é. It is saved as UTF-8.');
  if (renamed.length) notes.push(`Names used twice got a number: ${listed(renamed)}.`);
  if (nameless) notes.push(`${several(nameless, 'column has', 'columns have')} no name and ${nameless === 1 ? 'is' : 'are'} called by position, such as ${columns.find((_, i) => !first[i])}.`);
  if (blanks) notes.push(`${several(blanks, 'empty line was', 'empty lines were')} left out.`);
  if (tails) notes.push(`${several(tails, 'cell has', 'cells have')} text after the closing quote. It is kept.`);
  if (kept.length) notes.push(`Kept as text: ${listed(kept)}.`);
  if (!options.quotes) notes.push('Quotes were read as ordinary letters.');
  const total = rows - (header ? 1 : 0);
  notes.push(`${several(total, 'row')} and ${several(widest, 'column')}${widest > 1 ? `, separated by ${separators[sign] ?? `the sign ${sign}`}` : ''}. ${header ? 'The first row gives the names.' : options.header ? 'The columns are named by position.' : single ? 'There is only one row, so it is shown as values.' : 'The first row looks like values, so the columns are named by position.'}`);

  // What the file goes back with: its names as they were, and whether a column is not in every row,
  // since then the JSON may not have it at all.
  const file = columns.map((name, i) => ({ name, was: header ? first[i] ?? null : undefined, gaps: !total || filled[i] < total }));
  const line = head.match(/\r\n|\n|\r/)?.[0] ?? '\n';
  return { json: job.move(json), notes, kept: { columns: file, separator: sign }, saving: { back: true, header, separator: separators[sign] ? sign : ',', mark: marked || old !== null, line, ...(word && options.empty !== 'null' ? { null: 'word' } : {}) } };
}
