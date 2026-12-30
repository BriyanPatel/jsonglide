// What views share. `Field` shows rows of one height and makes only those in sight, so a million
// are as quick as ten. The rest is for drawing values the way the map does, and for small menus.

import { compact, el, finger, signOf } from '../bits.js';

const MOST = 4e6;                // no browser can make an element much higher than ten times this
const REST = 200;                // milliseconds without a movement
const KEPT = 1200;               // rows whose content is remembered
const TWICE = 350;               // milliseconds between the two halves of a double tap

export const rowHeight = (mouse) => (finger.matches ? 44 : mouse);

export class Field {
  // `box` scrolls. `head` is the height of what stays at its top. `ask(from, count)` promises what
  // is in some rows, `draw(row, content, i)` puts it into an element, `came` runs when more is there.
  constructor(box, { high, head = 0, ask, draw, came }) {
    Object.assign(this, { box, high, head, ask, draw, came });
    this.space = el('div', { className: 'field', role: 'presentation' });
    box.append(this.space);
    this.rows = new Map();       // what is in a row: { content, turn }
    this.drawn = new Map();      // the elements
    this.spare = [];
    this.turn = this.since = 0;
    this.total = this.tall = this.top = this.at = this.shift = 0;
    this.keep = -1;              // a row that stays in sight when the room changes
    box.addEventListener('scroll', () => this.scrolled(), { passive: true });
    this.watch = new ResizeObserver(() => this.resized());
    this.watch.observe(box);
    // A click gets lost when what was pressed is replaced before it is let go. So a pressed row waits.
    let press = 0;
    box.addEventListener('pointerdown', (e) => {
      const was = this.held;
      press++;
      this.held = [...this.drawn.values()].find((row) => row.contains(e.target)) ?? null;
      if (was?.late && was !== this.held) this.put(was, was.now, was.at);
    });
    // After the click, and only when the next press has not begun.
    const free = () => {
      const mine = press;
      if (this.held) setTimeout(() => { if (press !== mine) return; const row = this.held; this.held = null; if (row?.late) this.put(row, row.now, row.at); });
    };
    this.hands = new AbortController();
    for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, free, { capture: true, signal: this.hands.signal });
  }

  put(row, content, i) {
    row.now = content;
    row.late = row === this.held && row.at === i;
    if (row.late) return;
    row.at = i;
    this.draw(row, content, i);
  }

  get view() { return Math.max(1, this.box.clientHeight - this.head); }
  get most() { return Math.max(0, this.tall - this.view); }

  // How many rows there are. `anew` forgets what was in them.
  size(total, anew) {
    this.total = total;
    this.tall = total * this.high;
    this.space.style.height = `${Math.min(this.tall, MOST)}px`;
    if (anew) { this.rows.clear(); this.since = ++this.turn; }
    this.place(this.top);
  }
  // Asks for everything in sight again. What is there stays until the answer comes.
  renew(moved) { this.turn++; if (moved) this.since = this.turn; this.paint(); }

  // Rows higher than the element may be lie closer together for the scroll bar only: a small
  // movement is taken as it is, a large one by its share. At rest both are brought together again.
  scrolled() {
    const now = this.box.scrollTop, by = now - this.at, range = MOST - this.view;
    this.at = now;
    if (this.tall <= MOST) this.top = now;
    else if (by) {
      this.top = Math.abs(by) < this.view * 1.5 ? Math.max(0, Math.min(this.top + by, this.most)) : now / range * this.most;
      clearTimeout(this.rest);
      if ((now <= 0 && this.top > 0) || (now >= range && this.top < this.most)) { this.place(this.top); return; }
      this.rest = setTimeout(() => this.place(this.top), REST);
    }
    this.shift = now - this.top;
    this.paint();
  }
  place(top) {
    top = Math.max(0, Math.min(top, this.most));
    let to = top;
    if (this.tall > MOST) {
      const range = MOST - this.view;
      to = Math.max(Math.min(top, this.view), Math.min(top / this.most * range, range - Math.min(this.most - top, this.view)));
    }
    this.box.scrollTop = to;
    this.at = this.box.scrollTop;
    this.top = this.tall > MOST ? top : this.at;
    this.shift = this.at - this.top;
    this.paint();
  }

  // Brings a row into sight, with a little around it.
  show(i) {
    const y = i * this.high, room = Math.min(this.high, Math.max(0, (this.view - this.high) / 2));
    this.keep = i;
    if (y >= this.top + this.view * 2 || y < this.top - this.view * 2) this.place(y - this.view / 3);
    else if (y - room < this.top) this.place(y - room);
    else if (y + this.high + room > this.top + this.view) this.place(y + this.high + room - this.view);
  }
  shows(i) { const y = i * this.high; return y + this.high > this.top && y < this.top + this.view; }
  // The details came or went, or a keyboard. A second tap must still find the row where it was.
  resized() {
    const was = this.room ?? this.view, y = this.keep * this.high;
    this.room = this.view;
    clearTimeout(this.wait);
    if (this.keep >= 0 && y < this.top + was && y + this.high > this.top) this.wait = setTimeout(() => { if (this.keep >= 0) this.show(this.keep); }, Math.max(0, (this.touched ?? 0) + TWICE + 20 - performance.now()));
    this.place(this.top);
  }

  // What is in a row, or undefined when that is not known yet.
  get(i) { const r = this.rows.get(i); return r && r.turn >= this.since ? r.content : undefined; }
  element(i) { return this.drawn.get(i); }
  // The same as a promise, for a key that comes sooner than the answer to the one before.
  async known(i) {
    while (i >= 0 && i < this.total && this.get(i) === undefined && !this.over) await new Promise((go) => { (this.waiting ??= []).push(go); this.paint(); });
    return this.get(i);
  }

  paint() {
    if (!this.box.clientHeight) return;
    const first = Math.max(0, Math.floor(this.top / this.high) - 1), last = Math.min(this.total, Math.ceil((this.top + this.view) / this.high) + 1);
    for (const [i, row] of this.drawn) if (i < first || i >= last) { this.drawn.delete(i); this.spare.push(row); }
    for (let i = first; i < last; i++) {
      let row = this.drawn.get(i);
      const fresh = !row;
      if (!row) {
        row = this.spare.pop() ?? el('div');
        this.drawn.set(i, row);
        if (!row.isConnected) this.space.append(row);
        row.hidden = false;
      }
      const y = this.shift + i * this.high, now = this.rows.get(i)?.content;
      if (row.y !== y) row.style.transform = `translateY(${row.y = y}px)`;
      if (fresh || row.now !== now) this.put(row, now, i);
    }
    for (const row of this.spare) if (!row.hidden) row.hidden = true;
    this.fetch(first, last);
  }
  // Draws again without asking, when only the page knows what is new.
  touch() { for (const [i, row] of this.drawn) this.put(row, row.now, i); }

  async fetch(first, last) {
    if (this.asking || this.over) return;
    let from = first, to = last;
    while (from < to && this.rows.get(from)?.turn === this.turn) from++;
    while (to > from && this.rows.get(to - 1)?.turn === this.turn) to--;
    if (from >= to) return;
    // A little more on both sides, so that a slow movement meets rows that are there.
    const more = Math.ceil(this.view / this.high / 2), turn = this.turn;
    from = Math.max(0, first - more);
    this.asking = true;
    let all;
    try { all = await this.ask(from, Math.min(this.total, last + more) - from); } catch (error) { if (error.stopped === undefined) throw error; } finally { this.asking = false; }
    // The document changed meanwhile. The view is told and begins again, or it was only being read.
    if (!all) this.wait = setTimeout(() => this.paint(), 300);
    if (!all || this.over) return;
    if (turn >= this.since) all.forEach((content, k) => this.rows.set(from + k, { content, turn }));
    if (this.rows.size > KEPT) for (const i of this.rows.keys()) if (i < first - KEPT / 4 || i > last + KEPT / 4) this.rows.delete(i);
    this.came?.();
    this.paint();
    for (const go of this.waiting?.splice(0) ?? []) go();
  }

  end() { this.over = true; for (const go of this.waiting ?? []) go(); this.watch.disconnect(); this.hands.abort(); clearTimeout(this.rest); clearTimeout(this.wait); }
}

