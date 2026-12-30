// XML in and out, without a page. The comparison with the parser of a browser is in ui/xml.spec.js.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { dice, encode, maker, root, start } from './lib.js';
import { edit, open, save, xmlMaker } from './xml.js';

const { keyOf, nameOf } = await import(join(root, 'web/formats/xml/names.js'));
const tight = async (xml, options) => { const got = await open(xml, options); return got.json === undefined ? got : JSON.stringify(JSON.parse(got.json)); };

test('what each part of a file becomes', async () => {
  const cases = [
    ['<a/>', '{"a":""}'],
    ['<a>1.500</a>', '{"a":"1.500"}'],
    ['<a> </a>', '{"a":" "}'],
    ['<a>\n</a>', '{"a":""}'],
    ['<a xml:space="preserve">\n<b/></a>', '{"a":{"@xml:space":"preserve","#content":["\\n",{"b":""}]}}'],
    ['<a id="1" b=\'"\'/>', '{"a":{"@id":"1","@b":"\\""}}'],
    ['<a id="1">x</a>', '{"a":{"@id":"1","#text":"x"}}'],
    ['<a>\n <b>1</b>\n <b>2</b>\n <c/>\n</a>', '{"a":{"b":["1","2"],"c":""}}'],
    ['<a><b>1</b><c/><b>2</b></a>', '{"a":{"#content":[{"b":"1"},{"c":""},{"b":"2"}]}}'],
    ['<p>One <b>two</b>\n<i>three</i></p>', '{"p":{"#content":["One ",{"b":"two"},"\\n",{"i":"three"}]}}'],
    ['<p><b>two</b> <i>three</i></p>', '{"p":{"#content":[{"b":"two"}," ",{"i":"three"}]}}'],
    ['<p> <b>two</b> <i>three</i> </p>', '{"p":{"b":"two","i":"three"}}'],
    ['<a>x<![CDATA[<b>&amp;]]>&lt;</a>', '{"a":"x<b>&amp;<"}'],
    ['<a b="1\n\t2&#10;3"/>', '{"a":{"@b":"1  2\\n3"}}'],
    ['<a>1\r\n2\r3&#13;</a>', '{"a":"1\\n2\\n3\\r"}'],
    ['<x:a xmlns:x="u" x:b="1"><c xmlns="v"/></x:a>', '{"x:a":{"@xmlns:x":"u","@x:b":"1","c":{"@xmlns":"v"}}}'],
    ['<a><first_x0020_name/><_x_/></a>', '{"a":{"first name":"","":""}}'],
    ['<!DOCTYPE a [<!ENTITY ns "urn:&#x65;">]><a b="&ns;">&ns;</a>', '{"a":{"@b":"urn:e","#text":"urn:e"}}'],
  ];
  for (const [xml, json] of cases) expect(await tight(xml), xml).toBe(json);
  const remarks = '<?go now?><!-- 1 --><a>x<!-- 2 --><b/></a><!-- 3 -->';
  expect(await tight(remarks)).toBe('{"a":{"#content":["x",{"b":""}]}}');
  expect((await open(remarks)).notes[0]).toBe('3 comments and 1 instruction are not on the map, but stay in the file while only values change.');
  expect(await tight(remarks, { remarks: true })).toBe('{"#content":[{"?go":"now"},{"#comment":" 1 "},{"a":{"#content":["x",{"#comment":" 2 "},{"b":""}]}},{"#comment":" 3 "}]}');
});

