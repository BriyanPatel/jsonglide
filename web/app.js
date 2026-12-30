// The page: input, the panels and the messages to and from the worker. It knows nothing about
// JSON itself; every answer comes from the core.

import { $, bytes, compact, count, el, finger, keep, narrow, several, still } from './bits.js';
import { ending, formatOf, formats, likely, plainBytes, without } from './formats.js';
import { hostHandle } from './host.js';
import { lying, Parts, unpack64 } from './parts.js';
import { mapTheme, svgStyle } from './theme.js';
import { samples, shop } from './samples.js';
import { follow, sheet, speed } from './sheet.js';
import { LETTER, Source } from './source.js';
import { tools as toolList, Tools } from './tools.js';
import { views as viewList, Views } from './views.js';
import { Work } from './work.js';

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const LARGEST = 400e6;
const EVERY = 0xffffffff;        // no map is this deep, so nothing stays folded

const map = $('map'), canvas = $('canvas'), inspector = $('inspector'), inline = $('inline'), inlineText = $('inline-text');
let name = '', edited = false, facts = null, fault = null, selection = null, zoom = 1, editing = null, state = 'empty';
let hits = { count: 0, at: -1 }, pasted = 0;

let stuck = false;               // this browser cannot draw the map at all
let origin = null;               // where the text came from when it was not JSON: { format, source, options, notes, kept, without, saving }
let wishes = {};                 // how this document is to be saved, by format
let came = null;                 // the last file or text that was opened, as it was
let unread = null;               // why the last file of another format could not be read
let host = null;                 // a program that shows this page as a part of itself
let guest = null;                // facts of a document that a tool shows in place of the open one
let closed = false;              // the source panel was open before that

// ---- worker

const worker = new Worker(URL.createObjectURL(new Blob([globalThis.ATLAS.worker], { type: 'text/javascript' })));
const ask = (message, move) => worker.postMessage(message, move ?? []);
const hears = {};
worker.onmessage = ({ data }) => hears[data.t]?.(data);
worker.onerror = (e) => stopped(e.message);
const parts = new Parts(lying);
const work = new Work({ ask, hears, parts });

// What tools, views and a host may use of the page. docs/extending.md tells more.
const heard = {};
const tell = (what, ...now) => { for (const f of heard[what] ?? []) f(...now); };
const app = {
  // 'document' (how), 'selection' (value or null, new, show), 'title' ({ name, edited }), 'theme',
  // 'guest' when a tool puts a document of its own on the map (true) or it goes (false), 'found' when
  // the search has come further, 'marks' when a tool has marked values, 'gone' when nothing is open
  // any more. Answers a function that ends it.
  on(what, f) { (heard[what] ??= new Set()).add(f); return () => heard[what].delete(f); },
  name: () => name, facts: () => facts, edited: () => edited, theme: () => themeName(),
  selection: () => selection, guest: () => guest,
  ask, work, parts,
  said: (text, stay) => said(text, stay),
  // Selects a value and brings it into view.
  show(value) { ask({ t: 'select', value, show: 2 }); },
  // Selects a value that a view shows already, and opens the field that changes a simple one.
  select(value) { ask({ t: 'select', value, show: 0 }); },
  edit(value) { warmUp(); ask({ t: 'edit', value }); },
  copy: (text, done) => toClipboard(Promise.resolve(text), () => said(done)),
  save: (file) => deliver(file),
  // Answers whether it is on its way. A person may want to keep changes that are not saved.
  open: async (data, called, how) => { if (!await mayGo(`Open ${called} anyway?`)) return false; bring(data, called, how); return true; },
  // What stands in an open field is stored: true, or a promise that says whether it could be.
  stored: () => putEdit(),
  // The format the document came in, or ''.
  format: () => origin?.format.name ?? '',
  // Shows a byte of the text in the source.
  place(byte) { if (!source.open) showSource(true); aim = byte; ask({ t: 'aim', byte }); },
  focus: () => map.focus({ preventScroll: true }),
  choose: (f) => { choosing = f; $('file').click(); },
  file: (file) => openFile(file), pasted: (text) => openText(text, 'pasted.json', false),
  source: (on) => { if (source.open !== on) showSource(on); },
  sourceWidth: (w, quiet) => sourceWidth(w, quiet),
  view: (id) => views.show(id),
  changedView() {
    putEdit();
    homeward();
    ask({ t: 'behind', on: views.now !== 'map' });
    tellMini();
    if (selection) showDetails();
  },
};

const night = matchMedia('(prefers-color-scheme: dark)');
let choice = keep.get('theme');
const themeName = () => choice ?? (night.matches ? 'dark' : 'light');

function measure() {
  const w = Math.max(1, map.clientWidth), h = Math.max(1, map.clientHeight);
  // What the details will cover: at the right, or at the bottom of a narrow screen.
  const side = compact.matches ? 320 : 340;
  const cover = guest || narrow.matches || w < (compact.matches ? 560 : 720) ? 0 : side;
  // An open tool shows its head below them.
  const low = !guest && narrow.matches && document.body.dataset.keyboard !== 'up' ? Math.min(236, h * 0.5) + (document.body.dataset.tool ? 62 : 0) : 0;
  return { w, h, dpr: Math.min(devicePixelRatio || 1, 3), cover, low };
}
function paintTheme() {
  document.documentElement.dataset.theme = themeName();
  const other = themeName() === 'dark' ? 'Use the light theme' : 'Use the dark theme';
  $('theme').setAttribute('aria-label', other);
  $('more-theme').textContent = other;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--panel').trim();
}

function begin() {
  paintTheme();
  if (!canvas.transferControlToOffscreen) { hears.cannot({ what: 'webgl' }); return; }
  const size = measure();
  const off = canvas.transferControlToOffscreen();
  const fonts = globalThis.ATLAS.fonts.map((f) => ({ family: f.family, range: f.range, data: unpack64(f.data).buffer }));
  ask({ t: 'init', canvas: off, wasm: unpack64(globalThis.ATLAS.wasm).buffer, fonts, size, theme: mapTheme(themeName()), calm: still.matches }, [off, ...fonts.map((f) => f.data)]);
  tellMini();
  let last = JSON.stringify(size);
  const resized = () => {
    const now = measure();
    if (JSON.stringify(now) === last) return;
    last = JSON.stringify(now);
    ask({ t: 'size', size: now });
    tellMini();
    // The keyboard came or went, or the phone was turned: keep in view what is being looked at.
    if (compact.matches && selection) ask({ t: 'reveal' });
  };
  new ResizeObserver(resized).observe(map);
  for (const m of [compact, narrow]) m.addEventListener('change', resized);
  const watchScale = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { resized(); watchScale(); }, { once: true });
  watchScale();
}

hears.overview = (m) => $('mini').classList.toggle('away', !m.shown);
function tellMini() {
  const m = $('mini');
  const shown = (state === 'map') && views.now === 'map' && m.offsetWidth > 0;
  ask({ t: 'mini', box: shown ? { x: m.offsetLeft, y: m.offsetTop, w: m.offsetWidth, h: m.offsetHeight } : null });
}

hears.cannot = (m) => {
  stuck = true;
  document.body.dataset.stuck = '';
  const what = m.what === 'wasm' ? 'The map needs WebAssembly' : 'The map is drawn with WebGL 2';
  stopped(`${what}, which this browser does not offer or has switched off. Update the browser or try another one.${finger.matches ? ' An iPhone or iPad needs iOS 17 or newer, and Lockdown Mode must be off for this page.' : ''}`);
};

function stopped(text) {
  setState('refused');
  $('refused-title').textContent = 'The map cannot start here';
  $('refused-place').textContent = text;
  $('excerpt').hidden = $('refused-go').hidden = $('refused-open').hidden = true;
}

// ---- state of the page

function setState(next) {
  // The page that says what is wrong must not stay under the source of a small screen.
  if (next === 'refused' && compact.matches && source.open) showSource(false);
  state = next;
  document.body.dataset.state = next;
  $('empty').hidden = next !== 'empty';
  $('refused').hidden = next !== 'refused';
  views.allow(next === 'map');
  if (next === 'refused' || next === 'empty') tell('gone');
  tellMini();
}

let saidTimer;
function said(text, stay = 2600) {
  $('said').textContent = text;
  clearTimeout(saidTimer);
  saidTimer = setTimeout(() => { $('said').textContent = ''; }, stay);
}

function title() {
  $('name').textContent = name || 'JSONGlide';
  document.body.toggleAttribute('data-named', !!name);
  $('edited').hidden = $('more-edited').hidden = !edited;
  document.body.toggleAttribute('data-edited', edited);
  $('more').setAttribute('aria-label', edited ? 'Menu, changes not saved' : 'Menu');
  document.title = name ? `${edited ? '• ' : ''}${name} – JSONGlide` : 'JSONGlide';
  tell('title', { name, edited });
}

let opening = 0;
// `how` says what the text may be, see `read` in engine.js.
function open(data, called, from = null, how = 1) {
  if (stuck) return;
  opening++;
  origin = from;
  wishes = {};
  showOrigin();
  letGo();
  name = called;
  edited = false;
  title();
  $('query').value = '';
  showFound({ count: 0, at: -1, done: 1 });
  $('empty').hidden = true;
  clearTimeout(typing);
  typing = 0;
  ask({ t: 'open', data, how }, [data]);
}

// Whether another document may take the place of this one.
async function mayGo(question) { return await putEdit() && (!(edited || typing) || !!host || confirm(`Your changes to ${name} are not saved. ${question}`)); }

// True when it is on its way.
async function openFile(file) {
  if (!file || stuck) return false;
  if (file.size > LARGEST) { said(`${file.name} is ${bytes(file.size)}. The limit is ${bytes(LARGEST)}.`, 6000); return false; }
  if (!await mayGo(`Open ${file.name} anyway?`)) return false;
  const mine = ++opening;
  try {
    const data = await file.arrayBuffer();
    // A file picked later may have been read sooner.
    if (mine !== opening) return false;
    bring(data, file.name, { source: file });
    return true;
  } catch (error) { said(`${file.name} could not be read: ${error.message}`, 6000); return false; }
}

