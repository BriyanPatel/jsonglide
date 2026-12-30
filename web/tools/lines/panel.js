// Goes to a line of a JSON Lines document by its number, and lists the lines that cannot be read.

import { count, el, several } from '../../bits.js';

export function open(panel, app) {
  let rows = new Uint32Array(0), why = {};
  const field = el('input', { type: 'text', inputMode: 'numeric', id: 'line-number', autocomplete: 'off', placeholder: '1' });
  const note = el('p', { className: 'line-note', role: 'status' });
  const form = el('form', { className: 'line-form' }, el('label', { htmlFor: 'line-number', textContent: 'Go to line' }), field, el('button', { className: 'text', textContent: 'Go' }), note);
  const reason = (i) => why[rows[i * 5 + 4]];

  form.onsubmit = async (e) => {
    e.preventDefault();
    const line = Number(field.value.replace(/[\s,.]/g, ''));
    if (!Number.isInteger(line) || line < 1) { note.textContent = 'Type the number of a line, from 1.'; return; }
    note.textContent = '';
    const at = await app.work.start('tools/lines/work.js', 'find', { line }).catch((error) => { if (!error.stopped) note.textContent = error.message; });
    if (!at) return;
    if (at.value >= 0) { app.show(at.value); return; }
    if (at.byte === undefined) { note.textContent = `The last line is ${count(at.total)}.`; return; }
    note.textContent = at.wrong >= 0 ? `Line ${count(line)} cannot be read: ${reason(at.wrong)}.` : `Line ${count(line)} is empty.`;
    app.place(at.wrong >= 0 ? rows[at.wrong * 5 + 3] : at.byte);
  };

  async function run() {
    const found = await panel.work('wrong', {}, { text: 'Looking' });
    if (!found) return;
    ({ rows, why } = found);
    const n = rows.length / 5, { items } = app.facts();
    if (n) {
      panel.say(`${several(n, 'line')} cannot be read. The file keeps ${n === 1 ? 'it' : 'them'}, but the map does not show ${n === 1 ? 'it' : 'them'}.`);
      panel.list({ label: 'Lines that cannot be read', size: n, row: (i) => ({ line: `Line ${count(rows[i * 5])}`, note: reason(i) }), pick: (i) => { app.place(rows[i * 5 + 3]); } });
    } else {
      panel.say('');
      panel.empty('Every line can be read', `The file has ${several(items, 'item')}, one on each line.`);
    }
    panel.body.prepend(form);
  }
  run();
  return { changed: run };
}
