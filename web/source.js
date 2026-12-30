// The source panel. Up to 200 KB it is a real editor, coloured with highlights so the text itself
// is never touched. Above that it shows only the rows in view, however long the file is.
//
// Left alone, browsers write a new line as an element, each in its own way, and the text would lose
// it. So every change is made here: the editor holds one text node, and after it one line break that
// gives an empty last line its height. Only an input method (IME) writes by itself, and is tidied up
// when it ends.

// Fingers get larger letters: below 16 pixels an iPhone zooms into the page when one starts to type.
const large = matchMedia('(pointer: coarse)').matches;
const LINE = large ? 24 : 19;
export const LETTER = large ? 9.6 : 7.5;
const TOP = 8;
const LONG = 3000;               // letters: a longer line has colours only near what is in view
// Browsers cannot make an element taller than about 16 to 33 million pixels.
const TALLEST = 8_000_000;

export class Source {
  constructor({ ask, typed, placed }) {
    const $ = (id) => document.getElementById(id);
    this.panel = $('source'); this.scroll = $('source-scroll'); this.size = $('source-size');
    this.gutter = $('gutter'); this.code = $('code'); this.lines = $('lines'); this.note = $('source-note');
    this.ask = ask; this.typed = typed; this.placed = placed;
    this.rows = 1; this.editable = true; this.text = ''; this.starts = [0];
    this.first = 0; this.seq = 0; this.selection = null; this.fault = null; this.aim = null; this.bad = new Set();
    this.colours = globalThis.Highlight && CSS.highlights ? Object.fromEntries(['t1', 't2', 't3', 't4', 't5', 'sel', 'bad'].map((n) => { const h = new Highlight(); CSS.highlights.set(n, h); return [n, h]; })) : null;

    this.scroll.addEventListener('scroll', () => {
      if (this.scaled && !this.syncing) this.first = this.scroll.scrollTop / (this.height() - this.scroll.clientHeight) * (this.rows - this.visible() + 1);
      this.syncing = false;
      this.paint();
      if (this.painted && Math.abs(Math.max(0, this.scroll.scrollLeft / LETTER - LONG / 3) - this.left) > LONG / 6) this.colour(...this.painted);
    }, { passive: true });
    // With millions of rows the scroll bar is only a rough scale, so the wheel moves rows itself.
    this.scroll.addEventListener('wheel', (e) => {
      if (!this.scaled || e.ctrlKey) return;
      e.preventDefault();
      this.moveTo(this.first + e.deltaY / LINE);
      this.scroll.scrollLeft += e.deltaX;
    }, { passive: false });
    this.node = document.createTextNode('');
    this.code.replaceChildren(this.node, document.createElement('br'));
    this.code.addEventListener('beforeinput', (e) => this.change(e));
    this.code.addEventListener('paste', (e) => {
      e.preventDefault();
      this.insert(e.clipboardData.getData('text/plain'));
    });
    // What an input method wrote.
    this.code.addEventListener('input', (e) => { if (!e.isComposing) this.tidy(); this.changed(); });
    this.code.addEventListener('compositionend', () => { this.tidy(); this.changed(); });
    this.code.addEventListener('pointerup', () => this.tellCaret(1));
    this.code.addEventListener('keyup', (e) => { if (/^(Arrow|Home|End|Page)/.test(e.key)) this.tellCaret(1); });
    this.lines.addEventListener('click', (e) => this.lineClicked(e));
    new ResizeObserver(() => { this.paint(); }).observe(this.scroll);
  }

  get open() { return !this.panel.hidden; }
  height() { return Math.min(this.rows * LINE + TOP + 40, TALLEST); }
  get scaled() { return this.rows * LINE + TOP + 40 > TALLEST; }
  visible() { return Math.ceil(this.scroll.clientHeight / LINE); }

