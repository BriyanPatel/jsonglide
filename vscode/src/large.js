// A map of a file above 50 MB. VS Code does not give such a file to extensions as text, so this is an
// editor of its own: it reads the bytes, and VS Code asks it to undo, save and keep a backup.

import * as vscode from 'vscode';
import { LARGEST, tooLarge } from './limits.js';
import { fail, info, warn } from './say.js';
import { called, nameOf, View } from './view.js';

const stampOf = async (uri) => { const { mtime, size } = await vscode.workspace.fs.stat(uri); return { mtime, size }; };
const equal = (a, b) => a.mtime === b.mtime && a.size === b.size;
const beside = (uri) => uri.with({ path: `${uri.path}.stamp` });
const drop = (backup) => { if (backup) for (const uri of [backup, beside(backup)]) vscode.workspace.fs.delete(uri).then(undefined, () => {}); };

// In a browser VS Code cannot do much when its page closes. Then it may come back with the map, but
// without the backup of what was changed on it. So the backups are looked through here as well.
const browser = () => vscode.env.uiKind === vscode.UIKind.Web;

class Large {
  constructor(uri, stamp, from) {
    this.uri = uri;
    this.stamp = stamp;          // how the file was when it was read
    this.from = from;            // where the text is: the file, or a backup of the map
    this.dirty = from !== uri;
    this.edits = 0;
    this.saving = null;
    this.left = null;            // a backup that VS Code had forgotten
  }
  dispose() {
    this.watcher?.dispose();
    // Closed without saving, so nobody wants these changes back.
    if (browser()) { drop(this.backup); drop(this.left); }
  }
}

export class LargeEditor {
  constructor(context, reader) {
    this.context = context;
    this.reader = reader;
    this.changes = new vscode.EventEmitter();
    this.open = new Set();
    this.onDidChangeCustomDocument = this.changes.event;
  }

  active() { return [...this.open].find((v) => v.panel.active); }

