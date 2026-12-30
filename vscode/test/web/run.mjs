// The extension in VS Code for the web, used like a person would.
//   node test/web/run.mjs [--browser firefox] [--only words] [--pictures folder]
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { mapOf, start } from './host.mjs';

const option = (name) => { const at = process.argv.indexOf(name); return at < 0 ? null : process.argv[at + 1]; };
const browser = option('--browser') ?? 'chromium', only = option('--only');
const root = new URL('../..', import.meta.url).pathname, folder = `${root}build/files`;
const mod = browser === 'webkit' || process.platform === 'darwin' ? 'Meta' : 'Control';

// One file above 50 MB is enough for everything about large files. It has few cards, for without a
// graphics card many are slow to draw, and that is not what is tested here.
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
copyFileSync(`${root}test/web/files/small.json`, `${folder}/small.json`);
if (browser === 'chromium') {
  const rows = Array.from({ length: 60 }, (_, i) => `{"id": ${i}, "town": "Zürich", "text": "${'some words '.repeat(85000)}"}`);
  writeFileSync(`${folder}/large.json`, `{\n"first": 12345678901234567890,\n"rows": [\n${rows.join(',\n')}]\n}\n`);
}

const vs = await start({ folder, browser });
const { page, code } = vs;
const until = async (what, f, ...args) => { for (let i = 0; i < 150; i++) { if (await f(...args)) return; await page.waitForTimeout(100); } assert.fail(`${what} did not happen`); };
const text = (name) => code((vscode, n) => vscode.workspace.textDocuments.find((d) => d.uri.path.endsWith(n))?.getText(), name);
const dirty = (name) => code((vscode, n) => vscode.workspace.textDocuments.find((d) => d.uri.path.endsWith(n)).isDirty, name);
const file = (name) => code(async (vscode, n) => new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, n))), name);
// Puts `put` in place of the first `was`, as if somebody typed it in the text.
const write = (name, was, put) => code(async (vscode, n, a, b) => {
  const d = vscode.workspace.textDocuments.find((x) => x.uri.path.endsWith(n)), at = d.getText().indexOf(a), e = new vscode.WorkspaceEdit();
  e.replace(d.uri, new vscode.Range(d.positionAt(at), d.positionAt(at + a.length)), b);
  return vscode.workspace.applyEdit(e);
}, name, was, put);
const cursor = () => code((vscode) => { const e = vscode.window.activeTextEditor; return e && [e.document.lineAt(e.selection.active).text, e.selection.active.character]; });
const openBoth = async (name, sets) => {
  await code(async (vscode, n, s) => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, n);
    if (s) await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(s));
    await vscode.window.showTextDocument(uri);
    await vscode.commands.executeCommand('jsonglide.open');
  }, name, sets);
  return mapOf(page);
};
const where = async (map, path) => (await map.evaluate(async (p) => { const to = atlas.next('where'); atlas.ask({ t: 'where', path: p }); return to; }, path));
const go = (map, path) => map.evaluate(async (p) => { const to = atlas.next('where'); atlas.ask({ t: 'where', path: p }); atlas.ask({ t: 'select', value: (await to).value, show: 2 }); }, path);
const shown = (map) => map.evaluate(() => document.getElementById('value').textContent);
// Double-clicks a value on the map and types another one.
async function type(map, path, put, { done = true } = {}) {
  await go(map, path);
  let rect = null;
  // The flight there is over when the value stands still.
  for (let was = '', zoom = 0; was !== JSON.stringify(rect) || !rect || zoom < 0.8;) { was = JSON.stringify(rect); await page.waitForTimeout(250); ({ rect, zoom } = await where(map, path)); }
  await map.locator('#canvas').dblclick({ position: { x: rect.x + Math.min(20, rect.w / 2), y: rect.y + rect.h / 2 } });
  await map.locator('#inline-text').waitFor({ state: 'visible' });
  await map.locator('#inline-text').fill(put);
  if (done) await map.locator('#inline-text').press('Enter');
}
const toast = (words) => page.locator('.notifications-toasts .notification-toast', { hasText: words });

