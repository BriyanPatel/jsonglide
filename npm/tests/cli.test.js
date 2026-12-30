import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rename, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join, win32 } from 'node:path';
import { after, before, test } from 'node:test';
import { canOpen, opener } from '../src/browser.js';
import { viaCurl } from '../src/input.js';
import { start } from './run.js';

const posix = process.platform !== 'win32';
let dir, file;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jsonglide-'));
  file = join(dir, 'data.json');
  await writeFile(file, '{"a":1}');
});
after(() => rm(dir, { recursive: true, force: true }));

async function refuses(args, what, options = { input: '' }) {
  const run = start(args, options);
  const { code } = await run.done;
  assert.equal(code, 1);
  assert.match(run.err, what);
  assert.doesNotMatch(run.err, /\n\s+at /, 'no stack');
  assert.equal(run.out, '');
}

test('help and version', async () => {
  const help = start(['--help']);
  assert.equal((await help.done).code, 0);
  assert.match(help.out, /curl -fsSL/);
  const version = start(['-v']);
  await version.done;
  assert.equal(version.out.trim(), JSON.parse(await readFile(new URL('../package.json', import.meta.url))).version);
});

test('wrong use is explained', async () => {
  await refuses(['--colour'], /Unknown option '--colour'\. See jsonglide --help/);
  await refuses([file, file], /one file at a time/);
  await refuses(['--port', '99999', file], /1 to 65535/);
  await refuses(['--port', 'x', file], /1 to 65535/);
  await refuses(['--port'], /--port.* argument missing/);
  await refuses([''], /name of the file is empty/);
});

test('files that cannot be opened are explained', async () => {
  await refuses([join(dir, 'none.json')], /There is no file .*none\.json/);
  await refuses([dir], /is a folder/);
  const empty = join(dir, 'empty.json');
  await writeFile(empty, '');
  await refuses([empty], /is empty/);
  await refuses([], /piped data is empty/);
  const large = join(dir, 'large.json');
  await writeFile(large, '');
  await truncate(large, 400e6 + 1);
  await refuses([large], /400\.0 MB\. JSONGlide opens files up to 400 MB/);
});

test('a file without permission is explained', { skip: !posix || process.getuid() === 0 }, async () => {
  const locked = join(dir, 'locked.json');
  await writeFile(locked, '{}');
  await chmod(locked, 0);
  await refuses([locked], /do not have permission to read/);
  const pipe = join(dir, 'locked-pipe');
  execFileSync('mkfifo', ['-m', '000', pipe]);
  await refuses([pipe], /do not have permission to read/);
});

test('a pipe that is too large is refused', async () => {
  const run = start(['--no-open']);
  const part = Buffer.alloc(1 << 20, 32);
  const { stdin } = run.child;
  const more = () => { while (!stdin.destroyed && stdin.writable) if (!stdin.write(part)) { stdin.once('drain', more); return; } };
  more();
  assert.equal((await run.done).code, 1);
  assert.match(run.err, /larger than 400 MB/);
});

