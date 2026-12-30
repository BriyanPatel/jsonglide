// The switch between the map and other views of the document. Each view has a small description in
// views/, which the build collects, and its code in a folder of the same name. Without any, there
// is no switch.

import { views } from './views/index.js';
import { $, el, keyLine, narrow } from './bits.js';

export { views };

export class Views {
  constructor(app) {
    this.app = app;
    this.now = 'map';
    if (!views.length) return;
    document.body.dataset.extra = '';
    for (const id of ['views', 'more-views']) {
      const box = $(id);
      box.hidden = false;
      box.append(...[{ id: 'map', title: 'Map' }, ...views].map((v) => el('label', {}, el('input', { type: 'radio', name: id, value: v.id, checked: v.id === 'map', onchange: () => this.show(v.id, false, document.documentElement.hasAttribute('data-hand')) }), v.title)));
    }
    $('keys-views').hidden = false;
    $('keys-views').after(...views.flatMap((v) => v.help ?? []).map(keyLine));
    app.on('selection', (value, fresh, show) => this.view?.select?.(value, show));
    app.on('document', (how) => { if (this.view) this.view.changed?.(how); else if (this.now !== 'map' && !app.facts().broken) this.show(this.now, true); });
    app.on('gone', () => this.show('map'));
    app.on('found', () => this.view?.signs?.());
    app.on('marks', () => this.view?.signs?.());
    // The details lie beside the view, or below it where there is no room.
    this.stage = $('stage');
    this.sizes = new ResizeObserver(() => this.dock());
    for (const id of ['map', 'inspector']) this.sizes.observe($(id));
    // What hands the keyboard to the map means the view in front of it.
    $('map').addEventListener('focus', () => this.view?.focus?.());
  }

  allow(on) { for (const input of document.querySelectorAll('#views input, #more-views input')) input.disabled = !on; }
  next() { const all = ['map', ...views.map((v) => v.id)]; this.show(all[(all.indexOf(this.now) + 1) % all.length], false, true); }

  dock() {
    if (this.now === 'map') return;
    const map = $('map'), card = $('inspector'), low = map.clientWidth < 720;
    document.body.dataset.dock = low ? 'low' : 'side';
    const there = card.offsetWidth > 0, tool = narrow.matches && document.body.dataset.tool ? 62 : 0;
    this.stage.style.right = there && !low ? `${map.clientWidth - card.offsetLeft + 14}px` : '';
    this.stage.style.bottom = there && low ? `${map.clientHeight - card.offsetTop}px` : tool ? `${tool}px` : '';
  }

  // `goes` when the keys are to go there as well. The arrow keys of the switch stay with it.
  async show(id, anew, goes) {
    if (id === this.now && !anew || !views.length) return;
    this.now = id;
    const mine = this.turn = {};
    this.view?.close?.();
    this.view = null;
    const map = $('map'), stage = $('stage'), held = document.activeElement;
    goes ||= held === map || held === document.body || stage.contains(held);
    const title = views.find((v) => v.id === id)?.title ?? 'Map';
    for (const input of document.querySelectorAll('#views input, #more-views input')) input.checked = input.value === id;
    stage.replaceChildren();
    stage.hidden = id === 'map';
    map.setAttribute('aria-label', title);
    map.setAttribute('role', id === 'map' ? 'application' : 'group');
    if (id === 'map') {
      delete document.body.dataset.view;
      this.app.changedView();
      this.app.ask({ t: 'reveal' });
      if (goes) this.app.focus();
      return;
    }
    document.body.dataset.view = id;
    this.app.changedView();
    this.dock();
    try {
      const kit = await this.app.parts.code('stage/stage.js');
      const module = await this.app.parts.code(`views/${id}/view.js`);
      if (this.turn !== mine) return;
      const view = await module.open(stage, this.app, kit);
      if (this.turn !== mine) { view.close?.(); return; }
      this.view = view;
      view.select?.(this.app.selection(), 1);
      if (goes) view.focus?.();
    } catch (error) {
      // What the worker says about the document is for the person, the rest is a mistake in the view.
      if (error.stopped === undefined) console.error(error);
      if (this.turn === mine) stage.replaceChildren(el('div', { className: 'stage-fault' }, el('strong', { textContent: `${title} cannot be shown now` }), el('span', { textContent: error.message })));
    }
  }
}