  // Takes the state of a document from the worker.
  show({ facts, editable, text, how }) {
    const wasEditable = this.editable;
    // Rows of another width are more or fewer. What was in view, such as the end, stays about there.
    const box = this.scroll, part = how === 'wrap' ? box.scrollTop / Math.max(1, box.scrollHeight - box.clientHeight) : null;
    this.editable = editable;
    this.rows = Math.max(1, facts.rows);
    this.code.hidden = !editable;
    this.lines.hidden = editable;
    this.note.hidden = editable;
    if (editable && text !== undefined && text !== this.code.textContent) {
      const at = document.activeElement === this.code ? this.caret() : null;
      this.put(text);
      if (at !== null && how === 'history') { this.setCaret(Math.min(at, text.length)); }
    }
    if (editable) this.adopt(this.code.textContent); else { this.text = ''; this.put(''); }
    if (how === 'open') { this.first = 0; this.scroll.scrollTo(0, 0); }
    if (editable !== wasEditable) { this.colours && Object.values(this.colours).forEach((h) => h.clear()); }
    this.size.style.height = editable ? '' : this.height() + 'px';
    if (part) box.scrollTop = part * (box.scrollHeight - box.clientHeight);
    const digits = String(facts.broken ? this.rows : this.rows).length;
    this.panel.style.setProperty('--gutter', Math.max(34, digits * (large ? 8.2 : 7.2) + 20) + 'px');
    this.paint(true);
  }

  // Makes the text node hold `text`, whatever the browser has left in the editor.
  put(text) {
    if (this.node.data !== text) this.node.data = text;
    if (this.code.firstChild !== this.node || this.code.childNodes.length !== 2) this.code.replaceChildren(this.node, document.createElement('br'));
  }

  tidy() {
    if (this.code.firstChild === this.node && this.code.childNodes.length === 2) return;
    const at = this.caret();
    this.put(this.code.textContent);
    if (at !== null) this.setCaret(at);
  }

  changed() {
    if (this.text === this.code.textContent) return;
    this.fault = null;
    this.adopt(this.code.textContent);
    this.typed(this.text);
  }

  // A change the browser is about to make: made here instead.
  change(e) {
    if (e.inputType.startsWith('history')) { e.preventDefault(); return; }
    if (e.isComposing || e.inputType === 'insertCompositionText') return;
    e.preventDefault();
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { this.newLine(); return; }
    if (e.inputType.startsWith('format')) return;
    const area = e.getTargetRanges()[0] ?? getSelection().getRangeAt(0);
    let from = this.offset(area.startContainer, area.startOffset), to = this.offset(area.endContainer, area.endOffset);
    if (e.inputType.startsWith('delete')) {
      if (from === to) [from, to] = this.beside(from, /Forward/.test(e.inputType));
      this.splice(from, to, '');
    } else this.splice(from, to, e.data ?? e.dataTransfer?.getData('text/plain') ?? '');
  }

  // The character next to `at`, as a person counts them, for a browser that names no range.
  beside(at, after) {
    const near = after ? this.node.data.slice(at, at + 64) : this.node.data.slice(Math.max(0, at - 64), at);
    const all = [...new Intl.Segmenter().segment(near)];
    if (!all.length) return [at, at];
    return after ? [at, at + all[0].segment.length] : [at - all.at(-1).segment.length, at];
  }

  chosen() {
    const s = getSelection();
    if (!s.rangeCount || !this.code.contains(s.focusNode)) return [this.node.length, this.node.length];
    const r = s.getRangeAt(0);
    return [this.offset(r.startContainer, r.startOffset), this.offset(r.endContainer, r.endOffset)];
  }

  insert(text) { if (text) this.splice(...this.chosen(), text); }