// A tap on touch glass moves by some pixels, and the details may come up between two of them, so a
// second one means the same place as the first. Answers whether this is the second.
export function twice(field, e, what) {
  const was = field.last, again = was?.what === what && e.timeStamp - was.t < TWICE;
  field.last = again ? null : { what, t: e.timeStamp };
  if (e.pointerType !== 'mouse') field.touched = performance.now();
  return again;
}

// Selects values for a view. The page answers each time, later than fast keys go on, so the answers
// to what the view asked itself are told apart from what somebody else has selected.
export function chooser(app) {
  const sent = [];
  return {
    pick(value) { sent.push(value); app.select(value); },
    // Whether this is only the answer.
    echo(value) { const at = sent.indexOf(value); if (at < 0) return false; sent.splice(0, at + 1); return true; },
  };
}

// Flags of core/views.blood.
const MARKS = [undefined, 'added', 'removed', 'changed', 'attention'];
export const flags = (n) => ({ type: n & 15, mark: MARKS[(n >> 4) & 7], inner: MARKS[(n >> 7) & 7], hit: (n & 1024) > 0, now: (n & 2048) > 0, inside: (n & 4096) > 0, repeated: (n & 8192) > 0, holds: (n & 16384) > 0, open: (n & 32768) > 0 });

// Colours an element like the row of a value on the map.
export function tint(box, f) {
  for (const [name, on] of [['data-mark', f.mark], ['data-hit', f.now ? 'now' : f.hit ? 'one' : null]]) if (on) box.setAttribute(name, on); else box.removeAttribute(name);
}
// The signs of a value, and small ones for what is inside it and cannot be seen.
export function signs(f) {
  const out = [];
  if (f.mark) out.push(signOf(f.mark));
  if (f.inner) { const s = signOf(f.inner); s.classList.add('inner'); s.setAttribute('aria-label', `Inside: ${s.getAttribute('aria-label').toLowerCase()}`); out.push(s); }
  if (f.inside) out.push(el('span', { className: 'pin', role: 'img', 'aria-label': 'Search results inside' }));
  return out;
}

