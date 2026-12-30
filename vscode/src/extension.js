// The commands and the two kinds of editors. Files up to 50 MB are documents of VS Code, see link.js.
// Larger files are read directly, see large.js.

import * as vscode from 'vscode';
import { LargeEditor } from './large.js';
import { DOCUMENT, LARGEST, tooLarge } from './limits.js';
import { Link, links } from './link.js';
import { fail, info } from './say.js';
import { nameOf } from './view.js';

const MAP = 'jsonglide.map', LARGE = 'jsonglide.large', PART = 'jsonglide.selection';
// A map keeps its place while another tab covers it.
const keep = { retainContextWhenHidden: true };

export function activate(context, reader) {
  const active = () => [...links].find((l) => l.panel.active);

  async function open(uri, at = null) {
    // Above 50 MB there is no active text editor, but there is still a tab.
    const here = vscode.window.tabGroups.activeTabGroup.activeTab?.input?.uri;
    uri ??= vscode.window.activeTextEditor?.document.uri ?? here;
    if (!uri) { info('Open a JSON file first, then its map.'); return; }
    let kind = MAP;
    if (uri.scheme !== 'untitled') {
      try {
        const { size } = await vscode.workspace.fs.stat(uri);
        if (size > LARGEST) { fail(tooLarge(nameOf(uri), size)); return; }
        if (size > DOCUMENT) kind = LARGE;
      } catch (error) {
        // Some documents have no file, such as one side of a comparison.
        if (!vscode.workspace.textDocuments.some((d) => d.uri.toString() === uri.toString())) { fail(`${nameOf(uri)} could not be read: ${error.message}`); return; }
      }
    }
    // The map that is there already, or a new one beside the text.
    const { all } = vscode.window.tabGroups, same = (tab, is) => tab?.input instanceof is && tab.input.uri.toString() === uri.toString();
    const there = all.find((g) => g.tabs.some((t) => same(t, vscode.TabInputCustom) && t.input.viewType === kind));
    const column = there?.viewColumn ?? (all.some((g) => same(g.activeTab, vscode.TabInputText)) ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active);
    await vscode.commands.executeCommand('vscode.openWith', uri, kind, column);
    if (at !== null) [...links].find((l) => !l.part && l.document.uri.toString() === uri.toString() && l.panel.active)?.find(at);
  }

  function openSelection() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.selection.isEmpty) { info('Select some JSON first, then open its map.'); return; }
    const { document, selection } = editor;
    const { start, end } = selection;
    const lines = start.line === end.line ? `line ${start.line + 1}` : `lines ${start.line + 1} to ${end.line + 1}`;
    const panel = vscode.window.createWebviewPanel(PART, `${nameOf(document.uri)}, ${lines}`, vscode.ViewColumn.Beside, keep);
    new Link(context, document, panel, { from: document.offsetAt(start), to: document.offsetAt(end) });
  }

  const command = (name, run) => vscode.commands.registerCommand(`jsonglide.${name}`, run);
  context.subscriptions.push(
    command('open', (uri) => open(uri instanceof vscode.Uri ? uri : undefined)),
    command('openSelection', openSelection),
    command('showOnMap', () => { const e = vscode.window.activeTextEditor; if (e) return open(e.document.uri, e.document.offsetAt(e.selection.active)); }),
    command('showText', () => (active()?.view ?? large.active())?.post('point')),
    vscode.window.registerCustomEditorProvider(MAP, { resolveCustomTextEditor(document, panel) { return new Link(context, document, panel).view.ready; } }, { webviewOptions: keep, supportsMultipleEditorsPerDocument: true }),
  );
  const large = new LargeEditor(context, reader);
  context.subscriptions.push(vscode.window.registerCustomEditorProvider(LARGE, large, { webviewOptions: keep, supportsMultipleEditorsPerDocument: false }));
}
