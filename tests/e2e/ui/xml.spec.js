// XML in the page, and the parser against the one of the browser.
import { dice } from '../core/dice.js';
import { open as become, xmlMaker } from '../core/xml.js';
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const chart = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Drawn by the harbour office -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
  <!ENTITY ns_svg "http://www.w3.org/2000/svg">
]>
<svg xmlns="&ns_svg;" viewBox="0 0 120 80">
  <title>Berths &amp; depths</title>
  <!-- the quay -->
  <rect x="4.50" y="8" width="60" height="12"/>
  <circle cx="90" cy="40" r="6"/>
  <rect x="4.50" y="30" width="60" height="12"/>
  <text x="8" y="70">Depth <tspan>12.50</tspan> m</text>
</svg>
`;
const cargo = '<cargo ship="Aft">\n  <!-- sealed -->\n  <item id="007"><name>Cork</name><weight>12.50</weight></item>\n  <item id="008"><name>Tile</name><weight>9</weight></item>\n</cargo>\n';
const notes = (app) => app.$('#origin-note p').allTextContents();

// The same rules as in web/formats/xml/walk.js, on what the browser made of the file. In the page.
function reference(files) {
  const q = JSON.stringify, blank = (t) => !/[^ \t\r\n]/.test(t);
  const value = (node, keep) => {
    const own = [...node.attributes ?? []];
    if (node.hasAttribute?.('xml:space')) keep = node.getAttribute('xml:space') === 'preserve';
    // Neighbouring texts are one. Text from a CDATA section or a reference is never layout.
    const items = [];
    for (const c of node.childNodes) {
      if (c.nodeType === 10) continue;
      if (c.nodeType === 3 || c.nodeType === 4) { if (!c.data) continue; const last = items.at(-1), hard = !blank(c.data) || c.nodeType === 4 || c.data.includes('\ue000'); if (last?.text !== undefined) { last.text += c.data; last.hard ||= hard; } else items.push({ text: c.data, hard }); } else items.push({ node: c, key: c.nodeType === 1 ? c.nodeName : c.nodeType === 8 ? '#comment' : `?${c.nodeName}` });
    }
    const nodes = items.filter((i) => i.node), texts = items.filter((i) => !i.node), elements = items.filter((i) => i.node?.nodeType === 1);
    let runs = [''], keys = [];
    for (const i of items) if (i.node?.nodeType === 1) runs.push(''); else if (i.text) runs[runs.length - 1] += i.text;
    for (const i of nodes) if (keys.at(-1) !== i.key) keys.push(i.key);
    const edge = runs[0] || runs.at(-1), inner = runs.slice(1, -1).some((r) => r && !r.includes('\n'));
    const said = texts.length > 0 && (keep || texts.some((t) => t.hard) || (nodes.length ? inner && !(elements.length && edge) : !texts[0].text.includes('\n')));
    const one = (i) => (i.node.nodeType === 1 ? value(i.node, keep) : q(i.node.data));
    const parts = own.sort((a, b) => (a.name < b.name ? -1 : 1)).map((a) => `${q(`@${a.name}`)}:${q(a.value)}`);
    if (!parts.length && !nodes.length) return q(said ? texts[0].text : '');
    if (new Set(keys).size < keys.length || (nodes.length && said)) parts.push(`"#content":[${items.filter((i) => i.node || said).map((i) => (i.node ? `{${q(i.key)}:${one(i)}}` : q(i.text))).join()}]`);
    else if (nodes.length) for (const key of keys) { const all = nodes.filter((i) => i.key === key).map(one); parts.push(`${q(key)}:${all.length > 1 ? `[${all}]` : all[0]}`); } else if (said) parts.push(`"#text":${q(texts[0].text)}`);
    return `{${parts}}`;
  };
  return files.map((xml) => {
    // A sign that no file has marks each reference, because one that stands for a space is no layout.
    const inside = Math.max(xml.search(/<[^?!]/), xml.indexOf(']>')), marked = xml.slice(0, inside) + xml.slice(inside).replace(/<!\[CDATA\[[^]*?\]\]>|<!--[^]*?-->|<[^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>|&[^;<&\s]*;/g, (all) => (all[0] === '&' ? `\ue000${all}` : all));
    const good = (text) => { const doc = new DOMParser().parseFromString(text, 'application/xml'); return doc.querySelector('parsererror') ? null : doc; };
    if (!good(xml)) return null;
    const doc = good(marked);
    return doc ? value(doc, false).replaceAll('\ue000', '') : 'the marks broke it';
  });
}

// Attributes have no order in a browser.
const sorted = (v) => (typeof v !== 'object' ? v : Array.isArray(v) ? v.map(sorted) : Object.fromEntries(Object.entries(v).map(([k, one]) => [k, sorted(one)]).sort(([a], [b]) => (a[0] === '@' && b[0] === '@' ? (a < b ? -1 : 1) : 0))));

// Where two answers part, for the report of a failure.
function differ(mine, theirs, file, message) {
  let k = 0;
  while (mine && theirs && mine[k] === theirs[k]) k++;
  return { file: mine && theirs ? file.slice(0, 500) : file, mine: message ?? mine.slice(Math.max(0, k - 60), k + 60), theirs: theirs?.slice(Math.max(0, k - 60), k + 60) ?? null };
}

test('random files are read as the parser of the browser reads them, and broken ones refused alike', async ({ page }) => {
  test.setTimeout(60_000);
  const { roll, pick } = dice(20261230), make = xmlMaker({ roll, pick });
  const harm = ['', '<', '>', '&', '"', "'", '/', '=', '-', '--', '!', '?', ']]>', ']', '[', ' ', ';', '#', ':', 'x', '1', '</a>', '<a>', '<b/>', '\u0001', '\u000b', '\ufffe', '<!--', '-->', '<![CDATA[', '<?xml version="1.0"?>', '&#0;', '&#x110000;', '&#xD800;', '&nbsp;', '\u00d7', '%'];
  const files = Array.from({ length: 2400 }, (_, n) => {
    // It also drops a namespace that is declared once more, so there is only one here.
    // What a name is with its codes taken back is another matter, see core/xml.spec.js.
    // In attributes, Chromium leaves entities within entities as they are, against the standard.
    const whole = make().replace(/=\s*("[^"]*"|'[^']*')/g, (all) => all.replace(/&[ef];/g, 'e')).replace(/xmlns:z/g, 'qz').replace(/z:q/g, 'zq').replace(/_x0*(\w+?)_/g, 'q$1q').replace(/\b_x_/g, 'q');
    if (n % 3 === 0) return whole;
    // Not inside the document type or the first line, where browsers have rules of their own.
    const inside = whole.search(/<r[\s>]/), at = roll(8) ? inside + roll(whole.length - inside) : whole.indexOf('<!DOCTYPE');
    return whole.slice(0, at) + pick(harm) + whole.slice(at + pick([0, 0, 1, 1, 3]));
  });
  await page.goto('about:blank');
  const theirs = await page.evaluate(reference, files), wrong = [];
  let read = 0, refused = 0;
  for (let n = 0; n < files.length; n++) {
    const { json, notes, message } = await become(files[n], { remarks: true });
    // Chromium takes </a> in the value of an attribute, against the standard.
    if (message?.startsWith('A < has to be written as &lt; here. Is a quote') && /=\s*("[^"<]*|'[^'<]*)<\/a>/.test(files[n])) continue;
    // These are told in the note about the file, where a browser refuses it.
    if (json && !theirs[n] && (notes.some((t) => /what the prefix/.test(t)) || /[\s<](:|[^\s=<>"']*:[^\s=<>"']*:|[^\s=<>"':]+:[\s=/>\d-])/.test(files[n]))) continue;
    const mine = json ? JSON.stringify(sorted(JSON.parse(json))) : null;
    if (mine) read++; else refused++;
    if (mine !== theirs[n]) wrong.push(differ(mine, theirs[n], files[n], message));
  }
  expect(wrong.sort((a, b) => a.file.length - b.file.length).slice(0, 3)).toEqual([]);
  expect(Math.min(read, refused)).toBeGreaterThan(700);
});

test('an XML file opens, tells what is not on the map, and keeps everything but what is edited @everywhere', async ({ app }) => {
  await app.open('berths.svg', chart);
  await expect(app.$('#said')).toHaveText('berths.svg is XML. The map shows it as JSON. 2 comments are not on the map, but stay in the file while only values change.');
  await app.$('#origin').click();
  await expect(app.$('#origin-note')).toBeVisible();
  expect(await notes(app)).toEqual(['This file is XML. The map and the source show it as JSON.', '2 comments are not on the map, but stay in the file while only values change.', '1 entity is filled in with what the document type says.', 'Where text and elements are mixed, or elements take turns, #content keeps their order.']);
  // Only what matters for this file can be chosen.
  await expect(app.$('#origin-note .choice')).toHaveText(['Show comments and instructions']);
  await app.page.keyboard.press('Escape');
  expect(await app.source()).toContain('"@x": "4.50"');
  await app.edit('$.svg["#content"][1].rect["@x"]', '5 "<"');
  await app.edit('$.svg["#content"][0].title', 'Berths');
  const file = await app.download(() => app.page.keyboard.press('ControlOrMeta+s'));
  expect(file.name).toBe('berths.svg');
  expect(file.bytes.toString()).toBe(chart.replace('x="4.50" y="8"', 'x="5 &quot;&lt;&quot;" y="8"').replace('Berths &amp; depths', 'Berths'));
});

test('a change to how a file is built is saved after a word about what gets lost', async ({ app }) => {
  await app.open('cargo.xml', cargo);
  await app.$('#toggle-source').click();
  await app.$('#code').click();
  await app.page.keyboard.press('ControlOrMeta+a');
  await app.page.keyboard.insertText('{"cargo":{"@ship":"Aft","item":[{"@id":"007","name":["Cork","Bark"]},null]}}');
  await expect(app.$('#stats')).toContainText('10 values');
  await app.page.keyboard.press('ControlOrMeta+s');
  await expect(app.$('#loss-title')).toHaveText('Before you save this as XML');
  await expect(app.$('#loss-notes li')).toHaveText([/^The file you opened had 1 comment between its elements\./, '1 null or empty value will be read back as empty text.']);
  const file = await app.download(() => app.$('#loss-save').click());
  expect(file.bytes.toString()).toBe('<cargo ship="Aft">\n  <item id="007">\n    <name>Cork</name>\n    <name>Bark</name>\n  </item>\n  <item/>\n</cargo>\n');
  // With the comments on the map they come along.
  await app.page.once('dialog', (d) => d.accept());
  await app.$('#origin').click();
  await app.$('#origin-note').getByLabel('Show comments').check();
  await expect.poll(() => app.source()).toContain('"#comment": " sealed "');
});

test('JSON is saved as XML, and what XML cannot say is told before', async ({ app }) => {
  await app.open('ship.json', '{"name":"Aft","first port":1.500,"holds":["a","b"]}');
  await app.$('#save').click();
  await app.$('[data-save=xml]').click();
  await expect(app.$('#loss-notes li')).toHaveText(['XML needs one outermost element, so all of it stands inside <root>.', 'XML knows only text. 1 number or truth value will be read back as text, written as now.', /"first port" is first_x0020_port/]);
  const file = await app.download(() => app.$('#loss-save').click());
  expect([file.name, file.bytes.toString()]).toEqual(['ship.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<root>\n  <name>Aft</name>\n  <first_x0020_port>1.500</first_x0020_port>\n  <holds>a</holds>\n  <holds>b</holds>\n</root>\n']);
});

test('a broken XML file shows the line and the reason, and an entity bomb is refused', async ({ app }) => {
  await app.open('bad.xml', '<route>\n  <port>Lisbon</port>\n  <port>Brest</prt>\n</route>', { state: 'refused' });
  await expect(app.$('#refused-title')).toHaveText('</prt> does not fit here: <port> from line 3 is still open');
  await expect(app.$('#refused-place')).toHaveText('Line 3, column 14 of bad.xml');
  await expect(app.$('#excerpt .bad')).toContainText('<port>Brest</prt>');
  const bomb = `<!DOCTYPE a [<!ENTITY a0 "lol">${Array.from({ length: 20 }, (_, i) => `<!ENTITY a${i + 1} "${`&a${i};`.repeat(10)}">`).join('')}]><a>&a20;</a>`;
  await app.open('bomb.xml', bomb, { state: 'refused', button: '#refused-open' });
  await expect(app.$('#refused-title')).toContainText('repeat its parts so often');
});

test('a large XML file can be stopped, moves the map meanwhile, and is saved as it was', async ({ app }) => {
  test.setTimeout(90_000);
  await app.open('first.json', '{"stays":true}');
  const row = '  <item id="48213" kind=\'cork\'>\n    <name>Aft &amp; hold</name>\n    <weight>12.50</weight><!-- x -->\n  </item>\n', large = `<cargo>\n${row.repeat(4e5)}</cargo>\n`;
  await app.open('large.xml', large, { state: null });
  await expect(app.$('#busy-text')).toHaveText('Reading XML');
  const before = await app.where('$');
  await app.$('#in').click();
  await expect.poll(async () => (await app.where('$')).zoom).toBeGreaterThan(before.zoom * 1.2);
  await expect(app.$('#busy')).toBeVisible();
  await app.$('#busy-stop').click();
  await expect(app.$('#said')).toHaveText('Stopped');
  await expect(app.$('#name')).toHaveText('first.json');
  await app.open('large.xml', large);
  await expect(app.$('#stats')).toContainText('2,000,003 values', { timeout: 30_000 });
  const file = await app.download(() => app.page.keyboard.press('ControlOrMeta+s'));
  expect(file.bytes.equals(Buffer.from(large))).toBe(true);
});

onPhone('on a phone the notes about XML are in the menu', async ({ phone }) => {
  await phone.start();
  await phone.open('berths.svg', chart, { button: '#choose' });
  await phone.menu();
  await expect(phone.$('#more-origin')).toContainText('2 comments are not on the map, but stay in the file while only values change.');
  await checkTargets(phone, 'menu', false);
});