test('a web address is not fetched but explained', async () => {
  await refuses(["https://example.com/a'b;$(id).json?x=\"1\" 2"], posix ? /curl -fsSL 'https:\/\/example\.com\/a%27b;\$\(id\)\.json\?x=%221%22%202' \| jsonglide/ : /curl\.exe -fsSL -o download\.json "https:\/\/example\.com\/a'b;%24\(id\)/);
  await refuses(['https://'], /https:\/\/…/);
  // Windows PowerShell has another curl, changes text in pipes and runs $(...) between double quotes.
  assert.equal(viaCurl('https://example.com/?a=$(b)`c', 'win32'), 'curl.exe -fsSL -o download.json "https://example.com/?a=%24(b)%60c"\n  jsonglide download.json');
});

test('a file name cannot steer the terminal', { skip: !posix }, async () => {
  const odd = join(dir, '\x1b[31mred\u202e.json');
  await writeFile(odd, '[]');
  const run = start(['--no-open', odd]);
  await run.said(/to stop/);
  run.child.kill('SIGINT');
  await run.done;
  assert.match(run.out, /^\?\[31mred\?\.json \(2 bytes\) is ready/);
  // Node repeats the name in its own messages.
  const circle = join(dir, 'a\x1b]0;b\x07.json');
  await symlink(circle, circle);
  const failed = start([circle], { input: '' });
  assert.equal((await failed.done).code, 1);
  assert.match(failed.err, /could not be read: ELOOP/);
  assert.doesNotMatch(failed.err.trimEnd(), /\p{Cc}/u);
});

test('Ctrl+C ends it also when the file was replaced by a named pipe', { skip: !posix }, async () => {
  const swapped = join(dir, 'swapped.json');
  await writeFile(swapped, '[]');
  const run = start(['--no-open', swapped]);
  const url = await run.url();
  await rename(swapped, `${swapped}.old`);
  execFileSync('mkfifo', [swapped]);
  const late = setTimeout(() => run.child.kill('SIGKILL'), 5000);
  assert.equal((await fetch(`${url}file`)).status, 410);
  run.child.kill('SIGINT');
  assert.deepEqual(await run.done, { code: 0, signal: null });
  clearTimeout(late);
});

test('says what, where and how to stop, and Ctrl+C ends it with success', async () => {
  const run = start(['--no-open', file]);
  await run.said(/to stop/);
  const [what, url, stop] = run.out.split('\n');
  assert.equal(what, 'data.json (7 bytes) is ready. Open this address in a browser:');
  assert.equal(await (await fetch(`${url}file`)).text(), '{"a":1}');
  assert.equal(stop, 'The file stays on this computer. Close the tab or press Ctrl+C to stop.');
  const since = performance.now();
  run.child.kill('SIGINT');
  const { code } = await run.done;
  if (posix) assert.equal(code, 0);
  assert.ok(performance.now() - since < 1000);
});

test('piped data is served as it is', async () => {
  const data = Buffer.from([0xff, 0xfe, 0x5b, 0, 0x5d, 0, 0xc3, 0x28, 0]);
  const run = start(['--no-open'], { input: data });
  const answer = await fetch(`${await run.url()}file`);
  assert.equal(answer.headers.get('file-name'), 'piped.json');
  assert.deepEqual(Buffer.from(await answer.arrayBuffer()), data);
  run.child.kill('SIGINT');
  await run.done;
});

test('a port in use is explained, a free one is used', async () => {
  const other = createServer().listen(0, '127.0.0.1');
  await new Promise((go) => other.once('listening', go));
  const { port } = other.address();
  await refuses(['--no-open', '--port', String(port), file], new RegExp(`Port ${port} is already in use`));
  await new Promise((go) => other.close(go));
  const run = start(['--no-open', '--port', String(port), file]);
  assert.equal(new URL(await run.url()).port, String(port));
  run.child.kill('SIGINT');
  await run.done;
});

// The browser is replaced by a small program that notes what it was given.
test('hands the browser one address, which works once', { skip: !posix }, async () => {
  const stub = await mkdtemp(join(dir, 'stub-'));
  const note = join(stub, 'note');
  for (const name of ['open', 'xdg-open']) await writeFile(join(stub, name), `#!/bin/sh\nprintf '%s|' "$#" "$@" > "${note}.part" && mv "${note}.part" "${note}"\n`, { mode: 0o755 });
  const run = start([file], { env: { PATH: stub + delimiter + process.env.PATH, DISPLAY: ':0' } });
  await run.said(/opens in your browser/);
  const url = await run.url();
  let given;
  for (let i = 0; i < 100 && !given; i++) { await new Promise((go) => setTimeout(go, 50)); given = await readFile(note, 'utf8').catch(() => ''); }
  const [count, once, ...more] = given.split('|');
  assert.deepEqual([count, more], ['1', ['']]);
  // Others can read it in the list of processes, so it must not be the lasting one.
  assert.equal(new URL(once).origin, new URL(url).origin);
  assert.notEqual(once, url);
  assert.ok(!run.out.includes(once));
  assert.equal((await fetch(`${once}file`)).status, 404);
  assert.equal((await fetch(once, { method: 'HEAD' })).status, 405);
  const first = await fetch(once, { redirect: 'manual' });
  assert.equal(first.status, 303);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.equal(new URL(first.headers.get('location'), once).href, url);
  const second = await fetch(once, { redirect: 'manual' });
  assert.equal(second.status, 410);
  assert.equal(second.headers.get('location'), null);
  assert.match(await second.text(), /printed in the terminal/);
  assert.equal((await fetch(url)).status, 200);
  run.child.kill('SIGINT');
  await run.done;
});

test('stays up when the browser cannot be opened', { skip: !posix }, async () => {
  const none = await mkdtemp(join(dir, 'none-'));
  const failing = await mkdtemp(join(dir, 'failing-'));
  for (const name of ['open', 'xdg-open']) await writeFile(join(failing, name), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
  for (const path of [none, failing]) {
    const run = start([file], { env: { PATH: path, DISPLAY: ':0' } });
    await run.said(/could not be opened\. Open the address above yourself/);
    assert.equal((await fetch(await run.url())).status, 200);
    run.child.kill('SIGINT');
    await run.done;
  }
  const far = start([file], { env: { PATH: none, SSH_CONNECTION: 'x', DISPLAY: '', WAYLAND_DISPLAY: '' } });
  await far.said(/ssh -L (\d+):127\.0\.0\.1:\1 [^]*to stop/);
  assert.doesNotMatch(far.out, /could not|opens in your browser/);
  far.child.kill('SIGINT');
  await far.done;
});

test('a program in the current folder is not taken for the one of Windows', () => {
  for (const env of [{ SystemRoot: 'D:\\Win' }, {}]) assert.ok(win32.isAbsolute(opener(env, 'win32')[0]));
  assert.equal(opener({ SystemRoot: 'D:\\Win' }, 'win32')[0], 'D:\\Win\\System32\\rundll32.exe');
});

test('when a browser can be opened', () => {
  assert.equal(canOpen({}, 'darwin'), true);
  assert.equal(canOpen({}, 'win32'), true);
  assert.equal(canOpen({ SSH_CONNECTION: 'x' }, 'darwin'), false);
  assert.equal(canOpen({}, 'linux'), false);
  assert.equal(canOpen({ WAYLAND_DISPLAY: 'wayland-0' }, 'linux'), true);
});