  async openCustomDocument(uri, { backupId }) {
    const now = await stampOf(uri).catch((error) => { if (backupId) return null; throw error; });
    if (now?.size > LARGEST) throw new Error(tooLarge(nameOf(uri), now.size));
    // A backup belongs to the file as it was then, so a later change of the file is noticed on saving.
    const read = async (from) => ({ from, ...JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(beside(from)))) });
    const known = backupId && await read(vscode.Uri.parse(backupId)).catch(() => null);
    const found = known || (browser() && await this.#left(uri, read));
    if (!found) {
      if (backupId) warn(`The changes of ${nameOf(uri)} that were not saved could not be found again. The map shows the file.`);
      return new Large(uri, now ?? await stampOf(uri), uri);
    }
    const document = new Large(uri, { mtime: found.mtime, size: found.size }, found.from);
    if (!known) document.left = found.from;
    return document;
  }

  async #left(uri, read) {
    const folder = this.context.storageUri ?? this.context.globalStorageUri;
    for (const [name] of await vscode.workspace.fs.readDirectory(folder).then((all) => all, () => [])) {
      if (!name.endsWith('.stamp')) continue;
      const one = await read(vscode.Uri.joinPath(folder, name.slice(0, -6))).catch(() => null);
      if (one?.uri === uri.toString()) return one;
    }
    return null;
  }

  async resolveCustomEditor(document, panel) {
    const name = nameOf(document.uri);
    const view = document.view = new View(this.context, panel, document.uri, {
      ready: () => this.#read(document),
      opened: () => { if (document.left) this.changes.fire({ document }); },
      edited: () => {
        document.dirty = true;
        document.edits++;
        this.changes.fire({ document, label: 'Edit on the map', undo: () => this.#step(document, false), redo: () => this.#step(document, true) });
      },
      step: ({ again }) => vscode.commands.executeCommand(again ? 'redo' : 'undo'),
      // With the keys VS Code has saved already, or somebody has just said no to it.
      save: async () => { await document.saving; if (document.dirty && (document.tried?.edits !== document.edits || Date.now() - document.tried.at > 2000)) await vscode.commands.executeCommand('workbench.action.files.save'); },
      go: ({ line, letter }) => vscode.commands.executeCommand('vscode.openWith', document.uri, 'default', { viewColumn: vscode.ViewColumn.Beside, ...(line !== undefined && { selection: new vscode.Range(line, letter, line, letter) }) }),
      crash: async ({ kept }) => {
        const again = 'Read the File Again';
        const text = kept ? 'Your changes are still there: save the file now.' : 'The file has not changed.';
        if (await fail(`The map of ${name} ran into a problem. ${text}`, ...(kept ? [] : [again])) === again) this.#read(document);
      },
    });
    this.open.add(view);
    panel.onDidDispose(() => this.open.delete(view));
    // Not the name itself as the pattern, for `[` and `*` in it would mean something else.
    document.watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.joinPath(document.uri, '..'), '*'));
    document.watcher.onDidChange((uri) => { if (nameOf(uri) === name) this.#moved(document); });
    return view.ready;
  }

  async #read(document) {
    const { uri, view } = document, name = nameOf(uri);
    try {
      // Moved to another window, the map starts again without what was changed on it.
      if (document.dirty && document.from === uri) {
        if (!document.backup) throw new Error('Its changes were lost when the map was moved to another window');
        document.from = document.backup;
      }
      if (document.from === uri) document.stamp = await stampOf(uri);
      const { size } = document.from === uri ? document.stamp : await vscode.workspace.fs.stat(document.from);
      if (size > LARGEST) throw new Error(tooLarge(name, size));
      const file = await this.reader(document.from);
      try {
        const [a, b] = await file.read(0, 2);
        if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) throw new Error('it is UTF-16. Above 50 MB only UTF-8 can be read');
        await view.open({ kind: 'large', name: called(uri), dirty: document.dirty }, size, (from, to) => file.read(from, to));
      } finally { await file.close(); }
    } catch (error) {
      view.post('note', { title: `${name} cannot be shown`, text: error.message });
      fail(`${name} cannot be shown: ${error.message}`);
    }
  }

  #step(document, again) { document.dirty = true; document.edits++; document.view.post('step', { again }); }

  async #moved(document) {
    if (document.saving || document.asked) return;
    const now = await stampOf(document.uri).catch(() => null);
    if (!now || equal(now, document.stamp) || document.saving || document.dirty) return;
    document.asked = true;
    const again = 'Read It Again';
    const answer = await info(`${nameOf(document.uri)} has changed on the disk. The map shows it as it was.`, again);
    document.asked = false;
    if (answer === again && !document.dirty) this.#read(document);
  }

  async #write(document, target) {
    const bytes = await document.view.text();
    await vscode.workspace.fs.writeFile(target, bytes);
  }

  saveCustomDocument(document) {
    document.saving = (async () => {
      const now = await stampOf(document.uri).catch(() => null), over = 'Write Over It';
      if (now && !equal(now, document.stamp)) {
        const answer = await warn(`${nameOf(document.uri)} has changed on the disk since the map was opened. Writing over it loses those changes.`, { modal: true }, over);
        if (answer !== over) throw new vscode.CancellationError();
      }
      // An edit made while a large file was being written must be in it too.
      for (let edits = -1; edits !== document.edits;) {
        edits = document.edits;
        await this.#write(document, document.uri);
        document.stamp = await stampOf(document.uri);
      }
      document.dirty = false;
      document.from = document.uri;
      document.backup = null;
      this.#done(document);
      document.view.post('saved');
    })();
    const done = document.saving;
    document.saving = done.catch(() => {}).then(() => { document.saving = null; document.tried = { edits: document.edits, at: Date.now() }; });
    return done;
  }
  saveCustomDocumentAs(document, target) { return this.#write(document, target); }

  async revertCustomDocument(document) {
    document.dirty = false;
    document.from = document.uri;
    document.backup = null;
    this.#done(document);
    await this.#read(document);
  }

  #done(document) { drop(document.left); document.left = null; }

  async backupCustomDocument(document, { destination }) {
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(destination, '..'));
    await this.#write(document, destination);
    await vscode.workspace.fs.writeFile(beside(destination), new TextEncoder().encode(JSON.stringify({ ...document.stamp, uri: document.uri.toString() })));
    document.backup = destination;
    this.#done(document);
    return {
      id: destination.toString(),
      delete: () => { if (document.backup === destination) document.backup = null; drop(destination); },
    };
  }
}
