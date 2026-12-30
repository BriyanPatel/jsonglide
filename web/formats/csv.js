const SEPARATORS = ['\t', ';', '|', ','];   // of two that fit equally well, the earlier one
const names = [[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], ['|', 'Pipe']];

// The separator that cuts the rows of a text most evenly. `sure` is from 0 to 1.
export function guess(text, whole) {
  let best = { separator: '', sure: 0, rows: 0 };
  for (const separator of SEPARATORS) {
    const rows = [];
    let cells = 1, start = true, filled = false;
    for (let k = 0; k < text.length; k++) {
      const c = text[k];
      if (c === '"' && start) {
        do { k = text.indexOf('"', k + 1); } while (k > 0 && text[k + 1] === '"' && ++k);
        if (k < 0) break;
        start = false; filled = true;
      } else if (c === separator) { cells++; start = filled = true; }
      else if (c === '\n' || c === '\r') { if (filled) rows.push(cells); cells = 1; start = true; filled = false; }
      else { start = false; filled = true; }
    }
    if (filled && (whole || !rows.length)) rows.push(cells);
    const times = new Map();
    for (const n of rows) times.set(n, (times.get(n) ?? 0) + 1);
    const [width, often] = [...times].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [1, 0];
    const sure = width > 1 ? often / rows.length : rows[0] > 1 ? 0.01 : 0;
    if (sure > best.sure) best = { separator, sure, rows: rows.length };
  }
  return best;
}

export const format = {
  id: 'csv', name: 'CSV', ends: ['csv', 'tsv', 'tab'], place: 20,
  save: 'CSV',
  // Several rows with the same number of cells. Lines such as `name: a, b` are more likely YAML.
  fits(head, whole) {
    if (/^\s*[[{<#%]|^\s*(- |[\w"' -]+:( |\r?$))/m.test(head.slice(0, 2000))) return 0;
    const { separator, sure, rows } = guess(head, whole);
    return sure === 1 && rows > (separator === ',' ? 2 : 1) ? 0.7 : 0;
  },
  options: [
    { id: 'separator', label: 'Separator', value: '', choices: [['', 'Recognised'], ...names] },
    { id: 'header', label: 'First row', value: '', choices: [['', 'Recognised'], ['yes', 'Names'], ['no', 'Values']] },
    { id: 'values', label: 'Numbers', value: 'safe', choices: [['safe', 'Where nothing is lost'], ['text', 'All as text'], ['all', 'All, and true, false, null']], about: 'Leading zeros, long numbers and dates stay text, because many programs would change them.' },
    { id: 'empty', label: 'Empty cells', value: 'text', choices: [['text', 'Empty text'], ['null', 'null'], ['out', 'Left out']] },
    { id: 'trim', label: 'Leave out spaces around cells', value: false },
    { id: 'quotes', value: true },
  ],
  saving: [
    { id: 'rows', label: 'Rows from', value: '', choices: [] },
    { id: 'separator', label: 'Separator', value: ',', choices: names },
    { id: 'nested', label: 'Nested values', value: 'objects', choices: [['objects', 'Columns, lists as JSON'], ['all', 'Columns, lists too'], ['json', 'JSON text in a cell']] },
    { id: 'null', label: 'null', value: 'empty', choices: [['empty', 'Empty cell'], ['word', 'The word null']] },
    { id: 'header', label: 'Names in the first row', value: true },
    { id: 'harmless', label: 'Put an apostrophe before formulas', value: false },
    { id: 'mark', label: 'Byte order mark', value: false, about: 'Excel needs it to show letters such as é.' },
    { id: 'line', value: '\n' },
    { id: 'back', value: false },
  ],
};
