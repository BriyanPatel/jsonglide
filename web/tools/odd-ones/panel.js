// The findings as a list of sentences, each with the first places. `Show all` turns the panel into
// the list of one of them, and the marks on the map are then only those.

import { count, el, several } from '../../bits.js';

const ALL = 5000;                // places listed for one finding
const plain = (line) => line.map((part) => part.code ?? part).join('');
const said = (line) => line.map((part) => (part.code === undefined ? part : el('code', { textContent: part.code })));

// All of it as plain text, for a message to whoever made the file.
const written = (found) => found.map((f) => [plain(f.line), ...(f.note ? [`  ${f.note}`] : []), ...f.examples.map((e) => `  ${e.path}  ${e.text}`), ...(f.values.length > f.examples.length ? [`  and ${count(f.values.length - f.examples.length)} more`] : []), ''].join('\n')).join('\n');

export function open(panel, app) {
  let result = null, back = 0, marking = null, runs = 0;

  async function run() {
    const mine = ++runs;
    result = null;
    panel.legend({});
    panel.acts([]);
    panel.body.replaceChildren();
    const found = await panel.work('check', {}, { text: 'Checking' });
    if (!found) { if (mine === runs) panel.acts([{ label: 'Check again', run }]); return; }
    result = found;
    findings();
  }

  const mark = (all) => { marking = app.work.start('tools/odd-ones/work.js', 'mark', { values: all.flatMap((f) => [...f.values]) }); marking.catch(() => {}); };
  // Every place once, however often it was told.
  const marked = (all) => { const once = new Set(); for (const f of all) for (const v of f.values) once.add(v); panel.legend(once.size ? { attention: once.size } : {}); mark(all); };

  function findings(focus) {
    const { found, total, values, groups, objects } = result;
    const compared = groups ? `${several(objects, 'similar object')} in ${several(groups, 'group')}` : '';
    panel.acts([]);
    marked(found);
    if (!found.length) {
      panel.say(`${several(values, 'value')} checked`);
      if (groups) panel.empty('Nothing looks wrong', `${compared} were compared. None of them stands out, no key is repeated, and all numbers are safe in JavaScript.`);
      else panel.empty('Nothing looks wrong', 'No key is repeated, and all numbers are safe in JavaScript. There is no list of similar objects here to compare: that takes 8 or more of a kind.');
      return;
    }
    panel.say(`${several(total, 'thing')} ${total === 1 ? 'stands' : 'stand'} out in ${several(values, 'value')}. That is unusual, not always wrong.${total > found.length ? ` The first ${count(found.length)} are shown.` : ''}`);
    const list = el('ol', { className: 'odd', 'aria-label': 'What stands out' }, ...found.map((f, k) => el('li', {},
      el('p', {}, ...said(f.line)),
      ...(f.note ? [el('p', { className: 'odd-note', textContent: f.note })] : []),
      ...f.examples.map((e) => el('button', { className: 'odd-place', onclick: (event) => go(event.currentTarget, e.value) }, el('b', { textContent: e.path }), el('span', { textContent: e.text }))),
      ...(f.values.length > f.examples.length ? [el('button', { className: 'odd-all', 'data-all': k, textContent: `Show all ${count(f.values.length)}`, onclick: () => places(f) })] : []))));
    panel.body.replaceChildren(list, el('button', { className: 'text odd-copy', textContent: 'Copy as text', onclick: () => app.copy(written(found), 'Copied') }));
    panel.body.scrollTop = back;
    if (focus) panel.focus(list.querySelector(`[data-all="${focus - 1}"]`));
  }

  function go(button, value) {
    for (const old of panel.body.querySelectorAll('[aria-current]')) old.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'true');
    app.show(value);
  }

  async function places(f) {
    back = panel.body.scrollTop;
    const { found } = result, rows = await panel.work('rows', { values: f.values.slice(0, ALL) }, { text: 'Listing' });
    if (!rows || !result) { if (result) panel.say(''); return; }
    const list = panel.list({ label: plain(f.line), size: rows.length, row: (i) => ({ mark: 'attention', line: rows[i].path, note: rows[i].text }), pick: (i) => rows[i].value });
    panel.body.prepend(el('div', { className: 'odd-one' }, el('p', {}, ...said(f.line)), ...(rows.length < f.values.length ? [el('p', { className: 'odd-note', textContent: `The first ${count(rows.length)} of ${count(f.values.length)} are listed. All are marked on the map.` })] : [])));
    panel.acts([{ label: 'Back to all findings', run: () => findings(found.indexOf(f) + 1) }]);
    marked([f]);
    panel.focus(list.box);
  }

  // A value edited on the map keeps its number, so the places still hold. After anything else they
  // may not, and go.
  function changed(how) {
    if (how === 'open') { back = 0; run(); return; }
    if (how !== 'map') { runs++; result = null; panel.legend({}); panel.acts([]); panel.say(''); panel.body.replaceChildren(); }
    panel.stale();
  }

  run();
  return { run, changed, close() { marking?.stop(); } };
}