function openText(text, called, named = true) { bring(new TextEncoder().encode(text).buffer, called, { named }); }

// Opens JSON as it is and everything else through its format. `as` names a format, or null for JSON;
// without it the name and the content decide. `named` is false when the name says nothing.
let reading = null;
async function bring(data, called, { source, as, options, named = true } = {}) {
  reading?.stop();
  // The open document stays the one that can be read again until this one takes its place.
  const mine = ++opening, coming = formats.length ? { source: source ?? new Blob([data]), name: called } : null, text = plainBytes(data), wide = text !== data;
  data = text;
  const format = as === undefined ? formatOf(named ? called : '', data) : as;
  if (formats.length) said('');
  if (!named && format) called = `${without(called)}.${format.ends[0]}`;
  if (!format) { came = coming; open(data, called, null, native && as === undefined ? 2 : 1); return; }
  if (format === native) { came = coming; open(data, called, itself(), as === undefined ? 3 : 4); return; }
  // The file on the disk may change before a format needs it for saving.
  const from = { format, source: format.source ? new Blob([data]) : coming.source, options: { ...given(format.options), ...options }, notes: [] };
  const mark = new Uint8Array(data, 0, Math.min(3, data.byteLength)).join() === '239,187,191';
  if (mark) data = data.slice(3);
  const doing = `Reading ${format.name}`;
  const job = reading = work.start(`formats/${format.id}/work.js`, 'read', { data, marked: mark || wide, name: called, options: from.options }, { doc: false, move: [data], share: (s) => { if (reading === job) busy(doing, s, job.stop); } });
  const wait = setTimeout(() => busy(doing, undefined, job.stop), 120);
  try {
    const { json, notes = [], kept, without, saving } = await job;
    if (mine !== opening) return;
    if (json.byteLength > LARGEST) throw new Error(`${called} becomes ${bytes(json.byteLength)} of JSON. The limit is ${bytes(LARGEST)}.`);
    if (wide) notes.push('The file is UTF-16. It is saved as UTF-8.');
    Object.assign(from, { notes, kept, without, saving });
    came = coming;
    open(json.byteLength === json.buffer.byteLength ? json.buffer : json.slice().buffer, called, from);
  } catch (error) {
    if (mine !== opening) return;
    if (error.stopped) { said('Stopped'); return; }
    unread = error.fault ?? { message: error.message };
    came = coming;
    open(new ArrayBuffer(0), called, from);
  } finally {
    clearTimeout(wait);
    if (reading === job) { reading = null; busy(null); }
  }
}
// JSON Lines is read by the core as it is. The name or the content only say what to try first.
const native = formats.find((f) => f.native);
const itself = () => ({ format: native, source: came?.source, options: {}, notes: [] });
const isLines = () => origin?.format.native === true;
// What the core found the text to be.
function settle() {
  const { lines, wrong, ready } = facts, was = isLines();
  if (lines === was) { if (lines) showOrigin(); if (!lines || !ready) return; } else { origin = lines ? itself() : null; showOrigin(); }
  if (!ready) return;
  const total = facts.items + wrong;
  if (wrong) said(`${count(wrong)} of ${several(total, 'line')} cannot be read. ${!$('origin').checkVisibility() ? 'The menu shows them.' : finger.matches ? 'Tap "JSON Lines" to see them.' : 'Click "JSON Lines" to see them.'}`, 9000);
  else if (lines && !was) said(`${name} has one JSON value on each line, so it is read as JSON Lines.`, 7000);
  else if (was && !lines) said(`${name} is one JSON document, not JSON Lines.`, 7000);
}
// The last file once more, read in another way.
async function again(format, options) {
  if (!await mayGo('Read the file again anyway?')) return;
  const { source, name: called } = came;
  bring(await source.arrayBuffer(), called, { source, as: format, options });
}

// The options of a format: their values at the start, and as fields. One without a label is not shown.
const given = (options = []) => Object.fromEntries(options.map((o) => [o.id, o.value]));
const fields = (options = [], now, change, choices = {}) => options.filter((o) => o.label).map((o) => {
  const list = choices[o.id] ?? o.choices;
  const field = list ? el('select', {}, ...list.map(([value, label]) => el('option', { value, textContent: label }))) : el('input', { type: 'checkbox', checked: now[o.id] });
  if (list) field.value = now[o.id];
  field.onchange = () => change({ [o.id]: list ? field.value : field.checked });
  field.dataset.option = o.id;
  return el('label', { className: 'choice' }, el('span', {}, o.label, ...(o.about ? [el('small', { textContent: o.about })] : [])), field);
});

// Says what the file was, for as long as it is open.
function showOrigin(failed) {
  const f = origin?.format;
  $('origin').hidden = $('more-origin').hidden = !f;
  for (const b of document.querySelectorAll('[data-home]')) b.hidden = b.dataset.home !== home();
  if (!f) return;
  const wrong = f.native ? facts?.wrong ?? 0 : 0;
  $('origin').replaceChildren(f.name, ...(failed || (f.native && !wrong) ? [] : [f.native ? el('b', { textContent: ` ${count(wrong)}`, title: 'Lines that cannot be read' }) : el('i', { textContent: ' as JSON' })]));
  $('origin').toggleAttribute('data-wrong', wrong > 0);
  const lines = failed ? [`This file could not be read as ${f.name}.`] : f.native ? ['This file is JSON Lines: one JSON value on each line. Each line is an item of the list on the map.', wrong ? `${several(wrong, 'line')} cannot be read. The map leaves ${wrong === 1 ? 'it' : 'them'} out, the file keeps ${wrong === 1 ? 'it' : 'them'}.` : 'Saving changes only what you edit.'] : [`This file is ${f.name}. The map and the source show it as JSON.`, ...origin.notes, f.save ? '' : `It can be saved as JSON, not as ${f.name}.`].filter(Boolean);
  const change = (one) => { $('origin-note').hidePopover(); more.hidePopover(); again(f, { ...origin.options, ...one }); };
  const go = () => el('button', { className: 'text strong', textContent: wrong ? 'Show these lines' : 'Go to a line', onclick() { $('origin-note').hidePopover(); more.hidePopover(); said(''); tools.open('lines'); } });
  for (const id of ['origin-note', 'more-origin']) $(id).replaceChildren(...lines.map((t) => el('p', { textContent: t })), ...fields(f.options?.filter((o) => !origin.without?.includes(o.id)), origin.options, change), ...(f.native && facts?.ready && !facts.broken ? [go()] : []));
  // Many options would push the rest of the menu of a phone out of sight.
  const many = $('more-origin').querySelectorAll('.choice');
  if (many.length > 2) $('more-origin').append(el('details', { ontoggle() { if (this.checkVisibility()) pages.style.height = `${pages.querySelector('[data-page="first"]').offsetHeight}px`; } }, el('summary', { textContent: 'How it is read' }), ...many));
}

hears.ready = () => { document.body.dataset.ready = 'yes'; };
hears.fault = (m) => { console.error(m.text); };
let kept = null;
hears.crash = (m) => {
  busy(null);
  stored(false);
  letGo();
  facts = null;
  selection = null;
  inspector.hidden = true;
  counts();
  showFound({ count: 0, at: -1, done: 1 });
  kept = edited && m.kept?.size ? m.kept : null;
  setState('refused');
  $('refused-title').textContent = 'The map ran into a problem and was restarted';
  $('refused-place').textContent = `This file may need more memory than the browser gives one tab. Your file on disk has not changed.${kept ? ' The text with your changes is still here.' : ''}`;
  $('excerpt').hidden = $('refused-go').hidden = true;
  $('refused-save').hidden = !kept;
  $('refused-open').hidden = false;
  if (document.activeElement === map || document.activeElement === document.body) $(kept ? 'refused-save' : 'refused-open').focus({ focusVisible: false });
};

function busy(text, share, stop) {
  $('busy').hidden = text === null;
  $('busy-stop').hidden = !stop;
  $('busy-stop').onclick = stop;
  if (text === null) return;
  $('busy-text').textContent = text;
  if (share === undefined) $('busy-bar').removeAttribute('value'); else $('busy-bar').value = share;
}
hears.reading = (m) => busy('Reading', m.share);
hears.making = (m) => busy('Drawing the picture', m.share);
hears.took = (m) => { if ((!origin || (isLines() && !facts.wrong && $('said').textContent === '')) && facts?.ready && !facts.broken && facts.bytes > 1e5) said(`Read in ${m.ms < 10 ? m.ms.toFixed(1) : count(Math.round(m.ms))} ms`); };

// The map of a tool. The source would show something else, so it goes, and comes back afterwards.
function visit(now) {
  const was = guest;
  guest = now;
  if (!was === !now) return;
  if (changedField()) said('The map of the tool came while you typed, so that was not stored.', 6000);
  letGo();
  document.body.toggleAttribute('data-guest', !!now);
  $('toggle-source').disabled = !!now;
  if (now) { closed = source.open; if (closed) { showSource(false); keep.set('source', '1'); } views.show('map'); } else if (closed) showSource(true);
  views.allow(!now && state === 'map');
  tell('guest', !!now);
  tellMini();
}

