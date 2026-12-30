// A long list of places, for the results of a tool. Only the rows in view exist, so a hundred
// thousand are as quick as ten. Each row has a line and, below it, a note; a meaning gives it a sign.

import { count, el, finger, signOf } from '../bits.js';

const MOST = 150_000;            // browsers cannot make an element much higher than these rows need
let made = 0;

export class List {
  // `row(i)` answers { mark, line, note }. `pick(i)` runs when a person goes to a row.
  constructor({ label, size, row, pick }) {
    this.size = Math.min(size, MOST);
    this.row = row;
    this.pick = pick;
    this.now = -1;
    this.high = finger.matches ? 56 : 46;
    this.name = `list-${++made}`;
    this.rows = el('div', { className: 'list-rows', role: 'presentation', style: `height:${this.size * this.high}px` });
    this.box = el('div', { className: 'list', role: 'listbox', tabIndex: 0, 'aria-label': label }, this.rows);
    if (size > MOST) this.rows.append(el('p', { className: 'list-end', textContent: `The first ${count(MOST)} of ${count(size)} are listed.` }));
    this.box.addEventListener('scroll', () => this.paint(), { passive: true });
    new ResizeObserver(() => this.paint()).observe(this.box);
    this.box.addEventListener('click', (e) => { const r = e.target.closest('[data-row]'); if (r) this.go(Number(r.dataset.row)); });
    this.box.addEventListener('keydown', (e) => {
      const page = Math.max(1, Math.floor(this.box.clientHeight / this.high) - 1);
      const to = { ArrowDown: this.now + 1, ArrowUp: this.now - 1, Home: 0, End: this.size - 1, PageDown: this.now + page, PageUp: this.now - page, Enter: this.now }[e.key];
      if (to === undefined || !this.size) return;
      e.preventDefault();
      this.go(Math.max(0, Math.min(to, this.size - 1)));
    });
  }

  go(i) {
    this.now = i;
    const top = i * this.high, box = this.box;
    if (top < box.scrollTop) box.scrollTop = top; else if (top + this.high > box.scrollTop + box.clientHeight) box.scrollTop = top + this.high - box.clientHeight;
    this.paint(true);
    this.pick?.(i);
  }

  paint(anew) {
    const from = Math.max(0, Math.floor(this.box.scrollTop / this.high) - 8), to = Math.min(this.size, Math.ceil((this.box.scrollTop + this.box.clientHeight) / this.high) + 8);
    if (!anew && this.from === from && this.to === to) return;
    this.from = from;
    this.to = to;
    const rows = [];
    for (let i = from; i < to; i++) {
      const { mark, line, note } = this.row(i);
      const text = el('span', { className: 'list-text' }, el('b', { textContent: line }), ...(note ? [el('span', { textContent: note })] : []));
      rows.push(el('div', { id: `${this.name}-${i}`, className: 'list-row', role: 'option', 'data-row': i, 'aria-selected': String(i === this.now), 'aria-posinset': i + 1, 'aria-setsize': this.size, style: `top:${i * this.high}px;height:${this.high}px` }, ...(mark ? [signOf(mark)] : []), text));
    }
    for (const old of this.rows.querySelectorAll('[data-row]')) old.remove();
    this.rows.prepend(...rows);
    if (this.now >= from && this.now < to) this.box.setAttribute('aria-activedescendant', `${this.name}-${this.now}`); else this.box.removeAttribute('aria-activedescendant');
  }
}
