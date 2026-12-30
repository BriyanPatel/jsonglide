// The panel that a tool fills: beside the map, or a sheet at the bottom of a narrow screen. It has
// one place each for progress, a line about the result, faults, the result and buttons, so that all
// tools look and behave alike. At most one tool is open.

import { $, compact, count, el, keep, narrow, signOf, signs } from '../bits.js';
import { sheet } from '../sheet.js';
import { List } from './list.js';

const LEAST = 280, MAP = 340;    // widths in CSS pixels that the panel and the map keep
const CODE = 300_000;            // letters of a text shown; copying and saving take all of it
const COLOURED = 60_000;

export class Panel {
  constructor(app, leave) {
    this.app = app;
    this.box = $('tool');
    this.body = $('tool-body');
    this.up = 0;
    $('tool-close').onclick = leave;
    $('tool-size').onclick = () => { const { half, most } = this.heights(); this.lift(this.up < half - 1 ? half : this.up < most - 1 ? most : 0); };
    // The button goes when the work ends, and the keys should not go with it.
    $('tool-stop').onclick = () => { this.job?.stop(); this.focus(this.box); };
    this.box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.job) this.job.stop(); else leave();
    });
    // What has the focus may be put elsewhere, or go with the result it belongs to. The keys stay with
    // it, or else with the panel.
    let held = null;
    document.addEventListener('pointerdown', () => { held = null; }, true);
    document.addEventListener('focusin', (e) => { held = this.box.contains(e.target) ? e.target : null; });
    new MutationObserver(() => { if (held && this.open && document.activeElement === document.body) this.focus(held.checkVisibility() ? held : this.box); }).observe(this.box, { subtree: true, childList: true, attributeFilter: ['hidden'] });
    // The sheet rests low, where only its head shows, half way up, or as high as the map.
    sheet(this.box, $('tool-head'), leave, {
      size: () => this.up,
      most: () => this.heights().most,
      set: (n) => this.lift(n),
      follow: (on) => { this.box.style.transition = on ? 'none' : ''; },
      rest: (v) => { const { half, most } = this.heights(), to = this.up - v * 0.15; return to > (half + most) / 2 ? most : to > half / 2 ? half : 0; },
    });
    const grip = $('tool-grip');
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const from = this.box.offsetWidth + e.clientX;
      grip.setPointerCapture(e.pointerId);
      grip.onpointermove = (m) => this.widen(from - m.clientX, true);
      grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; };
    });
    grip.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: 24, ArrowRight: -24 }[e.key];
      if (step) { e.preventDefault(); this.widen(this.box.offsetWidth + step, true); }
    });
    addEventListener('resize', () => { if (this.open) { this.fit(); if (narrow.matches) this.lift(Math.min(this.up, this.heights().most)); } });
  }

  get open() { return !this.box.hidden; }

  begin(tool) {
    this.tool = tool;
    this.again = null;
    $('tool-title').textContent = tool.title;
    this.box.setAttribute('aria-label', tool.title);
    $('tool-close').setAttribute('aria-label', `Close: ${tool.title}`);
    this.clear();
    this.box.hidden = false;
    document.body.dataset.tool = tool.id;
    this.fit();
    this.lift(this.heights().half);
    this.focus(this.box);
  }

  end() {
    this.job?.stop();
    this.job = null;
    this.box.hidden = true;
    delete document.body.dataset.tool;
    this.clear();
    this.fit();
  }

  clear() {
    this.busy(null);
    this.say('');
    this.error('');
    this.legend({});
    this.acts([]);
    this.body.replaceChildren();
    this.front();
    $('tool-stale').hidden = true;
  }

  // ---- for tools: `body` is the place for fields and results

  focus(what) { what.focus({ preventScroll: true }); }
  // Fields above progress, faults and results, so that they stay where they are while a person types.
  front(fields) { this.fields?.remove(); this.fields = fields; if (fields) $('tool-head').after(fields); }
  // One line about the result, also read out.
  say(text) { $('tool-said').textContent = text; }
  error(text) { $('tool-error').textContent = text; if (text) this.say(''); }
  busy(text, share) {
    $('tool-busy').hidden = text === null;
    if (text === null) return;
    $('tool-busy-text').textContent = text;
    if (share === undefined) $('tool-bar').removeAttribute('value'); else $('tool-bar').value = share;
  }
  // The signs on the map and how many there are: { added: 3, changed: 1 }.
  legend(counts) {
    $('tool-legend').replaceChildren(...Object.entries(counts).map(([mark, n]) => el('span', {}, signOf(mark, ''), `${signs[mark]} `, el('b', { textContent: count(n) }))));
  }
  // Buttons at the foot: [{ label, run, strong, disabled }].
  acts(list) {
    $('tool-acts').replaceChildren(...list.map((a) => el('button', { className: a.strong ? 'text strong' : 'text', textContent: a.label, onclick: a.run, disabled: a.disabled ?? false })));
  }
  empty(title, text = '') { this.body.replaceChildren(el('div', { className: 'tool-empty' }, el('strong', { textContent: title }), el('span', { textContent: text }))); }

  // A list of places. `pick` answers the number of a value to show, or nothing.
  list({ label, size, row, pick }) {
    const list = new List({ label, size, row, pick: (i) => { const value = pick?.(i); if (value >= 0) this.app.show(value); } });
    this.body.replaceChildren(list.box);
    list.paint();
    return list;
  }

  // Text as a result, with buttons to copy and to save it. `into` takes it in place of the whole body,
  // and `colour` answers the nodes for a text, of which only the first part gets colours.
  code(text, { name, type = 'text/plain', label = 'Result', into = this.body, colour }) {
    const shown = text.length > CODE ? text.slice(0, CODE) : text;
    const end = !colour ? 0 : shown.length > COLOURED ? shown.lastIndexOf('\n', COLOURED) + 1 : shown.length;
    into.replaceChildren(el('pre', { className: 'tool-code', tabIndex: 0, 'aria-label': label }, ...(end ? colour(shown.slice(0, end)) : []), shown.slice(end)), ...(shown === text ? [] : [el('p', { className: 'tool-cut', textContent: `The first ${count(CODE)} letters are shown. Copy and Save take all ${count(text.length)}.` })]));
    this.acts([{ label: 'Copy', strong: true, run: () => this.app.copy(text, 'Copied') }, { label: 'Save', run: () => this.app.save({ name, kind: 'tool', blob: new Blob([text], { type }) }) }]);
  }

  // Runs a function of the tool's work.js, with progress and a Stop button. Answers what it
  // returns, or undefined when it was stopped, replaced or went wrong, which the panel then says.
  async work(call, args = {}, { text = 'Working', part = `tools/${this.tool.id}/work.js`, doc = true, heard, move } = {}) {
    this.job?.stop();
    this.error('');
    this.say('');
    $('tool-stale').hidden = true;
    const wait = setTimeout(() => { if (this.job === mine) this.busy(text); }, 120);
    const mine = this.job = this.app.work.start(part, call, args, { doc, heard, move, share: (s) => { if (this.job === mine) this.busy(text, s); } });
    try {
      const done = await mine;
      return this.job === mine ? done : undefined;
    } catch (error) {
      if (this.job !== mine) return undefined;
      if (error.stopped === 'hand') this.say('Stopped'); else if (error.stopped === 'changed') this.stale(); else if (error.stopped !== 'crash') this.error(error.message);
      return undefined;
    } finally {
      clearTimeout(wait);
      if (this.job === mine) { this.job = null; this.busy(null); }
    }
  }

  // ---- for the page

  // The result belongs to an older version of the document.
  stale() {
    $('tool-stale').hidden = false;
    $('tool-again').hidden = !this.again;
    $('tool-again').onclick = () => { $('tool-stale').hidden = true; this.again(); };
  }

  widen(width, wanted) {
    const most = innerWidth - MAP - (compact.matches ? 0 : $('source').offsetWidth);
    const w = Math.round(Math.max(LEAST, Math.min(width, most)));
    document.documentElement.style.setProperty('--tool-width', `${w}px`);
    $('tool-grip').setAttribute('aria-valuenow', w);
    if (wanted) keep.set('tool-width', w);
  }
  // The source panel gives way when there is no room for both beside the map.
  fit() {
    if (!this.open || compact.matches) return;
    const over = $('source').offsetWidth + LEAST + MAP - innerWidth;
    if (over > 0 && $('source').offsetWidth) this.app.sourceWidth($('source').offsetWidth - over, true);
    this.widen(Number(keep.get('tool-width')) || 380);
  }

  heights() {
    const whole = this.box.parentElement.clientHeight, low = $('tool-head').offsetHeight;
    const most = Math.max(0, whole - low - 8);
    return { half: Math.min(most, Math.round(whole * 0.52) - low), most };
  }
  lift(n) {
    this.up = Math.max(0, n);
    clearTimeout(this.rested);
    // Beside the map of a tool the page makes room, once the sheet stands still.
    this.rested = setTimeout(() => document.documentElement.style.setProperty('--tool-low', `${Math.min(this.up, this.heights().half)}px`), 160);
    this.box.style.setProperty('--up', `${this.up}px`);
    this.box.classList.toggle('low', this.up === 0);
    const { most } = this.heights();
    $('tool-size').setAttribute('aria-label', this.up < most - 1 ? 'Make the panel larger' : 'Make the panel smaller');
    $('tool-size').classList.toggle('full', this.up >= most - 1);
  }
  // On a narrow screen the details of a value come up over the head of this sheet, and when they
  // go it returns to where it was.
  makeWay(on) {
    if (!this.open || !narrow.matches) return;
    if (on && this.up > 0) { this.was = this.up; this.lift(0); } else if (!on && this.was) { if (this.up === 0) this.lift(this.was); this.was = 0; }
  }
}