hears.document = (m) => {
  busy(null);
  if (m.how === 'guest') { visit(m.facts); counts(); return; }
  visit(null);
  kept = null;
  $('refused-save').hidden = true;
  facts = m.facts;
  if (m.how === 'wrap') { if (aim !== null) ask({ t: 'aim', byte: aim }); } else { aim = null; source.goTo(null); }
  const focused = document.activeElement;
  const foreign = unread;
  unread = null;
  fault = foreign ?? m.fault ?? null;
  if (m.how === 'back') { facts = m.facts; counts(); return; }
  // A letter typed just before a file opened was still for the other one.
  if (m.how === 'open') edited = false; else if (m.how !== 'wrap') { edited = true; if (!name) name = 'untitled.json'; }
  title();
  homeward();
  if (!facts.bytes && m.how !== 'open') { setState(source.open ? 'typing' : 'empty'); }
  else if (facts.ready) setState('map');
  else if (m.how === 'open') setState('refused');
  else if (state !== 'refused') setState('typing');
  source.fault = fault;
  source.show(m);
  const why = facts.spoiled ? 'Some bytes of this file are not text, so it cannot be typed in' : 'This file is too large to type in';
  $('source-note').textContent = facts.broken ? `${why}. Fix it in another editor, then open it again.` : `${why}. ${finger.matches ? 'Double tap' : 'Double-click'} a value on the map to edit it.`;
  showFault();
  // What failed in another format cannot be mended here, but it may be of another one.
  if (foreign) { $('refused-go').hidden = true; showOrigin(true); }
  if (m.how === 'open') settle(); else if (m.how !== 'wrap' && isLines()) showOrigin();
  if (m.how === 'open' && facts.broken) offerFormats();
  if (m.how === 'open' && facts.ready && origin && !isLines()) said(`${name} is ${origin.format.name}. The map shows it as JSON.${origin.notes.length ? ` ${origin.notes[0]}` : ''}`, 7000);
  counts();
  if (m.how !== 'wrap') tell('document', m.how);
  if (more.matches(':popover-open')) allow();
  if (!facts.ready) { selection = null; inspector.hidden = true; }
  if (state === 'refused' && focused === map) $('refused-go').focus({ focusVisible: false });
};

async function offerFormats() {
  const box = $('refused-as');
  box.replaceChildren();
  if (!came) return;
  const mine = opening, tried = origin?.format, head = plainBytes(await came.source.slice(0, 16384).arrayBuffer());
  if (mine !== opening) return;
  const instead = tried && fault?.instead;
  const others = [...likely(head), ...(tried ? [{ name: 'JSON', json: true }] : [])].filter((f) => f !== tried);
  box.replaceChildren(...(instead ? [el('button', { className: 'text big', textContent: instead.label, onclick: () => again(tried, { ...origin.options, ...instead.options }) })] : []), ...others.map((f) => el('button', { className: 'text big', textContent: `Read it as ${f.name}`, onclick: () => again(f.json ? null : f) })));
}

hears.counts = (m) => { Object.assign(guest ?? facts, { shown: m.shown, cards: m.cards }); counts(); };

function counts(now = guest ?? facts) {
  if (!now || !now.bytes) { $('stats').textContent = $('more-facts').textContent = ''; return; }
  const parts = [];
  if (now.ready) {
    parts.push(now.shown < now.cards ? `${count(now.shown)} of ${several(now.cards, 'card')}` : several(now.cards, 'card'), several(now.values, 'value'), several(now.levels, 'level'));
  }
  if (!guest) parts.push(bytes(now.bytes));
  if (now.wrong) parts.push(several(now.wrong, 'broken line'));
  if (now.repeats) parts.push(several(now.repeats, 'repeated key'));
  $('more-facts').textContent = parts.join(' · ');
  $('stats').replaceChildren(...parts.map((t) => Object.assign(document.createElement('span'), { textContent: t })));
}

function showFault() {
  const over = fault && state !== 'refused' && facts.bytes > 0;
  // A small screen shows the source over the map, so the source says it too.
  $('notice').hidden = $('source-fault').hidden = !over;
  if (!fault) return;
  // A file of another format may be wrong as a whole.
  const place = fault.line ? `Line ${count(fault.line)}, column ${count(fault.column)}` : '';
  $('notice-text').textContent = fault.message;
  $('notice-place').textContent = facts.ready ? `${place}. The map shows the last valid version.` : place;
  $('source-fault').replaceChildren(Object.assign(document.createElement('strong'), { textContent: fault.message }), Object.assign(document.createElement('span'), { textContent: place }));
  $('refused-title').textContent = fault.message;
  $('refused-place').textContent = place ? `${place} of ${name}` : name;
  $('refused-go').hidden = $('refused-open').hidden = false;
  const box = $('excerpt');
  box.hidden = !fault.lines;
  box.replaceChildren(...(fault.lines ?? []).map((l) => {
    const row = document.createElement('div');
    const number = document.createElement('em');
    number.textContent = l.line;
    row.append(number);
    if (l.mark < 0) { row.append(l.text); return row; }
    row.className = 'bad';
    const mark = document.createElement('mark');
    const next = String.fromCodePoint(l.text.codePointAt(l.mark) ?? 32);
    mark.textContent = next;
    row.append((l.cut ? '…' : '') + l.text.slice(0, l.mark), mark, l.text.slice(l.mark + next.length));
    return row;
  }));
  showMark();
}

// In a long line the mark may be far to the right. With some of the line before it in view.
function showMark() {
  const box = $('excerpt'), mark = box.querySelector('mark');
  if (!mark) return;
  const x = mark.getBoundingClientRect().right - box.getBoundingClientRect().left + box.scrollLeft;
  box.scrollLeft = x > box.clientWidth - 16 ? x - box.clientWidth * 0.7 : 0;
}
new ResizeObserver(showMark).observe($('excerpt'));

// ---- source panel

let typing = 0;
const source = new Source({
  ask,
  typed(text) {
    letGo();
    clearTimeout(typing);
    typing = setTimeout(() => { typing = 0; ask({ t: 'type', text }); }, 70);
  },
  placed(row, before, show) { ask({ t: 'caret', row, bytes: new TextEncoder().encode(before).length, show }); },
});
hears.rows = (m) => source.fill(m);
let aim = null;                  // a byte that a tool points at. Its row changes with the width.
hears.aim = (m) => source.goTo(m);

// The last letters may not have reached the worker yet.
const hasText = () => (typing ? source.text !== '' : facts?.bytes > 0);
function flushTyping() { if (typing) { clearTimeout(typing); typing = 0; ask({ t: 'type', text: source.text }); } }

// What a small screen shows again when the source goes.
function homeward() { $('to-map').textContent = facts?.ready ? `Show the ${views.now}` : 'Back'; }
function showSource(on, focus) {
  $('source').hidden = !on;
  document.body.dataset.source = on ? 'open' : '';
  homeward();
  cover();
  $('toggle-source').setAttribute('aria-pressed', String(on));
  keep.set('source', on ? '1' : '');
  if (on) {
    tools.panel?.fit();
    wrapToWidth();
    source.select(selection?.source ?? null, true);
    source.paint(true);
    if (focus) (source.editable ? source.code : source.scroll).focus({ preventScroll: true });
  } else if (!facts?.bytes) setState('empty');
}

// On a small screen the source lies over the map, so nothing under it can be reached.
function cover() { map.inert = compact.matches && source.open; }
compact.addEventListener('change', cover);

let wrapTimer;
function wrapToWidth() {
  clearTimeout(wrapTimer);
  wrapTimer = setTimeout(() => {
    if (source.open) ask({ t: 'wrap', columns: Math.max(24, Math.floor((source.scroll.clientWidth - 100) / LETTER)) });
  }, 120);
}

function sourceWidth(w, quiet) {
  const beside = document.body.dataset.tool && !compact.matches ? $('tool').offsetWidth - 20 : 0;
  const width = Math.round(Math.max(240, Math.min(w, innerWidth - 360 - beside)));
  document.documentElement.style.setProperty('--source-width', width + 'px');
  $('grip').setAttribute('aria-valuenow', width);
  if (!quiet) keep.set('width', width);
  wrapToWidth();
}
$('grip').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const from = $('source').offsetWidth - e.clientX;
  $('grip').setPointerCapture(e.pointerId);
  $('grip').onpointermove = (m) => sourceWidth(from + m.clientX);
  $('grip').onpointerup = $('grip').onpointercancel = () => { $('grip').onpointermove = null; };
});
$('grip').addEventListener('keydown', (e) => {
  const step = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
  if (step) { e.preventDefault(); sourceWidth($('source').offsetWidth + step); }
});

// ---- selection

const kinds = ['Null', 'True or false', 'True or false', 'Number', 'Text', 'List', 'Object'];

// A long path shows its end, also after the phone was turned. Where it is cut, its edge is soft.
const crumbs = $('crumbs');
const softEdges = () => {
  crumbs.classList.toggle('cut', crumbs.scrollLeft > 1);
  crumbs.classList.toggle('rest', crumbs.scrollLeft < crumbs.scrollWidth - crumbs.clientWidth - 1);
};
const showEnd = () => { crumbs.scrollTop = crumbs.scrollHeight; crumbs.scrollLeft = crumbs.scrollWidth; softEdges(); };
crumbs.addEventListener('scroll', softEdges, { passive: true });
new ResizeObserver(showEnd).observe(crumbs);

