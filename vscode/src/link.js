// A map of a document that VS Code has open, or of a part of it. The document is the original: an
// edit on the map becomes an edit of the document, and the map follows every change of the text.
// page/sync.js, in the page, decides what goes where.

import * as vscode from 'vscode';
import { PIECE } from './pieces.js';
import { fail, info, warn } from './say.js';
import { called, nameOf, View } from './view.js';

export const links = new Set();
// In high contrast a value gets a frame, for there a ground cannot be seen.
const marks = [false, true].map((frame) => vscode.window.createTextEditorDecorationType({
  ...(frame ? { border: '1px dashed', borderColor: new vscode.ThemeColor('contrastActiveBorder') } : { backgroundColor: new vscode.ThemeColor('editor.wordHighlightStrongBackground') }),
  overviewRulerColor: new vscode.ThemeColor('editorOverviewRuler.wordHighlightStrongForeground'), overviewRulerLane: vscode.OverviewRulerLane.Center,
}));
function paint(editor, ranges) {
  const frame = vscode.window.activeColorTheme.kind >= vscode.ColorThemeKind.HighContrast;
  editor.setDecorations(marks[Number(!frame)], []);
  editor.setDecorations(marks[Number(frame)], ranges);
}
const following = () => vscode.workspace.getConfiguration('jsonglide').get('followSelection', true);
const same = (a, b) => a.toString() === b.toString();

