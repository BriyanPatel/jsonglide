// Takes the pictures for README.md in VS Code for the web:   node scripts/pictures.mjs [folder]
import { mapOf, start } from '../test/web/host.mjs';

const root = new URL('..', import.meta.url).pathname, to = process.argv[2] ?? `${root}docs`;
const vs = await start({ folder: `${root}docs/files`, width: 1360, height: 850, scale: 1.5 });
const { page, code } = vs;
const wait = (ms) => page.waitForTimeout(ms);
const set = (part, key, value) => code((vscode, p, k, v) => vscode.workspace.getConfiguration(p).update(k, v, vscode.ConfigurationTarget.Global), part, key, value);
await set('files', 'autoSave', 'off');
await set('editor', 'minimap.enabled', false);
await code((vscode) => vscode.commands.executeCommand('workbench.action.toggleSidebarVisibility'));
// The editors, without the frame of the test program.
const shot = (name) => page.screenshot({ path: `${to}/${name}.png`, clip: { x: 52, y: 36, width: 1304, height: 782 } });
const open = (then) => code(async (vscode, t) => {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'voyage.json');
  await vscode.window.showTextDocument(uri, { preview: false });
  if (t !== 'select') { await vscode.commands.executeCommand('jsonglide.open'); return; }
  const e = vscode.window.activeTextEditor, text = e.document.getText();
  e.selection = new vscode.Selection(e.document.positionAt(text.indexOf('[\n    {\n      "container"')), e.document.positionAt(text.indexOf('],\n  "crew"') + 1));
  await vscode.commands.executeCommand('jsonglide.openSelection');
}, then);
const go = (map, path) => map.evaluate(async (p) => { const w = atlas.next('where'); atlas.ask({ t: 'where', path: p }); atlas.ask({ t: 'select', value: (await w).value, show: 1 }); }, path);

for (const [theme, name] of [['Default Light Modern', 'light'], ['Default Dark Modern', 'dark']]) {
  await set('workbench', 'colorTheme', theme);
  await open();
  const map = await mapOf(page);
  await wait(800);
  await go(map, '$.cargo[1].tonnes');
  await wait(1200);
  await shot(`map-${name}`);
}
await open('select');
await mapOf(page);
await wait(1200);
await shot('selection');
if (process.argv[2]) {
  // More screens, to look at and not for the README.
  await open();
  const map = await mapOf(page);
  await wait(500);
  await map.locator('#more').click();
  await wait(500);
  await shot('menu');
  await page.keyboard.press('Escape');
  await map.evaluate(() => document.getElementById('keys').showModal());
  await wait(300);
  await shot('keys');
  await map.evaluate(() => document.getElementById('keys').close());
  const put = (was, now) => code(async (vscode, a, b) => { const d = vscode.workspace.textDocuments[0], at = d.getText().indexOf(a), e = new vscode.WorkspaceEdit(); e.replace(d.uri, new vscode.Range(d.positionAt(at), d.positionAt(at + a.length)), b); await vscode.workspace.applyEdit(e); }, was, now);
  await put('"flag": "PT"', '"flag": PT');
  await wait(900);
  await shot('broken');
  await put('"flag": PT', '"flag": "PT"');
  await code((vscode) => vscode.workspace.saveAll());
  await code((vscode) => vscode.commands.executeCommand('workbench.action.closeActiveEditor'));
  await put('"flag": "PT"', '"flag": PT');
  await code((vscode) => vscode.commands.executeCommand('jsonglide.open'));
  await wait(3000);
  await shot('refused');
  await code(async (vscode) => { await vscode.commands.executeCommand('undo'); await vscode.commands.executeCommand('workbench.action.closeAllEditors'); await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'json', content: '' })); await vscode.commands.executeCommand('jsonglide.open'); });
  await wait(1500);
  await shot('empty');
}
await vs.stop();
process.exit();