// Stops the core of a map with trouble in the drawing, as in the tests of the page itself.
async function stop(map) {
  for (const w of page.workers()) await w.evaluate(() => {
    if (!globalThis.WebGL2RenderingContext || !globalThis.OffscreenCanvas) return;
    const p = WebGL2RenderingContext.prototype, draw = p.drawArraysInstanced;
    p.drawArraysInstanced = function () { p.drawArraysInstanced = draw; throw new WebAssembly.RuntimeError('on purpose'); };
  }).catch(() => {});
  await map.evaluate(() => atlas.ask({ t: 'zoom', by: 1.05, x: 200, y: 200, smooth: false }));
  await map.waitForFunction(() => document.body.dataset.state === 'refused');
}

// What VS Code would write, and where, without its dialog.
const saves = () => code((vscode) => { globalThis.saved = []; vscode.window.showSaveDialog = async ({ defaultUri }) => { globalThis.saved.push(defaultUri.path.split('/').pop()); return defaultUri; }; });
const saved = async (name) => { await until(`saving ${name}`, async () => (await code(() => globalThis.saved)).includes(name)); await until('the file', () => file(name).then(Boolean, () => false)); return file(name); };

const tests = [];
const test = (name, run, all = false) => tests.push({ name, run, all });
const SMALL = '{\n  "name": "Atlas",\n  "id": 12345678901234567890,\n  "price": 1.500,\n  "town": "Zürich 😀",\n  "after": true,\n  "list": [1, 2, 3]\n}\n';

test('an edit on the map is an edit of the document: undo, redo, save', async () => {
  const map = await openBoth('small.json');
  assert.equal(await dirty('small.json'), false);
  await type(map, '$.name', 'Glide');
  const now = SMALL.replace('Atlas', 'Glide');
  await until('the edit', async () => await text('small.json') === now);
  assert.equal(await dirty('small.json'), true);
  await map.locator('#map').press(`${mod}+z`);
  await until('undo', async () => await text('small.json') === SMALL);
  await until('undo on the map', async () => (await go(map, '$.name'), await shown(map)) === 'Atlas');
  assert.equal(await dirty('small.json'), false);
  await map.locator('#map').press(`${mod}+Shift+z`);
  await until('redo', async () => await text('small.json') === now);
  // A value still open in its field is saved too.
  await type(map, '$.price', '2.50', { done: false });
  await map.locator('#inline-text').press(`${mod}+s`);
  await until('save', async () => await file('small.json') === now.replace('1.500', '2.50') && !await dirty('small.json'));
}, true);

test('typing in the text updates the map and leaves it where it was', async () => {
  const map = await openBoth('small.json', SMALL);
  await go(map, '$.list[1]');
  await page.waitForTimeout(900);
  await map.evaluate(() => atlas.ask({ t: 'pan', dx: 33, dy: -21 }));
  await page.waitForTimeout(200);
  const before = await where(map, '$.list[1]');
  await write('small.json', '"Atlas"', '"Text"');
  await until('the new text', async () => (await map.evaluate(async () => { const to = atlas.next('found'); atlas.ask({ t: 'find', text: '"Text', scope: 0 }); await to; return document.getElementById('found').textContent; }), await map.evaluate(async () => (await (async () => { const n = atlas.next('copy'); atlas.ask({ t: 'copy', value: 1, what: 'json', id: 0 }); return n; })()).text)) === '"Text"');
  await page.waitForTimeout(600);
  const after = await where(map, '$.list[1]');
  assert.equal(after.zoom, before.zoom);
  assert.ok(Math.abs(after.rect.y - before.rect.y) < 1.5 && Math.abs(after.rect.x - before.rect.x) < 40, JSON.stringify([before, after]));
  assert.equal(await shown(map), '2');
  // Broken text: the map keeps the last good one, and the button leads to the place.
  await write('small.json', 'true', 'tru');
  await map.locator('#notice').waitFor({ state: 'visible' });
  await map.locator('#notice-go').click();
  await until('the way to the fault', async () => /"after": tru/.test((await cursor())?.[0]));
  await write('small.json', 'tru', 'true');
  await map.locator('#notice').waitFor({ state: 'hidden' });
  assert.equal(await text('small.json'), SMALL.replace('Atlas', 'Text'));
});

