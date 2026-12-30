// XML in and out in Node, for core/xml.spec.js and ui/xml.spec.js.
import { join } from 'node:path';
import { decode, encode, read as load, root } from './lib.js';

const { read, write } = await import(join(root, 'web/formats/xml/work.js'));
const { Doc } = await import(join(root, 'web/doc.js'));
const job = { due: false, move() {} };
const buffer = (x) => new Uint8Array(typeof x === 'string' ? encode(x) : x).buffer;

// What a file becomes: { json, notes }. A file that is refused: { message, line, column }.
export async function open(xml, options) {
  try {
    const { json, notes, without } = await read(job, { data: buffer(xml), options });
    return { json: decode(json), notes, without };
  } catch (e) {
    if (!e.fault && !/^(There is no element|This is a property|This file says|The file says)/.test(e.message)) throw e;
    return { message: e.message, line: e.fault?.line, column: e.fault?.column };
  }
}
// The document as XML. `source` is the file it came from.
export async function save(engine, json, source, options) {
  if (!load(engine, json).ready) throw new Error(`no JSON: ${json.slice(0, 300)}`);
  const { blob, notes } = await write({ ...job, engine, doc: new Doc(engine) }, { source: source && buffer(source), options });
  return { xml: await blob.text(), notes, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

// Random files with everything the parser has to tell apart, and with layout or without.
export function xmlMaker({ roll, pick }) {
  const names = ['a', 'b', 'b', 'c', 'row', 'x:y', 'é', '_1', 'a-b.c', '__proto__', 'constructor', '漢', 'a_x0020_b', 'a_x005F_x0020_b', '_x0040_id', '_x0023_text', '_x_', 'a_x0041_'];
  const letters = ['a', 'b', ' ', ' ', '\n', '\t', '\r\n', '\r', '&lt;', '&amp;', '&gt;', '&quot;', '&#10;', '&#x20;', '&#13;', '&#9;', '&#128512;', '&e;', '&f;', '>', ']]', ']', '"', '\\', 'é', '漢字', '🌊', '\u2028', '\u0085', '\ufeff', '\ufffd', '\u007f', '1', '#', '{'];
  const text = (n = 6) => Array.from({ length: roll(n) }, () => pick(letters)).join('').replace(/]+>/g, ']>');
  const pure = () => text().replace(/&|]+/g, '');
  const attributes = () => { const seen = new Set(); return Array.from({ length: roll(4) }, () => { const name = pick([...names, 'xml:lang', 'id', 'xmlns:z', 'z:q', 'xml:space']); if (seen.has(name)) return ''; seen.add(name); const q = pick('"\''); return `${pick([' ', '\n '])}${name}${pick(['', '', ' '])}=${q}${name === 'xmlns:z' ? 'urn:z' : name === 'xml:space' ? pick(['preserve', 'default']) : text().replaceAll(q, '')}${q}`; }).join('').replace(/^((?![^]*xmlns:z)[^]*?) z:q/, '$1 zq'); };
  const remark = () => pick([() => `<!--${pure().replace(/-/g, '')}-->`, () => `<?go${pick(['', ' x', ' <a> &b; '])}?>`])();
  const inside = (deep, pad) => {
    const kind = roll(8), some = (make) => Array.from({ length: 1 + roll(4) }, make).join('');
    if (kind === 0) return '';
    if (kind === 1) return text(9);
    if (kind === 2) return `${text(3)}<![CDATA[${pure()}${pick(['', '<b>&amp;', ']]'])}]]>${roll(3) ? '' : text(3)}`;
    if (deep > 4) return pick(['', ' ', '\n', text()]);
    if (kind === 3) return some(() => `${text(4)}${roll(3) ? element(deep + 1, '') : remark()}`) + text(3);
    if (kind === 4) return some(() => `${pick(['', ' '])}${element(deep + 1, '')}`) + pick(['', ' ']);
    const in_ = `${pad}  `, one = pick(names);
    return `\n${some(() => `${in_}${roll(6) ? element(deep + 1, in_, roll(3) ? one : undefined) : remark()}\n`)}${pad}`;
  };
  const element = (deep, pad, name = pick(names)) => {
    const more = attributes(), body = inside(deep, pad), space = pick(['', '', ' ', '\n']);
    return body || roll(2) ? `<${name}${more}${space}>${body}</${name}${space}>` : `<${name}${more}${space}/>`;
  };
  const type = '<!DOCTYPE r [\n<!-- "> --><!ELEMENT r ANY><!ENTITY e "x&#38;amp;y"> <!ENTITY f \'&e;\n&e;\'><!ENTITY % p "q">\n]>';
  return () => `${pick(['', '<?xml version="1.0"?>', "<?xml version='1.0' encoding='UTF-8' standalone=\"yes\" ?>\n"])}${roll(3) ? '' : remark()}${type}\n${roll(3) ? '' : `${remark()}\n`}<r xmlns:x="urn:x"${attributes().replace(/ xmlns:x/, ' q')}>${inside(0, '')}${inside(0, '')}</r>${pick(['', '\n', `\n${remark()}\n`])}`;
}

// Other values in the JSON of such a file, where they do not decide how it is built.
export const edit = (json, { roll, pick }) => json.replace(/("(?:[^"\\]|\\.)*": )"((?:[^"\\]|\\.)*[^\s"\\nrt])"/g, (all, key, text) => (roll(3) || /^"(@xml|#comment|\?)/.test(key) ? all : `${key}${pick(['"<&>\\""', `"${text}]]>"`, '"7"'])}`));
