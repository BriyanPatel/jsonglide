// One webview with the page in it.

import * as vscode from 'vscode';
import { Pieces } from './pieces.js';
import { size } from './limits.js';
import { fail, warn } from './say.js';
import { wrap } from './wrap.js';

let app;                         // the finished page and what is put into it, read once
async function parts(root) {
  const read = async (...path) => new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...path)));
  const [html, script, style] = await Promise.all([read('app', 'index.html'), read('dist', 'page.js'), read('dist', 'page.css')]);
  return { html, script, style };
}
const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const nameOf = (uri) => uri.path.split('/').pop() || uri.path;

// What the page calls the text. Only these endings say JSON to it. Any other text is JSON too, or
// the page might take it for another format and turn it into something else.
export const called = (uri) => { const name = nameOf(uri); return /\.(json|geojson|jsonl|ndjson)$/i.test(name) ? name : `${name}.json`; };

export class View {
  // `hears` has a function for each message of the page, and `opened` for the pieces it sends.
  constructor(context, panel, uri, hears) {
    this.panel = panel;
    this.uri = uri;
    this.hears = hears;
    this.answers = new Map();
    this.asked = 0;
    this.pieces = new Pieces((m) => panel.webview.postMessage(m));
    panel.webview.options = { enableScripts: true, localResourceRoots: [] };
    panel.iconPath = { light: vscode.Uri.joinPath(context.extensionUri, 'icons', 'map-light.svg'), dark: vscode.Uri.joinPath(context.extensionUri, 'icons', 'map-dark.svg') };
    panel.webview.onDidReceiveMessage((m) => this.#take(m));
    panel.onDidDispose(() => { this.gone = true; this.pieces.end(); for (const a of this.answers.values()) a.fail(new Error('The map was closed')); this.answers.clear(); });
    this.ready = (app ??= parts(context.extensionUri)).then((p) => { if (!this.gone) panel.webview.html = wrap(p.html, { ...p, nonce: random() }); });
    this.ready.catch((error) => { app = null; fail(`JSONGlide could not start: ${error.message}`); });
  }

  post(t, more) { if (!this.gone) this.panel.webview.postMessage({ t, ...more }); }
  open(about, length, read) { return this.pieces.send(about, length, read); }

  // The text of the map now, as bytes.
  text() {
    const id = ++this.asked;
    return new Promise((done, fail) => { this.answers.set(id, { done, fail }); this.post('give', { id }); });
  }

  #answer(id, how, what) { this.answers.get(id)?.[how](what); this.answers.delete(id); }

  #take(m) {
    if (m.t === 'cannot') { this.#answer(m.id, 'fail', new Error(m.text)); return; }
    if (m.t === 'unread') { warn(`${m.name} is empty or could not be read.`); return; }
    if (m.t !== 'piece' && m.t !== 'more') { this.hears[m.t]?.(m); return; }
    // A map loaded anew does not know the pieces of the one before.
    const whole = this.pieces.take(m);
    if (!whole) return;
    const { about, bytes } = whole;
    if (about.what === 'text') this.#answer(about.id, 'done', bytes);
    if (about.what === 'stray') stray(about.name, bytes);
    if (about.what === 'file') this.#save(about, bytes);
  }

  // A picture, another format, or what a tool made. The page gives each a name of its own, so the
  // document is never what is offered to be written over.
  async #save({ name }, bytes) {
    const end = name.split('.').pop();
    const beside = this.uri.scheme === 'untitled' ? vscode.workspace.workspaceFolders?.[0]?.uri : vscode.Uri.joinPath(this.uri, '..');
    const target = await vscode.window.showSaveDialog({ defaultUri: beside && vscode.Uri.joinPath(beside, name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_')), filters: { [end.toUpperCase()]: [end] } });
    if (!target) return;
    try {
      await vscode.workspace.fs.writeFile(target, bytes);
      vscode.window.setStatusBarMessage(`Saved ${nameOf(target)}, ${size(bytes.length)}`, 5000);
    } catch (error) { fail(`${nameOf(target)} could not be saved: ${error.message}`); }
  }
}

// What was dropped or pasted on a map becomes a new document with a map of its own.
async function stray(name, bytes) {
  try {
    const document = await vscode.workspace.openTextDocument({ language: 'json', content: new TextDecoder().decode(bytes) });
    await vscode.commands.executeCommand('jsonglide.open', document.uri);
  } catch (error) { fail(`${name} could not be opened: ${error.message}`); }
}
