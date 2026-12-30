// The Tools menu. Each tool has a small description in tools/, which the build collects, and its
// code in a folder of the same name, which is unpacked on first use. So is the panel they share.

import { tools } from './tools/index.js';
import { $, compact, el, keyLine } from './bits.js';

export { tools };

export class Tools {
  // `ready` says whether a map is open that a tool can read.
  constructor(app, ready) {
    this.app = app;
    this.ready = ready;
    if (!tools.length) return;
    document.body.dataset.extra = '';
    $('tools').hidden = $('more-tools').hidden = false;
    $('tools-menu').append(...tools.map((t) => el('button', { role: 'menuitem', 'data-do': `tool:${t.id}` }, t.title, ...(t.key ? [el('kbd', { textContent: t.key.toUpperCase() })] : []))));
    $('keys-views').after(...[['T', 'Open the menu of tools'], ...tools.filter((t) => t.key).flatMap((t) => [[t.key.toUpperCase(), t.title], ...(t.help ?? [])])].map(keyLine));
    app.on('selection', (value, fresh) => { if (!app.guest() && (!value || fresh)) this.panel?.makeWay(value !== null); });
    app.on('document', (how) => this.changed(how));
    app.on('gone', () => this.close(false));
  }

  can(id) { const t = tools.find((t) => t.id === id); return t?.needs === 'nothing' || (this.ready() && (t?.when?.(this.app.facts()) ?? true)); }
  byKey(key) { return tools.find((t) => t.key === key && this.can(t.id)); }

  // Files and text that are dropped or pasted go to a tool that has `take`. `takes` is what the page
  // says then, if anything.
  takes() { const now = this.now?.tool; return now?.take ? now.says ?? `${tools.find((t) => t.id === this.now.id).drop} ${this.app.name()}` : ''; }
  take(what) { if (!this.now?.tool?.take) return false; this.now.tool.take(what); return true; }
  // Keys that work while the tool is open.
  press(key) { const run = this.now?.tool?.keys?.[key]; run?.(); return !!run; }

  // `given` goes to `take` of the tool.
  async open(id, given) {
    const tool = tools.find((t) => t.id === id), stored = this.app.stored();
    if (stored !== true && !await stored) return;
    if (this.now?.id === id) { if (given && this.now.tool) this.take(given); if (!this.panel) return; if (this.panel.up === 0) this.panel.lift(this.panel.heights().half); this.panel.focus(this.panel.box); return; }
    this.close(false);
    if (compact.matches) this.app.source(false);
    const mine = this.now = { id };
    try {
      const { Panel } = await this.app.parts.code('panel/panel.js');
      if (this.now !== mine) return;
      this.panel ??= new Panel(this.app, () => this.close());
      this.panel.begin(tool);
      const module = await this.app.parts.code(`tools/${id}/panel.js`);
      if (this.now !== mine) return;
      mine.tool = (await module.open(this.panel, this.app)) ?? {};
      if (this.now !== mine) { mine.tool.close?.(); return; }
      this.panel.again = mine.tool.run && (() => mine.tool.run());
      if (!$('tool-stale').hidden) this.panel.stale();
      if (given) this.take(given);
    } catch (error) {
      if (error.stopped === undefined) console.error(error);
      if (this.now === mine) this.panel?.error(`This tool could not start: ${error.message}`);
    }
  }

  close(focus = true) {
    const was = this.now;
    if (!was) return;
    this.now = null;
    const had = this.panel?.box.contains(document.activeElement);
    was.tool?.close?.();
    this.panel?.end();
    this.app.ask({ t: 'unmark' });
    if (focus && had) this.app.focus();
  }

  // After a change the numbers of values may mean something else. A tool that can go on says so by
  // having `changed`; another one is told to run again, and closes when a new document opens.
  changed(how) {
    if (!this.now) return;
    if (how === 'open' && !this.can(this.now.id)) { this.close(); return; }
    const { tool } = this.now;
    if (tool?.changed) tool.changed(how); else if (how === 'open' && tools.find((t) => t.id === this.now.id).needs !== 'nothing') this.close(); else if (tool) this.panel.stale();
  }
}
