// YAML in and out. Reading is in alone.js.
import { bytes, several } from '../../bits.js';
import { LIST, OBJECT, STRING } from '../../doc.js';

const LARGEST = 100e6;           // bytes that can be read: the parser needs many times that
const DEEPEST = 500;             // levels, which every browser can read again
const LONGEST = 1000;            // letters of a key on the line of its value. YAML allows 1024
const PIECE = 1 << 20;

export async function read(job, { data, options }) {
  if (data.byteLength > LARGEST) throw new Error(`YAML can be read up to ${bytes(LARGEST)}. This file has ${bytes(data.byteLength)}.`);
  const done = await job.alone('formats/yaml/alone.js', 'read', { data, merge: options.merge }, [data]);
  job.move(done.json);
  return done;
}

// ---- texts

// Words and numbers that some version of YAML takes for something else than text.
const TAKEN = /^(?:~|null|true|false|yes|no|on|off|y|n|=|<<|[-+]?\.(?:inf|nan)|[-+.\d][-+.\d_:,a-fA-FoOxXtTzZ ]*)$/i;
// What needs no quotes: it begins with a letter or a digit, and has no sign that means something.
const PLAIN = /^[\p{L}\p{N}_$/(\\][\p{L}\p{M}\p{N}\p{P}\p{S} ]*$/u;
const MEANS = /: |:$| #| $/;
// Signs that cannot stand in a text as they are, or that old readers take for the end of a line.
const HIDDEN = /[\x7f-\x9f\u2028\u2029\ufeff\ufffe\uffff]/g;
const quoted = (text) => JSON.stringify(text).replace(HIDDEN, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const short = (text) => (PLAIN.test(text) && !MEANS.test(text) && !TAKEN.test(text) ? text : quoted(text));

// A text of several lines is written as lines, when nothing in it could get lost that way.
const ODD = /[^\n\t\x20-\x7e\xa0-\u2027\u202a-\ud7ff\ue000-\ufefe\uff00-\ufffd\u{10000}-\u{10ffff}]|^\n*[ \t]|\n[ \t]+(?:\n|$)/u;
function long(text, pad) {
  const ends = text.endsWith('\n'), body = ends ? text.slice(0, -1) : text;
  if (!text.includes('\n') || !body.trim() || ODD.test(text)) return quoted(text);
  return `|${!ends ? '-' : body.endsWith('\n') ? '+' : ''}\n${body.split('\n').map((l) => l && pad + l).join('\n')}`;
}

const both = (all) => all.join(' and ');
const isOne = (all) => all.length === 1 && all[0].startsWith('1 ');

// ---- the document

export async function write(job, { kept }) {
  const { doc } = job, chunks = [], open = [], pads = [];
  // What came as several documents goes back as such, one after another.
  const apart = kept?.documents && doc.type(0) === LIST && doc.next(0) > 1;
  let out = '';
  let same = true;               // still on the line of a dash, or at the start
  for (let i = apart ? 1 : 0; i < doc.size; i++) {
    if (job.due) await job.turn(i / doc.size);
    while (open.length && i >= open.at(-1).end) { open.pop(); same = false; }
    const top = open.at(-1), pad = pads[open.length] ??= '  '.repeat(Math.max(0, open.length - 1)), type = doc.type(i);
    const more = type >= LIST && doc.next(i) > i + 1;
    if (!top && apart) out += `${i > 1 ? '\n' : ''}---\n`;
    if (top) {
      if (!same) out += `\n${pad}`;
      if (top.list) out += '- ';
      else {
        const key = short(doc.key(i));
        out += key.length > LONGEST ? `? ${key}\n${pad}:` : `${key}:`;
        if (!more) out += ' ';
      }
    }
    same = more && (!top || top.list);
    if (more) {
      if (open.length >= DEEPEST) throw new Error(`YAML is written up to ${DEEPEST} levels deep. This document is deeper.`);
      open.push({ end: doc.next(i), list: type === LIST });
    } else if (type === LIST) out += '[]';
    else if (type === OBJECT) out += '{}';
    else if (type < STRING) out += doc.raw(i);
    else { const text = doc.text(i); out += text.includes('\n') ? long(text, `${pad}  `) : short(text); }
    if (out.length > PIECE) { chunks.push(out); out = ''; }
  }
  chunks.push(out, '\n');
  const { repeats } = job.engine.facts();
  const notes = [
    repeats && `${several(repeats, 'key is', 'keys are')} repeated inside an object. All are written, but YAML does not allow that, and other programs may refuse the file.`,
    kept?.left.length && `The file you opened had ${both(kept.left)}. ${isOne(kept.left) ? 'It is' : 'They are'} not in this one.`,
    kept?.filled.length && `${both(kept.filled)} of the file you opened ${isOne(kept.filled) ? 'is' : 'are'} written out in full.`,
    kept?.infinite && `${kept.infinite} such as .inf ${isOne([kept.infinite]) ? 'is' : 'are'} written as text.`,
  ].filter(Boolean);
  return { blob: new Blob(chunks, { type: 'application/yaml' }), notes, title: 'Before you save this as YAML' };
}
