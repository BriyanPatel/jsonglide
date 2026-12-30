// The line for the filter, the result as text or as a map, examples and what was used before. jq
// runs in a worker of its own, which keeps the document, so that each further filter is quick.

import { bytes, compact, count, el, finger, keep, narrow, several } from '../../bits.js';
import { without } from '../../formats.js';
import { hint } from './hints.js';

const COMPACT = 2, RAW = 1, LIST = 16;       // see jq.js
const LARGEST = narrow.matches || finger.matches ? 40e6 : 150e6;
const MEMORY = finger.matches ? 1.5 * 2 ** 30 : 4 * 2 ** 30;
const LETTERS = 300_000;         // shown of a result
const KEPT = 4e6;                // bytes of a result kept; more is made again when it is wanted
const WHOLE = 200e6;             // bytes of a result to save
const PAUSE = 300;               // milliseconds without a key before a filter runs
const PATIENCE = 1000;           // the least time a filter gets when another one waits
const QUICK = 2e6;               // up to this size an edit runs the filter again by itself
const USED = 30;                 // filters remembered

const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
const pause = () => performance.now();

export function open(panel, app) {
  let box = null;                // jq with the document: { own, ready, facts, took }
  let running = 0;               // when the filter that runs now has started
  let wanted = null, kill = 0;   // the next run, which waits for that one
  let turn = 0, soon = 0, late = 0;
  let last = null;               // the result that is shown
  let mapped = false;            // and it is on the map
  let tries = null, picking = false;
  let used = [], back = -1, draft = '';
  try { used = JSON.parse(keep.get('jq-used') ?? '[]').filter((f) => typeof f === 'string'); } catch { /* written by hand */ }

  // ---- what is on the panel

  const field = el('textarea', { className: 'jq-filter', rows: 1, placeholder: '.', 'aria-label': 'jq filter', spellcheck: false, autocapitalize: 'off', autocomplete: 'off', 'autocorrect': 'off', 'aria-describedby': 'jq-help' });
  const plain = el('input', { type: 'checkbox', onchange: () => run() }), short = el('input', { type: 'checkbox', onchange: () => run() });
  const each = el('select', { 'aria-label': 'What the filter runs on', onchange: () => run() }, ...[['0', 'On each line'], ['4', 'On all lines as a list (-s)'], ['8', 'On nothing, lines by input (-n)']].map(([value, textContent]) => el('option', { value, textContent })));
  const examples = el('button', { type: 'button', className: 'text jq-button', textContent: 'Examples', 'aria-expanded': 'false', 'aria-controls': 'jq-out', onclick: () => pick(!picking) });
  const form = el('form', { className: 'jq', onsubmit: (e) => { e.preventDefault(); run({ keep: true }); } },
    el('div', { className: 'jq-line' }, field, el('button', { className: 'text strong', textContent: 'Run' })),
    el('p', { id: 'jq-help', className: 'sr', textContent: 'It runs while you type. Enter runs it at once, Shift and Enter begins a new line. The arrow up brings back filters used before.' }),
    el('div', { className: 'jq-row' }, examples, each,
      el('label', { title: 'Text without quotes, as jq -r writes it' }, plain, 'No quotes ', el('code', { textContent: '-r' })),
      el('label', { title: 'Each result on one line, as jq -c writes it' }, short, 'One line ', el('code', { textContent: '-c' }))));
  const notes = el('div', { className: 'jq-notes' }), trouble = el('div', { className: 'jq-trouble', role: 'status' });
  const out = el('div', { className: 'jq-out', id: 'jq-out' });
  panel.front(form);
  panel.body.replaceChildren(trouble, notes, out);

  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight + 2}px`; };
  const write = (text) => { field.value = text; grow(); };
  field.oninput = () => { grow(); back = -1; clearTimeout(soon); clearTimeout(late); soon = setTimeout(() => run({ typed: true }), PAUSE); };
  field.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run({ keep: true }); return; }
    // As in a shell: up from the first line, down from the last one.
    const up = e.key === 'ArrowUp' && !field.value.slice(0, field.selectionStart).includes('\n'), down = e.key === 'ArrowDown' && back >= 0 && !field.value.slice(field.selectionEnd).includes('\n');
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !(up || down)) return;
    const to = back + (up ? 1 : -1);
    if (to >= used.length) return;
    e.preventDefault();
    if (back < 0) draft = field.value;
    back = to;
    write(to < 0 ? draft : used[to]);
    clearTimeout(soon);
    soon = setTimeout(() => run({ typed: true }), PAUSE);
  });

  function remember(filter) {
    used = [filter, ...used.filter((f) => f !== filter)].filter((f) => f.length < 4000).slice(0, USED);
    keep.set('jq-used', JSON.stringify(used));
  }

  // ---- jq in its worker

  function begin() {
    const own = app.work.own('tools/jq/alone.js'), since = pause(), mine = { own, facts: null, took: 0 };
    mine.ready = (async () => {
      const wasm = await app.parts.bytes('third_party/jq/jq.wasm');
      await own.ask('start', { wasm, most: MEMORY }, [wasm.buffer]);
      for (let from = 0, share = 0, end = false; !end;) {
        if (box !== mine) return;
        if (!running && turn) panel.busy('Giving the document to jq', share);
        const part = await app.work.start('tools/jq/work.js', 'piece', { from });
        if (box !== mine) return;
        mine.facts = await own.ask('feed', { text: part.text, last: part.last }, [part.text.buffer]);
        ({ next: from, last: end, share } = part);
      }
      mine.took = pause() - since;
    })();
    mine.ready.catch(() => {});
    return mine;
  }
  // Ends jq, whatever it does.
  function drop() {
    box?.own.end();
    box = null;
    quiet();
  }
  function quiet() {
    running = 0;
    clearTimeout(kill);
    kill = 0;
    clearTimeout(wait);
    panel.busy(null);
    panel.job = null;
    out.removeAttribute('aria-busy');
  }
  let wait = 0;
  function stop() { turn++; wanted = null; drop(); panel.say('Stopped'); }

  // Asks jq to run a filter. Answers nothing when something else came in between.
  async function ask(what, mine) {
    clearTimeout(wait);
    wait = setTimeout(() => { if (turn === mine && box?.took) panel.busy('Running'); }, 200);
    panel.job = { stop };
    try {
      box ??= begin();
      const here = box;
      await here.ready;
      if (turn !== mine || box !== here) return null;
      panel.busy(null);
      running = pause();
      const done = await here.own.ask('run', what);
      if (box !== here) return null;
      quiet();
      return done;
    } catch (error) {
      if (turn !== mine) return null;
      drop();
      if (error.stopped) return null;
      wrong([{ text: error.message }], what.filter, error.fault?.over ? 'Try it on a part of the document, or with a filter that gives less.' : '');
      return null;
    }
  }

  // ---- running

  async function run({ typed = false, keep: worth = false } = {}) {
    clearTimeout(soon);
    clearTimeout(late);
    const filter = field.value, facts = app.facts();
    if (!facts?.ready || facts.broken) return;
    if (running) {
      // It cannot be asked to stop, and a new jq has to read the whole document again. So it gets a
      // moment to come to its end.
      wanted = { typed, keep: worth };
      kill ||= setTimeout(() => { drop(); next(); }, Math.max(0, running + Math.max(PATIENCE, box.took) - pause()));
      return;
    }
    const mine = ++turn;
    if (!filter.trim()) { wrong([]); clear(); pick(true); return; }
    out.setAttribute('aria-busy', 'true');
    const how = (plain.checked ? RAW : 0) | (short.checked ? COMPACT : 0) | (facts.lines ? Number(each.value) : 0);
    const done = await ask({ filter, how, most: KEPT, whole: false }, mine);
    if (done && turn === mine && !wanted) {
      if (!done.good && typed) late = setTimeout(() => wrong(done.troubles, filter), 600);
      else { if (worth && done.good) remember(filter); result(done, filter, how); }
    }
    next();
  }
  function next() { if (!wanted || running) return; const now = wanted; wanted = null; run(now); }

  // ---- the result

  function wrong(all, filter = '', advice = all.length ? hint(all[0].text, filter) : '', more = 0) {
    const lines = app.facts()?.lines && each.value === '0';
    const say = (t) => `${t.text.replace(/\n?jq: \d+ compile errors?$/, '').replace(/^jq: error: /gm, '').trimEnd()}${lines && t.input >= 0 && t.kind === 'failed' ? `\nat $[${t.input}]` : ''}`;
    const said = all.filter((t) => !/^jq: \d+ compile errors?$/.test(t.text)), some = said.slice(0, 3);
    more += said.length - some.length;
    trouble.replaceChildren(...some.map((t) => el('pre', { textContent: say(t) })), ...(more ? [el('p', { textContent: `and ${count(more)} more` })] : []), ...(advice ? [el('p', { className: 'jq-hint' }, ...advice.split('`').map((part, i) => (i % 2 ? el('code', { textContent: part }) : part)))] : []));
    if (all.length) out.setAttribute('aria-busy', 'true');
  }

  function clear() { last = null; panel.say(''); panel.acts([]); notes.replaceChildren(); out.replaceChildren(); out.removeAttribute('aria-busy'); unmap(); }

  function result(done, filter, how) {
    wrong(done.troubles, filter, undefined, done.more);
    if (!done.good) { panel.say(''); return; }
    last = { filter, how, ...done };
    pick(false);
    out.removeAttribute('aria-busy');
    changes(filter);
    const { results, text, cut, ended } = done, failed = done.troubles.length > 0;
    panel.say(results || !failed ? `${ended ? '' : 'More than '}${results ? several(results, 'result') : 'No result'}${results && !cut ? `, ${bytes(text.length)}` : ''}` : '');
    const parts = [];
    if (done.notes.length) parts.push(el('pre', { className: 'jq-said', 'aria-label': 'Messages of debug and stderr', textContent: done.notes.join('\n') }));
    if (results) {
      const whole = decoder.decode(text.subarray(0, LETTERS * 4)).replace(/\n$/, ''), shown = whole.length > LETTERS ? whole.slice(0, LETTERS).replace(/[\ud800-\udbff]$/, '') : whole;
      parts.push(el('pre', { className: 'tool-code', tabIndex: 0, 'aria-label': 'Result', textContent: shown }));
      if (cut || shown !== whole) parts.push(el('p', { className: 'tool-cut', textContent: `The first ${count(shown.length)} letters are shown.${ended ? ' Copy, Save and the map take all.' : ' This filter gives very much, perhaps without end.'}` }));
    } else if (!failed) parts.push(el('div', { className: 'tool-empty' }, el('strong', { textContent: 'Nothing came out' }), el('span', { textContent: 'jq understood the filter, but it gives no result for this document. A select may have left everything out.' })));
    out.replaceChildren(...parts);
    acts();
    if (mapped) { if (results) map(); else if (!failed) { unmap(); acts(); } }
  }

  // What jq itself does to this document, told once a filter has run.
  function changes(filter) {
    const f = box?.facts;
    if (!f) return;
    const all = [], { repeats } = app.facts();
    if (repeats) all.push(`${several(repeats, 'repeated key is', 'repeated keys are')} left out: of keys with the same name in an object, jq keeps only the last.`);
    if (f.lost) all.push(`${several(f.lost, 'number is', 'numbers are')} too large for jq, which puts 1.797…e+308 in ${f.lost === 1 ? 'its' : 'their'} place.`);
    if (f.halves) all.push(`${several(f.halves, 'half of a letter', 'halves of letters')} (\\ud83d without its pair) ${f.halves === 1 ? 'becomes' : 'become'} \ufffd.`);
    if (f.rounded) all.push(`${several(f.rounded, 'number has', 'numbers have')} more than 17 digits. jq passes ${f.rounded === 1 ? 'it' : 'them'} on as written, but rounds when it calculates.`);
    if (f.rewritten) all.push(`${several(f.rewritten, 'number gets', 'numbers get')} another form with the same value, such as 1E+5 for 1e5.`);
    if (/local/.test(filter)) all.push('Local time is UTC here.');
    const list = all.map((textContent) => el('p', { textContent }));
    const was = notes.querySelector('details')?.open ?? false;
    notes.replaceChildren(...(list.length < 2 ? list : [el('details', { open: was }, el('summary', { textContent: `jq changes ${count(list.length)} things in this document` }), ...list)]));
  }

  function acts() {
    const leave = { label: narrow.matches ? 'Back' : 'Back to the document', strong: true, run: () => { unmap(); acts(); } };
    if (!last?.results) { panel.acts(mapped ? [leave] : []); return; }
    const save = { label: 'Save', run: saveIt }, copy = { label: 'Copy', run: copyIt };
    panel.acts(mapped
      ? [leave, { label: narrow.matches ? 'Open' : 'Open as a document', run: openIt }, copy, save]
      : [{ label: 'Show as a map', strong: true, run: () => map() }, copy, save]);
  }

  // All of the result, as it is shown or as one piece of JSON. Runs the filter again when that is
  // needed. Answers nothing when it is too large, and says so.
  async function all(json) {
    if (running || !last) return null;
    const { filter, how, results, text, cut } = last, one = results === 1 && !(how & RAW);
    if (!cut && (!json || one)) return text;
    const mine = ++turn, done = await ask({ filter, how: json ? (how & ~RAW) | (one ? 0 : LIST) : how, most: WHOLE, whole: true }, mine);
    if (!done || turn !== mine) return null;
    if (!done.cut) return done.text;
    wrong([{ text: `The result is larger than ${bytes(WHOLE)}` }], '', 'Write a filter that gives less, for example with `limit(1000; …)` or `.[:1000]`.');
    out.removeAttribute('aria-busy');
    return null;
  }

  const called = () => `${without(app.name() || 'untitled.json')}-jq`;
  async function copyIt() { const text = await all(false); if (text) { remember(last.filter); app.copy(decoder.decode(text).replace(/\n$/, ''), 'Copied'); } }
  async function saveIt() {
    const text = await all(false);
    if (!text) return;
    remember(last.filter);
    const { how, results } = last, ends = how & RAW ? 'txt' : results === 1 ? 'json' : how & COMPACT ? 'jsonl' : 'txt';
    app.save({ name: `${called()}.${ends}`, kind: 'tool', blob: new Blob([text], { type: ends === 'txt' ? 'text/plain' : 'application/json' }) });
  }
  async function map() {
    const mine = last, text = await all(true);
    if (!text || last !== mine) return;
    const done = await panel.work('show', { text: text.slice().buffer }, { text: 'Drawing the map' }).then(() => true);
    if (!done || last !== mine) return;
    said();
    if (!app.guest()) return;
    remember(mine.filter);
    mapped = true;
    acts();
  }
  const said = () => { if (last) panel.say(`${last.ended ? '' : 'More than '}${several(last.results, 'result')}${last.results > 1 ? ' as one list on the map' : ' on the map'}`); };
  function unmap() { if (!mapped) return; mapped = false; app.work.start('tools/jq/work.js', 'back', {}, { doc: false }).catch(() => {}); }
  async function openIt() {
    const text = await all(true);
    if (!text) return;
    const { filter } = last;
    if (!await app.open(text.slice().buffer, `${called()}.json`)) return;
    remember(filter);
    write('');
  }

  // ---- examples

  function pick(on) {
    if (on === picking && on) { if (!tries) fetch(); return; }
    picking = on;
    examples.setAttribute('aria-expanded', String(on));
    out.classList.toggle('jq-hidden', on);
    list.hidden = !on;
    if (on) { choose(); if (!tries) fetch(); }
  }
  const list = el('div', { className: 'jq-pick', hidden: true });
  out.after(list);
  async function fetch() {
    try { tries = await app.work.start('tools/jq/work.js', 'examples'); choose(); } catch { /* the document has changed; it asks again */ }
  }
  const choice = ({ say, filter }) => el('button', { type: 'button', className: 'jq-example', onclick: () => { write(filter); run(); if (!finger.matches) field.focus(); } }, ...(say ? [el('span', { textContent: say })] : []), el('code', { textContent: filter }));
  let chosen = null;
  function choose() {
    if (!picking) return;
    const groups = [['From this document', [...(chosen ? [{ say: 'The value selected on the map', filter: chosen }] : []), ...(tries ?? [])].map(choice)], ['Used before', used.map((filter) => choice({ filter }))]];
    list.replaceChildren(...groups.filter(([, all]) => all.length).map(([title, all]) => el('section', {}, el('h3', { textContent: title }), ...all)),
      ...(used.length ? [el('p', { className: 'jq-forget' }, 'Kept only in this browser. ', el('button', { type: 'button', className: 'text jq-button', textContent: 'Forget them', onclick: () => { used = []; keep.set('jq-used', '[]'); choose(); field.focus(); } }))] : []));
  }
  const onSelection = async (value) => {
    if (app.guest()) return;
    const mine = value?.value;
    try { chosen = mine > 0 ? await app.work.start('tools/jq/work.js', 'way', { value: mine }) : null; } catch { chosen = null; }
    choose();
  };
  const off = app.on('selection', onSelection);

  // ---- the document

  function fresh() {
    const facts = app.facts();
    each.hidden = !facts.lines;
    tries = null;
    if (facts.bytes <= LARGEST) { form.hidden = false; return true; }
    turn++;
    form.hidden = true;
    clear();
    wrong([]);
    pick(false);
    out.replaceChildren(el('div', { className: 'tool-empty' }, el('strong', { textContent: 'This document is too large for jq here' }), el('span', { textContent: `jq keeps its own copy in memory, which takes about 12 times the size of the file. The limit is ${bytes(LARGEST)}, and this one has ${bytes(facts.bytes)}.` })));
    return false;
  }

  function changed(how) {
    turn++;
    wanted = null;
    drop();
    const facts = app.facts();
    if (how === 'open') { mapped = false; panel.legend({}); if (fresh()) { if (field.value.trim()) run(); else { clear(); wrong([]); pick(true); } } onSelection(app.selection()); return; }
    if (facts?.ready && !facts.broken) fresh();
    if (picking) { choose(); fetch(); }
    if (!last) return;
    panel.acts([]);
    out.setAttribute('aria-busy', 'true');
    if (facts?.ready && !facts.broken && facts.bytes < QUICK) { clearTimeout(soon); soon = setTimeout(() => run(), PAUSE); } else panel.stale();
  }

  grow();
  if (fresh()) { pick(true); onSelection(app.selection()); if (!finger.matches && !compact.matches) requestAnimationFrame(() => panel.focus(field)); }
  return { run, changed, close() { turn++; off(); clearTimeout(soon); clearTimeout(late); drop(); } };
}