  // Return keeps the indent of the line above, and goes one step in after an opening bracket.
  newLine() {
    const [from, to] = this.chosen();
    const line = this.node.data.slice(this.node.data.lastIndexOf('\n', from - 1) + 1, from);
    // At the start of the text lastIndexOf would look at the first letter.
    const before = from === 0 ? '' : line;
    this.splice(from, to, '\n' + before.match(/^[ \t]*/)[0] + (/[[{]\s*$/.test(before) ? '  ' : ''));
  }

  splice(from, to, text) {
    if (from === to && !text) return;
    this.put(this.code.textContent);
    this.node.replaceData(from, to - from, text);
    this.setCaret(from + text.length);
    this.changed();
    this.followCaret();
  }

  // Browsers bring the caret into view after their own changes only.
  followCaret() {
    const at = this.caret();
    if (at === null) return;
    const row = this.rowAt(at), box = this.scroll;
    const top = row * LINE + TOP;
    if (top < box.scrollTop + LINE) box.scrollTop = top - LINE;
    else if (top + LINE * 2 > box.scrollTop + box.clientHeight) box.scrollTop = top + LINE * 2 - box.clientHeight;
    if (at === this.starts[row]) { box.scrollLeft = 0; return; }
    const r = document.createRange();
    r.setStart(this.node, at - 1);
    r.setEnd(this.node, at);
    const x = r.getBoundingClientRect().right, view = box.getBoundingClientRect();
    if (x > view.right - 24) box.scrollLeft += x - view.right + 60;
    else if (x < view.left + this.gutter.offsetWidth + 12) box.scrollLeft -= view.left + this.gutter.offsetWidth + 60 - x;
  }

  adopt(text) {
    this.text = text;
    this.starts = [0];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) this.starts.push(i + 1);
    this.rows = this.starts.length;
  }

  range() {
    const from = this.scaled ? Math.floor(this.first) : Math.max(0, Math.floor((this.scroll.scrollTop - TOP) / LINE));
    return [Math.max(0, from - 12), Math.min(this.rows, from + this.visible() + 14)];
  }

  // Asks for the rows in view. Their answer comes to `fill`.
  paint(force) {
    if (!this.open) return;
    const [from, to] = this.range();
    this.drawGutter(from, to);
    if (!force && this.shown && from >= this.shown[0] && to <= this.shown[1] && !this.scaled) return;
    this.wanted = [Math.max(0, from - 30), Math.min(this.rows, to + 30)];
    this.ask({ t: 'rows', from: this.wanted[0], to: this.wanted[1], seq: ++this.seq });
  }

  top(row) { return this.scaled ? this.scroll.scrollTop + (row - this.first) * LINE + TOP : row * LINE + TOP; }

  drawGutter(from, to) {
    const s = this.selection;
    const parts = [];
    for (let i = from; i < to; i++) {
      const line = this.editable ? i + 1 : this.numbers?.get(i);
      const kinds = [s && i >= s.row && i <= s.lastRow ? 'in' : '', this.fault?.row === i || this.bad.has(i) ? 'bad' : '', this.aim?.row === i ? 'aim' : ''].join(' ').trim();
      parts.push(`<span${kinds ? ` class="${kinds}"` : ''} style="top:${this.top(i)}px">${line ?? ''}</span>`);
    }
    this.gutter.innerHTML = parts.join('');
  }

  fill({ from, rows, seq }) {
    if (seq !== this.seq) return;
    this.shown = [from, from + rows.length];
    this.bad = new Set(rows.flatMap((r, i) => (r.bad ? [from + i] : [])));
    if (this.editable) this.colour(from, rows); else this.lay(from, rows);
  }

  colour(from, rows) {
    if (!this.colours) return;
    for (const n of ['t1', 't2', 't3', 't4', 't5', 'sel', 'bad']) this.colours[n].clear();
    const text = this.node, left = this.left = Math.max(0, this.scroll.scrollLeft / LETTER - LONG / 3);
    this.painted = rows.some((r) => r.text.length >= LONG) && [from, rows];
    const add = (name, a, b) => {
      if (b > text.length || a >= b) return;
      const r = new StaticRange({ startContainer: text, startOffset: a, endContainer: text, endOffset: b });
      this.colours[name].add(r);
    };
    rows.forEach((row, i) => {
      const at = this.starts[from + i];
      if (at === undefined) return;
      // Thousands of colours in one long line would be painted anew with every change of the page.
      for (let k = 0; k < row.marks.length; k += 3) if (row.text.length < LONG || (row.marks[k + 1] > left && row.marks[k] < left + LONG)) add('t' + row.marks[k + 2], at + row.marks[k], at + row.marks[k + 1]);
    });
    const s = this.selection;
    if (s && this.starts[s.lastRow] !== undefined) add('sel', this.starts[s.row] + s.from, this.starts[s.lastRow] + s.to);
    this.drawGutter(...this.range());
    const f = this.fault ?? this.aim;
    if (f && this.starts[f.row] !== undefined) {
      const a = Math.min(this.starts[f.row] + f.at, Math.max(0, text.length - 1));
      add('bad', a, Math.min(a + 1, text.length));
    }
  }

  lay(from, rows) {
    this.numbers = new Map();
    const s = this.selection;
    const out = document.createDocumentFragment();
    let before = -1;
    rows.forEach((row, i) => {
      const at = from + i;
      if (row.line !== before) this.numbers.set(at, row.line);
      before = row.line;
      const el = document.createElement('div');
      el.style.top = this.top(at) + 'px';
      el.dataset.row = at;
      let done = 0;
      const put = (a, b, name) => {
        if (b <= a) return;
        const [x, y] = s && at >= s.row && at <= s.lastRow ? [at === s.row ? s.from : 0, at === s.lastRow ? s.to : Infinity] : [0, 0];
        for (const [p, q, on] of [[a, Math.min(b, x), false], [Math.max(a, x), Math.min(b, y), true], [Math.max(a, y), b, false]]) {
          if (q <= p) continue;
          if (!name && !on) { el.append(row.text.slice(p, q)); continue; }
          const span = document.createElement('span');
          span.className = `${name}${on ? ' sel' : ''}`;
          span.textContent = row.text.slice(p, q);
          el.append(span);
        }
      };
      for (let k = 0; k < row.marks.length; k += 3) {
        put(done, row.marks[k], '');
        put(row.marks[k], row.marks[k + 1], 't' + row.marks[k + 2]);
        done = row.marks[k + 1];
      }
      put(done, row.text.length, '');
      out.append(el);
    });
    this.lines.replaceChildren(out);
    this.drawGutter(...this.range());
  }

  moveTo(first) {
    this.first = Math.max(0, Math.min(first, this.rows - this.visible() + 1));
    this.syncing = true;
    this.scroll.scrollTop = this.first / Math.max(1, this.rows - this.visible() + 1) * (this.height() - this.scroll.clientHeight);
    this.paint(true);
  }

  // Marks the selected value and brings its row into view.
  select(place, follow) {
    this.selection = place;
    if (!this.open) return;
    if (place && follow) this.toRow(place.row, place.lastRow - place.row < this.visible() ? place.lastRow : place.row);
    this.paint(true);
  }

  toRow(row, last = row) {
    const rows = this.visible();
    if (this.scaled) {
      if (row < this.first + 2 || last > this.first + rows - 3) this.moveTo(row - rows * 0.3);
      return;
    }
    const top = this.scroll.scrollTop / LINE;
    if (row < top + 1 || last > top + rows - 3) this.scroll.scrollTo({ top: Math.max(0, (row - rows * 0.3) * LINE), left: 0 });
  }

  setFault(fault) { this.fault = fault; if (this.open) this.paint(true); }

  goToFault() {
    if (!this.fault) return;
    this.toRow(this.fault.row);
    if (this.editable) { this.code.focus({ preventScroll: true }); this.setCaret(this.starts[this.fault.row] + this.fault.at); }
    else this.scroll.focus();
  }

  // Shows a place, without taking the focus: { row, at }, or null for none.
  goTo(place) {
    this.aim = place;
    if (!this.open) return;
    if (place) this.toRow(place.row);
    this.paint(true);
  }

  caret() {
    const s = getSelection();
    if (!s.rangeCount || !this.code.contains(s.focusNode)) return null;
    return this.offset(s.focusNode, s.focusOffset);
  }

  offset(node, at) {
    if (node === this.node) return at;
    const r = document.createRange();
    r.setStart(this.code, 0);
    r.setEnd(node, at);
    return r.toString().length;
  }

  setCaret(at) { getSelection().collapse(this.node, Math.min(at, this.node.length)); }

  rowAt(at) {
    let lo = 0, hi = this.starts.length;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.starts[mid] <= at) lo = mid; else hi = mid; }
    return lo;
  }

  tellCaret(show) {
    if (!getSelection().isCollapsed) return;
    const at = this.caret();
    if (at === null) return;
    const row = this.rowAt(at);
    this.placed(row, this.text.slice(this.starts[row], at), show);
  }

  lineClicked(e) {
    const row = e.target.closest('[data-row]');
    if (!row || !getSelection().isCollapsed) return;
    const s = getSelection();
    const r = document.createRange();
    r.setStart(row, 0);
    r.setEnd(s.focusNode, s.focusOffset);
    this.placed(Number(row.dataset.row), r.toString(), 1);
  }
}