test('both sides at once: elsewhere both stay, in the same place the text wins and says so', async () => {
  const map = await openBoth('small.json', SMALL);
  await type(map, '$.price', '9.90', { done: false });
  await write('small.json', '"Atlas"', '"A longer name"');
  await page.waitForTimeout(500);
  await map.locator('#inline-text').press('Enter');
  const both = SMALL.replace('Atlas', 'A longer name').replace('1.500', '9.90');
  await until('both edits', async () => await text('small.json') === both);
  await type(map, '$.price', '7', { done: false });
  await write('small.json', '9.90', '8.80');
  await page.waitForTimeout(500);
  await map.locator('#inline-text').press('Enter');
  await toast('was changed in the same place at the same time').waitFor();
  assert.equal(await text('small.json'), both.replace('9.90', '8.80'));
  await until('the map follows', async () => (await go(map, '$.price'), await shown(map)) === '8.80');
});

test('from a value to its line and back', async () => {
  const map = await openBoth('small.json', SMALL);
  await go(map, '$.after');
  await page.waitForTimeout(400);
  await map.locator('#map').press('s');
  await until('the line', async () => (await cursor())?.join() === '  "after": true,,2');
  await code(async (vscode) => {
    const e = vscode.window.activeTextEditor, at = e.document.positionAt(e.document.getText().indexOf('3]'));
    e.selection = new vscode.Selection(at, at);
    await vscode.commands.executeCommand('jsonglide.showOnMap');
  });
  await until('the value', async () => await map.evaluate(() => document.getElementById('crumbs').textContent) === '$/list/[2]');
  // A click into the text is enough when both are open.
  await page.locator('.view-line', { hasText: '"price"' }).click();
  await until('the clicked line', async () => await map.evaluate(() => document.getElementById('crumbs').textContent) === '$/price');
}, true);

test('a document without a file, first empty', async () => {
  await code(async (vscode) => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'json', content: '' }));
    await vscode.commands.executeCommand('jsonglide.open');
  });
  const map = await mapOf(page, { state: 'empty' });
  await map.getByText('This document is empty').waitFor();
  await code(async (vscode) => { const e = new vscode.WorkspaceEdit(), d = vscode.workspace.textDocuments.find((x) => x.isUntitled); e.insert(d.uri, new vscode.Position(0, 0), '{"a": 1}'); await vscode.workspace.applyEdit(e); });
  await mapOf(page);
  await type(map, '$.a', '21');
  await until('the edit', () => code((vscode) => vscode.workspace.textDocuments.find((x) => x.isUntitled).getText() === '{"a": 21}'));
});

test('the selected text has a map of its own and stays a part of the document', async () => {
  await openBoth('small.json', SMALL);
  await code(async (vscode) => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    const d = vscode.workspace.textDocuments.find((x) => x.uri.path.endsWith('small.json')) ?? await vscode.workspace.openTextDocument(vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'small.json'));
    const e = await vscode.window.showTextDocument(d), at = d.getText().indexOf('[1');
    e.selection = new vscode.Selection(d.positionAt(at), d.positionAt(at + 9));
    await vscode.commands.executeCommand('jsonglide.openSelection');
  });
  const map = await mapOf(page);
  await write('small.json', '"Atlas"', '"Something longer"');
  await type(map, '$[0]', '21');
  const now = SMALL.replace('Atlas', 'Something longer').replace('[1,', '[21,');
  await until('the edit in its place', async () => await text('small.json') === now);
  await map.locator('#map').press(`${mod}+z`);
  await until('undo', async () => await text('small.json') === now.replace('[21', '[1'));
  await until('undo on the map', async () => (await go(map, '$[0]'), await shown(map)) === '1');
});