export class Link {
  // `part` is { from, to } when only that much of the document is on the map.
  constructor(context, document, panel, part = null) {
    this.document = document;
    this.panel = panel;
    this.part = part;
    this.own = null;             // the edit that is being made
    this.wanted = null;          // where to go once the map is open
    this.view = new View(context, panel, document.uri, this);
    links.add(this);
    const ends = [
      vscode.workspace.onDidChangeTextDocument((e) => { if (e.document === document && e.contentChanges.length) this.#changed(e.contentChanges); }),
      vscode.window.onDidChangeTextEditorSelection((e) => {
        if (e.textEditor.document !== document || !following() || e.kind === undefined || e.kind === vscode.TextEditorSelectionChangeKind.Command) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.look(document.offsetAt(e.selections[0].active), 1), 120);
      }),
      vscode.window.onDidChangeActiveColorTheme(() => { if (this.range) for (const editor of this.#editors()) paint(editor, [this.range]); }),
      vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('jsonglide')) this.view.post('follow', { on: following() }); }),
    ];
    panel.onDidDispose(() => { clearTimeout(this.timer); this.left(); links.delete(this); for (const e of ends) e.dispose(); });
  }

  // ---- the page tells

  async ready() {
    this.own = null;
    this.open = false;
    const { from, to } = this.part ?? { from: 0, to: Infinity };
    const version = this.document.version, text = this.document.getText();
    const bytes = new TextEncoder().encode(this.part ? text.slice(from, to) : text);
    this.late = [];
    await this.view.open({ kind: this.part ? 'part' : 'text', name: this.part ? 'selection.json' : called(this.document.uri), version, follow: following() }, bytes.length, (a, b) => bytes.slice(a, Math.min(b, a + PIECE)));
    // What changed while the text was on its way comes after it.
    const late = this.late;
    this.late = null;
    for (const m of late ?? []) this.view.post('change', m);
  }
  opened() {
    this.open = true;
    if (this.wanted !== null) this.look(this.wanted, 2);
    this.wanted = null;
  }

  async edit({ version, at, del, put }) {
    const { document } = this, from = at + (this.part?.from ?? 0);
    if (version !== document.version) { this.view.post('refused', { stale: true }); return; }
    const change = new vscode.WorkspaceEdit();
    change.replace(document.uri, new vscode.Range(document.positionAt(from), document.positionAt(from + del)), put);
    this.own = { from, del };
    let done = false;
    try { done = await vscode.workspace.applyEdit(change); } catch { /* said below */ }
    if (!this.own) return;       // it arrived
    this.own = null;
    this.view.post('refused', { stale: document.version !== version });
    if (!done && document.version === version) warn(`VS Code did not change ${nameOf(document.uri)}. It may be read-only.`);
  }

  async lost({ text }) {
    const copy = 'Copy My Change';
    const said = `${nameOf(this.document.uri)} was changed in the same place at the same time, so your change on the map was not made. The map shows the text as it is now.`;
    if (await warn(said, ...(text ? [copy] : [])) === copy) vscode.env.clipboard.writeText(text);
  }

  // A value was selected on the map: its text comes into view where it is open.
  show({ version, at, to }) {
    if (version !== this.document.version) return;
    const range = this.range = this.#range(at, to);
    for (const editor of this.#editors()) {
      paint(editor, [range]);
      if (!editor.visibleRanges.some((v) => v.contains(range.start))) editor.revealRange(new vscode.Range(range.start, range.start), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }
  }
  left() { this.range = null; for (const editor of this.#editors()) paint(editor, []); }

  async go({ at }) {
    const start = at === undefined ? undefined : this.#range(at, at).start;
    const open = this.#editors()[0];
    const editor = await vscode.window.showTextDocument(this.document, { viewColumn: open?.viewColumn ?? vscode.ViewColumn.Beside, ...(start && { selection: new vscode.Range(start, start) }) });
    if (start) editor.revealRange(new vscode.Range(start, start), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  async step({ again }) {
    const what = again ? 'redo' : 'undo';
    if (!this.part) { await vscode.commands.executeCommand(what); return; }
    // Only an editor of the document has its history. It gets the keys for a moment.
    await vscode.window.showTextDocument(this.document, { viewColumn: this.#editors()[0]?.viewColumn ?? vscode.ViewColumn.Beside });
    await vscode.commands.executeCommand(what);
    this.panel.reveal(this.panel.viewColumn);
  }

  async save() { if (!await this.document.save() && this.document.isDirty) warn(`${nameOf(this.document.uri)} was not saved.`); }

  async crash() {
    this.open = false;
    if (await fail(`The map of ${nameOf(this.document.uri)} ran into a problem. Your text is not affected.`, 'Open the Map Again')) this.ready();
  }

  // ---- the document tells

  #changed(all) {
    this.range = null;
    const own = this.own !== null && all.length === 1 && all[0].rangeOffset === this.own.from && all[0].rangeLength === this.own.del;
    if (own) this.own = null;
    let changes = all.map((c) => ({ at: c.rangeOffset, del: c.rangeLength, put: c.text }));
    if (this.part) {
      changes = this.#inside(changes, own);
      if (!changes) return;
    }
    const m = { version: this.document.version, own, changes };
    if (this.late) this.late.push(m); else this.view.post('change', m);
  }

  // The changes within the part. The part moves along with what happens before it.
  #inside(changes, own) {
    const { part } = this, out = [];
    for (const { at, del, put } of changes) {
      const more = put.length - del;
      if (at >= part.from && at + del <= part.to && (own || del || (at > part.from && at < part.to))) { out.push({ at: at - part.from, del, put }); part.to += more; }
      else if (at + del <= part.from) { part.from += more; part.to += more; }
      else if (at < part.to) { this.#end(); return null; }
    }
    return out;
  }
  #end() {
    const name = nameOf(this.document.uri);
    this.panel.dispose();
    info(`The selected text of ${name} was changed as a whole, so its map was closed.`);
  }

  look(at, show) {
    // Beside the text of a line, its nearest value is meant.
    const line = this.document.lineAt(this.document.positionAt(at)), start = this.document.offsetAt(line.range.start);
    const last = line.text.trimEnd().replace(/,$/, '').length - 1;
    at = Math.max(start + line.firstNonWhitespaceCharacterIndex, Math.min(at, start + Math.max(last, 0)));
    const from = this.part?.from ?? 0;
    if (at < from || at > (this.part?.to ?? Infinity)) return;
    this.view.post('look', { at: at - from, version: this.document.version, show });
  }
  // Goes to a place, also when the map is still being opened.
  find(at) { if (this.open) this.look(at, 2); else this.wanted = at; }

  #range(at, to) { const from = this.part?.from ?? 0; return new vscode.Range(this.document.positionAt(from + at), this.document.positionAt(from + to)); }
  #editors() { return vscode.window.visibleTextEditors.filter((e) => same(e.document.uri, this.document.uri)); }
}
