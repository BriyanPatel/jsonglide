// Starts Google Chrome with its own empty profile, opens dist/index.html from disk, and offers the
// few things the scripts need: run code, click, press keys, take pictures. Set CHROME to use another
// browser of the same family. No packages: it speaks the DevTools protocol over a socket.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!existsSync(chrome)) { console.error(`No browser at ${chrome}. Set CHROME to its path.`); process.exit(2); }
mkdirSync(join(root, 'build'), { recursive: true });
const profile = mkdtempSync(join(root, 'build/browser-'));
export const downloads = join(profile, 'downloads');
const shots = join(root, 'docs/screenshots');
mkdirSync(shots, { recursive: true });

const browser = spawn(chrome, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--disable-background-networking', '--disable-sync', '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
export const wait = (ms) => new Promise((go) => setTimeout(go, ms));
const address = await new Promise((go, stop) => {
  let text = '';
  browser.stderr.on('data', (d) => { text += d; const m = text.match(/ws:\/\/\S+/); if (m) go(m[0]); });
  browser.on('exit', () => stop(new Error('the browser did not start')));
});

const socket = new WebSocket(address);
await new Promise((go) => { socket.onopen = go; });
let last = 0;
const open = new Map();
export const faults = [];
export const dialogs = [];
const workers = [];
socket.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const { go, stop } = open.get(m.id); open.delete(m.id); m.error ? stop(new Error(m.error.message)) : go(m.result); return; }
  // Leaving with unsaved changes asks first. The test says yes.
  if (m.method === 'Page.javascriptDialogOpening') { dialogs.push(m.params.type); send('Page.handleJavaScriptDialog', { accept: true }); }
  if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'worker') {
    workers.push(m.params.sessionId);
    // Its console counts too. The answer has no one waiting for it.
    open.set(++last, { go() {}, stop() {} });
    socket.send(JSON.stringify({ id: last, method: 'Runtime.enable', sessionId: m.params.sessionId }));
  }
  if (m.method === 'Runtime.exceptionThrown') faults.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') faults.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
};
let session;
export const send = (method, params = {}) => new Promise((go, stop) => { open.set(++last, { go, stop }); socket.send(JSON.stringify({ id: last, method, params, sessionId: session })); });

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
await send('Runtime.enable');
await send('Page.enable');
await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
export const view = async (width, height, scale = 2, touch = false) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: touch });
  await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
};
export const tap = async (id) => {
  const [x, y] = await js(`const r = document.querySelector(${JSON.stringify(id)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await view(1440, 900);
export const media = (dark, still) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' }] });
await media(false, false);

export const js = async (expression) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { const $ = (id) => document.getElementById(id); ${expression} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
// Runs in the worker that owns the core and the canvas.
export const inWorker = (expression) => new Promise((go, stop) => {
  open.set(++last, { go: (r) => (r.exceptionDetails ? stop(new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)) : go(r.result.value)), stop });
  socket.send(JSON.stringify({ id: last, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true }, sessionId: workers.at(-1) }));
});
export const mouse = (type, x, y, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...more });
export const click = async (x, y, times = 1) => {
  await mouse('mouseMoved', x, y, { button: 'none' });
  for (let i = 1; i <= times; i++) { await mouse('mousePressed', x, y, { clickCount: i }); await mouse('mouseReleased', x, y, { clickCount: i }); }
};
export const press = async (id) => { const p = await js(`const r = document.querySelector(${JSON.stringify(id)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`); await click(...p); };
const codes = { Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, ' ': 32, Tab: 9 };
export const key = async (name, modifiers = 0) => {
  const base = { key: name, modifiers, windowsVirtualKeyCode: codes[name] ?? name.toUpperCase().charCodeAt(0), code: codes[name] ? (name === ' ' ? 'Space' : name) : `Key${name.toUpperCase()}` };
  const text = name === 'Enter' ? '\r' : name.length === 1 && !(modifiers & 6) ? name : undefined;
  await send('Input.dispatchKeyEvent', { type: 'keyDown', text, ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
};
export const write = (text) => send('Input.insertText', { text });
export const META = 4, SHIFT = 8;
export const shot = async (name) => writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
export const seen = (id) => js(`return $('${id}').textContent`);
export const until = async (expression, what, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await js(`return !!(${expression})`)) return; await wait(40); }
  throw new Error(`waited too long for ${what}`);
};
export const load = async () => { await send('Page.navigate', { url: pathToFileURL(join(root, 'dist/index.html')).href }); await until("document.body?.dataset.ready === 'yes'", 'the page'); };
export const sample = async (name) => {
  // A second sample is opened from script, since the list is only on the first page.
  if (await js("return document.body.dataset.state === 'empty'")) await press(`[data-sample=${name}]`);
  else await js(`document.querySelector('[data-sample=${name}]').click()`);
  await mouse('mouseMoved', 720, 880, { button: 'none' });
  await wait(1300);
};
export const placeOf = (path) => js(`const p = atlas.next('selection'); atlas.ask({ t: 'find', text: ${JSON.stringify(path)}, scope: 0, go: true }); await p; await new Promise((r) => setTimeout(r, 900)); return true`);

export async function close() {
  await send('Browser.close').catch(() => {});
  await wait(300);
  browser.kill();
  await wait(200);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
