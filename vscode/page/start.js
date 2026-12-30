// Runs inside the finished page of JSONGlide, before its own script, and ties it to VS Code. The page
// is used as it is: through `atlas.host`, its handle for programs around it, and by watching the
// messages between the page and its worker. The tests in test/web show whether a newer page still has
// everything that is used here.

import { Pieces } from '../src/pieces.js';
import { strong } from './contrast.js';
import { bytesAt, Sync, unitsAt } from './sync.js';

const code = acquireVsCodeApi();
const tell = (t, more) => code.postMessage({ t, ...more });
const pieces = new Pieces((m) => code.postMessage(m));
const $ = (id) => document.getElementById(id);

let page;                        // the handle of the page
let worker;
let mine = false;                // the message to the worker comes from here
let hush = false;                // the page only tidies up after a stray file
let guest = false;               // a tool shows a document of its own on the map, and the open one waits
let kind = null;                 // 'text' for a document of VS Code, 'large' for a file read directly
let empty = true;                // nothing was opened in the page yet, or the document has no letters
let facts = null;                // what the core last said about the text
let gone = false;                // the core stopped and nothing is open
let rescued = null;              // the text it had then
let length = 0;                  // bytes that were opened
let steps = 0;                   // changes in the history of the page
let dirty = false;

// ---- between the page and its worker

const post = Worker.prototype.postMessage;
Worker.prototype.postMessage = function (m, ...rest) {
  if (!worker) { worker = this; worker.addEventListener('message', ({ data }) => heard[data.t]?.(data)); }
  if (m.t === 'open' && hush) return;
  if (!mine) {
    // Another file was dropped or pasted, or a tool made one. It gets a tab of its own, or the
    // edits made in it would go into this document.
    if (m.t === 'open') { stray(m.data); return; }
    // The text is written and shown in VS Code.
    if (m.t === 'type') return;
    if (m.t === 'aim') { goTo(m.byte); return; }
    // One history for the text and the map. VS Code sees the keys by itself.
    if (m.t === 'history') { if (event?.type !== 'keydown' || kind === 'part') tell('step', { again: m.again }); return; }
  }
  if (m.theme && document.documentElement.dataset.contrast) m = { ...m, theme: strong(m.theme, document.documentElement.dataset.contrast === 'light') };
  post.call(this, m, ...rest);
};
const ask = (m, move = []) => { mine = true; try { worker.postMessage(m, move); } finally { mine = false; } };
const openHere = (bytes, name) => { length = bytes.byteLength; mine = true; try { page.open(bytes, name); } finally { mine = false; } };

function stray(data) {
  const bytes = new Uint8Array(data);
  const name = document.title.replace(/^• /, '').replace(/ – JSONGlide$/, '');
  // The page opens nothing in place of what it could not read.
  if (!bytes.length) tell('unread', { name });
  else pieces.send({ what: 'stray', name }, bytes.length, (a, b) => bytes.subarray(a, b));
  // The page now believes that file is open. It learns better, and the map stays as it is.
  queueMicrotask(() => { hush = true; try { page.open(new Uint8Array(0), document_.name); } finally { hush = false; } if (!dirty) page.saved(); ask({ t: 'find', text: '', scope: 0 }); drop(); });
}

// ---- the text of the map and the document

let document_ = null;            // { name, follow } of the document
let wanted;
const sync = new Sync({
  send: (edit) => tell('edit', edit),
  lost: (text) => tell('lost', { text }),
  want: () => { clearTimeout(wanted); wanted = setTimeout(() => sync.settle(), Math.min(1500, 60 + sync.doc.length / 20000)); },
  show(text) {
    if (empty) {
      if (text) { empty = false; openHere(new TextEncoder().encode(text), document_.name); } else sync.shown();
    } else ask({ t: 'type', text });
    blank(text);
  },
});
function blank(text) { if (!text) note('This document is empty', 'The map appears as soon as there is JSON in it.'); }

function note(title, more = '') { $('host-note').replaceChildren(Object.assign(document.createElement('h1'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: more })); }

function opened({ about, bytes }) {
  document_ = about;
  kind = about.kind;
  dirty = about.dirty;
  gone = false;
  rescued = null;
  steps = 0;
  document.body.dataset.kind = kind;
  if (kind === 'large') { empty = false; openHere(bytes.buffer, about.name); return; }
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  sync.open(text, about.version);
  empty = !text;
  blank(text);
  if (text) { sync.showing = 1; openHere(bytes.buffer, about.name); }
}

