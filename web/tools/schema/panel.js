// JSON Schema in two parts: check the document against a schema, or make a schema from it.

import { bytes, count, el, finger, narrow, several } from '../../bits.js';
import { formatOf, plainBytes, without } from '../../formats.js';

const LARGEST = 20e6;            // bytes of a schema
const LIVE = 400;                // milliseconds a check may take to be repeated after each edit
const DRAFTS = { 2020: '2020-12', 2019: '2019-09', 7: '7', 6: '6', 4: '4' };
const HOME = (d) => (d > 7 ? `https://json-schema.org/draft/${DRAFTS[d]}/schema` : `http://json-schema.org/draft-0${d}/schema#`);

// Stays while the page is open, so that the tool can be closed in between.
let schema = null;               // { name, text, more: [{ at, text }] }
let part = 'check';
const how = { formats: true, draft: 0 }, making = { required: true, open: true, values: false };

const isSchema = (name, text) => /\.schema\.json$/i.test(name) || /"\$schema"\s*:\s*"https?:\/\/json-schema\.org\//.test(text.slice(0, 5000)) || /^\s*\{\s*"(\$id|\$defs|definitions|\$ref|properties|allOf|anyOf|oneOf)"\s*:/.test(text);

export function open(panel, app) {
  let over = false, got = null, made = null, last = 0, waiting = 0, rule = -1;
  const body = el('div', { className: 'sch' });

  const pieces = el('div', { className: 'sch-parts', role: 'group', 'aria-label': 'What to do' }, ...[['check', 'Check'], ['make', 'Make a schema']].map(([id, label]) => el('button', { textContent: label, 'data-part': id, onclick: () => { if (part !== id) { part = id; begin(); } } })));
  // The button that was pressed may go with the old content, and the keys should not go with it.
  const put = (...what) => { const had = panel.box.contains(document.activeElement); body.replaceChildren(...what); panel.body.replaceChildren(pieces, body); if (had && !panel.box.contains(document.activeElement)) panel.focus(panel.box); };

  function begin() {
    clearTimeout(waiting);
    for (const b of pieces.children) b.setAttribute('aria-pressed', String(b.dataset.part === part));
    panel.error('');
    panel.say('');
    panel.legend({});
    panel.acts([]);
    got = made = null;
    app.ask({ t: 'unmark' });
    if (part === 'make') make(); else if (schema) check(); else choose();
  }

  // ---- a schema to check with

  async function choose(problem) {
    const field = el('textarea', { className: 'sch-paste', rows: 3, placeholder: 'Or paste a schema here', 'aria-label': 'Paste a schema here', spellcheck: false });
    const go = el('button', { className: 'text strong', textContent: 'Check with it', hidden: true, onclick: () => take({ text: field.value }) });
    field.addEventListener('paste', (e) => { const text = e.clipboardData.getData('text/plain'); if (text.trim() && !field.value) { e.preventDefault(); take({ text }); } });
    field.oninput = () => { go.hidden = !field.value.trim(); };
    const hint = el('div', { className: 'sch-hint' });
    panel.legend({});
    panel.acts([]);
    panel.say('');
    if (problem) panel.error(problem);
    put(el('div', { className: 'sch-choose' },
      el('p', { textContent: 'A JSON Schema says what a document may look like. Open one to see what does not fit.' }),
      el('button', { className: 'text strong big', textContent: 'Open a schema', onclick: () => app.choose((file) => take({ file })) }), field, go, hint,
      el('p', { className: 'sch-small' }, `${finger.matches ? '' : 'You can also drop its file on this page. '}It can be of `, el('span', { style: 'white-space:nowrap', textContent: 'draft 2020-12, 2019-09,' }), ' 7, 6 or 4. Nothing is fetched from the web.'), ...(schema ? [el('button', { className: 'text', textContent: 'Back', onclick: () => check() })] : [])));
    const about = await app.work.start('tools/schema/work.js', 'names', {}).catch(() => null);
    if (over || !hint.isConnected || !about?.says) return;
    if (about.draft) hint.append(el('p', { textContent: `${app.name() || 'This document'} is a schema itself.` }), el('button', { className: 'text big', textContent: `Check it by the rules of draft ${DRAFTS[about.draft]}`, onclick: () => { schema = { name: `Rules of draft ${DRAFTS[about.draft]}`, called: `the rules of draft ${DRAFTS[about.draft]}`, text: JSON.stringify({ $schema: HOME(about.draft), $ref: HOME(about.draft) }), more: [] }; how.draft = 0; check(); } }));
    else hint.append(el('p', {}, 'This document names its schema: ', el('code', { textContent: about.says }), '. JSONGlide does not fetch it. Download it and open it here.'));
  }

  // A schema from a button, the clipboard or a hand that lets go of it. `at` is the address of one
  // that was missing. What does not look like a schema opens as a document once there is a schema.
  async function take({ file, text, at }) {
    const name = file?.name ?? 'Pasted schema';
    try {
      if ((file?.size ?? text.length) > LARGEST) throw new Error(`it is ${bytes(file?.size ?? text.length)}. The limit for a schema is ${bytes(LARGEST)}`);
      if (file) {
        const data = plainBytes(await file.arrayBuffer()), format = formatOf(name, data);
        if (format?.id === 'yaml') {
          const read = await app.work.start('formats/yaml/work.js', 'read', { data, name, options: Object.fromEntries((format.options ?? []).map((o) => [o.id, o.value])) }, { doc: false, move: [data] });
          text = new TextDecoder().decode(read.json);
        } else text = new TextDecoder().decode(data);
      }
      if (over) return;
      if (at === undefined && (schema || part === 'make') && !isSchema(name, text)) { if (file) app.file(file); else app.pasted(text); return; }
      if (at !== undefined) schema.more = [...schema.more.filter((m) => m.at !== at), { at, name, text }]; else { schema = { name, text, more: [] }; how.draft = 0; }
      if (part === 'make') { part = 'check'; begin(); } else check();
    } catch (error) { if (!over) panel.error(`${name} could not be read: ${error.message}`); }
  }

  // ---- checking

  async function check(quiet) {
    clearTimeout(waiting);
    if (!quiet) { got = null; panel.legend({}); panel.acts([]); put(); }
    const { text, more, name } = schema, start = performance.now();
    const found = await panel.work('check', { text, more, name, ...how }, { text: 'Checking' });
    if (over || part !== 'check') return;
    if (!found) {
      if (!quiet) { put(head(null)); panel.acts([{ label: 'Check again', run: () => check() }]); }
      return;
    }
    last = performance.now() - start;
    // The rules may come in another order after an edit.
    const was = quiet && got?.rules[rule];
    got = found;
    rule = was ? got.rules.findIndex((r) => r.where === was.where && r.what === was.what) : -1;
    result(quiet);
  }

  // The schema, what is wrong with it, and what it needs.
  function head(found) {
    const notes = [];
    const note = (text, ...inside) => notes.push(el('div', { className: 'sch-note' }, el('p', { textContent: text }), ...inside));
    if (found) {
      if (found.missing.length) note(`${several(found.missing.length, 'schema')} that it refers to ${found.missing.length === 1 ? 'is' : 'are'} not here, and nothing is fetched. What depends on ${found.missing.length === 1 ? 'it' : 'them'} was not decided.`, ...found.missing.slice(0, 20).map(({ at, full }) => el('div', { className: 'sch-need' }, el('code', { textContent: at, title: at }), el('button', { className: 'text', textContent: 'Open its file', 'aria-label': `Open the file of ${at}`, onclick: () => app.choose((file) => take({ file, at: full })) }))), ...(found.missing.length > 20 ? [el('p', { textContent: `and ${count(found.missing.length - 20)} more` })] : []));
      if (found.wrongs) note(`The schema itself has ${several(found.wrongs, 'mistake')}. ${found.wrongs === 1 ? 'It was' : 'They were'} left out of the check.`, el('ul', {}, ...found.wrong.slice(0, 8).map(([where, what]) => el('li', {}, el('code', { textContent: where }), ` ${what}`))), ...(found.wrongs > 8 ? [el('p', { textContent: `and ${count(found.wrongs - 8)} more` })] : []));
      if (found.beside[0]) note(`In draft ${DRAFTS[found.draft]} nothing counts beside $ref, so what stands next to it in ${several(found.beside[0], 'place')} was not used, first at ${found.beside[1]}.`);
      if (found.repeats.length) note(`The schema has a key twice in one object: ${found.repeats.join(', ')}. The last one counts.`);
      const doubts = found.doubts.filter((d) => d !== 'a schema is missing');
      if (doubts.length) note(`Not everything could be decided: ${doubts.slice(0, 3).join('; ')}${doubts.length > 3 ? '; and more' : ''}.`);
      if (found.unknown.length) note(`Formats that are not known here were not checked: ${found.unknown.join(', ')}.`);
      if (found.dialects.length) note(`It says it follows ${found.dialects.join(', ')}, which is not known here. It was read as draft ${DRAFTS[found.draft]}.`);
    }
    const formats = el('input', { type: 'checkbox', checked: how.formats, onchange: () => { how.formats = formats.checked; check(); } });
    const draft = el('select', { onchange: () => { how.draft = Number(draft.value); check(); } }, el('option', { value: 0, textContent: 'Find out' }), ...[2020, 2019, 7, 6, 4].map((d) => el('option', { value: d, textContent: DRAFTS[d] })));
    draft.value = how.draft;
    const says = !!found?.says && !found.dialects.length;
    return el('div', { className: 'sch-head' },
      el('div', { className: 'sch-name' }, el('b', { textContent: schema.name, title: schema.name }), el('span', { textContent: found ? `Draft ${DRAFTS[found.draft]}${says || how.draft ? '' : ', a guess: it does not say'}${schema.more.length ? ` · ${several(schema.more.length, 'more file')}` : ''}` : '' }), el('button', { className: 'text', textContent: 'Change', 'aria-label': 'Choose another schema', onclick: () => choose() })),
      ...notes,
      el('details', { className: 'sch-more', open: head.open ?? false, ontoggle: (e) => { head.open = e.target.open; } }, el('summary', { textContent: 'Options' }),
        el('label', { className: 'choice' }, el('span', {}, 'Check formats', el('small', { textContent: 'Dates, e-mail and web addresses, where the schema asks for them' })), formats),
        ...(says ? [] : [el('label', { className: 'choice' }, el('span', { textContent: 'Draft of the schema' }), draft)])));
  }

  function result(quiet) {
    const { total, list, rules, values, items, missing, doubts, wrongs } = got, sure = !missing.length && !doubts.length && !wrongs;
    const was = quiet && body.querySelector('.list')?.scrollTop;
    const had = quiet && body.contains(document.activeElement) && document.activeElement.matches('.list');
    const all = items ? several(items, 'line') : several(values, 'value');
    if (!total) {
      panel.say(sure ? `It fits the schema. ${all} checked.` : 'No faults in what could be checked.');
      put(head(got), el('div', { className: 'tool-empty' }, el('span', { textContent: sure ? `Nothing in ${app.name() || 'the document'} goes against ${schema.called ?? schema.name}.` : 'Not everything could be checked. What is open is told above.' })));
      panel.acts([]);
      return;
    }
    panel.say(`${several(total, 'fault')} in ${all}.${list.length < total ? ` ${count(list.length)} are listed and marked: up to 2,000 of each rule, and 10,000 in all.` : ''}`);
    const rows = rule < 0 ? list : list.filter((f) => f.rule === rule);
    const about = el('div', { className: 'sch-now', hidden: true });
    const choice = rules.length > 1 ? el('select', { className: 'sch-rules', 'aria-label': 'Show the faults of one rule', onchange: () => { rule = Number(choice.value); result(); } }, el('option', { value: -1, textContent: `All ${count(rules.length)} rules (${count(total)})` }), ...rules.slice(0, 200).map((r, k) => el('option', { value: k, textContent: `${r.name ? `${r.name}: ` : ''}${r.what} (${count(r.n)})` }))) : null;
    if (choice) choice.value = rule;
    const tell = (f) => {
      const r = rules[f.rule];
      about.hidden = false;
      about.replaceChildren(el('p', {}, el('code', { textContent: f.path }), ` ${f.text}.`), ...(r.about ? [el('p', { textContent: `The schema says: ${r.about}` })] : []), el('p', { className: 'sch-small' }, 'Rule ', el('code', { textContent: r.where })));
    };
    const rest = panel.list({ label: 'Faults', size: rows.length, row: (i) => ({ mark: 'attention', line: rows[i].path, note: rows[i].text }), pick: (i) => {
      tell(rows[i]);
      // The list is lower now, and the row has to stay in view.
      const { box, high } = rest;
      box.scrollTop = Math.max(box.scrollTop, (i + 1) * high - box.clientHeight);
      return rows[i].value;
    } });
    // In the low sheet of a phone the faults come first.
    const found = [...(choice ? [choice] : []), rest.box, about];
    put(...(narrow.matches ? [...found, head(got)] : [head(got), ...found]));
    if (was) { rest.box.scrollTop = was; rest.paint(); }
    if (had) panel.focus(rest.box);
    panel.acts([{ label: 'Copy as text', run: () => app.copy(rows.map((f) => `${f.path}  ${f.text}`).join('\n') + (rows.length < total && rule < 0 ? `\nand ${count(total - rows.length)} more` : ''), 'Copied') }]);
  }

  // ---- making

  async function make() {
    const found = await panel.work('make', { ...making }, { text: 'Making a schema' });
    if (over || part !== 'make') return;
    if (!found) { panel.acts([{ label: 'Try again', run: () => make() }]); put(); return; }
    made = found;
    const name = `${without(app.name() || 'document')}.schema.json`, { text, notes, items } = made;
    const box = (key, label, small) => { const input = el('input', { type: 'checkbox', checked: making[key], onchange: () => { making[key] = input.checked; make.key = key; make(); }, 'data-key': key }); return el('label', { className: 'choice' }, el('span', {}, label, el('small', { textContent: small })), input); };
    panel.code(text, { name, type: 'application/schema+json', label: 'The schema' });
    const code = [...panel.body.children];
    put(el('div', { className: 'sch-choices' }, el('p', { textContent: `What all ${items ? 'lines have' : 'values have'} in common, in draft 2020-12.${notes.length ? ` ${notes.join(' ')}` : ''}` }),
      box('required', 'Require what is always there', 'Keys that no object of its kind lacks'), box('open', 'Allow other keys', 'Without this, a new key is a fault'), box('values', 'List values that repeat', 'Texts with 12 different values or fewer, such as a status')), ...code);
    if (make.key) { panel.focus(body.querySelector(`[data-key="${make.key}"]`)); make.key = null; }
    panel.acts([{ label: 'Copy', strong: true, run: () => app.copy(text, 'Copied') }, { label: 'Save', run: () => app.save({ name, kind: 'tool', blob: new Blob([text], { type: 'application/schema+json' }) }) }, { label: 'Check with it', run: () => { schema = { name, text, more: [] }; how.draft = 0; part = 'check'; begin(); } }]);
  }

  // ---- changes

  function changed(what) {
    clearTimeout(waiting);
    if (what === 'open') { if (part === 'check' && !schema) choose(); else begin(); return; }
    if (part === 'check' && !schema) return;
    // While typing a small document is checked again and again.
    if (part === 'check' && got && last < LIVE && !app.facts().broken) waiting = setTimeout(() => check(true), 250);
    else { panel.legend({}); panel.stale(); }
  }

  begin();
  return { run: () => (part === 'make' ? make() : schema ? check() : choose()), changed, take, says: 'Drop a schema, or another document', close() { over = true; clearTimeout(waiting); } };
}
