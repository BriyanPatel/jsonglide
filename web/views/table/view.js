// A list as a table: a row for each member, a column for each key in them. Reading, sorting and
// filtering is the work of the core; the page knows only the rows and the columns in sight.
import { compact, count, el, finger, narrow, several } from '../../bits.js';

const ALL = 0xffffffff, BY_KEY = 0xfffffffe;
const NUMBER = 1 << 3, NULL = 1;
const LETTER = 7.55, LEAST = 56, WIDE = 340, MOST = 1200;
const LISTED = 200;              // columns in the field that says where to filter
const ICON = { back: 'm12 5-5 5 5 5', down: 'm5 8 5 5 5-5', up: 'm5 12 5-5 5 5' };
const icon = (name) => { const s = el('span', { className: `icon-${name}` }); s.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${ICON[name]}"/></svg>`; return s; };
const HOW = { '=': 1, '!=': 2, '<': 3, '<=': 4, '>': 5, '>=': 6 };

// How the last table was shown, for the way back from the map.
let last = null, heard = false;

export async function open(stage, app, kit) {
  const { chooser, Field, flags, menu, nothing, rowHeight, signs, tint, twice } = kit;
  if (!heard) { heard = true; app.on('document', (how) => { if (how === 'open') last = null; }); app.on('gone', () => { last = null; }); }

  // ---- the parts of the page

  const back = el('button', { className: 'icon small', 'aria-label': 'Back to the table before', 'data-tip': 'Back to the table before', hidden: true, onclick: () => goBack() }, icon('back'));
  const which = el('button', { className: 'text which', 'aria-haspopup': 'menu', 'aria-label': 'List shown', onclick: () => choose() }, el('span'), icon('down'));
  const words = el('input', { type: 'text', 'aria-label': 'Filter the rows', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterkeyhint: 'done' });
  const where = el('select', { 'aria-label': 'Where to filter', onchange: () => { filterBy(Number(where.value)); } });
  const clear = el('button', { className: 'icon small', type: 'button', 'aria-label': 'Clear the filter', hidden: true, onclick: () => { words.value = ''; filter(); words.focus(); } });
  clear.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/></svg>';
  const how = el('div', { className: 'sieve' }, words, clear, where);
  const size = el('span', { className: 'size', role: 'status' });
  const busy = el('div', { className: 'table-busy', role: 'status', hidden: true }, el('span'), el('progress', { max: 1, 'aria-label': 'Progress' }), el('button', { className: 'text', textContent: 'Stop' }));
  const note = el('div', { className: 'table-note', role: 'status', hidden: true });
  const head = el('div', { className: 'grid-head', role: 'row' });
  const box = el('div', { className: 'grid', role: 'grid', tabIndex: 0, 'aria-label': 'Table' }, head);
  const page = el('div', { className: 'table-view' }, el('div', { className: 'table-bar' }, back, which, how, size), busy, note, box);

  const HIGH = rowHeight(28), HEAD = finger.matches ? 44 : 32;
  let t = null;                  // the table: what `read` in work.js answers, and how it is shown
  let lists = null;              // the lists to choose from, once somebody asks
  let trail = [];                // the tables to go back to
  let now = null;                // the place of the keys: { row, col }. Row -1 is the head, column -1 the name of a row.
  let chosen = -1;               // the selected value, as far as this view knows
  let wanted = null;             // where the keys go once the row is known
  const own = chooser(app);
  let hungry = false;            // the keys are to go here as soon as there is a table
  let running = null, turn = {}, over = false, seen = { from: 0, to: 0 };

  const field = new Field(box, {
    high: HIGH, head: HEAD, draw,
    ask(from, n) {
      const { from: a, to: b } = sight(), first = Math.max(0, a - 3), end = Math.min(t.columns.length, b + 5);
      seen = { from: first, to: end };
      return app.work.start('views/table/work.js', 'cells', { from, count: n, first, caps: t.widths.slice(first, end).map((w) => Math.max(30, Math.ceil(w / LETTER) + 4)), keyed: t.keyed }, { doc: false });
    },
    came() { if (wanted) go(wanted.row, wanted.col); },
  });

  // ---- work

  // One work at a time, with progress and a Stop button when it takes long. Answers undefined when
  // it was stopped or something newer took its place.
  async function work(text, call, args) {
    running?.stop();
    const mine = running = app.work.start('views/table/work.js', call, args, { doc: false, share: (s) => tell(s) });
    const tell = (share) => {
      if (running !== mine || over) return;
      busy.hidden = false;
      busy.children[0].textContent = text;
      if (share === undefined) busy.children[1].removeAttribute('value'); else busy.children[1].value = share;
      busy.children[2].onclick = () => { mine.byHand = true; mine.stop(); if (busy.contains(document.activeElement)) box.focus(); };
    };
    const wait = setTimeout(tell, 150);
    try { const done = await mine; return running === mine && !over ? done : undefined; } catch (error) {
      if (error.stopped === undefined) throw error;
      if (mine.byHand && running === mine) return null;
      return undefined;
    } finally { clearTimeout(wait); if (running === mine) { running = null; busy.hidden = true; } }
  }

  // Begins: with the table before, or with the list around the selected value, or with the best one.
  async function start() {
    const mine = turn = {}, value = app.selection()?.value ?? -1;
    trail = last?.trail ?? [];
    const before = last;
    if (before && await load({ path: before.path }, before)) {
      // On the map another value may have been selected meanwhile.
      if (t && turn.of === before && app.selection()) follow(app.selection().value, true);
      return;
    }
    if (turn !== mine && turn.of !== before) return;
    trail = [];
    lists = null;
    const near = value < 0 ? -1 : await app.work.start('views/table/work.js', 'around', { value }, { doc: false }).catch(() => -1);
    if (turn !== mine || over) return;
    if (near >= 0) { await load({ value: near }); return; }
    const all = await work('Looking for lists', 'lists');
    if (turn !== mine || all === undefined) return;
    lists = all;
    if (all?.length) await load({ value: all[0].value }); else none(all === null);
  }

  function none(stopped) {
    t = null;
    now = null;
    const top = !(app.facts().cards === 0) && (app.facts().values > 1);
    stage.replaceChildren(nothing(stopped ? 'The search for lists was stopped' : 'There is no list for a table here', 'A table shows a list of objects, or an object of similar objects, with a column for each key. The tree shows every kind of JSON.', ['Show the tree', () => app.view('tree')], ...(top ? [['Show the top level as a table', () => load({ value: 0 })]] : [])));
  }

  // Reads a table and shows it, as `like` was shown: with its order, filter, widths and place.
  // Answers whether it is there.
  async function load(what, like = {}) {
    const mine = turn = { of: like };
    const fresh = await work('Reading the table', 'read', what);
    if (turn !== mine || over) return true;
    if (!fresh || (fresh.simple && what.path !== undefined)) {
      if (fresh === null && !t) { none(true); return true; }
      return false;
    }
    const same = t && like === t;
    const place = same ? now : like.now ?? null, top = same ? field.top : like.top ?? 0, left = same ? box.scrollLeft : like.left ?? 0;
    t = { ...fresh, shown: fresh.rows, sort: null, filter: null };
    const column = new Map(t.columns.map((c, i) => [c.id, i]));
    t.widths = t.columns.map((c) => like.sizes?.get(c.id) ?? Math.round(Math.max(LEAST, Math.min(WIDE, Math.max(Math.min([...c.name].length, 24) + 4, Math.min(c.most, 44)) * LETTER + 22))));
    t.sizes = new Map(like.sizes ?? []);
    t.first = like.first ?? (t.keyed ? (narrow.matches ? 116 : 170) : Math.max(count(t.rows).length + 1, 4) * LETTER + (finger.matches ? 38 : 22));
    measure();
    if (!page.isConnected) stage.replaceChildren(page);
    if (hungry) { hungry = false; box.focus({ preventScroll: true }); }
    which.firstChild.textContent = t.path;
    which.title = t.path;
    which.setAttribute('aria-label', `List shown: ${t.path}`);
    back.hidden = trail.length === 0;
    box.setAttribute('aria-label', `Table of ${t.path}`);
    options(like.filter && like.filter.id !== undefined ? column.get(like.filter.id) ?? -1 : -1);
    words.value = like.filter?.text ?? '';
    clear.hidden = !words.value;
    say(t.left ? `The first ${count(t.columns.length)} keys have a column. ${several(t.left, 'value')} under other keys ${t.left === 1 ? 'is' : 'are'} not shown here.` : null);
    now = null;
    box.scrollLeft = left;
    field.size(t.shown, true);
    if (like.sort && (like.sort.id === null || column.has(like.sort.id))) await order(like.sort.id === null ? BY_KEY : column.get(like.sort.id), like.sort.down, true);
    if (turn !== mine) return true;
    if (words.value) await filter(true);
    if (turn !== mine) return true;
    field.place(top);
    now = place;
    paint();
    const selected = app.selection();
    if (selected) await follow(selected.value, !same && !place, true); else { now = null; paint(); }
    return true;
  }
  const snapshot = () => t && ({ path: t.path, sort: t.sort, filter: t.filter, sizes: t.sizes, first: t.first, now, top: field.top, left: box.scrollLeft });
  function into(value) { trail.push(snapshot()); return load({ value }); }
  async function goBack() {
    const was = trail.pop();
    if (!was) return;
    // The place goes back to where it was, and so does the selection.
    if (!await load({ path: was.path }, { ...was, now: null })) { goBack(); return; }
    if (was.now) go(was.now.row, was.now.col);
    box.focus({ preventScroll: true });
  }

  // `by` is a column, BY_KEY or ALL for the order of the document.
  async function order(by, down, quiet) {
    const before = t, shown = await work('Sorting', 'sort', { by, down });
    if (t !== before || shown === undefined) return;
    // A sort that was stopped leaves the rows half way.
    if (shown === null) { app.said('Stopped'); order(ALL, false); return; }
    t.sort = by === ALL ? null : { by, down, id: by === BY_KEY ? null : t.columns[by].id };
    say(null);
    arrange(shown, quiet);
  }
  async function filter(quiet) {
    clear.hidden = !words.value;
    const col = Number(where.value), before = t;
    let text = words.value, how = 0;
    if (col >= 0) {
      const [, sign, rest] = text.match(/^\s*(!=|<=|>=|=|<|>)\s*(.*)$/s) ?? [];
      if (sign) { how = rest ? HOW[sign] : 0; text = rest; }
    }
    const shown = await work('Filtering', 'filter', { text, col: col < 0 ? ALL : col, how });
    if (t !== before || shown === undefined) return;
    if (shown === null) { words.value = ''; app.said('Stopped'); filter(); return; }
    t.filter = text ? { text: words.value, id: col < 0 ? undefined : t.columns[col].id } : null;
    say(null);
    arrange(shown, quiet);
  }
  // Rows lie in other places now.
  function arrange(shown, quiet) {
    t.shown = shown;
    field.size(shown, true);
    if (quiet) return;
    field.place(0);
    if (app.selection()) follow(app.selection().value, false, true); else paint();
  }

  // ---- where things are

  function measure() {
    t.lefts = [0];
    for (const w of t.widths) t.lefts.push(t.lefts.at(-1) + w);
    const wide = t.first + t.lefts.at(-1);
    head.style.width = field.space.style.width = `max(100%, ${wide}px)`;
    box.style.setProperty('--first', `${t.first}px`);
  }
  // The columns in sight.
  function sight() {
    const x = box.scrollLeft, end = x + Math.max(0, box.clientWidth - t.first), at = (x) => { let a = 0, b = t.columns.length; while (a < b) { const m = (a + b) >> 1; if (t.lefts[m + 1] <= x) a = m + 1; else b = m; } return a; };
    return { from: at(x), to: Math.min(t.columns.length, at(end) + 1) };
  }
  function showColumn(c) {
    if (c < 0) return;
    const a = t.lefts[c], b = t.lefts[c + 1], room = box.clientWidth - t.first;
    if (a < box.scrollLeft || b - a > room) box.scrollLeft = a; else if (b > box.scrollLeft + room) box.scrollLeft = b - room;
  }

  // ---- drawing

  const place = (c) => ({ style: `left:${t.first + t.lefts[c]}px;width:${t.widths[c]}px`, 'data-col': c, 'aria-colindex': c + 2 });
  const right = (c) => c.types & NUMBER && !(c.types & ~(NUMBER | NULL));

  function draw(row, r, i) {
    row.className = 'grid-row';
    row.setAttribute('role', 'row');
    row.setAttribute('aria-rowindex', i + 2);
    row.classList.toggle('odd', i % 2 === 1);
    if (!r) { row.replaceChildren(); return; }
    const f = flags(r.flags), { from, to } = sight(), out = [];
    // What was found or marked elsewhere in the row shows in its cells.
    const own = { ...f, inside: false, inner: f.mark ? f.inner : null };
    const name = el('div', { className: 'cell name', role: 'rowheader', 'data-col': -1, 'aria-colindex': 1, id: `cell-${i}--1`, title: r.name ?? '' }, ...signs(own), el('span', { textContent: r.name === '' ? '""' : r.name ?? (t.lines ? count(r.number) : r.number) }));
    tint(name, f);
    out.push(name);
    for (let c = Math.max(from, r.first); c < Math.min(to, r.first + r.cells.length); c++) {
      const v = r.cells[c - r.first];
      if (!v) { out.push(el('div', { className: 'cell missing', role: 'gridcell', id: `cell-${i}-${c}`, 'aria-label': 'Nothing', ...place(c) })); continue; }
      const g = flags(v.flags), cell = el('div', { className: `cell t${g.type}${right(t.columns[c]) ? ' right' : ''}`, role: 'gridcell', id: `cell-${i}-${c}`, ...place(c) }, ...signs(g), el('span', { textContent: v.text }));
      tint(cell, g);
      out.push(cell);
    }
    row.replaceChildren(...out);
    if (now?.row === i) row.querySelector(`[data-col="${now.col}"]`)?.setAttribute('aria-selected', 'true');
    row.classList.toggle('now', now?.row === i);
  }

  const rowName = () => (t.keyed ? 'Key' : t.lines ? 'Line' : 'Row');
  const labelOf = (c) => (t.columns[c].name === '' ? '""' : t.columns[c].name);
  function drawHead() {
    const { from, to } = sight();
    const title = (c, name) => {
      const sorted = t.sort && t.sort.by === (c < 0 ? BY_KEY : c) ? (t.sort.down ? 'down' : 'up') : null;
      return el('div', { className: `cell${c < 0 ? ' name' : right(t.columns[c]) ? ' right' : ''}`, role: 'columnheader', id: `cell--1-${c}`, 'aria-sort': sorted ? (sorted === 'up' ? 'ascending' : 'descending') : 'none', title: name, ...(c < 0 ? { 'data-col': -1, 'aria-colindex': 1 } : place(c)), 'aria-selected': String(now?.row === -1 && now.col === c) },
        el('span', { textContent: name }), ...(c >= 0 && t.columns[c].again ? [el('small', { textContent: `again${t.columns[c].id.split('|').at(-1) > 1 ? ` ${t.columns[c].id.split('|').at(-1)}` : ''}`, title: 'This key appears more than once in an object' })] : []),
        ...(sorted ? [icon(sorted === 'up' ? 'up' : 'down')] : []), el('i', { className: 'more', 'aria-hidden': 'true' }, icon('down')), el('i', { className: 'edge', 'aria-hidden': 'true' }));
    };
    head.style.height = `${HEAD}px`;
    head.replaceChildren(title(-1, rowName()), ...Array.from({ length: to - from }, (_, k) => title(from + k, labelOf(from + k))));
    box.setAttribute('aria-rowcount', t.shown + 1);
    box.setAttribute('aria-colcount', t.columns.length + 1);
    size.textContent = `${t.filter ? `${count(t.shown)} of ` : ''}${several(t.rows, 'row')}${compact.matches ? '' : `, ${several(t.columns.length, 'column')}`}`;
  }
  let empty = null;
  function paint() {
    if (!t) return;
    drawHead();
    field.touch();
    if (now && (now.row < 0 || field.get(now.row))) box.setAttribute('aria-activedescendant', `cell-${now.row}-${now.col}`); else box.removeAttribute('aria-activedescendant');
    empty?.remove();
    empty = t.shown ? null : el('p', { className: 'table-empty', textContent: t.filter ? 'No row passes the filter' : 'There is nothing in here' });
    if (empty) box.append(empty);
  }
  // A line about this table, with a button: [label, run].
  function say(text, act) {
    note.hidden = text === null;
    note.replaceChildren(...(text === null ? [] : [el('span', { textContent: text }), ...(act ? [el('button', { className: 'text', textContent: act[0], onclick: act[1] })] : [])]));
  }

  let across = 0;
  box.addEventListener('scroll', () => {
    if (!t || box.scrollLeft === across) return;
    across = box.scrollLeft;
    const { from, to } = sight();
    drawHead();
    if (from < seen.from || to > seen.to) field.renew(); else field.touch();
  }, { passive: true });
  const watch = new ResizeObserver(() => { if (!t) return; paint(); const { to } = sight(); if (to > seen.to) field.renew(); });
  watch.observe(box);

  // ---- the place of the keys

  function go(row, col) {
    if (!t) return;
    col = Math.max(-1, Math.min(col, t.columns.length - 1));
    row = Math.max(-1, Math.min(row, t.shown - 1));
    now = { row, col };
    wanted = null;
    showColumn(col);
    if (row < 0) { paint(); return; }
    field.show(row);
    const r = field.get(row);
    if (!r || (col >= 0 && (col < r.first || col >= r.first + r.cells.length))) { wanted = now; if (r) field.renew(); paint(); return; }
    const value = col < 0 ? r.value : r.cells[col - r.first]?.value ?? r.value;
    if (value !== chosen) { chosen = value; own.pick(value); }
    if (/hides|not in a table/.test(note.textContent)) say(null);
    paint();
  }
  // Goes where the selected value is, also into another list unless it has to `stay`.
  async function follow(value, show, stay) {
    chosen = value;
    const before = t;
    let found;
    try { found = await app.work.start('views/table/work.js', 'find', { value }, { doc: false }); } catch (error) { if (error.stopped === undefined) throw error; return; }
    if (t !== before || over || chosen !== value) return;
    if (found.row < 0) {
      now = null;
      if (stay) { paint(); return; }
      if (found.list >= 0 && found.list !== t.value) { await into(found.list); return; }
      if (show && value > 0 && found.list < 0) say('The selected value is not in a table.', ['Show it in the tree', () => app.view('tree')]);
      paint();
      return;
    }
    if (found.at < 0) {
      now = null;
      say('The filter hides the selected row.', ['Clear the filter', () => { words.value = ''; filter(); }]);
      paint();
      return;
    }
    if (/hides|not in a table/.test(note.textContent)) say(null);
    now = { row: found.at, col: found.col };
    if (show) { field.show(now.row); showColumn(now.col); }
    paint();
  }
  async function act(row, col) {
    const r = await field.known(row), v = col < 0 ? r : r?.cells[col - r.first];
    if (!r) return;
    if (!v) { app.said(`This row has no ${labelOf(col)}`); return; }
    const f = flags(v.flags);
    if (f.type < 5) app.edit(v.value); else if (f.holds) into(v.value); else app.said(f.type === 5 ? 'This list is empty' : 'This object is empty');
  }

  // ---- hands

  const spot = (e) => { const cell = e.target.closest('.cell'), row = [...field.drawn].find(([, d]) => d.contains(cell))?.[0]; return cell ? { row: head.contains(cell) ? -1 : row, col: Number(cell.dataset.col), cell } : null; };
  box.addEventListener('click', (e) => {
    const s = spot(e);
    if (!s || dragged) return;
    if (s.row < 0) {
      if (e.target.closest('.edge')) { if (twice(field, e, `edge ${s.col}`)) fit(s.col); return; }
      if (e.target.closest('.more') || e.pointerType === 'touch' || finger.matches) { go(-1, s.col); columnMenu(s.col); return; }
      cycle(s.col);
      return;
    }
    const r = field.get(s.row);
    if (twice(field, e, `${r?.value} ${s.col}`)) { act(s.row, s.col); return; }
    go(s.row, s.col);
  });
  box.addEventListener('contextmenu', (e) => { const s = spot(e); if (s?.row !== -1) return; e.preventDefault(); go(-1, s.col); columnMenu(s.col); });
  // Smallest first, then largest first, then as in the document.
  function cycle(col) {
    const by = col < 0 ? (t.keyed ? BY_KEY : ALL) : col, is = t.sort?.by === by;
    order(is && t.sort.down ? ALL : by, is);
  }
  function columnMenu(col) {
    const at = head.querySelector(`[data-col="${col}"]`), by = col < 0 ? BY_KEY : col, on = (down) => t.sort?.by === by && t.sort.down === down;
    if (!at) return;
    const sorts = col >= 0 || t.keyed ? [{ label: 'Smallest first, A to Z', now: on(false), run: () => order(by, false) }, { label: 'Largest first, Z to A', now: on(true), run: () => order(by, true) }] : [];
    menu(at, [...sorts, { label: 'As in the document', now: !t.sort, run: () => order(ALL, false) }, null,
      ...(col >= 0 ? [{ label: 'Filter by this column', run: () => { filterBy(col); words.focus(); } }] : []),
      { label: 'Fit to what is in it', run: () => fit(col) }, { label: 'Wider', run: () => widen(col, width(col) * 1.4) }, { label: 'Narrower', run: () => widen(col, width(col) / 1.4) }], { label: col < 0 ? 'Rows' : `Column ${labelOf(col)}` });
  }

  const width = (col) => (col < 0 ? t.first : t.widths[col]);
  function widen(col, w) {
    w = Math.round(Math.max(col < 0 ? 40 : LEAST, Math.min(w, col < 0 ? box.clientWidth * 0.6 : MOST)));
    if (col < 0) t.first = w; else { t.widths[col] = w; t.sizes.set(t.columns[col].id, w); }
    measure();
    paint();
    // A wide column has room for more letters than were asked for.
    clearTimeout(widen.wait);
    widen.wait = setTimeout(() => { if (t && !over) field.renew(); }, 120);
  }
  function fit(col) {
    let most = col < 0 ? 3 : [...labelOf(col)].length + 3;
    for (const [i] of field.drawn) { const r = field.get(i), text = col < 0 ? r?.name ?? String(r?.number ?? '') : r?.cells[col - r.first]?.text; if (text) most = Math.max(most, [...text].length); }
    widen(col, most * LETTER + 24);
  }
  let dragged = false;
  head.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (!e.target.closest('.edge') || e.button) return;
    e.preventDefault();
    const col = Number(e.target.closest('.cell').dataset.col), from = width(col) - e.clientX;
    // The head is drawn anew while its edge moves, so the head itself holds the pointer.
    head.setPointerCapture(e.pointerId);
    head.onpointermove = (m) => { if (Math.abs(m.clientX - e.clientX) > 2) dragged = true; if (dragged) widen(col, from + m.clientX); };
    head.onpointerup = head.onpointercancel = () => { head.onpointermove = head.onpointerup = null; };
  });

  // ---- keys

  function key(e) {
    if (!t || e.altKey) return false;
    const { row = Math.ceil(field.top / HIGH) - 1, col = 0 } = now ?? {}, far = e.metaKey || e.ctrlKey, side = Math.max(1, Math.floor(field.view / HIGH) - 1);
    const to = { ArrowDown: [far ? t.shown - 1 : row + 1, col], ArrowUp: [far ? 0 : row - 1, col], ArrowRight: [row, far ? t.columns.length - 1 : col + 1], ArrowLeft: [row, far ? -1 : col - 1], PageDown: [row + side, col], PageUp: [Math.max(0, row - side), col], Home: [far ? 0 : row, far ? 0 : -1], End: [far ? t.shown - 1 : row, t.columns.length - 1] }[e.key];
    if (to) go(...to);
    else if (far) return false;
    else if (e.key === 'Enter' && now) { if (now.row < 0) columnMenu(now.col); else act(now.row, now.col); }
    else if (e.key === ' ' && now?.row < 0) cycle(now.col);
    else if (e.key === 'Backspace' && trail.length) goBack();
    else return false;
    return true;
  }
  box.addEventListener('keydown', (e) => { if (key(e)) { e.preventDefault(); e.stopPropagation(); } });
  let soon;
  const typed = () => { clearTimeout(soon); soon = setTimeout(() => { soon = 0; if (t) filter(); }, 150); };
  words.addEventListener('input', typed);
  words.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && words.value) { e.preventDefault(); e.stopPropagation(); words.value = ''; filter(); return; }
    if (!['Enter', 'ArrowDown', 'Escape'].includes(e.key) || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    // The last letters may still wait for their turn.
    const ready = soon ? filter() : null;
    clearTimeout(soon);
    soon = 0;
    box.focus({ preventScroll: true });
    if (e.key !== 'Escape') Promise.resolve(ready).then(() => { if (t?.shown && !now) go(0, 0); });
  });
  function options(col) {
    const shown = t.columns.slice(0, LISTED).map((c, i) => [i, `${labelOf(i)}${c.again ? ' (again)' : ''}`]);
    if (col >= LISTED) shown.push([col, labelOf(col)]);
    where.replaceChildren(el('option', { value: -1, textContent: 'All columns' }), ...shown.map(([i, name]) => el('option', { value: i, textContent: name })));
    where.value = col;
    words.placeholder = col < 0 ? 'Filter the rows' : 'Text, or like > 10';
  }
  function filterBy(col) { options(col); if (words.value) filter(); }

  // The lists of this document, the best first.
  async function choose() {
    lists ??= await work('Looking for lists', 'lists');
    if (!lists || over) return;
    const all = lists.map((l) => ({ label: l.path, small: several(l.members, 'row'), now: l.value === t.value, run: () => { trail = []; load({ value: l.value }); } }));
    if (!lists.some((l) => l.value === 0)) all.push({ label: '$', small: 'the top level', now: t.value === 0, run: () => { trail = []; load({ value: 0 }); } });
    menu(which, all, { label: 'Lists' });
  }

  start().catch((error) => { console.error(error); });

  return {
    key,
    select(value, show) {
      const v = value?.value ?? -1;
      if (own.echo(v)) return;
      if (v === chosen && now) { paint(); return; }
      if (v === chosen && show !== 1) return;
      chosen = v;
      if (v < 0) { now = null; paint(); return; }
      if (t && !running) follow(v, true);
    },
    async changed(what) {
      lists = null;
      if (what === 'open') { t = null; last = null; chosen = -1; await start(); return; }
      if (!t) { await start(); return; }
      const before = t;
      let same;
      try { same = await app.work.start('views/table/work.js', 'same', {}, { doc: false }); } catch { return; }
      if (over || t !== before) return;
      if (same) {
        field.renew(true);
        if (t.sort || t.filter) say(`A value has changed since the rows were ${t.sort && t.filter ? 'sorted and filtered' : t.sort ? 'sorted' : 'filtered'}.`, ['Do it again', async () => { if (t.sort) await order(t.sort.by, t.sort.down, !!t.filter); if (t.filter) filter(); }]);
        return;
      }
      if (!await load({ path: t.path }, Object.assign(t, { now }))) { trail = []; last = null; t = null; await start(); }
    },
    signs: () => { if (t) field.renew(); },
    rect(value) {
      for (const [i, row] of field.drawn) {
        const r = field.get(i);
        if (!r) continue;
        const c = r.value === value && !r.cells.some((v) => v?.value === value) ? -1 : r.cells.findIndex((v) => v?.value === value);
        const cell = c < 0 && r.value !== value ? null : row.querySelector(`[data-col="${c < 0 ? -1 : c + r.first}"]`);
        if (!cell) continue;
        const b = cell.getBoundingClientRect(), m = stage.parentElement.getBoundingClientRect();
        return { x: b.x - m.x, y: b.y - m.y, w: b.width, h: b.height };
      }
      return null;
    },
    focus() { const to = page.isConnected ? box : stage.querySelector('button'); hungry = !to; to?.focus({ preventScroll: true }); },
    close() { last = t ? { ...snapshot(), trail } : null; over = true; running?.stop(); clearTimeout(soon); field.end(); watch.disconnect(); },
  };
}