test('entity bombs, outside references and endless nesting do no harm', async () => {
  const type = (inside, body = '&a9;') => `<!DOCTYPE a [${inside}]><a>${body}</a>`;
  const laughs = `<!ENTITY a0 "lol">${Array.from({ length: 9 }, (_, i) => `<!ENTITY a${i + 1} "${`&a${i};`.repeat(10)}">`).join('')}`;
  expect((await open(type(laughs))).message).toContain('repeat its parts so often');
  expect((await open(type(`<!ENTITY a9 "${'x'.repeat(1e5)}">`, '&a9;'.repeat(1e5)))).message).toContain('repeat its parts so often');
  expect((await open(type('<!ENTITY a9 "&b;"><!ENTITY b "&a9;">'))).message).toBe('The entity &a9; stands for itself, so it has no end');
  expect((await open(type(Array.from({ length: 1e4 }, (_, i) => `<!ENTITY a${i} "&a${i + 1};">`).join('')))).message).toContain('more than 40 times over');
  for (const inside of ['<!ENTITY a9 SYSTEM "file:///etc/passwd">', '<!ENTITY a9 PUBLIC "x" "http://a.b/c">', '<!ENTITY % p SYSTEM "http://a.b/c"> %p;', '<!ENTITY % p SYSTEM "http://a.b/c"> %p; <!ENTITY a9 "inside">']) {
    const { json, notes } = await open(type(inside));
    expect(JSON.parse(json), inside).toEqual({ a: '&a9;' });
    expect(notes[0]).toBe('&a9; leads out of this file. That is never followed, so the name stands in the text.');
  }
  expect((await open(type('<!ENTITY a9 "<b/>">'))).message).toContain('stands for tags');
  expect((await open('<a>'.repeat(6000))).message).toContain('nested too deeply');
  const deep = `${'<a>'.repeat(5000)}${'</a>'.repeat(5000)}`;
  expect((await open(deep)).json.match(/"a"/g).length).toBe(5000);
});

test('a broken file is told by line and reason', async () => {
  const cases = [
    ['<a>\n  <b>\n</a>', '</a> does not fit here: <b> from line 2 is still open', 3, 1],
    ['<a>\n<b/>', '<a> from line 1 is never closed', 2, 5],
    ['<a>é & b</a>', 'An & has to be written as &amp; here', 1, 6],
    ['<a>&nbsp;</a>', 'XML does not know &nbsp; here. Only &amp; &lt; &gt; &quot; and &apos; are known without a document type.', 1, 4],
    ['<a>1 < 2</a>', 'A < has to be written as &lt; here, unless a tag begins', 1, 7],
    ['<a b=1/>', 'The value of an attribute needs quotes: b="…"', 1, 6],
    ['<a checked/>', 'The attribute checked has no value. It has to be like checked="…"', 1, 4],
    ['<a b="1" b="2"/>', 'The attribute b stands here twice', 1, 10],
    ['<a b="1/>\n<c d="2"/>', 'A < has to be written as &lt; here. Is a quote before it not closed?', 2, 1],
    ['<a/>\n<b/>', 'There can be only one outermost element, and that was <a>, from line 1', 2, 1],
    ['\n<?xml version="1.0"?><a/>', 'The XML declaration (<?xml …?>) can only stand at the very start of the file', 2, 1],
    ['<a><!-- x -- y --></a>', 'Two dashes (--) cannot stand inside a comment', 1, 11],
    ['<a>\u0008</a>', 'The control character U+0008 is not allowed in XML', 1, 4],
    ['{"a":1}', 'This is not XML. It has to begin with a tag.', 1, 1],
    ['<!-- a -->', 'There is no element in this file', undefined, undefined],
  ];
  for (const [xml, message, line, column] of cases) expect(await open(xml), xml).toEqual({ message, line, column });
  expect(await open(Uint8Array.of(...encode('<a>\né'), 0xe9, ...encode('</a>')))).toMatchObject({ line: 2, column: 2 });
});

test('the encoding a file names is read, and it is saved as UTF-8', async () => {
  const engine = await start(), latin = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0));
  const file = latin('<?xml version="1.0" encoding="ISO-8859-1"?>\n<a><!-- é --><b>caf\xe9</b></a>');
  const { json } = await open(file);
  expect(JSON.parse(json)).toEqual({ a: { b: 'café' } });
  const saved = await save(engine, json.replace('café', 'thé'), file);
  expect(saved.xml).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<a><!-- é --><b>thé</b></a>');
  expect(saved.notes).toEqual(['The file was written in iso-8859-1. It is saved in UTF-8.']);
  expect((await open(latin('<?xml version="1.0" encoding="x-none"?><a/>'))).message).toContain('does not know that encoding');
});

