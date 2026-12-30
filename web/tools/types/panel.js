// Shows the types of the document or of a value in a language, with a few choices.

import { el, keep, narrow, several } from '../../bits.js';
import { without } from '../../formats.js';

const LANGUAGES = [
  { id: 'typescript', name: 'TypeScript', option: 'style', label: 'Write type in place of interface', value: false, words: 'export interface type', own: 'string number boolean null unknown Record' },
  { id: 'go', name: 'Go', option: 'pointers', label: 'Pointers for what can be missing or null', value: true, words: 'package import type struct map', own: 'string int64 uint64 float64 bool any json' },
  { id: 'rust', name: 'Rust', option: 'enums', label: 'Enums for mixed values', value: true, words: 'use pub struct enum type', own: 'String Vec Option HashMap Box i64 u64 f64 bool' },
  { id: 'kotlin', name: 'Kotlin', option: 'always', label: 'Write out the JSON name of every field', value: false, words: 'import data class val value typealias object override fun as null', own: 'String List Map Long ULong Double Boolean' },
];

// Pieces of the text with a class each. What it does not know stays plain.
function colours(language) {
  const list = (text) => text.split(' ').join('|');
  const know = new RegExp(`(//.*|/\\*\\*.*?\\*/)|(${language.id === 'go' ? '`[^`\\n]*`|' : ''}"(?:[^"\\\\\\n]|\\\\.)*")|(#\\[\\w+|@\\w+)|(?<![\\w#.$\`])(?:(${list(language.words)})(?![\\w$\`]|\\??:)|(${list(language.own)}|\\p{Lu}[\\p{L}\\p{Nd}]*)(?![\\w$]|\\??:))`, 'gu');
  const names = ['note', 'text', 'word', 'word', 'type'];
  return (text) => {
    const out = [];
    let from = 0;
    for (const m of text.matchAll(know)) {
      if (m.index > from) out.push(text.slice(from, m.index));
      out.push(el('span', { className: `c-${names[m.slice(1).findIndex((x) => x !== undefined)]}`, textContent: m[0] }));
      from = m.index + m[0].length;
    }
    return [...out, text.slice(from)];
  };
}

export function open(panel, app) {
  let language = LANGUAGES.find((l) => l.id === keep.get('types')) ?? LANGUAGES[0], found = null, wait = 0;
  const chosen = Object.fromEntries(LANGUAGES.map((l) => [l.id, l.value]));
  const tick = (label, value, then) => { const box = el('input', { type: 'checkbox', checked: value, onchange: () => then(box.checked) }), text = el('span', { textContent: label }); return { box, text, row: el('label', { className: 'types-tick' }, box, text) }; };

  const which = el('div', { className: 'switch types-in', role: 'radiogroup', 'aria-label': 'Language' }, ...LANGUAGES.map((l) => el('label', {}, el('input', { type: 'radio', name: 'types-language', value: l.id, checked: l === language, onchange: () => { language = l; keep.set('types', l.id); own(); put(); } }), el('span', { textContent: l.name }))));
  const from = el('select', { id: 'types-from', onchange: () => run() }, el('option', { value: 'all', textContent: 'The whole document' }), el('option', { value: 'one', textContent: 'The selected value' }));
  const name = el('input', { type: 'text', id: 'types-name', autocomplete: 'off', spellcheck: false, maxLength: 80, oninput: () => { clearTimeout(wait); wait = setTimeout(put, 200); } });
  const maps = tick('Many similar keys are a dictionary', true, () => run()), special = tick('', false, (on) => { chosen[language.id] = on; put(); });
  const own = () => { special.text.textContent = language.label; special.box.checked = chosen[language.id]; };
  own();
  const form = el('div', { className: 'types-form' }, which,
    el('details', { open: !narrow.matches }, el('summary', { textContent: 'Choices' }), el('div', { className: 'types-more' },
      el('div', { className: 'types-row' }, el('label', { htmlFor: 'types-from', textContent: 'Made from' }), from),
      el('div', { className: 'types-row' }, el('label', { htmlFor: 'types-name', textContent: 'Type name' }), name), maps.row, special.row)));
  const notes = el('ul', { className: 'types-notes' }), result = el('div', { className: 'types-result' });
  panel.body.append(form, notes, result);

  // Reads the document. A choice of language or name needs only `put`.
  async function run() {
    const value = from.value === 'one' ? app.selection()?.value : 0;
    found = null;
    if (value === undefined) {
      panel.job?.stop();
      panel.say('');
      panel.acts([]);
      notes.replaceChildren();
      result.replaceChildren(el('div', { className: 'tool-empty' }, el('strong', { textContent: 'No value is selected' }), el('span', { textContent: 'Select one on the map, and its types appear here.' })));
      return;
    }
    const got = await panel.work('look', { root: value, file: without(app.name() ?? ''), dictionaries: maps.box.checked }, { text: 'Reading' });
    if (!got) return;
    found = got;
    await put();
  }
  async function put() {
    if (!found) return;
    const { model, facts, title } = found, on = chosen[language.id];
    const made = await panel.work('write', { model, facts, language: language.id, options: { title: name.value.trim() || title, [language.option]: language.option === 'style' ? (on ? 'type' : 'interface') : on } }, { text: 'Writing' });
    if (!made) return;
    if (!name.value.trim()) name.placeholder = made.first;
    panel.say(`${several(made.types, 'type')} from ${several(facts.values, 'value')}`);
    notes.replaceChildren(...made.notes.map((n) => el('li', { textContent: n })));
    panel.code(made.text, { name: made.file, label: `Types in ${language.name}`, into: result, colour: colours(language) });
  }
  const off = app.on('selection', (value, fresh) => { if (from.value === 'one' && (fresh || !value)) run(); });
  run();
  // Another document has other values and another name. After an edit a person decides.
  function changed(how) {
    if (how !== 'open') { panel.stale(); return; }
    clearTimeout(wait);
    from.value = 'all';
    name.value = name.placeholder = '';
    run();
  }
  return { run, changed, close() { clearTimeout(wait); off(); } };
}
