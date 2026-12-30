// XML in and out. The mapping is told at the top of walk.js.
import { bytes, several } from '../../bits.js';
import { ATTRIBUTE, BLANK, LINE, parse, plain } from './parse.js';
import { Json, propertyList, walk, walkList } from './walk.js';
import { anew, propertyListAnew, Same } from './write.js';

const LARGEST = 250e6;           // bytes that can be read

const some = (all) => { const list = [...all]; return `${list.slice(0, 3).join(', ')}${list.length > 3 ? ' and others' : ''}`; };

const beyond = (outside) => `${some([...outside].map((n) => `&${n};`))} ${outside.size === 1 ? 'leads' : 'lead'}`;
const encoding = (text) => text.replace(/^(<\?xml[^>]*?encoding\s*=\s*["'])[^"']*/, '$1UTF-8');

// The file as parts, and what it holds when it is a property list that should be read as one.
async function look(job, data, options) {
  if (data.byteLength > LARGEST) throw new Error(`XML can be read up to ${bytes(LARGEST)}. This file has ${bytes(data.byteLength)}.`);
  if (/^bplist/.test(new TextDecoder().decode(new Uint8Array(data, 0, Math.min(8, data.byteLength))))) throw new Error('This is a property list in binary form. On a Mac, “plutil -convert xml1” turns it into XML.');
  const file = await plain(job, data), tree = await parse(job, file.bytes, options), list = propertyList(tree);
  return { file, tree, list: options.plist === false ? null : list, isList: !!list };
}

export async function read(job, { data, options = {} }) {
  if (!data.byteLength) return { json: new Uint8Array() };
  const { tree, list, isList } = await look(job, data, options), { about, outside, strange, filled } = tree;
  const out = new Json(tree), mixed = await (list ? walkList(job, tree, list, out) : walk(job, tree, out));
  const left = !options.remarks || list ? [about.comments && several(about.comments, 'comment'), about.orders && several(about.orders, 'instruction')].filter(Boolean) : [];
  const many = about.comments + about.orders > 1;
  const notes = [
    list && 'It is a property list, shown as the values it holds.',
    list?.data && `${several(list.data, 'value is', 'values are')} data, shown in Base64.`,
    list?.odd && `${several(list.odd, 'number or date is', 'numbers and dates are')} text here, because JSON cannot write ${list.odd === 1 ? 'it' : 'them'}.`,
    left.length && `${left.join(' and ')} ${many ? 'are' : 'is'} not on the map, but ${many ? 'stay' : 'stays'} in the file while only values change.`,
    about.cdata && `${several(about.cdata, 'CDATA section is', 'CDATA sections are')} shown as ordinary text.`,
    filled && `${several(filled, 'entity is', 'entities are')} filled in with what the document type says.`,
    outside.size && `${beyond(outside)} out of this file. That is never followed, so the name stands in the text.`,
    about.defaults && 'Values that the document type gives to missing attributes are not filled in.',
    strange.size && `The file does not say what the prefix ${some(strange)} stands for. Some programs refuse it for that.`,
    mixed && 'Where text and elements are mixed, or elements take turns, #content keeps their order.',
  ].filter(Boolean);
  const json = out.done();
  job.move(json);
  return { json, notes, without: [!isList && 'plist', (list || !(about.comments + about.orders)) && 'remarks'].filter(Boolean) };
}

export async function write(job, { options = {}, source }) {
  const title = 'Before you save this as XML', type = 'application/xml';
  const lost = (n) => n && `${several(n, 'text has', 'texts have')} a control character or half a letter, which XML cannot hold. A \ufffd stands there instead.`;
  if (!source) {
    const { chunks, notes, lost: n } = await anew(job);
    return { blob: new Blob(chunks, { type }), notes: [...notes, lost(n)].filter(Boolean), title };
  }
  const { file, tree, list } = await look(job, source, options);
  const { about, parts, text, root, rootEnd, typed, outside } = tree;
  // What is ASCII needs another word for it only when it gets other letters.
  const ascii = /ascii$/.test(file.label), other = !/^(utf-?8|)$/.test(file.label), turned = other && !ascii && `The file was written in ${file.label}. It is saved in UTF-8.`;
  const same = new Same(job.doc, tree, !!list);
  if (list) await walkList(job, tree, list, same); else await walk(job, tree, same);
  if (!same.over && same.i === job.doc.size) {
    const start = text(0, 400), first = [];
    if (other && (!ascii || same.changes.some((c) => /[^\0-\x7f]/.test(c.text)))) first.push({ from: 0, to: start.indexOf('?>'), text: encoding(start.slice(0, start.indexOf('?>'))) });
    const pieces = same.pieces(first);
    if (file.mark) pieces.unshift(Uint8Array.of(0xef, 0xbb, 0xbf));
    return { blob: new Blob(pieces, { type }), notes: [turned, lost(same.letters.lost)].filter(Boolean), title };
  }
  // The outermost element is new, what stands before and after it is not.
  const remarks = options.remarks && !list, head = text(0, parts.from[root]), end = head.startsWith('<?xml') ? head.indexOf('?>') + 2 : 0;
  const before = encoding(remarks ? [head.slice(0, end), typed && text(...typed)].filter(Boolean).map((t) => `${t}\n`).join('') : head).replace(/\r\n?/g, '\n');
  let k = root + 1;
  while (k < parts.next[root] && parts.kind[k] === ATTRIBUTE) k++;
  const layout = k < parts.next[root] && (parts.flag[k] & BLANK) && (parts.flag[k] & LINE) ? text(parts.from[k], parts.to[k]) : '';
  const step = /[\r\n]([ \t]{1,8})$/.exec(layout)?.[1] ?? (layout || k === parts.next[root] ? '  ' : null);
  const how = { before, after: remarks ? '\n' : text(rootEnd, tree.bytes.length), step };
  const { chunks, notes, lost: n } = await (list ? propertyListAnew(job, { ...how, dates: list.dates > 0 && !list.like }) : anew(job, how));
  const gone = remarks ? [] : [about.inside.comments && several(about.inside.comments, 'comment'), about.inside.orders && several(about.inside.orders, 'instruction')].filter(Boolean);
  return {
    blob: new Blob(layout.includes('\r\n') ? chunks.map((c) => c.replace(/\r?\n/g, '\r\n')) : chunks, { type }), title,
    notes: [
      gone.length && `The file you opened had ${gone.join(' and ')} between its elements. ${about.inside.comments + about.inside.orders === 1 ? 'It is' : 'They are'} not in this one, because more than values has changed.${list ? '' : ' To keep comments, open the file again with “Show comments and instructions”.'}`,
      list?.data && `${several(list.data, 'data value is', 'data values are')} written as text.`,
      list?.dates && list.like && 'Dates are written as text, because texts of this file look the same.',
      outside.size && `${beyond(outside)} out of the file you opened. The name is ordinary text now.`,
      turned, ...notes, lost(n),
    ].filter(Boolean),
  };
}