test('what is pasted or dropped on a map gets its own tab, and an edit here still goes into this document', async () => {
  const map = await openBoth('small.json', SMALL);
  // YAML, so that the page also gets into its state for another format.
  await map.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'other:\n  - 1\n  - 2\n'); document.getElementById('map').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); });
  await until('the new document', () => code((vscode) => vscode.workspace.textDocuments.some((d) => d.isUntitled && /"other": *\[/.test(d.getText().replace(/\s+/g, ' ')))));
  await page.waitForTimeout(500);
  assert.equal(await text('small.json'), SMALL);
  // Two files at once get a tab each. What cannot be read is told.
  await (await mapOf(page, { at: 0 })).evaluate(() => { const d = new DataTransfer(); for (const [n, t] of [['a.yaml', 'broken: [1'], ['b.csv', 'n,m\n1.0,2\n3,4\n'], ['c.json', '{"third": 3}']]) d.items.add(new File([t], n)); document.getElementById('map').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); });
  await toast('a.yaml is empty or could not be read').waitFor();
  for (const what of ['"n": 1.0', '"third": 3']) await until(what, () => code((vscode, w) => vscode.workspace.textDocuments.some((d) => d.isUntitled && d.getText().replace(/\s+/g, ' ').includes(w)), what));
  await code((vscode) => vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input?.uri?.scheme === 'untitled'), true));
  await type(await mapOf(page), '$.name', 'Here');
  await until('the edit', async () => await text('small.json') === SMALL.replace('Atlas', 'Here'));
});

test('JSON Lines: the lines stay as they are', async () => {
  const lines = '{"a": 1.500}\n{"a": 2}\r\n\n{"a": 3}\n';
  await code(async (vscode, t) => vscode.workspace.fs.writeFile(vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'log.jsonl'), new TextEncoder().encode(t)), lines);
  const map = await openBoth('log.jsonl'), before = await text('log.jsonl');
  await type(map, '$[2].a', '33');
  await until('the edit', async () => await text('log.jsonl') === before.replace('3}', '33}'));
  await map.locator('#map').press(`${mod}+s`);
  await until('save', async () => await file('log.jsonl') === before.replace('3}', '33}'));
});

test('when the core stops, the document stays and the map can be opened again', async () => {
  const map = await openBoth('small.json', SMALL);
  await stop(map);
  await toast('ran into a problem').getByText('Open the Map Again').click();
  await page.waitForTimeout(500);
  assert.equal(await text('small.json'), SMALL);
  await type(map, '$.name', 'Again');
  await until('the edit', async () => await text('small.json') === SMALL.replace('Atlas', 'Again'));
});

test('a picture, another format and what a tool makes get files of their own', async () => {
  const map = await openBoth('small.json', SMALL);
  await saves();
  await map.evaluate(() => document.querySelector('[data-save="svg"]').click());
  assert.match(await saved('small.svg'), /^<svg/);
  await map.evaluate(() => document.querySelector('[data-save="yaml"]').click());
  // The page may first tell what YAML cannot hold.
  for (let i = 0; i < 20 && !(await code(() => globalThis.saved)).includes('small.yaml'); i++) { await page.waitForTimeout(100); if (await map.locator('#loss-save').isVisible()) await map.locator('#loss-save').click(); }
  assert.match(await saved('small.yaml'), /id: 12345678901234567890\nprice: 1\.500\n/);
  // A tool that makes JSON does not offer the document itself.
  await map.locator('#map').press('j');
  await map.locator('#tool textarea').first().fill('.list');
  await map.getByRole('button', { name: 'Save', exact: true }).last().click();
  assert.deepEqual(JSON.parse(await saved('small-jq.json')), [1, 2, 3]);
  assert.equal(await file('small.json'), SMALL);
});

