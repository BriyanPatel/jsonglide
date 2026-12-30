import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { test } from 'node:test';
import { contrast, strong } from '../../page/contrast.js';
import { disk } from '../../src/disk.js';
import { Pieces, PIECE } from '../../src/pieces.js';
import { wrap } from '../../src/wrap.js';

test('the page is wrapped without a change to it', () => {
  const html = readFileSync(new URL('../../app/index.html', import.meta.url), 'utf8');
  const out = wrap(html, { nonce: 'abc', script: 'START', style: 'STYLE' });
  const back = out
    .replace(/<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-abc'[^>]*>\n/, '')
    .replace('<style>\nSTYLE</style>\n', '').replace('<script nonce="abc">START</script>\n', '').replace('\n<script nonce="abc">jsonglideStart();</script>\n', '')
    .replaceAll('<script nonce="abc">', '<script>');
  assert.ok(back === html);
  // Text in a script that looks like a tag stays as it is.
  assert.match(wrap('<meta charset="utf-8"><script>a = "<script>"</script>', { nonce: 'n', script: '', style: '' }), /a = "<script>"/);
});

test('large data arrives whole, one piece at a time', async () => {
  const size = PIECE * 2 + 5, data = new Uint8Array(size).map((_, i) => i % 251);
  let waiting = 0, most = 0;
  const got = [];
  const a = new Pieces((m) => { waiting++; most = Math.max(most, waiting); setImmediate(() => { waiting--; const whole = b.take(m); if (whole) got.push(whole); }); });
  const b = new Pieces((m) => setImmediate(() => a.take(m)));
  assert.equal(await a.send('x', size, async (from, to) => data.subarray(from, to)), true);
  await a.send('none', 0, async () => new Uint8Array());
  assert.equal(most, 1);
  assert.deepEqual(got.map((g) => [g.about, g.bytes.length]), [['x', size], ['none', 0]]);
  assert.ok(Buffer.from(got[0].bytes).equals(Buffer.from(data)));
  await assert.rejects(a.send('short', 10, async () => new Uint8Array()), /shorter/);
});

test('letters and lines are easy to see in high contrast', () => {
  for (const [light, ground, card, line] of [[false, [0.047, 0.086, 0.106], [0.08, 0.14, 0.17], [0.18, 0.28, 0.32]], [true, [0.91, 0.94, 0.95], [0.99, 0.99, 0.99], [0.72, 0.78, 0.81]]]) {
    const t = strong({ ground: [...ground, 1], palette: new Float32Array([...card, 1, ...line, 1, 0, 0, 0, 0]), inks: ['#8abfff', '#1b5a9e'], halo: 'x' }, light);
    const back = light ? [1, 1, 1] : [0, 0, 0];
    assert.deepEqual([...t.palette.slice(0, 3)], back);
    assert.ok(contrast([...t.palette.slice(4, 7)], back) >= 7);
    for (const ink of t.inks) assert.ok(contrast([1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16) / 255), back) >= 6.8, ink);
  }
});

test('the build for the desktop starts, and reads a file on the disk in pieces', async () => {
  // VS Code itself is not started here: `vscode` is a stand-in that notes what is asked for.
  const asked = [];
  const any = (name) => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 1 : any(`${name}.${String(k)}`)), apply(_, __, [first]) { asked.push([name, first]); return any(name); }, construct: () => any(name) });
  const load = Module._load;
  const used = readFileSync(new URL('../../dist/node.js', import.meta.url), 'utf8').matchAll(/vscode\d*\.(\w+)/g);
  const code = Object.fromEntries([...used].map(([, k]) => [k, any(`vscode.${k}`)]));
  Module._load = (name, ...rest) => (name === 'vscode' ? code : load(name, ...rest));
  try { createRequire(import.meta.url)('../../dist/node.js').activate({ subscriptions: [], extensionUri: any('uri') }); } finally { Module._load = load; }
  const named = (what) => asked.filter(([n]) => n === `vscode.${what}`).map(([, first]) => first);
  const about = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).contributes;
  assert.deepEqual(named('commands.registerCommand'), about.commands.map((c) => c.command));
  assert.deepEqual(named('window.registerCustomEditorProvider'), about.customEditors.map((c) => c.viewType));

  const path = new URL('../../app/index.html', import.meta.url).pathname, whole = readFileSync(path), got = [];
  const file = await disk(path), other = new Pieces((m) => queueMicrotask(() => to.take(m)));
  const to = new Pieces((m) => queueMicrotask(() => { const done = other.take(m); if (done) got.push(done); }));
  await to.send('x', whole.length, file.read);
  await file.close();
  assert.ok(whole.equals(got[0].bytes));
});