hears.selection = (m) => {
  selection = m.value < 0 ? null : m;
  if (editing && editing.value !== m.value) putEdit();
  source.select(selection?.source ?? null, m.show);
  showDetails();
  const other = Number($('inspector').dataset.value) !== m.value;
  tell('selection', selection, other || m.show === true, m.show);
  if (!selection || guest) return;
  $('inspector').dataset.value = m.value;
  crumbs.replaceChildren(...m.crumbs.flatMap((c, i) => {
    const b = document.createElement('button');
    b.textContent = c.label === '' ? '""' : c.label;
    b.onclick = () => { ask({ t: 'select', value: c.value, show: 2 }); map.focus({ preventScroll: true }); };
    if (i === m.crumbs.length - 1) b.setAttribute('aria-current', 'true');
    const gap = document.createElement('i');
    gap.textContent = '/';
    return i ? [gap, b] : [b];
  }));
  showEnd();
  if (other) inspector.style.removeProperty('--more');
  const holds = m.type >= 5;
  $('kind').textContent = holds ? `${kinds[m.type]} of ${m.type === 5 ? several(m.members, 'item') : several(m.members, 'key')}` : kinds[m.type];
  $('kind-more').textContent = m.type === 4 && m.plain !== null ? several([...m.plain].length, 'character') : holds ? bytes(m.end - m.start) : '';
  const value = $('value');
  value.className = 't' + m.type;
  const text = m.plain ?? m.raw;
  value.textContent = text.length > 6000 ? text.slice(0, 6000) + '…' : text;
  value.scrollTop = 0;
  const notes = [];
  if (m.repeated) notes.push('This key appears more than once in its object. All copies are kept, but most programs read only the last one.');
  if (m.type === 3 && !exact(m.raw)) notes.push(`Kept exactly as written. JavaScript would read it as ${Number(m.raw)}.`);
  $('repeat').hidden = !notes.length;
  $('repeat').textContent = notes.join(' ');
  $('edit').hidden = holds;
  $('copy-value').textContent = holds ? 'Copy JSON' : 'Copy value';
  // A view reads out the place it has moved to by itself.
  if (m.show && !$('stage').contains(document.activeElement)) $('speak').textContent = `${m.crumbs.at(-1).label}, ${$('kind').textContent}${holds ? '' : ', ' + text.slice(0, 120)}`;
};

// Beside a view the details can be put away, which leaves it more room.
let details = keep.get('details') ?? (narrow.matches ? '' : '1');
function showDetails() {
  const map = views.now === 'map';
  inspector.hidden = !selection || !!guest || !(map || details);
  $('details').setAttribute('aria-pressed', String(!!details));
  if (!selection) return;
  $('fold').hidden = map && !(selection.type >= 5 && selection.members);
  $('fold').textContent = !map ? 'Map' : selection.folded ? 'Unfold' : 'Fold';
  if (map) $('fold').removeAttribute('aria-label'); else $('fold').setAttribute('aria-label', 'Show on the map');
}
function setDetails(on) {
  details = on ? '1' : '';
  keep.set('details', details);
  showDetails();
}

// Whether a number survives a trip through a JavaScript number.
function exact(raw) {
  const plain = (t) => {
    const [, sign, whole, part = '', power = '0'] = t.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/) ?? [];
    if (whole === undefined) return t;
    const digits = (whole + part).replace(/^0+/, '');
    const cut = digits.replace(/0+$/, '');
    return cut ? `${sign}${cut}e${Number(power) - part.length + digits.length - cut.length}` : '0';
  };
  return plain(raw) === plain(String(Number(raw)));
}

let copies = 0;
const copying = new Map();
hears.copy = (m) => { copying.get(m.id)?.(m.text); copying.delete(m.id); };
const copy = (what) => {
  if (!selection) return;
  if (guest && what === 'json') { said('This map belongs to the tool. Close the tool to copy whole branches.', 5000); return; }
  // The clipboard gets a promise, so the click still counts when the answer arrives.
  const id = ++copies;
  const text = new Promise((go) => { copying.set(id, go); });
  ask({ t: 'copy', value: selection.value, what, id });
  toClipboard(text, () => said(what === 'path' ? 'Path copied' : 'Value copied'));
};
function toClipboard(text, done) {
  const byHand = async () => {
    const area = document.createElement('textarea');
    area.value = await text;
    document.body.append(area);
    const before = document.activeElement;
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    before?.focus?.({ preventScroll: true });
    ok ? done() : said('The browser did not allow copying');
  };
  if (!navigator.clipboard?.write || !globalThis.ClipboardItem) { byHand(); return; }
  navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]).then(done, byHand);
}

// ---- tools and other views, see docs/extending.md

const tools = new Tools(app, () => facts?.ready && !facts.broken);
const views = new Views(app);
function openTools() {
  if (!compact.matches) { $('tools-menu').showPopover({ source: $('tools') }); return; }
  more.showPopover({ source: $('more') });
  requestAnimationFrame(() => showPage('tools', '.back'));
}

// ---- editing on the map

// Phones show the keyboard only for a field that is focused while the finger is still being
// answered. So the field is there, unseen, before the core says what goes into it.
let warmTimer;
function warmUp() {
  if (!finger.matches || editing) return;
  inline.hidden = false;
  inline.style.opacity = '0';
  inlineText.value = '';
  inlineText.focus({ preventScroll: true });
  clearTimeout(warmTimer);
  warmTimer = setTimeout(coolDown, 1500);
}
function coolDown() {
  clearTimeout(warmTimer);
  inline.style.opacity = '';
  if (editing || inline.hidden) return;
  const had = inline.contains(document.activeElement);
  inline.hidden = true;
  if (had) map.focus({ preventScroll: true });
}
function startEdit() { warmUp(); ask({ t: 'edit', value: selection.value }); }

hears.edit = (m) => {
  editing = m;
  coolDown();
  inline.hidden = false;
  inlineText.value = m.text;
  $('inline-error').textContent = '';
  inline.elements.as.value = m.asText ? 'text' : 'json';
  putInline(placeOf(m.value, m.rect));
  inlineText.focus({ preventScroll: true });
  inlineText.select();
};
hears.place = (m) => { if (editing?.value === m.value) putInline(m.rect); };

let inlineRect = null;
// Where a value is, in the pixels of the map. In another view it may be out of sight.
const placeOf = (value, rect) => (views.now === 'map' ? rect : views.view?.rect?.(value) ?? inlineRect ?? { x: 24, y: map.clientHeight / 3, w: 300, h: 30 });
function putInline(rect) {
  if (!rect) return;
  inlineRect = rect;
  // It never gets larger than the map: a long text scrolls, and the buttons stay in view.
  inline.style.minWidth = Math.min(map.clientWidth - 16, Math.max(236, Math.min(rect.w, 420))) + 'px';
  inline.style.maxHeight = map.clientHeight - 16 + 'px';
  const x = Math.max(8, Math.min(rect.x, map.clientWidth - inline.offsetWidth - 8));
  const y = Math.max(8, Math.min(rect.y + rect.h / 2 - 16, map.clientHeight - inline.offsetHeight - 8));
  inline.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

// It grows with the text and with a message, and the map gets smaller when a keyboard comes.
const follows = new ResizeObserver(() => { if (editing) putInline(inlineRect); });
follows.observe(inline);
follows.observe(map);
const goAlong = () => { if (editing && views.now !== 'map') requestAnimationFrame(() => { if (editing) putInline(placeOf(editing.value, inlineRect)); }); };
// What gives the other view its size, and not the view: that would be told a moment too late.
const along = new ResizeObserver(goAlong);
along.observe(map);
along.observe(inspector);
$('stage').addEventListener('scroll', goAlong, { capture: true, passive: true });
// What was typed is stored when a hand goes on elsewhere, and when the keys go to the source.
document.addEventListener('pointerdown', (e) => { if (editing && !inline.contains(e.target)) putEdit(); }, true);
$('source').addEventListener('focusin', () => putEdit());

function letGo() {
  if (!editing) return;
  const had = inline.contains(document.activeElement);
  editing = null;
  inline.hidden = true;
  ask({ t: 'letgo' });
  if (had) map.focus({ preventScroll: true });
}

// Stores what stands in the open field. Answers true when there is nothing to store, or a promise
// that says whether it could be stored. If not, the field stays with the reason.
let storing = null;
const asText = () => inline.elements.as.value === 'text';
const changedField = () => editing && (asText() !== editing.asText || inlineText.value !== editing.text);
function putEdit() {
  if (storing) return storing.done;
  if (!changedField()) { letGo(); return true; }
  const quote = asText();
  ask({ t: 'put', value: editing.value, text: quote ? inlineText.value : inlineText.value.trim(), quote });
  storing = {};
  return storing.done = new Promise((go) => { storing.go = go; });
}
function stored(on) { const was = storing; storing = null; was?.go(on); }
hears.accepted = () => { letGo(); edited = true; stored(true); };
hears.refused = (m) => {
  stored(false);
  if (!editing) return;
  $('inline-error').textContent = m.text;
  if (selection?.value !== editing.value) ask({ t: 'select', value: editing.value, show: 2 });
  putInline(placeOf(editing.value, inlineRect));
  inlineText.focus();
};
hears.note = (m) => { busy(null); coolDown(); said(m.text, 5000); };
$('inline-cancel').onclick = letGo;
inline.addEventListener('submit', (e) => { e.preventDefault(); putEdit(); });
inlineText.addEventListener('input', () => { $('inline-error').textContent = ''; });
inline.addEventListener('keydown', (e) => {
  // Letters belong to the field. Save, find and open stay commands of the page.
  if (!(mac ? e.metaKey : e.ctrlKey)) e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); letGo(); }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); putEdit(); }
});

// ---- search