// Reading the text back takes a moment, so the changes of the map are taken in one after another.
let queue = Promise.resolve();
let storing = false;             // a value was accepted, its new text comes with the next message
let taking = 0;                  // changes that are being taken in
function edited(m) {
  const late = sync.showing > 0;
  storing = false;
  taking++;
  field();
  queue = queue.then(async () => {
    if (late) { sync.mapped('', true); return; }
    const blob = await page.bytes().catch(() => null);
    // When it has another size it is not the text this message was about. The next one brings it.
    if (gone || !blob || blob.size !== m.facts.bytes) return;
    sync.mapped(new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer()), false);
  });
  queue.then(() => { taking--; field(); });
}
const field = () => { if (kind && kind !== 'large') sync.hold(!$('inline').hidden || storing || taking > 0); };

let fault = null;
const heard = {
  document(m) {
    guest = m.how === 'guest';
    if (guest) { selected = null; tell('left'); }
    if (guest || m.how === 'back' || m.how === 'wrap') return;
    facts = m.facts;
    fault = m.fault ?? null;
    if (kind === 'large') {
      if (m.how !== 'open' && facts.undo > steps && !stepping) { dirty = true; tell('edited'); }
      stepping = 0;
      steps = facts.undo;
    } else if (m.how === 'open' || (m.how === 'type' && sync.showing)) sync.shown();
    else edited(m);
    if (m.how !== 'open') return;
    // The page must have the very text of the document, or its edits would land somewhere else.
    if (kind !== 'large' && facts.bytes !== length) { gone = true; note('This text cannot be shown', 'The page read it in another format.'); document.body.dataset.state = 'empty'; tell('crash', {}); return; }
    tell('opened');
  },
  selection(m) {
    if (guest) return;
    selected = m.value < 0 ? null : m;
    if (!selected) { tell('left'); return; }
    // `show` is true when a person went there, and not when a change of the text moved it.
    if (m.show === true && m.source && kind !== 'large' && document_.follow) point('show');
  },
  accepted() { storing = true; },
  crash(m) { gone = true; rescued = dirty ? m.kept : null; tell('crash', { kept: Boolean(rescued?.size) }); },
};
let stepping = 0;
let selected = null;

// ---- from a value to its line and back

function point(t) {
  if (fault) goTo(facts.byte);
  else if (selected) goTo(selected.keyEnd > selected.keyStart ? selected.keyStart : selected.start, t, selected.end);
  else tell(t);
}
function goTo(from, t = 'go', to = from) {
  if (kind === 'large') { place(from).then((where) => tell(t, where)); return; }
  const units = (byte) => sync.place(unitsAt(sync.map, byte, facts.bytes));
  tell(t, { version: sync.version, at: units(from), to: units(to) });
}
// Line and letter of a byte, for a file that is too large for one text.
async function place(byte) {
  const blob = await page.bytes(), step = 8e6;
  let line = 0, start = 0;
  for (let at = 0; at < byte; at += step) {
    const some = new Uint8Array(await blob.slice(at, Math.min(byte, at + step)).arrayBuffer());
    for (let i = some.indexOf(10); i >= 0; i = some.indexOf(10, i + 1)) { line++; start = at + i + 1; }
  }
  return { line, letter: byte - start > 1e6 ? 0 : (await blob.slice(start, byte).text()).length };
}
function look({ at, version, show }) {
  if (guest && show === 1) return;
  if (kind === 'large' || !facts?.ready || facts.broken || !sync.calm || version !== sync.version) return;
  alone();
  ask({ t: 'caret', row: 0, bytes: bytesAt(sync.map, at, facts.bytes), show });
}

// Puts the open document back on the map, when somebody wants something of it.
const alone = () => { if (guest) ask({ t: 'unmark' }); };

// ---- VS Code tells

const does = {
  piece(m) { const whole = pieces.take(m); if (whole) opened(whole); },
  more(m) { pieces.take(m); },
  change(m) { if (!document_) return; if (gone) { tell('ready'); return; } sync.changed(m.changes, m.version, m.own); },
  refused(m) { sync.refused(m.stale); },
  look,
  follow(m) { if (document_) document_.follow = m.on; },
  point() { point('go'); },
  step(m) { alone(); stepping = 1; ask({ t: 'history', again: m.again }); },
  async give(m) {
    try {
      const blob = gone ? rescued : await page.bytes();
      if (!blob?.size) throw new Error('The map is not open any more');
      await pieces.send({ what: 'text', id: m.id }, blob.size, async (a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer()));
    } catch (error) { tell('cannot', { id: m.id, text: error.message }); }
  },
  saved() { dirty = false; page.saved(); },
  note(m) { note(m.title, m.text); },
};
addEventListener('message', ({ data }) => does[data?.t]?.(data));