test('a tool with a document of its own on the map leaves the text alone', async () => {
  const map = await openBoth('small.json', SMALL);
  await map.locator('#map').press('d');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), map.getByText('Choose the second file').click()]);
  await chooser.setFiles({ name: 'new.json', mimeType: 'application/json', buffer: Buffer.from(SMALL.replace('Atlas', 'A much longer name').replace('true', 'false')) });
  await map.waitForFunction(() => document.body.hasAttribute('data-guest'));
  // A step to a difference goes to a place of the other document, which is none in the text.
  const marks = () => page.locator('.view-overlays [class*="ced-"]').count();
  await map.locator('#map').press('n');
  await map.locator('#map').press('n');
  await page.waitForTimeout(400);
  assert.equal(await marks(), 0);
  // An edit in the text brings the document back on the map, and edits there go to the right place.
  await write('small.json', '"Atlas"', '"Text"');
  await map.waitForFunction(() => !document.body.hasAttribute('data-guest'));
  await map.locator('#tool-close').click();
  await type(map, '$.price', '3');
  await until('a mark for a value of this document', async () => await marks() > 0);
  await until('the edit', async () => await text('small.json') === SMALL.replace('Atlas', 'Text').replace('1.500', '3'));
});

test('an edit in the table is an edit of the document, and a click in the text leads to its row', async () => {
  const map = await openBoth('rows.json', '{"rows": [\n{"n": 1.0, "t": "a"},\n{"n": 2.0, "t": "b"},\n{"n": 3.0, "t": "c"}\n]}\n');
  await map.locator('#map').press('v');
  await map.locator('#map').press('v');
  await map.waitForFunction(() => document.body.dataset.view === 'table');
  await map.locator('#stage').getByText('2.0', { exact: true }).dblclick();
  await map.locator('#inline-text').fill('2.50');
  await map.locator('#inline-text').press('Enter');
  await until('the edit', async () => /\{"n": 2\.50, "t": "b"\},\n\{"n": 3\.0/.test(await text('rows.json')));
  await page.locator('.view-line', { hasText: '"c"' }).click();
  await until('the row', () => map.evaluate(() => document.getElementById('crumbs').textContent.startsWith('$/rows/[2]')));
});

test('the name of a file is only text', async () => {
  const name = '[Open](command:workbench.action.closeAllEditors) <img src=x onerror=alert(1)> $(bug).json';
  const map = await openBoth(name, SMALL);
  assert.equal(await map.evaluate(() => document.title), `${name} – JSONGlide`);
  await stop(map);
  const said = toast('ran into a problem');
  await said.waitFor();
  assert.equal(await said.locator('.notification-list-item-message a').count(), 0);
  await said.getByText('Open the Map Again').click();
  await mapOf(page);
  await type(map, '$.name', 'Again');
  await until('the edit', async () => await text('$(bug).json') === SMALL.replace('Atlas', 'Again'));
});

test('the page can load nothing and run nothing that was not in it', async () => {
  const map = await openBoth('small.json', SMALL);
  const got = await map.evaluate(async () => {
    const tried = {};
    tried.fetch = await fetch(`${location.origin}/x`).then(() => 'open', () => 'closed');
    const run = (add) => { globalThis.ran = false; add(); return new Promise((go) => setTimeout(() => go(globalThis.ran ? 'open' : 'closed'), 200)); };
    tried.script = await run(() => document.head.append(Object.assign(document.createElement('script'), { textContent: 'globalThis.ran = true' })));
    tried.handler = await run(() => { document.body.insertAdjacentHTML('beforeend', '<img src="x" onerror="globalThis.ran = true">'); });
    return tried;
  });
  assert.deepEqual(got, { fetch: 'closed', script: 'closed', handler: 'closed' });
  // The browser asks for `eval` in a page only through the policy, which this driver goes around.
  assert.ok(!(await map.evaluate(() => [...document.querySelectorAll('meta[http-equiv]')].map((m) => m.content).join())).includes("'unsafe-eval'"));
});

test('the themes of VS Code', async () => {
  const map = await openBoth('small.json', SMALL);
  const look = (kind) => code((vscode, k) => vscode.workspace.getConfiguration('workbench').update('colorTheme', k, vscode.ConfigurationTarget.Global), kind);
  const now = () => map.evaluate(() => `${document.documentElement.dataset.theme} ${document.documentElement.dataset.contrast ?? ''}`.trim());
  await go(map, '$.town');
  for (const [name, is] of [['Default Dark Modern', 'dark'], ['Default High Contrast', 'dark dark'], ['Default High Contrast Light', 'light light'], ['Default Light Modern', 'light']]) {
    await look(name);
    await until(name, async () => await now() === is);
    if (option('--pictures')) { await page.waitForTimeout(900); await page.screenshot({ path: `${option('--pictures')}/${name.toLowerCase().replaceAll(' ', '-')}.png` }); }
  }
}, false);

test('a file above 400 MB is refused before it is read', async () => {
  await code(async (vscode) => {
    const none = new vscode.EventEmitter();
    vscode.workspace.registerFileSystemProvider('huge', { onDidChangeFile: none.event, watch: () => ({ dispose() {} }), stat: () => ({ type: 1, ctime: 0, mtime: 0, size: 512e6 }), readFile() { throw new Error('it was read'); }, readDirectory: () => [], createDirectory() {}, writeFile() {}, delete() {}, rename() {} }, { isReadonly: true });
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    vscode.commands.executeCommand('jsonglide.open', vscode.Uri.parse('huge:/huge.json'));
  });
  await toast('huge.json is 512.0 MB. JSONGlide opens files up to 400.0 MB.').waitFor();
});

const openLarge = () => code(async (vscode) => { await vscode.commands.executeCommand('workbench.action.closeAllEditors'); await vscode.commands.executeCommand('jsonglide.open', vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'large.json')); });
const beginning = () => code(async (vscode) => { const b = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'large.json')); return [b.length, new TextDecoder().decode(b.slice(0, 60))]; });
const tabDirty = () => code((vscode) => vscode.window.tabGroups.activeTabGroup.activeTab?.isDirty);
test('a file above 50 MB: edit, undo, save, and a change on the disk is not written over in silence', async () => {
  const [size] = await beginning();
  assert.ok(size > 50 * 1024 * 1024, String(size));
  await openLarge();
  const map = await mapOf(page);
  await type(map, '$.first', '7');
  await until('the unsaved mark', async () => await tabDirty() === true);
  await map.locator('#map').press(`${mod}+z`);
  await until('undo', async () => await tabDirty() === false);

  await until('undo on the map', async () => await shown(map) === '12345678901234567890');
  await map.locator('#map').press(`${mod}+Shift+z`);
  await until('redo', async () => await tabDirty() === true);
  await map.locator('#map').press(`${mod}+s`);
  await until('save', async () => (await beginning())[1].startsWith('{\n"first": 7,\n"rows": ['));
  await until('the mark goes', async () => await tabDirty() === false);
  assert.equal((await beginning())[0], size - 19);
  // A tool shows a document of its own and goes again. That is no change.
  await map.locator('#map').press('j');
  await map.locator('#tool textarea').first().fill('.first');
  await map.getByRole('button', { name: 'Show as a map' }).click();
  await map.waitForFunction(() => document.body.hasAttribute('data-guest'));
  await map.locator('#tool-close').click();
  await map.waitForFunction(() => !document.body.hasAttribute('data-guest'));
  assert.equal(await tabDirty(), false);
  await type(map, '$.first', '8');
  await until('the unsaved mark', async () => await tabDirty() === true);
  await code(async (vscode) => { const u = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'large.json'), b = await vscode.workspace.fs.readFile(u); b[b.length - 1] = 32; await new Promise((go) => setTimeout(go, 20)); await vscode.workspace.fs.writeFile(u, b); });
  // VS Code shows no dialogs in tests, so the answers are given here: first none, then yes.
  const asked = () => code((vscode) => globalThis.asked);
  await code((vscode) => { globalThis.asked = []; vscode.window.showWarningMessage = async (text, _, over) => (globalThis.asked.push(text) === 1 ? undefined : over); });
  await map.locator('#map').press(`${mod}+s`);
  await until('the question', async () => /has changed on the disk/.test(await asked()));
  await page.waitForTimeout(300);
  assert.match((await beginning())[1], /"first": 7,/);
  assert.equal(await tabDirty(), true);
  await map.locator('#map').press(`${mod}+s`);
  await until('writing over it', async () => /"first": 8,/.test((await beginning())[1]) && await tabDirty() === false);
  assert.equal((await asked()).length, 2);
  await type(map, '$.first', '9');
  await until('the unsaved mark', async () => await tabDirty() === true);
  // The way to the text. VS Code asks before it opens so much text in a browser, so the place is checked.
  await code((vscode) => { const run = vscode.commands.executeCommand; vscode.commands.executeCommand = (...all) => (all[0] === 'vscode.openWith' ? void (globalThis.asked = all) : run(...all)); });
  await go(map, '$.rows[59].town');
  await until('the value', async () => await shown(map) === 'Zürich');
  await map.locator('#map').press('s');
  await until('the place in the text', async () => (await asked())?.[0] === 'vscode.openWith');
  const [, , how, { selection }] = await asked();
  assert.deepEqual([how, selection[0].line, selection[0].character], ['default', 62, 11]);
});
test('unsaved changes of a file above 50 MB are there again after VS Code was closed', async () => {
  // The change of the test before is still open. VS Code keeps a backup a moment after each change.
  await page.waitForTimeout(6000);
  // Closed and opened again. With a mere reload VS Code for the web starts while its old page still
  // holds the storage, and then sometimes finds nothing in it.
  const address = page.url();
  await page.goto('about:blank');
  await page.waitForTimeout(1000);
  await page.goto(address);
  const map = await mapOf(page);
  await go(map, '$.first');
  await until('the changed value', async () => await shown(map) === '9');
  await until('the unsaved mark', async () => await tabDirty() === true);
  // And they can still be saved when the core stops.
  await stop(map);
  await toast('Your changes are still there').waitFor();
  // The folder of this test is as it was at the start, so the file is another one than the map was read from.
  await code(async (vscode) => { vscode.window.showWarningMessage = async (text, _, over) => over; await vscode.commands.executeCommand('workbench.action.files.save'); });
  await until('save', async () => /"first": 9,/.test((await beginning())[1]) && !await tabDirty());
});
test('changes that somebody did not want to save do not come back', async () => {
  await openLarge();
  await type(await mapOf(page), '$.first', '10');
  await until('the unsaved mark', async () => await tabDirty() === true);
  await page.waitForTimeout(3000);
  await code((vscode) => vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor'));
  await openLarge();
  const map = await mapOf(page);
  await go(map, '$.first');
  await until('the value of the file', async () => await shown(map) === '9');
  assert.equal(await tabDirty(), false);
});

// In the browser VS Code saves by itself after a second, on the desktop it does not.
await code((vscode) => vscode.workspace.getConfiguration('files').update('autoSave', 'off', vscode.ConfigurationTarget.Global));

let failed = 0;
for (const { name, run, all } of tests) {
  if ((browser !== 'chromium' && !all) || (only && !name.includes(only))) continue;
  const from = performance.now();
  try { await run(); console.log(`ok      ${name} (${Math.round(performance.now() - from)} ms)`); } catch (error) {
    failed++;
    console.log(`FAILED  ${name}\n${error.stack}`);
    mkdirSync(`${root}build/failed`, { recursive: true });
    await page.screenshot({ path: `${root}build/failed/${failed}.png` }).catch(() => {});
  }
}
console.log(`Requests of the map: ${vs.requests.join(' ') || 'none'}`);
if (vs.requests.length) failed++;
const refused = vs.errors.filter((e) => /Content Security/i.test(e));
console.log(`${failed ? `${failed} failed` : 'All passed'} in ${browser}. ${refused.length} things were stopped by the policy.`);
await vs.stop();
rmSync(folder, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