function showFound(m) {
  hits = m;
  const typed = $('query').value.trim() !== '';
  $('find').toggleAttribute('data-on', $('query').value !== '');
  $('clear').hidden = $('query').value === '';
  $('prev').disabled = $('next').disabled = m.count < 2 && !(m.count === 1 && m.at < 0);
  const out = $('found');
  const none = typed && m.count === 0 && m.done >= 1;
  out.classList.toggle('none', none);
  out.textContent = !typed ? '' : none ? (m.path ? 'No such path' : 'Not found') : m.path ? 'Path found' : m.count === 0 ? '' : m.at >= 0 ? `${count(m.at + 1)} of ${count(m.count)}` : count(m.count);
}
hears.found = (m) => { showFound(m); tell('found'); };
let findTimer;
const find = () => ask({ t: 'find', text: $('query').value, scope: Number($('scope').value), go: true });
$('clear').onclick = () => { $('query').value = ''; clearTimeout(findTimer); find(); $('query').focus(); };
$('query').addEventListener('input', () => { $('find').toggleAttribute('data-on', $('query').value !== ''); $('clear').hidden = $('query').value === ''; clearTimeout(findTimer); findTimer = setTimeout(find, 90); });
$('scope').addEventListener('change', find);
$('find').addEventListener('submit', (e) => e.preventDefault());
$('query').addEventListener('keydown', (e) => {
  // On glass, Return puts the keyboard away, so the result can be seen.
  if (e.key === 'Enter' && document.body.dataset.keyboard === 'up') { e.preventDefault(); map.focus({ preventScroll: true }); return; }
  if (e.key === 'Enter') { e.preventDefault(); if (hits.path) find(); else ask({ t: 'hit', how: e.shiftKey ? 1 : 0 }); }
  if (e.key === 'Escape') { e.preventDefault(); if ($('query').value) { $('query').value = ''; find(); } map.focus({ preventScroll: true }); }
  if (e.key === 'ArrowDown') { e.preventDefault(); map.focus({ preventScroll: true }); }
});
$('next').onclick = () => ask({ t: 'hit', how: 0 });
$('prev').onclick = () => ask({ t: 'hit', how: 1 });

// ---- pointer

// Two fingers on the source or on a page of text enlarge the page itself. The map then lets go of
// the fingers, so that the same movement makes the page small again wherever it is done.
const seen = visualViewport;
const enlarged = () => seen.scale > 1.01;

const at = (e) => { const r = map.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
const fingers = new Map();
let drag = null, pinch = null, lastTap = null;

hears.cursor = (m) => { map.dataset.part = m.part; };
hears.marked = () => tell('marks');
hears.view = (m) => {
  zoom = m.zoom;
  $('percent').textContent = m.zoom >= 0.0995 ? `${Math.round(m.zoom * 100)}%` : `${(m.zoom * 100).toFixed(m.zoom < 0.01 ? 2 : 1)}%`;
};

// The first two fingers make the pinch. However many come and go, it starts anew from where they are.
const span = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
let revealTimer;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 1 || state !== 'map') return;
  e.preventDefault();
  clearTimeout(revealTimer);
  map.focus({ preventScroll: true });
  canvas.setPointerCapture(e.pointerId);
  const p = at(e);
  fingers.set(e.pointerId, p);
  ask({ t: 'stop' });
  if (fingers.size === 1) drag = { x: p.x, y: p.y, moved: false, trail: [], button: e.button, plus: e.metaKey || e.ctrlKey };
  else { pinch = { ...span(), trail: [] }; drag = null; }
});
canvas.addEventListener('pointermove', (e) => {
  // The browser takes this finger over in a moment, to move the enlarged page.
  if (e.pointerType === 'touch' && enlarged()) return;
  const p = at(e);
  if (!fingers.has(e.pointerId)) { if (state === 'map' && e.pointerType === 'mouse') ask({ t: 'hover', ...p }); return; }
  fingers.set(e.pointerId, p);
  if (pinch) {
    const now = span();
    ask({ t: 'pan', dx: now.x - pinch.x, dy: now.y - pinch.y });
    ask({ t: 'zoom', by: now.d / Math.max(1, pinch.d), x: now.x, y: now.y, smooth: false });
    pinch = { ...now, trail: pinch.trail };
    follow(pinch.trail, now, e.timeStamp);
    return;
  }
  if (!drag) return;
  if (!drag.moved) {
    if (Math.hypot(p.x - drag.x, p.y - drag.y) < (e.pointerType === 'mouse' ? 3 : 8)) return;
    drag.moved = true;
    map.classList.add('dragging');
  }
  ask({ t: 'pan', dx: p.x - drag.x, dy: p.y - drag.y });
  drag.x = p.x; drag.y = p.y;
  follow(drag.trail, p, e.timeStamp);
});
const lift = (e) => {
  if (!fingers.delete(e.pointerId)) return;
  map.classList.remove('dragging');
  if (fingers.size > 1) { pinch = { ...span(), trail: [] }; return; }
  if (pinch) {
    // The finger that is left goes on dragging. When both leave together, the map glides on.
    const rest = [...fingers.values()][0];
    drag = rest ? { ...rest, moved: true, trail: [], before: pinch.trail } : null;
    pinch = null;
    return;
  }
  const d = drag;
  drag = null;
  if (!d || e.type === 'pointercancel') return;
  if (d.moved) {
    const v = d.trail.length > 1 ? speed(d.trail, e.timeStamp, 50) : speed(d.before, e.timeStamp, 80, 24);
    if (v && Math.hypot(v.vx, v.vy) > (d.trail.length > 1 ? 60 : 250)) ask({ t: 'glide', ...v });
    return;
  }
  if (d.button !== 0) return;
  const touch = e.pointerType !== 'mouse';
  let p = at(e);
  const twice = lastTap !== null && e.timeStamp - lastTap.t < 350 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < (touch ? 32 : 8);
  // A second tap lands a little beside the first, but means the same place.
  if (twice && touch) { p = { x: lastTap.x, y: lastTap.y }; if (selection?.type < 5) warmUp(); }
  lastTap = twice ? null : { ...p, t: e.timeStamp };
  ask({ t: 'tap', ...p, twice, plus: d.plus, finger: touch });
  // The details may cover what was tapped. A second tap must still find it in its place, so wait.
  if (compact.matches && !twice) revealTimer = setTimeout(() => { if (selection && !editing) ask({ t: 'reveal' }); }, 360);
};
// Holding a finger on the map must not open the menu of the browser.
canvas.addEventListener('contextmenu', (e) => { if (e.pointerType !== 'mouse' && fingers.size) e.preventDefault(); });
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('pointerleave', () => ask({ t: 'hover', x: -1e6, y: -1e6 }));

// A wheel can be a track pad, which moves the map, or a mouse wheel, which zooms it.
// The answer is settled at the start of each gesture.
let wheel = { t: 0, pad: true };
map.addEventListener('wheel', (e) => {
  if (state !== 'map' || e.target.closest('.card, .inline, .stage') || (e.ctrlKey && enlarged())) return;
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? map.clientHeight : 1;
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  const p = at(e);
  if (e.ctrlKey || e.metaKey) { ask({ t: 'zoom', by: Math.exp(-Math.max(-60, Math.min(60, dy)) * 0.01), ...p, smooth: false }); return; }
  if (e.timeStamp - wheel.t > 220) {
    const notch = e.wheelDeltaY && Math.abs(e.wheelDeltaY) % 120 === 0 && e.wheelDeltaY !== -3 * e.deltaY;
    wheel.pad = e.deltaMode === 0 && !(notch && e.deltaX === 0);
  }
  wheel.t = e.timeStamp;
  if (wheel.pad || e.shiftKey) ask({ t: 'pan', dx: e.shiftKey && !dx ? -dy : -dx, dy: e.shiftKey && !dx ? 0 : -dy });
  else ask({ t: 'zoom', by: Math.exp(-Math.max(-160, Math.min(160, dy)) * 0.0028), ...p, smooth: true });
}, { passive: false });
// Safari on a Mac reports a pinch in its own way. On a phone it does so on top of the fingers.
let turned = 1;
map.addEventListener('gesturestart', (e) => { if (enlarged()) { turned = 0; return; } e.preventDefault(); turned = 1; });
map.addEventListener('gesturechange', (e) => { if (!turned) return; e.preventDefault(); if (fingers.size) return; ask({ t: 'zoom', by: e.scale / turned, ...at(e), smooth: false }); turned = e.scale; });

const mini = $('mini');
mini.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  mini.setPointerCapture(e.pointerId);
  ask({ t: 'hold', on: true });
  const move = (ev, jump) => { const r = mini.getBoundingClientRect(); ask({ t: 'over', x: ev.clientX - r.left, y: ev.clientY - r.top, jump }); };
  move(e, true);
  mini.onpointermove = (ev) => { if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 3) move(ev, false); };
  mini.onpointerup = mini.onpointercancel = () => { mini.onpointermove = null; ask({ t: 'hold', on: false }); };
});

// ---- commands

const middle = () => ({ x: map.clientWidth / 2, y: map.clientHeight / 2 });
const level = (depth) => (views.now === 'map' ? ask({ t: 'level', depth }) : views.view?.level?.(depth));
const actions = {
  open: () => $('file').click(),
  json: () => save('json'),
  save: () => save(home()),
  'png-view': () => { busy('Drawing the picture', 0); ask({ t: 'export', kind: 'png', scale: Math.max(2, devicePixelRatio) }); },
  'png-all': () => { busy('Drawing the picture', 0); ask({ t: 'export', kind: 'png-all', scale: 2 }); },
  svg: () => ask({ t: 'export', kind: 'svg', style: svgStyle(themeName()) }),
  'fold-all': () => level(1),
  'fold-two': () => level(2),
  'unfold-all': () => level(EVERY),
  format: () => { flushTyping(); ask({ t: 'reshape', what: 0 }); },
  minify: () => { flushTyping(); ask({ t: 'reshape', what: 1 }); },
  fit: () => ask({ t: 'fit' }),
  in: () => ask({ t: 'zoom', by: 1.5, ...middle(), smooth: true }),
  out: () => ask({ t: 'zoom', by: 1 / 1.5, ...middle(), smooth: true }),
  actual: () => ask({ t: 'zoom', by: 1 / zoom, ...middle(), smooth: true }),
  source: () => showSource(!source.open, true),
  help: () => { $('keys').showModal(); $('keys').scrollTop = 0; },
  undo: () => { flushTyping(); letGo(); ask({ t: 'history', again: false }); },
  redo: () => { flushTyping(); letGo(); ask({ t: 'history', again: true }); },
  theme() {
    choice = themeName() === 'dark' ? 'light' : 'dark';
    keep.set('theme', choice);
    changeTheme();
  },
};
function changeTheme() { paintTheme(); ask({ t: 'theme', theme: mapTheme(themeName()) }); tell('theme'); }
night.addEventListener('change', () => { if (!choice) changeTheme(); });
still.addEventListener('change', () => ask({ t: 'calm', on: still.matches }));