// ---- the look of VS Code

function theme() {
  const has = (name) => document.body.classList.contains(`vscode-${name}`);
  const light = has('light') || has('high-contrast-light');
  const root = document.documentElement;
  root.toggleAttribute('data-contrast', false);
  if (has('high-contrast')) root.dataset.contrast = light ? 'light' : 'dark';
  return light ? 'light' : 'dark';
}
try { localStorage.setItem('atlas.theme', theme()); localStorage.removeItem('atlas.source'); } catch { theme(); }
new MutationObserver(() => page?.theme(theme())).observe(document.body, { attributes: true, attributeFilter: ['class'] });

// ---- files that are dropped

// The page would open the older one and compare it with the other. Here each gets a tab of its own,
// one after the other.
let dropped = [], under = null;
function drop() {
  if (!dropped.length) return;
  const one = new DataTransfer();
  one.items.add(dropped.shift());
  under.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: one }));
}
addEventListener('drop', (e) => {
  const files = [...(e.dataTransfer?.files ?? [])];
  if (files.length < 2) return;
  e.preventDefault();
  e.stopPropagation();
  dropped = files;
  under = e.target;
  drop();
}, true);

// ---- keys and buttons that lead into VS Code

// The text has its own editor beside the map, so what opens the source of the page goes there.
const TEXT = '#toggle-source, #notice-go, #refused-go, #source-fault';
addEventListener('click', (e) => {
  // Files are opened by VS Code. A tool may still ask for a second one.
  if (e.target.id === 'file') { if (opens) e.preventDefault(); return; }
  if (!e.target.closest?.(TEXT)) return;
  e.preventDefault();
  e.stopPropagation();
  point('go');
}, true);
let opens = false;               // the key that opens a file was pressed just now
addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase(), writes = e.target.closest?.('input, textarea, select, [contenteditable]');
  // Undo in a field belongs to the field.
  if (mod && writes && (key === 'z' || key === 'y')) e.stopPropagation();
  if (mod && key === 'o') { opens = true; setTimeout(() => { opens = false; }); }
  // A choice or a tick keeps the focus after a click, and takes no letters.
  const letters = writes && !e.target.matches('[type="radio"], [type="checkbox"]');
  if (key === 's' && !mod && !e.altKey && !letters && !document.querySelector('dialog[open]')) { e.preventDefault(); e.stopPropagation(); point('go'); }
}, true);

const STOP = 'not saved';
addEventListener('unhandledrejection', (e) => { if (e.reason?.message === STOP) e.preventDefault(); });

// Called when the script of the page has run.
globalThis.jsonglideStart = () => {
  page = atlas.host({
    async save({ blob, name, kind: what }) {
      // The document itself has its own name. A list made of JSON Lines gets another.
      if (what === 'json' && name === document_.name) {
        if (kind !== 'large') { await queue; for (let i = 0; i < 40 && sync.flight; i++) await new Promise((go) => setTimeout(go, 50)); }
        tell('save');
        // VS Code saves and says so. The page must not say it before.
        throw new Error(STOP);
      }
      await pieces.send({ what: 'file', name }, blob.size, async (a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer()));
      throw new Error(STOP);
    },
  });
  const text = $('toggle-source');
  text.setAttribute('aria-label', 'Go to the text');
  text.removeAttribute('aria-pressed');
  text.dataset.tip = 'Go to the text';
  $('notice-go').textContent = $('refused-go').textContent = 'Go to the text';
  const say = $('keys').querySelectorAll('dd');
  for (const dd of say) if (dd.textContent === 'Show or hide the source') dd.textContent = 'Go to the text'; else if (dd.textContent === 'Save in the format of the file, open a file') dd.textContent = 'Save, open a file';
  $('map').append(Object.assign(document.createElement('div'), { id: 'host-note', className: 'sheet-in' }));
  note('');
  new MutationObserver(field).observe($('inline'), { attributes: true, attributeFilter: ['hidden'] });
  // Something in the page may still open its source, which would show an old text.
  new MutationObserver(() => { if (document.body.dataset.source === 'open') { $('toggle-source').onclick(); } }).observe(document.body, { attributes: true, attributeFilter: ['data-source'] });
  if (document.body.classList.contains('vscode-reduce-motion')) ask({ t: 'calm', on: true });
  tell('ready');
};