// A menu below a button or a place: [{ label, small, run, now, off }], or null for a line.
export function menu(at, items, { label, end } = {}) {
  const box = el('div', { className: 'menu kit-menu', popover: 'auto', role: 'menu', 'aria-label': label });
  const back = document.activeElement;
  box.append(...items.map((m) => (m ? el('button', { role: m.now === undefined ? 'menuitem' : 'menuitemradio', ...(m.now === undefined ? {} : { 'aria-checked': String(m.now) }), disabled: !!m.off, onclick() { box.hidePopover(); m.run(); } }, el('span', { textContent: m.label }), ...(m.small ? [el('small', { textContent: m.small })] : [])) : el('hr'))));
  document.body.append(box);
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const all = [...box.querySelectorAll('button:not(:disabled)')], now = all.indexOf(document.activeElement);
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all.at(to % all.length)?.focus();
  });
  box.addEventListener('toggle', (e) => {
    if (e.newState === 'open') return;
    if (box.contains(document.activeElement) || document.activeElement === document.body) (back?.isConnected ? back : document.body).focus({ preventScroll: true });
    setTimeout(() => box.remove(), 200);
    end?.();
  });
  box.showPopover();
  const r = at.getBoundingClientRect(), h = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8))}px`;
  box.style.top = `${r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, Math.min(r.top - h - 6, innerHeight - h - 8)) : r.bottom + 6}px`;
  (box.querySelector('[aria-checked="true"]') ?? box.querySelector('button:not(:disabled)'))?.focus();
  return box;
}

// A page in place of rows: what is the matter, and what a person can do.
export const nothing = (title, text, ...acts) => el('div', { className: 'stage-none' }, el('strong', { textContent: title }), el('p', { textContent: text }), el('div', {}, ...acts.map(([label, run], i) => el('button', { className: i ? 'text' : 'text strong', textContent: label, onclick: run }))));
export const small = () => compact.matches;