// The format that the save key writes: the one the file had, when it can be written.
const home = () => (origin?.format.save ? origin.format.id : 'json');
// A document leaves as it is in its own format, and is written anew in every other.
const asIs = (kind) => kind === (isLines() ? native.id : 'json');
// `asks` when the format has options for saving and the person should see them first.
async function save(kind, asks = false) {
  // A value still open in its field is stored first, or the file would miss it.
  if (!await putEdit()) return;
  if (asIs(kind)) { if (kept) hears.file({ blob: kept, kind: 'json' }); else if (hasText()) { flushTyping(); ask({ t: 'export', kind: 'json' }); } return; }
  let file = await write(kind);
  if (file && (file.failed || file.notes.length || (asks && file.format.saving))) file = await agreed(file);
  if (file) deliver(file);
}
// Only JSON Lines has to be written as JSON: everything else is JSON already.
const target = (kind) => (kind === 'json' ? { id: native.id, name: 'JSON', ends: ['json'] } : formats.find((f) => f.id === kind));
// The document in another format. `notes` say what that format cannot hold. `more` is for the window
// that asks: { hide, choices, now, head }.
function draft(kind, share) {
  const list = kind === 'json', format = target(kind), was = origin, mine = was?.format === format;
  const saving = wishes[kind] ??= { ...given(format.saving), ...(mine ? origin.saving : null) };
  let job = null, over = false;
  const make = async () => {
    let source;
    if (mine && format.source) {
      source = await was.source.arrayBuffer();
      if (over || was !== origin) throw Object.assign(new Error('stopped'), { stopped: over ? 'hand' : 'changed' });
    }
    job = work.start(`formats/${format.id}/work.js`, list ? 'list' : 'write', { name, options: mine ? was.options : {}, kept: mine ? was.kept : undefined, saving, source }, { share, move: source ? [source] : [] });
    const { blob, notes = [], title = format.saving ? `Save as ${format.name}` : `${format.name} cannot hold all of this`, end, ...more } = await job;
    if (facts.wrong) notes.push(`${several(facts.wrong, 'line')} that cannot be read ${facts.wrong === 1 ? 'is' : 'are'} left out.`);
    const last = end ?? (mine && format.ends.includes(ending(name)) ? ending(name) : format.ends[0]);
    return { blob, notes, title, kind, format, more, name: list && ending(name) === 'json' ? `${without(name)}-list.json` : `${without(name || 'untitled')}.${last}` };
  };
  return Object.assign(make(), { stop() { over = true; job?.stop(); } });
}
async function write(kind) {
  const format = target(kind), text = `Writing ${format.name}`;
  flushTyping();
  const job = draft(kind, (s) => busy(text, s, job.stop));
  const wait = setTimeout(() => busy(text, undefined, job.stop), 120);
  try { return await job; } catch (error) {
    // Another choice may help.
    if (format.saving && !error.stopped) return { kind, format, title: `Save as ${format.name}`, notes: [], more: {}, failed: error.message };
    if (error.stopped !== 'crash') said(error.stopped === 'hand' ? 'Stopped' : error.stopped ? 'The document changed meanwhile. Save it again.' : error.message, 6000);
    return null;
  } finally { clearTimeout(wait); busy(null); }
}
// Nothing gets lost without a word: a person sees what a format cannot hold before it is saved, and
// can choose how it is saved. Answers the file, or null.
function agreed(file) {
  const box = $('loss'), { kind, format } = file, go = $('loss-save');
  let job = null;
  const paint = () => {
    $('loss-notes').replaceChildren(...file.notes.map((t) => el('li', { textContent: t })));
    $('loss-error').textContent = file.failed ?? '';
    const { hide = [], choices, now, head = '' } = file.more, held = document.activeElement?.dataset.option;
    $('loss-options').replaceChildren(...fields(format.saving?.filter((o) => !hide.includes(o.id) && (!o.choices || (choices?.[o.id] ?? o.choices).length)), { ...wishes[kind], ...now }, change, choices));
    if (held) $('loss-options').querySelector(`[data-option="${held}"]`)?.focus();
    $('loss-head').hidden = !head;
    $('loss-head').textContent = head;
    go.disabled = !file.blob;
  };
  const change = async (one) => {
    job?.stop();
    // Two choices may follow each other faster than the file is written.
    wishes[kind] = { ...wishes[kind], ...one };
    const mine = job = draft(kind, (s) => { if (mine === job) { $('loss-busy').hidden = false; $('loss-busy').value = s; } });
    go.disabled = true;
    let next;
    try { next = await mine; } catch (error) { next = { ...file, blob: null, notes: [], more: { ...file.more, head: '' }, failed: error.stopped ? 'It was not written. Close this window and save again.' : error.message }; }
    if (mine !== job) return;
    job = null;
    file = next;
    $('loss-busy').hidden = true;
    paint();
  };
  $('loss-title').textContent = file.title;
  go.textContent = format.saving ? 'Save' : 'Save anyway';
  paint();
  box.returnValue = '';
  box.showModal();
  return new Promise((end) => { box.addEventListener('close', () => { const last = job; job = null; last?.stop(); $('loss-busy').hidden = true; end(box.returnValue === 'save' && file.blob ? file : null); }, { once: true }); });
}

let asked = 0;
const asking = new Map();
// The text now, in the format it came in. For a host.
async function made() {
  if (!asIs(home())) { const file = await write(home()); if (!file?.blob) throw new Error('It could not be written'); return file.blob; }
  if (kept) return kept;
  flushTyping();
  const id = ++asked;
  const answer = new Promise((go) => { asking.set(id, go); });
  ask({ t: 'export', kind: 'json', id });
  const blob = await answer;
  if (!blob) throw new Error('Another document was opened meanwhile');
  return blob;
}

hears.file = (m) => {
  if (m.id) { asking.get(m.id)?.(m.blob); asking.delete(m.id); return; }
  busy(null);
  const base = without(name || 'map');
  deliver({ ...m, name: m.kind !== 'json' ? `${base}.${m.kind === 'svg' ? 'svg' : 'png'}` : origin && !isLines() ? `${base}.json` : name || 'untitled.json' });
};
async function deliver({ blob, name: file, kind, w, h }) {
  if (!host?.save || await host.save({ blob, name: file, kind }) === false) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = file;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  if (kind === 'json' || kind === home()) { edited = false; title(); }
  said(`Saved ${file}, ${w ? `${count(w)} by ${count(h)} pixels, ` : ''}${bytes(blob.size)}`, 4500);
}

