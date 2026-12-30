// A tool with a field, a result as a list, and marks on the map.
import { el, several } from '../../bits.js';

export function open(panel) {
  const field = el('input', { type: 'text', value: '"', 'aria-label': 'Letters to look for' });
  const box = el('form', { className: 'mark-form', onsubmit: (e) => { e.preventDefault(); run(); } }, field, el('button', { className: 'text strong', textContent: 'Mark' }));
  const result = el('div', { className: 'mark-result' });
  panel.body.append(box);

  async function run() {
    const found = await panel.work('mark', { letters: field.value }, { text: 'Looking' });
    if (!found) return;
    panel.say(found.size ? `${several(found.size, 'value')} found` : 'Nothing found');
    panel.legend(found.counts);
    if (!found.size) { panel.empty('No value has these letters', 'Try fewer letters.'); panel.body.prepend(box); return; }
    panel.list({ label: 'Values', size: found.size, row: (i) => ({ mark: found.rows[i].mark, line: found.rows[i].path, note: found.rows[i].text }), pick: (i) => found.rows[i].value });
    panel.body.prepend(box);
  }
  run();
  return { run };
}
