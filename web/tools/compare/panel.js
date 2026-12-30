// Compares the open document with a second one: choose it, then see both in one map, with a list of
// the differences and the old and the new value side by side.

import { $, bytes, count, el, finger, narrow, several, signOf, signs } from '../../bits.js';
import { formatOf, plainBytes, without } from '../../formats.js';
import { indent } from './indent.js';

const LARGEST = 200e6;           // bytes of both together
const BLOCK = 64;                // rows of the list fetched at once
const KINDS = { added: 1, removed: 2, changed: 4 };
const types = ['Null', 'True or false', 'True or false', 'Number', 'Text', 'List', 'Object'];
const icon = (d) => { const box = el('span', { className: 'icon-in' }); box.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`; return box.firstChild; };

export function open(panel, app) {
  let second = null;             // { name, data, size, format }; the data goes to the worker with the first comparison
  let turned = false;            // the open document is the new one
  let wish = { exact: false, by: 0, key: '' };
  let got = null;                // the last answer of the worker
  let on = new Set(Object.keys(KINDS));
  let ids = null, list = null, known = new Map(), detail = null;
  let now = -1;                  // the difference that is shown
  const sent = [];               // values the panel itself asked the map to select
  let working = false, over = false, runs = 0;
  const ask = (call, args) => app.work.start('tools/compare/work.js', call, args, { doc: false });
  const names = () => (turned ? [second.name, app.name() || 'untitled.json'] : [app.name() || 'untitled.json', second.name]);

  // ---- choosing

  function choose(problem) {
    got = null;
    now = -1;
    list = detail = null;
    panel.legend({});
    panel.acts([]);
    panel.say('');
    panel.error(problem ?? '');
    // There is nothing to run again.
    $('tool-stale').hidden = true;
    const there = app.facts()?.ready;
    const field = el('textarea', { className: 'cmp-paste', rows: 3, placeholder: 'Or paste JSON here', 'aria-label': 'Paste the second JSON here', spellcheck: false });
    field.addEventListener('paste', (e) => { const text = e.clipboardData.getData('text/plain'); if (text.trim()) { e.preventDefault(); take({ text }); } });
    field.oninput = () => { go.hidden = !field.value.trim(); };
    const go = el('button', { className: 'text strong', textContent: 'Compare', hidden: true, onclick: () => take({ text: field.value }) });
    const slot = (label, ...inside) => el('div', { className: 'cmp-slot' }, el('span', { textContent: label }), ...inside);
    const pick = (label, strong, then) => el('button', { className: strong ? 'text strong big' : 'text big', textContent: label, onclick: () => app.choose(then) });
    panel.body.replaceChildren(el('div', { className: 'cmp-choose' },
      ...(there
        ? [slot('Old', el('b', { textContent: app.name() || 'untitled.json' })), slot('New', pick('Choose the second file', true, (file) => take({ file }))), field, go]
        : [slot('Old', pick('Choose the old file', true, (file) => app.file(file))), slot('New', el('span', { className: 'cmp-wait', textContent: 'Comes after the old one' }))]),
      // Files cannot be dropped with a finger.
      el('p', { textContent: `${finger.matches ? '' : there ? 'You can also drop it on this page. ' : 'You can also drop two files on this page at once.'}${there ? 'Old and new can be swapped afterwards.' : ''}` })));
  }

  // A second file or a text, from the button, the clipboard or a hand that lets go of it.
  async function take({ file, text }) {
    if (!app.facts()?.ready) { if (file) app.file(file); else app.pasted(text); return; }
    const size = file ? file.size : text.length;
    if (size + app.facts().bytes > LARGEST) { panel.error(`Both together are ${bytes(size + app.facts().bytes)}. Two files can be compared up to ${bytes(LARGEST)} together.`); return; }
    const name = file ? file.name : 'pasted.json';
    try {
      let data = plainBytes(file ? await file.arrayBuffer() : new TextEncoder().encode(text).buffer), notes = [];
      const format = formatOf(file ? name : '', data);
      if (format && !format.native) {
        if (String(new Uint8Array(data, 0, Math.min(3, data.byteLength))) === '239,187,191') data = data.slice(3);
        const read = await panel.work('read', { data, name, options: Object.fromEntries((format.options ?? []).map((o) => [o.id, o.value])) }, { text: `Reading ${format.name}`, part: `formats/${format.id}/work.js`, doc: false, move: [data] });
        if (!read || over) return;
        data = read.json.slice().buffer;
        notes = read.notes ?? [];
      }
      if (over) return;
      second = { name, format, notes };
      turned = false;
      run({ data, lines: format?.native });
    } catch (error) { panel.error(`${name} could not be read: ${error.message}`); }
  }

  // ---- comparing

  async function run({ data, lines, swap = false, again = !data && !swap } = {}) {
    if (!second) { choose(); return; }
    working = true;
    const turn = ++runs;
    const done = await panel.work('compare', { data, lines, swap, again, ...wish }, { text: 'Comparing', move: data ? [data] : [] });
    if (over || turn !== runs) return;
    working = false;
    // Stopped half way, or it went wrong: neither the old result nor a new one is there.
    if (!done) { second = null; choose($('tool-error').textContent); ask('back'); return; }
    if (done.bad) {
      const { line, column, text, second: its } = done.bad, name = its ? second.name : app.name();
      second = null;
      choose(`${name} could not be read. Line ${count(line)}, column ${count(column)}: ${text}`);
      return;
    }
    got = done;
    turned = done.turned;
    known = new Map();
    result();
  }

  const keyed = ['id', '_id', 'uuid', 'key', 'name'];
  function notes() {
    const f = got.facts, out = [];
    const by = [...keyed.map((k) => [k, f[k]]), [wish.key, f.asked]].filter(([, n]) => n);
    if (by.length) out.push(`Items are matched by ${by.map(([k, n]) => `${k} in ${several(n, 'list')}`).join(', ')}.`);
    if (f.without) out.push(`${several(f.without, 'list lacks', 'lists lack')} ${wish.key} in some item, or has it twice. There the order counts.`);
    if (f.moved) out.push(`${several(f.moved, 'item')} moved within ${f.moved === 1 ? 'its' : 'their'} list. That is not counted as a change.`);
    if (f.rewritten) out.push(`${several(f.rewritten, 'number is', 'numbers are')} written differently but equal, the first at ${got.written}.`);
    got.wrong.forEach((n, i) => { if (n >= 0) out.push(`${i ? second.name : app.name()} is compared as one list, with an item for each line.${n ? ` ${several(n, 'broken line is', 'broken lines are')} left out.` : ''}`); });
    for (const t of second.notes) out.push(`${second.name}: ${t}`);
    return out;
  }

  function options() {
    const list = el('select', { 'aria-label': 'Match list items' }, el('option', { value: '0', textContent: 'By id, key or name' }), el('option', { value: '2', textContent: 'By their order only' }), ...got.keys.map((k) => el('option', { value: `=${k}`, textContent: `By ${k === '' ? '""' : k}` })));
    list.value = wish.by === 1 ? `=${wish.key}` : String(wish.by);
    list.onchange = () => { wish = { ...wish, by: list.value[0] === '=' ? 1 : Number(list.value), key: list.value[0] === '=' ? list.value.slice(1) : '' }; run({ again: false }); };
    const exact = el('input', { type: 'checkbox', checked: !wish.exact, onchange: () => { wish = { ...wish, exact: !exact.checked }; run({ again: false }); } });
    return el('div', { className: 'cmp-options' },
      el('label', {}, el('span', { textContent: 'Match list items' }), list),
      el('label', {}, el('span', { textContent: '1.0 and 1 are the same number' }), exact),
      ...[...notes(), 'The order of keys in an object does not count.'].map((t) => el('p', { textContent: t })));
  }

  function result() {
    const [old, fresh] = names(), { facts } = got;
    const heads = el('div', { className: 'cmp-names' },
      el('span', { textContent: 'Old' }), el('b', { textContent: old, title: old }), el('span', { textContent: 'New' }), el('b', { textContent: fresh, title: fresh }),
      el('button', { className: 'icon', 'aria-label': 'Swap old and new', 'data-tip': 'Swap old and new', onclick: () => run({ swap: true }) }, icon('M6.500 16V4.500M3.500 7.500l3-3 3 3M13.500 4v11.500M10.500 12.500l3 3 3-3')));
    const more = [{ label: 'Another file', run: () => { second = null; choose(); ask('back'); } }];
    if (!facts.size) {
      panel.empty('No differences', `Both files hold the same data.${facts.moved ? ' Some items of lists are in another place.' : ''}${facts.rewritten ? ' Some numbers are only written differently.' : ''}`);
      panel.body.prepend(heads);
      panel.body.append(options());
      panel.acts(facts.moved ? [{ label: 'Save patch', run: savePatch }, ...more] : more);
      return;
    }
    if (!Object.keys(KINDS).some((k) => on.has(k) && facts[k])) on = new Set(Object.keys(KINDS));
    const chips = el('div', { className: 'cmp-kinds', role: 'group', 'aria-label': 'Show' }, ...Object.keys(KINDS).map((k) => el('button', {
      'data-mark': k, 'aria-pressed': String(on.has(k)), disabled: !facts[k],
      onclick: (e) => { if (on.has(k)) on.delete(k); else on.add(k); e.currentTarget.setAttribute('aria-pressed', String(on.has(k))); ask('mark', { names: [...on] }); fill(); },
    }, signOf(k, ''), el('b', { textContent: count(facts[k]) }), ` ${signs[k].toLowerCase()}`)));
    const step = (label, key, d, by) => el('button', { className: 'icon', 'aria-label': label, 'data-tip': label, 'data-key': key, onclick: () => go(by) }, icon(d));
    detail = { place: el('span', { className: 'cmp-at' }), path: el('b', { className: 'cmp-path' }), sides: el('div', { className: 'cmp-sides' }), speak: el('p', { className: 'sr', role: 'status' }) };
    detail.box = el('div', { className: 'cmp-detail' }, el('div', { className: 'cmp-step' }, detail.place, step('Previous difference', 'P', 'm5 12 5-5 5 5', -1), step('Next difference', 'N', 'm5 8 5 5 5-5', 1)), detail.path, detail.sides, detail.speak);
    detail.top = [heads, chips, detail.box];
    detail.rest = el('details', { className: 'cmp-more' }, el('summary', { textContent: 'How it compares' }), options());
    now = -1;
    panel.acts([{ label: 'Save report', run: saveReport }, { label: 'Save patch', run: savePatch }, ...more]);
    fill();
  }

  // The list and the numbers for the kinds that are on.
  function fill() {
    const wanted = Object.keys(KINDS).reduce((n, k) => n | (on.has(k) ? KINDS[k] : 0), 0);
    ids = new Uint32Array(got.kinds.length);
    let n = 0;
    got.kinds.forEach((k, i) => { if (k & wanted) ids[n++] = i; });
    ids = ids.subarray(0, n);
    list = panel.list({ label: 'Differences', size: ids.length, row, pick: (i) => { pickAt(i); } });
    panel.body.prepend(...detail.top);
    panel.body.append(detail.rest);
    if (now >= 0 && !(got.kinds[now] & wanted)) now = -1;
    point();
    place();
    if (now < 0) blank();
  }

  function row(i) {
    const id = ids[i], d = known.get(id);
    if (!d) { fetchRows(i); return { line: ' ' }; }
    const short = (s) => `${s.cut ? '…' : ''}${s.raw.slice(0, 90)}${s.more || s.raw.length > 90 ? '…' : ''}`.replace(/\s+/g, ' ');
    return { mark: d.kind, line: d.path, note: d.kind === 'changed' ? `${short(d.old)} → ${short(d.new)}` : short(d.old ?? d.new) };
  }
  const coming = new Set();
  async function fetchRows(i) {
    const from = i - (i % BLOCK), mine = known, some = [...ids.subarray(from, from + BLOCK)].filter((id) => !known.has(id));
    if (!some.length || coming.has(some[0])) return;
    coming.add(some[0]);
    try {
      const rows = await ask('rows', { ids: some });
      if (known === mine) some.forEach((id, k) => known.set(id, rows[k]));
      list?.paint(true);
    } catch { /* the tool has closed meanwhile */ } finally { coming.delete(some[0]); }
  }

  // ---- one difference

  const position = () => { let lo = 0, hi = ids.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ids[m] < now) lo = m + 1; else hi = m; } return lo; };
  const place = () => { detail.place.textContent = now < 0 ? several(ids.length, 'difference') : `${count(position() + 1)} of ${count(ids.length)}`; };
  // Brings the list to the difference that is shown, without going there once more.
  function point() {
    if (!list) return;
    list.pick = null;
    if (now < 0) { list.now = -1; list.paint(true); } else if (position() < list.size) list.go(position());
    list.pick = pickAt;
  }
  function go(by) {
    if (!ids?.length) return;
    let to = now < 0 ? (by > 0 ? 0 : ids.length - 1) : position() + (by < 0 ? -1 : ids[position()] === now ? 1 : 0);
    to = (to + ids.length) % ids.length;
    pickAt(to);
    point();
  }
  async function pickAt(i) {
    now = ids[i];
    place();
    const mine = now;
    try {
      const d = known.get(mine) ?? (await ask('rows', { ids: [mine] }))[0];
      if (now !== mine || over) return;
      sent.push(d.value);
      app.show(d.value);
      tell(await ask('look', { value: d.value }), true);
    } catch { /* closed meanwhile */ }
  }

  function blank() {
    detail.path.textContent = '';
    detail.sides.replaceChildren(el('p', { textContent: `Go to the first one with ${narrow.matches ? 'the arrow' : 'N'}, or pick one in the list or on the map.` }));
    detail.sides.classList.add('none');
    detail.speak.textContent = '';
  }

  function tell(d, aloud) {
    if (!d || !detail) return;
    const same = d.change < 0, start = (s) => `${s.cut ? '…' : ''}${s.raw.slice(0, 120)}`;
    detail.sides.classList.remove('none');
    detail.path.replaceChildren(...(same ? [] : [signOf(Object.keys(KINDS).find((k) => KINDS[k] === got.kinds[d.change]))]), (d.new ?? d.old).path);
    const [a, b] = apart(d);
    detail.sides.replaceChildren(side('Old', d.old, a), side('New', d.new, b));
    for (const m of detail.sides.querySelectorAll('mark')) { const box = m.closest('pre'); box.scrollTop = Math.max(0, m.offsetTop - 30); }
    if (same) detail.sides.append(el('p', { textContent: d.old && d.new && d.old.type >= 5 && d.old.raw !== d.new.raw ? 'There are differences further inside.' : 'The same in both files.' }));
    if (aloud) detail.speak.textContent = `${detail.place.textContent}: ${same ? '' : signs[Object.keys(KINDS).find((k) => KINDS[k] === got.kinds[d.change])]} ${(d.new ?? d.old).path}. ${d.old ? `Old ${start(d.old)}. ` : ''}${d.new ? `New ${start(d.new)}` : ''}`;
  }

  // What both have at the start and at the end stays plain, the rest is what changed.
  function apart({ old, new: fresh }) {
    if (!old || !fresh || old.type >= 5 || fresh.type >= 5 || old.raw === fresh.raw) return [null, null];
    const x = [...old.raw], y = [...fresh.raw], most = Math.min(x.length, y.length);
    let head = 0, tail = 0;
    while (head < most && x[head] === y[head]) head++;
    while (!old.more && !fresh.more && tail < most - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
    // With next to nothing in common the whole value changed.
    if (head + tail < 3 || old.type !== 4) return [null, null];
    const cut = (t) => [t.slice(0, head).join(''), t.slice(head, t.length - tail).join(''), t.slice(t.length - tail).join('')];
    return [cut(x), cut(y)];
  }

  function side(label, s, parts) {
    const box = el('div', { className: `cmp-side ${label.toLowerCase()}${s ? '' : ' gone'}` }, el('span', { textContent: label }));
    if (!s) { box.append(el('p', { textContent: 'Not there' })); return box; }
    const text = s.type >= 5 ? indent(s.raw) : s.raw, dots = (on) => (on ? ['…'] : []);
    box.append(el('pre', { className: `t${s.type}`, tabIndex: 0, 'aria-label': `${label} value` }, ...dots(s.cut), ...(parts ? [parts[0], el('mark', { textContent: parts[1] }), parts[2]] : [text]), ...dots(s.more)));
    if (s.type >= 5) box.firstChild.append(el('small', { textContent: ` ${types[s.type]} of ${several(s.members, s.type === 5 ? 'item' : 'key')}` }));
    if (s.cut || s.more) box.append(el('small', { textContent: `${s.cut ? 'Where they differ, in a text' : 'The start'} of ${bytes(s.bytes)}` }));
    return box;
  }

  // ---- saving

  async function saveReport() {
    const [old, fresh] = names();
    const formats = [app.format(), second.format?.name];
    if (turned) formats.reverse();
    const text = await panel.work('report', { old, fresh, formats, notes: [...notes(), wish.exact ? 'Numbers written differently count as changed.' : 'Numbers count as equal when only their writing differs, such as 1.0 and 1.', 'The order of keys in an object does not count.'] }, { text: 'Writing the report', doc: false });
    if (text !== undefined) app.save({ name: `${without(old)} and ${without(fresh)}.html`, kind: 'tool', blob: new Blob([text], { type: 'text/html' }) });
  }
  async function savePatch() {
    const [old, fresh] = names();
    const p = await panel.work('patch', {}, { text: 'Writing and trying the patch', doc: false });
    if (!p) return;
    app.save({ name: `${without(old)} to ${without(fresh)}.patch.json`, kind: 'tool', blob: new Blob([p.bytes], { type: 'application/json-patch+json' }) });
    panel.say([`${several(p.ops, 'step')}. Applied to ${old} it gave ${fresh}.`, got.wrong.some((n) => n >= 0) ? 'It is made for the list of all lines, not for single lines.' : '', got.facts.rewritten ? 'Numbers that are only written differently stay as in the old file.' : '', p.whole ? `${several(p.whole, 'object')} with repeated keys ${p.whole === 1 ? 'is' : 'are'} replaced as a whole, because a patch cannot name one of two equal keys.` : ''].filter(Boolean).join(' '));
  }

  const ends = [
    app.on('selection', async (value) => {
      if (!app.guest() || !detail || working || !value) return;
      const own = sent.indexOf(value.value);
      if (own >= 0) { sent.splice(0, own + 1); return; }
      const d = await ask('look', { value: value.value }).catch(() => null);
      if (!d || over || !detail) return;
      now = ids.includes(d.change) ? d.change : -1;
      place();
      point();
      tell(d);
    }),
    app.on('guest', (there) => { if (!there && !working && !over && got?.facts.size) { second = null; choose(); } }),
  ];
  choose();
  return {
    take,
    run: () => run(),
    keys: { n: () => go(1), p: () => go(-1) },
    changed(how) { if (how === 'open') { second = null; choose(); } else if (second && !working) panel.stale(); else if (!second) choose(); },
    close() { over = true; for (const end of ends) end(); ask('forget').catch(() => {}); },
  };
}
