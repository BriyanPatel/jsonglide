import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';
import { fromPath, fromStream } from '../src/input.js';
import { serve } from '../src/server.js';

const bytes = Buffer.from('\ufeff{"n":123456789012345678901234567890.10,"k":1,"k":2,"u":"\\ud800"} broken \u0000\xff', 'latin1');
let dir, file, server;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jsonglide-'));
  file = join(dir, 'Größe "50%" 数据 😀.json'.replaceAll(process.platform === 'win32' ? '"' : '\0', ''));
  await writeFile(file, bytes);
  server = await serve(await fromPath(file));
});
after(async () => { server.close(); await rm(dir, { recursive: true, force: true }); });

function ask(path, { method = 'GET', headers = {}, host = '127.0.0.1' } = {}) {
  return new Promise((go, no) => {
    const req = request({ host, port: server.port, path, method, headers }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d)).on('end', () => go({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', no).end();
  });
}
const root = () => new URL(server.url).pathname;

test('gives the file byte for byte, again and again, and as it is now', async () => {
  for (let i = 0; i < 2; i++) {
    const { status, headers, body } = await ask(`${root()}file`);
    assert.equal(status, 200);
    assert.deepEqual(body, bytes);
    assert.equal(join(dir, decodeURIComponent(headers['file-name'])), file);
  }
  await writeFile(file, '[1]');
  assert.equal(String((await ask(`${root()}file`)).body), '[1]');
  await rm(file);
  assert.equal((await ask(`${root()}file`)).status, 410);
  await writeFile(file, bytes);
});

test('gives the app unchanged, and it is the one that was taken over', async () => {
  const { body } = await ask(`${root()}app`);
  const [noted] = (await readFile(new URL('../app/index.html.sha256', import.meta.url), 'utf8')).split(' ');
  assert.equal(createHash('sha256').update(body).digest('hex'), noted);
});

test('every answer has the protecting headers and none lets other sites in', async () => {
  for (const path of ['', 'app', 'file', 'nothing']) {
    const { headers } = await ask(root() + path);
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['cache-control'], 'no-store');
    assert.equal(headers['referrer-policy'], 'no-referrer');
    assert.equal(headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal(headers['access-control-allow-origin'], undefined);
  }
});

test('refuses other names, other addresses and other methods', async () => {
  for (const host of ['evil.example', `evil.example:${server.port}`, '127.0.0.1', '127.0.0.1:1', `127.0.0.1:${server.port}.evil.example`]) {
    assert.equal((await ask(`${root()}file`, { headers: { host } })).status, 403, host);
  }
  assert.equal((await ask(`${root()}file`, { headers: { host: `localhost:${server.port}` } })).status, 200);
  const wrong = `/${'0'.repeat(48)}/`;
  for (const path of ['/', '/favicon.ico', '/file', wrong, `${wrong}file`, root().slice(0, -1), `${root()}file?x`, `${root()}../package.json`, `${root()}%2e%2e/package.json`, `${root()}file/../../../../etc/passwd`, `${root()}/etc/passwd`, '//etc/passwd', `${root()}__proto__`, `http://127.0.0.1:${server.port}${root()}file`]) {
    assert.equal((await ask(path)).status, 404, path);
  }
  for (const method of ['HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS']) {
    const { status, body } = await ask(`${root()}file`, { method });
    assert.equal(status, 405, method);
    assert.equal(body.length, 0);
  }
});

test('listens on this computer only', async (t) => {
  const outside = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal);
  if (!outside) return t.skip('no network');
  await assert.rejects(ask(root(), { host: outside.address }), { code: 'ECONNREFUSED' });
});

test('the address is long and new each time', async () => {
  const other = await serve(null);
  assert.match(new URL(other.url).pathname, /^\/[0-9a-f]{48}\/$/);
  assert.notEqual(new URL(other.url).pathname, root());
  assert.equal((await fetch(`${other.url}file`)).status, 204);
  other.close();
});

test('is done a moment after the last page has gone, not before', async () => {
  const brief = await serve(await fromStream(Readable.from([Buffer.from('[]')])), { grace: 300 });
  let gone = false;
  brief.gone.then(() => { gone = true; });
  const pause = (ms) => new Promise((go) => setTimeout(go, ms));
  const page = async () => { const stop = new AbortController(); await fetch(`${brief.url}alive`, { signal: stop.signal }); return stop; };
  await fetch(brief.url);
  await pause(500);
  assert.equal(gone, false, 'nobody has been there yet');
  const one = await page(), two = await page();
  one.abort();
  await pause(500);
  assert.equal(gone, false, 'one page is still open');
  two.abort();
  await pause(150);
  const again = await page(); // a reload
  await pause(500);
  assert.equal(gone, false, 'the page was reloaded');
  again.abort();
  await brief.gone;
  brief.close();
});

test('a file cut short while it is sent is noticed', async () => {
  const short = await serve({ name: 'a', size: 9, open: async () => ({ size: 9, stream: Readable.from([Buffer.from('[1')]) }) });
  await assert.rejects(async () => (await fetch(`${short.url}file`)).arrayBuffer());
  short.close();
});