for (const [id, what] of [['open', 'open'], ['choose', 'open'], ['refused-open', 'open'], ['toggle-source', 'source'], ['theme', 'theme'], ['help', 'help'], ['fit', 'fit'], ['in', 'in'], ['out', 'out'], ['percent', 'actual']]) $(id).onclick = actions[what];
$('edit').onclick = startEdit;
$('fold').onclick = () => (views.now === 'map' ? ask({ t: 'fold' }) : views.show('map').then(() => map.focus({ preventScroll: true })));
$('details').onclick = () => setDetails(!details);
$('copy-value').onclick = () => copy(selection.type >= 5 ? 'json' : 'plain');
$('copy-path').onclick = () => copy('path');
$('dismiss').onclick = () => dismiss();
$('to-map').onclick = () => { showSource(false); map.focus({ preventScroll: true }); };
$('source-fault').onclick = () => source.goToFault();
$('write').onclick = () => { showSource(true, true); setState('typing'); };
$('notice-go').onclick = () => { showSource(true); source.goToFault(); };
$('refused-save').onclick = () => save(isLines() ? home() : 'json');
$('refused-go').onclick = () => { setState('typing'); showSource(true); showFault(); requestAnimationFrame(() => source.goToFault()); };
$('file').accept += formats.flatMap((f) => f.ends).map((e) => `,.${e}`).join('');
if (formats.length) {
  const names = formats.map((f) => f.name);
  $('also').hidden = false;
  $('also').textContent = `It also reads ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ` : ''}${names.at(-1)}.`;
}
$('save-json').after(...formats.filter((f) => f.save).map((f) => el('button', { role: 'menuitem', 'data-save': f.id }, `${f.save} file`, el('kbd', { 'data-mod': 'S', 'data-home': f.id, hidden: true }))));
for (const f of formats) actions[f.id] = () => save(f.id, true);
for (const t of toolList) actions[`tool:${t.id}`] = () => tools.open(t.id);
let choosing = null;             // what a tool does with the next file chosen
$('file').onchange = () => { const [file] = $('file').files, take = choosing; $('file').value = ''; choosing = null; if (take) take(file); else openFile(file); };
$('file').addEventListener('cancel', () => { choosing = null; });

$('samples').append(...samples.map((s) => {
  const row = document.createElement('li');
  const b = document.createElement('button');
  b.dataset.sample = s.id;
  b.innerHTML = '<b></b><span></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11M11 6l4 4-4 4"/></svg>';
  b.children[0].textContent = s.title;
  b.children[1].textContent = s.about;
  b.onclick = () => { openText(s.make(), s.name); map.focus({ preventScroll: true }); };
  row.append(b);
  return row;
}));

// A small drawn map for the first page: x, y, width and rows of each card, then the card it hangs on.
(function chart() {
  const cards = [[20, 90, 118, 5], [206, 60, 128, 4, 0], [206, 236, 112, 2, 0], [206, 392, 138, 3, 0], [402, 36, 132, 3, 1], [402, 146, 104, 1, 1], [386, 236, 140, 4, 2], [386, 392, 116, 2, 3], [386, 482, 150, 4, 3]];
  const lands = [[194, 14, 356, 202, 0], [390, 24, 148, 184, 1], [194, 224, 344, 144, 0], [194, 380, 356, 226, 0]];
  const high = (rows) => 28 + rows * 18;
  const inks = ['--text', '--number', '--text', '--bool', '--number'];
  let out = lands.map(([x, y, w, h, i]) => `<rect class="land" style="--i:${i}" x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>`).join('');
  for (const [x, y, , , up] of cards) {
    if (up === undefined) continue;
    const a = cards[up], x0 = a[0] + a[2], y0 = a[1] + 14, y1 = y + 14, xm = x - 30;
    const turn = Math.abs(y1 - y0) < 2 ? '' : `H${xm - 8}q8 0 8 ${y1 > y0 ? 8 : -8}V${y1 > y0 ? y1 - 8 : y1 + 8}q0 ${y1 > y0 ? 8 : -8} 8 ${y1 > y0 ? 8 : -8}`;
    out += `<path class="rail" pathLength="1" style="--i:${up === 0 ? 1 : 2}" d="M${x0} ${y0}${turn}H${x}"/>`;
  }
  cards.forEach(([x, y, w, rows, up], i) => {
    let lines = `<rect class="ink" x="${x + 11}" y="${y + 11}" width="${30 + (i * 17) % 28}" height="6" rx="1.5"/><path class="rule" d="M${x} ${y + 28}h${w}"/>`;
    for (let r = 0; r < rows; r++) lines += `<rect class="key" x="${x + 11}" y="${y + 38 + r * 18}" width="${18 + (i * 7 + r * 11) % 16}" height="4" rx="1"/><rect style="fill:var(${inks[(i + r) % 5]})" class="val" x="${x + 54}" y="${y + 38 + r * 18}" width="${20 + (i * 13 + r * 23) % (w - 86)}" height="4" rx="1"/>`;
    out += `<g class="node" style="--i:${up === undefined ? 0 : up === 0 ? 1 : 2}"><rect class="body" x="${x}" y="${y}" width="${w}" height="${high(rows) + 8}" rx="7"/>${lines}</g>`;
  });
  $('chart').innerHTML = out;
})();

// ---- menus and tips

for (const menu of document.querySelectorAll('.menu:not(.more, .note)')) {
  const button = document.querySelector(`[popovertarget="${menu.id}"]`);
  const place = () => {
    const r = button.getBoundingClientRect();
    menu.style.top = r.bottom + 6 + 'px';
    menu.style.right = Math.max(8, innerWidth - r.right) + 'px';
  };
  // The window changed: the menu goes where its button went, or leaves with it.
  addEventListener('resize', () => { if (!menu.matches(':popover-open')) return; if (button.checkVisibility()) place(); else menu.hidePopover(); });
  menu.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    place();
    for (const b of menu.querySelectorAll('button')) b.disabled = !allowed(b.dataset.do ?? b.dataset.save);
  });
  menu.addEventListener('toggle', (e) => { if (e.newState === 'open') menu.querySelector('button:not(:disabled)')?.focus(); });
  menu.addEventListener('keydown', (e) => {
    const all = [...menu.querySelectorAll('button:not(:disabled)')];
    const now = all.indexOf(document.activeElement);
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all.at(to % all.length)?.focus();
  });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    menu.hidePopover();
    actions[b.dataset.do ?? b.dataset.save]();
  });
}

$('origin-note').addEventListener('beforetoggle', () => {
  const r = $('origin').getBoundingClientRect();
  $('origin-note').style.top = `${r.bottom + 8}px`;
  $('origin-note').style.left = `${r.left}px`;
});

// ---- the menu of small and of touch screens
// Its pages for saving, arranging and tools are made from the menus of the bar, so there is one list.

const more = $('more-menu'), pages = $('pages');
for (const [id, title] of [['save', 'Save'], ['arrange', 'Arrange'], ...(toolList.length ? [['tools', 'Tools']] : [])]) {
  const page = document.createElement('section');
  page.dataset.page = id;
  page.inert = true;
  const back = document.createElement('button');
  back.className = 'back';
  back.dataset.to = 'first';
  back.setAttribute('aria-label', `${title}: back to the menu`);
  back.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 5-5 5 5 5"/></svg>';
  back.append(title);
  page.append(back, ...[...$(`${id}-menu`).children].map((el) => {
    const copied = el.cloneNode(true);
    copied.removeAttribute('role');
    copied.removeAttribute('id');
    if (el.dataset.do ?? el.dataset.save) copied.dataset.act = el.dataset.do ?? el.dataset.save;
    delete copied.dataset.do;
    delete copied.dataset.save;
    return copied;
  }));
  pages.append(page);
}
function showPage(id, at) {
  for (const p of pages.children) p.inert = p.dataset.page !== id;
  const page = pages.querySelector(`[data-page="${id}"]`);
  pages.style.height = page.offsetHeight + 'px';
  more.scrollTop = pages.scrollTop = 0;
  if (at) (page.querySelector(at) ?? page.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
}
// Safari takes a popover away at once, whatever its style says, so a sheet first moves out.
function closeMore() {
  if (!narrow.matches) { more.hidePopover(); return; }
  more.classList.add('leaving');
  setTimeout(() => { if (more.matches('.leaving:popover-open')) more.hidePopover(); }, still.matches ? 0 : 260);
}
const allowed = (what) => {
  if (asIs(what)) return kept !== null || hasText();
  if (what === 'png-view') return facts?.ready && views.now === 'map';
  if (guest && ['undo', 'redo', 'format', 'minify'].includes(what)) return false;
  if (what === 'undo') return facts?.undo > 0 || typing !== 0;
  if (what === 'redo') return facts?.redo > 0;
  if (what.startsWith('tool:')) return tools.can(what.slice(5));
  if (what === 'format' && isLines()) return false;
  if (what.includes('fold-')) return state === 'map' && (views.now === 'map' || !!views.view?.level);
  if (what === 'json' || what === 'format' || what === 'minify' || formats.some((f) => f.id === what)) return facts?.ready && !facts.broken;
  return ['open', 'theme', 'help'].includes(what) || facts?.ready;
};
function allow() {
  $('more-name').textContent = name || 'JSONGlide';
  for (const b of more.querySelectorAll('[data-act]')) b.disabled = !allowed(b.dataset.act);
}
// Pressed again while the sheet is on its way out: it turns back.
$('more').addEventListener('click', (e) => {
  if (!more.matches('.leaving:popover-open')) return;
  e.preventDefault();
  more.classList.remove('leaving');
  allow();
  showPage('first', 'button:not(:disabled)');
});
more.addEventListener('beforetoggle', (e) => {
  // Safari does not tell when a dialog closes the menu, so this is cleared on the way in as well.
  more.classList.remove('leaving');
  if (e.newState !== 'open') { if (more.contains(document.activeElement)) $('more').focus({ preventScroll: true }); return; }
  allow();
  if (narrow.matches) { more.style.top = more.style.right = ''; return; }
  const r = $('more').getBoundingClientRect();
  more.style.top = r.bottom + 4 + 'px';
  more.style.right = Math.max(8, innerWidth - r.right) + 'px';
});
more.addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  pages.style.transition = 'none';
  showPage('first', 'button:not(:disabled)');
  void pages.offsetHeight;
  pages.style.transition = '';
});
more.addEventListener('click', (e) => {
  if (e.target === more && e.clientY < more.getBoundingClientRect().top) { closeMore(); return; }
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.to) { showPage(b.dataset.to, b.dataset.to === 'first' ? `[data-to="${b.closest('section').dataset.page}"]` : '.back'); return; }
  // The one about JSON Lines does its work itself.
  if (!b.dataset.act) return;
  // The new colours are worth a look, so this one leaves the menu open.
  if (b.dataset.act !== 'theme') closeMore();
  actions[b.dataset.act]();
});
more.addEventListener('keydown', (e) => {
  const all = [...pages.querySelectorAll('section:not([inert]) button:not(:disabled)')].filter((b) => b.offsetParent);
  const now = all.indexOf(document.activeElement);
  const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: all.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  all.at(to % all.length)?.focus();
});
for (const m of [compact, narrow]) m.addEventListener('change', () => { if (more.matches(':popover-open')) more.hidePopover(); });

function dismiss() {
  if (views.now !== 'map') { setDetails(false); map.focus({ preventScroll: true }); return; }
  inspector.hidden = true;
  ask({ t: 'select', value: -1, show: 0 });
  map.focus({ preventScroll: true });
}
sheet(more, more, closeMore);
$('more-views').addEventListener('change', closeMore);
// A long value gets more room when the details are pulled up.
sheet(inspector, $('card-head'), dismiss, {
  size: () => parseFloat(inspector.style.getPropertyValue('--more')) || 0,
  most: () => Math.max(0, Math.min($('value').scrollHeight - 84, map.clientHeight * 0.78 - 250)),
  set: (n) => inspector.style.setProperty('--more', `${n}px`),
  follow: (on) => { $('value').style.transition = on ? 'none' : ''; },
});

// ---- the keyboard on the screen
// It takes a good part of the height away. Android then makes the page smaller by itself. An iPhone
// lays the keyboard over the page and moves the page up, so there the page is fitted to what is left.

const tallest = new Map();       // by width, so turning the phone does not look like a keyboard
function fitKeyboard() {
  if (!finger.matches || seen.scale > 1.05) return;
  const most = Math.max(tallest.get(innerWidth) ?? 0, seen.height);
  tallest.set(innerWidth, most);
  const up = seen.height < most * 0.78 && document.activeElement.matches('input, textarea, [contenteditable]');
  document.body.dataset.keyboard = up ? 'up' : '';
  const style = document.documentElement.style;
  const covered = innerHeight - seen.height > 1;
  if (covered) { style.setProperty('--tall', `${seen.height}px`); style.setProperty('--above', `${seen.offsetTop}px`); } else { style.removeProperty('--tall'); style.removeProperty('--above'); }
}
seen.addEventListener('resize', fitKeyboard);
seen.addEventListener('scroll', fitKeyboard);
seen.addEventListener('resize', () => document.body.toggleAttribute('data-enlarged', enlarged()));
fitKeyboard();

const hint = () => { $('query').placeholder = narrow.matches ? 'Search, or $.path' : 'Search, or a path like $.route[0]'; };
narrow.addEventListener('change', hint);
hint();

const tip = $('tip');
let tipTimer, tipShown = 0;
const hideTip = () => { clearTimeout(tipTimer); if (!tip.hidden) { tip.hidden = true; tipShown = performance.now(); } };
function showTip(el) {
  tip.replaceChildren(el.dataset.tip, ...(el.dataset.key ? [Object.assign(document.createElement('kbd'), { textContent: el.dataset.key })] : []));
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const above = r.top > innerHeight / 2;
  tip.style.left = Math.max(6, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 6)) + 'px';
  tip.style.top = (above ? r.top - tip.offsetHeight - 7 : r.bottom + 7) + 'px';
}
document.addEventListener('pointerover', (e) => {
  const el = e.target.closest?.('[data-tip]');
  hideTip();
  if (el && e.pointerType === 'mouse') tipTimer = setTimeout(() => showTip(el), performance.now() - tipShown < 300 ? 0 : 450);
});
document.addEventListener('focusin', (e) => { hideTip(); if (e.target.matches('[data-tip]:focus-visible')) showTip(e.target); });
document.addEventListener('focusout', hideTip);
document.addEventListener('pointerdown', hideTip);
for (const k of document.querySelectorAll('[data-mod]')) k.textContent = mac ? k.dataset.mod.replace('Shift ', '⇧').replace(/(\w)$/, '⌘$1') : k.dataset.mod.replace(/(\w)$/, 'Ctrl $1').replace('Shift Ctrl', 'Ctrl Shift');

// ---- keys

// The frame around the map is for people who use keys. Browsers also draw it when a click follows
// typing, so the page notes which of the two came last. The keys of a phone's keyboard do not count.
const hand = (on) => document.documentElement.toggleAttribute('data-hand', on);
addEventListener('pointerdown', () => hand(true), true);
addEventListener('keydown', () => { if (document.body.dataset.keyboard !== 'up') hand(false); }, true);

// Where letters are typed. A choice or a tick keeps the focus after a click, and takes no letters.
const WRITES = 'input:not([type="radio"], [type="checkbox"]), textarea, select, [contenteditable]';
addEventListener('keydown', (e) => {
  if (e.isComposing || document.querySelector('dialog[open]')) return;
  const mod = mac ? e.metaKey : e.ctrlKey;
  const target = e.target;
  const writes = target.closest?.(WRITES);
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const run = (what) => { e.preventDefault(); what(); };
  if (mod) {
    if (key === 'z' && (!writes || target === source.code)) run(() => { flushTyping(); letGo(); ask({ t: 'history', again: e.shiftKey }); });
    else if (key === 'y' && !writes) run(() => ask({ t: 'history', again: true }));
    else if (key === 's') run(actions.save);
    else if (key === 'o') run(actions.open);
    else if (key === 'f' && state === 'map') run(() => { $('query').focus(); $('query').select(); });
    else if (key === 'g' && state === 'map') run(() => ask({ t: 'hit', how: e.shiftKey ? 1 : 0 }));
    else if (key === 'c' && !writes && selection && getSelection().isCollapsed) run(() => copy(selection.type >= 5 ? 'json' : 'plain'));
    return;
  }
  if (key === 'F3') { run(() => ask({ t: 'hit', how: e.shiftKey ? 1 : 0 })); return; }
  if (writes || e.altKey || e.ctrlKey || e.metaKey) return;
  if (key === '?') { run(actions.help); return; }
  if (key === 's') { if (!guest) run(actions.source); return; }
  if (key === 't' && toolList.length) { run(openTools); return; }
  if (key === 'v' && viewList.length && state === 'map' && !guest) { run(() => views.next()); return; }
  if (tools.press(key)) { e.preventDefault(); return; }
  const tool = tools.byKey(key);
  if (tool) { run(actions[`tool:${tool.id}`]); return; }
  if (state !== 'map') return;
  // Buttons keep their own keys.
  const away = views.now !== 'map', onMap = !away && (target === map || target === document.body);
  // Without a place for the keys they mean the view in front of the map.
  if (away && (target === map || target === document.body) && views.view?.key?.(e)) { e.preventDefault(); return; }
  const walk = { ArrowUp: 0, ArrowDown: 1, ArrowLeft: 2, ArrowRight: 3 }[key];
  if (walk !== undefined && onMap) run(() => (e.shiftKey ? ask({ t: 'pan', dx: [0, 0, 90, -90][walk], dy: [90, -90, 0, 0][walk] }) : ask({ t: 'walk', dir: walk })));
  else if (key === ' ' && onMap) run(() => ask({ t: 'fold' }));
  else if (key === 'Enter' && onMap && selection) run(() => (selection.type >= 5 ? ask({ t: 'select', value: selection.value, show: 2 }) : ask({ t: 'edit' })));
  else if (key === 'Escape' && !document.querySelector(':popover-open')) run(() => { ask({ t: 'select', value: -1, show: 0 }); map.focus({ preventScroll: true }); });
  else if (key === '/') run(() => { $('query').focus(); $('query').select(); });
  else if (key === '1') run(actions['fold-all']);
  else if (key === '2') run(actions['fold-two']);
  else if (key === '9') run(actions['unfold-all']);
  else if (key === 'c' && selection) run(() => copy('path'));
  else if (away) return;
  else if (key === 'f') run(actions.fit);
  else if (key === '+' || key === '=') run(actions.in);
  else if (key === '-') run(actions.out);
  else if (key === '0') run(actions.actual);
});

// ---- files and text from outside

addEventListener('paste', async (e) => {
  if (e.target.closest?.(WRITES) && !e.target.closest('select')) return;
  const file = e.clipboardData.files[0];
  const text = e.clipboardData.getData('text/plain');
  if ((file || text.trim()) && tools.take(file ? { file } : { text })) return;
  if (file) openFile(file);
  else if (text.trim()) {
    if (!await mayGo('Replace them with the pasted text?')) return;
    openText(text, `pasted${pasted++ ? '-' + pasted : ''}.json`, false);
    map.focus({ preventScroll: true });
  }
});
// Files over the page: they open, or go to the tool that is open. Over a map one half of the page
// opens them and the other gives them to a tool that takes a second file.
let over = 0;
const hasFile = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
const aside = () => (state === 'map' && !tools.takes() ? toolList.find((t) => t.drop) : null);
const second = (e) => (narrow.matches ? e.clientY > innerHeight / 2 : e.clientX > innerWidth / 2);
addEventListener('dragenter', (e) => {
  if (!hasFile(e)) return;
  e.preventDefault();
  if (over++) return;
  const tool = aside();
  $('drop').replaceChildren(...(tool ? [el('span', { textContent: 'Open' }), el('span', { textContent: `${tool.drop} ${name}` })] : [el('span', { textContent: tools.takes() || 'Drop to open' })]));
  $('drop').hidden = false;
});
addEventListener('dragover', (e) => { if (hasFile(e)) { e.preventDefault(); $('drop').dataset.half = $('drop').children[1] ? (second(e) ? 2 : 1) : 0; } });
addEventListener('dragleave', (e) => { if (hasFile(e) && --over <= 0) { over = 0; $('drop').hidden = true; } });
addEventListener('drop', async (e) => {
  const tool = aside(), files = hasFile(e) ? [...e.dataTransfer.files] : [];
  over = 0;
  $('drop').hidden = true;
  if (!files.length) return;
  e.preventDefault();
  if (files.length > 1) both(files);
  else if (tool && second(e)) tools.open(tool.id, { file: files[0] });
  else if (!tools.take({ file: files[0] })) openFile(files[0]);
});
// Two files at once: the older one opens and the other goes to the tool that takes a second file.
async function both(files) {
  const tool = toolList.find((t) => t.drop), [a, b] = files.toSorted((x, y) => x.lastModified - y.lastModified);
  if (!tool) { openFile(files[0]); return; }
  tools.close(false);
  const end = app.on('document', (how) => { if (how !== 'open') return; end(); if (facts.ready && !facts.broken) tools.open(tool.id, { file: b }); else said(`${b.name} was not compared, because ${a.name} has a mistake.`, 8000); });
  if (!await openFile(a)) end();
}
addEventListener('beforeunload', (e) => { if (edited && !host) e.preventDefault(); });

if (keep.get('width')) sourceWidth(Number(keep.get('width')));
if (keep.get('source') && innerWidth > 860) showSource(true);
setState('empty');
begin();

// For measurements: moves the map from here once a frame, as a hand would, and answers when each
// frame was due on this side and drawn on the other.
async function trial(frames, move) {
  const page = [];
  ask({ t: 'log', on: true });
  for (let i = 0; i < frames; i++) {
    page.push(await new Promise(requestAnimationFrame));
    ask(move(i));
  }
  await new Promise(requestAnimationFrame);
  const drawn = atlas.next('log');
  ask({ t: 'log', on: false });
  return { page, map: (await drawn).frames };
}

const connect = hostHandle({
  app, bring, made,
  listen(it) { host = it; },
  saved() { edited = false; title(); },
  undo: () => actions.undo(), redo: () => actions.redo(),
  theme(to) { if (to === 'light' || to === 'dark') { choice = to; changeTheme(); } },
});

// `host` is for a program around this page, see host.js. The rest is for tests and measurements:
// send a message, or wait for one.
globalThis.atlas = { host: connect, ask, trial, open: openText, shop: (products) => shop(products, 5), next: (t) => new Promise((go) => { const f = ({ data }) => { if (data.t === t) { worker.removeEventListener('message', f); go(data); } }; worker.addEventListener('message', f); }) };