test('after changes to values only these differ in the file', async () => {
  const engine = await start();
  const file = '\ufeff<?xml version="1.0"?>\r\n<!DOCTYPE a [<!ENTITY e "E">]>\r\n<a  x = \'1\' >\r\n\t<!-- one -->\r\n\t<b>old</b><c />\r\n\t<d></d><e y="2">&e;<!-- two -->&#65;</e><f><![CDATA[<x>]]></f>\r\n\t<g>\r\n\t</g>\t<h>t<i/>u</h>\r\n</a>\r\n<!-- end -->';
  const { json } = await open(file);
  const same = await save(engine, json, file);
  expect(same.xml).toBe(file.slice(1));
  expect([...same.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const edited = [['"@x": "1"', '"@x": "\'\\"<\\n"'], ['"old"', '"a & b"'], ['"c": ""', '"c": 1.50'], ['"d": ""', '"d": "\\n"'], ['"EA"', '"F"'], ['"<x>"', '"]]>"'], ['"g": ""', '"g": true'], ['"u"', '"<\\u0001"']].reduce((t, [a, b]) => { expect(t).toContain(a); return t.replace(a, b); }, json);
  const { xml, notes } = await save(engine, edited, file);
  expect(xml).toBe('<?xml version="1.0"?>\r\n<!DOCTYPE a [<!ENTITY e "E">]>\r\n<a  x = \'&apos;&quot;&lt;&#10;\' >\r\n\t<!-- one -->\r\n\t<b>a &amp; b</b><c >1.50</c>\r\n\t<d>&#10;</d><e y="2">F<!-- two --></e><f>]]&gt;</f>\r\n\t<g>true</g>\t<h>t<i/>&lt;\ufffd</h>\r\n</a>\r\n<!-- end -->');
  expect(notes).toEqual(['1 text has a control character or half a letter, which XML cannot hold. A \ufffd stands there instead.']);
  // A new key means a new file, in the manner of the old one, and what gets lost is said.
  const more = await save(engine, json.replace('"b": "old"', '"b": ["old", "new"]'), file);
  expect(more.xml).toContain('<!DOCTYPE a [<!ENTITY e "E">]>\r\n<a x="1">\r\n\t<b>old</b>\r\n\t<b>new</b>\r\n\t<c/>');
  expect(more.xml.endsWith('</a>\r\n<!-- end -->')).toBe(true);
  expect(more.notes).toEqual(['The file you opened had 2 comments between its elements. They are not in this one, because more than values has changed. To keep comments, open the file again with “Show comments and instructions”.']);
});

test('property lists are values, and keep their kinds', async () => {
  const engine = await start();
  const file = '<?xml version="1.0"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>Name</key>\n\t<string>Ship</string>\n\t<key>Id</key><integer>12345678901234567890</integer>\n\t<key>On</key><true/><!-- c -->\n\t<key>Size</key><array><real>1.50</real><date>2001-02-03T04:05:06Z</date><data>\n\tQUJD\n\tRA==</data></array>\n\t<key>None</key><dict/>\n</dict>\n</plist>\n';
  const { json, notes } = await open(file);
  expect(json.replace(/\s+/g, '')).toBe('{"Name":"Ship","Id":12345678901234567890,"On":true,"Size":[1.50,"2001-02-03T04:05:06Z","QUJDRA=="],"None":{}}');
  expect(notes).toEqual(['It is a property list, shown as the values it holds.', '1 value is data, shown in Base64.', '1 comment is not on the map, but stays in the file while only values change.']);
  expect((await save(engine, json, file)).xml).toBe(file);
  expect((await save(engine, json.replace('true', 'false').replace('1.50', '2'), file)).xml).toBe(file.replace('<true/>', '<false/>').replace('1.50', '2'));
  // A number that becomes a text changes the kind, so the file is written anew.
  const other = await save(engine, json.replace('12345678901234567890', '"none"'), file);
  expect(other.xml).toContain('<key>Id</key>\n\t<string>none</string>\n\t<key>On</key>\n\t<true/>\n\t<key>Size</key>\n\t<array>\n\t\t<real>1.50</real>\n\t\t<date>2001-02-03T04:05:06Z</date>');
  expect(other.notes).toEqual(['The file you opened had 1 comment between its elements. It is not in this one, because more than values has changed.', '1 data value is written as text.']);
  // One that is not sound is shown as it stands.
  expect(await tight('<plist><dict><key>a</key><key>b</key></dict></plist>')).toBe('{"plist":{"dict":{"key":["a","b"]}}}');
  expect(await tight(file.replace('<integer>1', '<integer x="">1'))).toContain('"plist"');
});

test('JSON becomes XML that people would write, and what is lost is said', async () => {
  const engine = await start();
  const plain = await save(engine, '{"ship":{"@id":"7","name":"Aft & <hold>","tag":["a","b"],"note":{"#content":["see ",{"b":"this"}]}}}');
  expect(plain).toMatchObject({ xml: '<?xml version="1.0" encoding="UTF-8"?>\n<ship id="7">\n  <name>Aft &amp; &lt;hold></name>\n  <tag>a</tag>\n  <tag>b</tag>\n  <note>see <b>this</b></note>\n</ship>\n', notes: [] });
  const odd = await save(engine, '{"first name":1.500,"list":[[true,2],[]],"none":null,"e":[],"og:url":"\\u0001","one":["x"],"a":{},"a":3}');
  expect(odd.xml).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<root>\n  <first_x0020_name>1.500</first_x0020_name>\n  <list>\n    <item>true</item>\n    <item>2</item>\n  </list>\n  <list/>\n  <none/>\n  <og_x003A_url>\ufffd</og_x003A_url>\n  <one>x</one>\n  <a/>\n  <a>3</a>\n</root>\n');
  expect(odd.notes).toEqual([
    'XML needs one outermost element, so all of it stands inside <root>.',
    'XML has no list of its own. The entries of 1 list are elements named <item>.',
    'XML knows only text. 4 numbers and truth values will be read back as text, written as now.',
    '3 nulls and empty values will be read back as empty text.',
    '1 empty list is left out, because nothing would stand there.',
    '1 list has only one entry, and will be read back as that entry alone.',
    '2 keys are not names that all XML programs allow, and are written with codes: "first name" is first_x0020_name, "og:url" is og_x003A_url. JSONGlide and .NET read them back.',
    '1 key is repeated inside an object. In XML that is a list.',
    '1 text has a control character or half a letter, which XML cannot hold. A \ufffd stands there instead.',
  ]);
  for (const [json, xml] of [['5', '<root>5</root>'], ['[]', '<root/>'], ['{}', '<root/>'], ['{"@a":1}', '<root a="1"/>'], ['{"a":{"b":1},"#comment":"x--"}', '<a>\n  <b>1</b>\n</a>\n<!--x- - -->']]) expect((await save(engine, json)).xml, json).toBe(`<?xml version="1.0" encoding="UTF-8"?>\n${xml}\n`);
});

test('keys and names turn into each other without loss', () => {
  const { roll, pick } = dice(7), bits = ['_', 'x', '0020', '005F', '_x0020_', '_x005F_', '_x0040_', '_x0023_', '_x003F_', '_x0031_', '_x0041_', '_x_', '_x0001F600_', '_x000F0000_', '_x003A_', 'a', '1', '-', 'é', '😀'];
  const only = [' ', '@', '#', '?', ':', '\ud800', '\udc00', '\u{f0000}', '"'];
  const make = (from) => Array.from({ length: roll(6) }, () => pick(from)).join('');
  const wrong = [];
  for (let n = 0; n < 40000; n++) {
    const simple = roll(2) === 0, none = () => false, key = make([...bits, ...only]);
    // These first signs would mean something else, so their code stays.
    if (!/^[#?]/.test(key) && !(simple && key[0] === '@') && keyOf(nameOf(key, none, simple), simple) !== key) wrong.push(['key', key, simple]);
    const name = pick(['a', '_', '_x0040_', '_x0031_', '_x005F_']) + make(bits);
    const read = keyOf(name, simple), back = nameOf(read, none, simple);
    // The emoji itself comes back as a code.
    if (!name.includes('_x003A_') && (name.includes('😀') ? keyOf(back, simple) !== read : back !== name)) wrong.push(['name', name, simple]);
  }
  expect(wrong.slice(0, 5)).toEqual([]);
});

test('random JSON comes back from XML with all its texts, and random XML with everything', async () => {
  test.setTimeout(60_000);
  const engine = await start(), { roll, pick } = dice(20261231), make = maker({ roll, pick });
  // What a value is after it was XML. Keys that stand twice are left out here.
  const back = (v) => {
    if (v === null) return '';
    if (typeof v !== 'object') return String(v).replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/gu, '\ufffd');
    const entries = Array.isArray(v) ? (v.length ? [['item', v]] : []) : Object.entries(v), out = [];
    for (const [k, one] of entries) if (!Array.isArray(one)) out.push([k, back(one)]); else if (one.length) out.push([k, one.length > 1 ? one.map(back) : back(one[0])]);
    return out.length ? Object.fromEntries(out) : '';
  };
  // Numbers as texts, so that JSON.parse changes nothing.
  const quoted = (json) => json.replace(/"(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*/g, (t) => (t[0] === '"' ? t : `"${t}"`));
  let tried = 0;
  for (let n = 0; n < 500; n++) {
    const json = make.document(), { xml, notes } = await save(engine, json);
    if (notes.some((t) => t.includes('repeated'))) continue;
    tried++;
    let want = back(JSON.parse(quoted(json)));
    if (notes[0]?.includes('<root>')) want = { root: want };
    const got = await open(xml);
    expect(got.message && `${got.message}\n${xml}`).toBe(undefined);
    expect(JSON.parse(got.json), xml).toEqual(want);
  }
  expect(tried).toBeGreaterThan(200);
  const document = xmlMaker({ roll, pick });
  for (let n = 0; n < 1000; n++) {
    const file = document(), options = { remarks: roll(2) === 0 }, { json, message } = await open(file, options);
    expect(message && `${message}\n${file}`).toBe(undefined);
    // Unchanged, changed in its values, and written anew.
    expect((await save(engine, json, file, options)).xml, file).toBe(file);
    const edited = edit(json, { roll, pick });
    const changed = await save(engine, edited, file, options);
    const again = await open(changed.xml, options);
    expect(again.json, `${file}\n----\n${changed.xml}`).toBe(edited);
    const anew = await save(engine, json), { json: last } = await open(anew.xml, options);
    expect(last, `${file}\n----\n${anew.xml}`).toBe(json);
  }
});

test('a text without a telling name is taken for XML only when it looks like it', async () => {
  const { format } = await import(join(root, 'web/formats/xml.js'));
  for (const text of ['<?xml version="1.0"?><a/>', '\n<note>\n <to/>', '<!-- x --><svg xmlns="u">', '<!DOCTYPE plist PUBLIC "a" "b">']) expect(format.fits(text), text).toBeGreaterThanOrEqual(0.5);
  for (const text of ['', '<!DOCTYPE html>\n<html>', '<html lang="en">', '<3 you', 'a < b', '{"a":"<b/>"}', '< a >']) expect(format.fits(text), text).toBe(0);
});

test('what other programs refuse is not written without a word', async () => {
  const engine = await start(), deep = (n) => `${'{"k":'.repeat(n)}1${'}'.repeat(n)}`;
  const limit = await save(engine, deep(5000)), over = await save(engine, deep(5001));
  expect(limit.notes.join()).not.toContain('levels');
  expect((await open(limit.xml)).json).toMatch(/"k": ?"1"/);
  expect(over.notes[0]).toBe('This has 5,001 levels. JSONGlide reads XML up to 5,000, and other programs may stop earlier.');
  expect((await open(over.xml)).message).toContain('nested too deeply');
  // Firefox and Python know names by an older edition of XML, without letters beyond the first plane.
  const { xml, notes } = await save(engine, '{"🌊 k":{"a🌊":1,"_x0001F30A_":2}}');
  expect(xml).toContain('<_x0001F30A__x0020_k>\n  <a_x0001F30A_>1</a_x0001F30A_>\n  <_x005F_x0001F30A_>2<');
  expect(notes.at(-1)).toContain('"🌊 k" is _x0001F30A__x0020_k');
  expect(JSON.parse((await open(xml)).json)).toEqual({ '🌊 k': { 'a🌊': '1', _x0001F30A_: '2' } });
});
