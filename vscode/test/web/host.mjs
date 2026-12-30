// Starts VS Code for the web with the extension, by the official runner (@vscode/test-web), and one
// headless browser without a window. `code(f, ...args)` runs a function in the extension host.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import * as playwright from 'playwright';

const root = new URL('../..', import.meta.url).pathname;
const { open } = createRequire(import.meta.url)('@vscode/test-web');
const PORT = 3456;

// Without a graphics card a flight over a large map takes many seconds, so the maps jump.
export async function start({ folder, browser: name = 'chromium', width = 1440, height = 900, scale = 1 }) {
  let count = 0, waiting = null;
  const orders = [], answers = new Map();
  const hand = () => { if (waiting && orders.length) { waiting.end(JSON.stringify(orders.shift())); waiting = null; } };
  const remote = createServer((ask, reply) => {
    reply.setHeader('access-control-allow-origin', '*');
    if (ask.url === '/next') { waiting = reply; hand(); return; }
    let body = '';
    ask.on('data', (d) => { body += d; }).on('end', () => {
      const { value, error } = JSON.parse(body), a = answers.get(ask.url.split('/').pop());
      if (error) a.fail(new Error(error)); else a.done(value);
      reply.end();
    });
  }).listen(PORT + 1);
  const code = (f, ...args) => new Promise((done, fail) => { const id = String(++count); answers.set(id, { done, fail }); orders.push({ id, code: f.toString(), args }); hand(); });

  const server = await open({ browserType: 'none', quality: 'stable', commit: process.env.VSCODE_COMMIT, port: PORT, extensionDevelopmentPath: root, extensionTestsPath: join(root, 'test/web/remote.js'), folderPath: folder, testRunnerDataDir: join(root, '.vscode-test-web'), hideServerLog: true });
  const browser = await playwright[name].launch({ headless: true });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const requests = [], errors = [];
  // Only what the page of the map asks for. VS Code itself loads its own parts.
  const ask = (r) => { try { if (/fake\.html/.test(r.frame().url()) && !/^(blob|data):|fake\.html/.test(r.url())) requests.push(r.url()); } catch { /* a worker of VS Code */ } };
  page.on('requestfinished', ask);
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'csp') ask(r); });
  page.on('console', (m) => { if (m.type() === 'error' || /Content Security/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${PORT}`);
  // The tests run in place of the remote, so the runner's own report is not used.
  await page.evaluate(() => { globalThis.codeAutomationLog = () => {}; globalThis.codeAutomationExit = () => {}; });
  return { page, code, requests, errors, async stop() { await browser.close(); server.dispose(); remote.closeAllConnections(); remote.close(); } };
}

// The page of a map: a frame in a frame. The last one opened, or the one in front.
export async function mapOf(page, { state = 'map', at = -1 } = {}) {
  for (let i = 0; i < 300; i++) {
    const found = [];
    for (const f of page.frames()) if (await f.evaluate(() => Boolean(globalThis.jsonglideStart) && innerWidth > 0 && document.visibilityState === 'visible').catch(() => false)) found.push(f);
    const f = found.at(at);
    if (f && (!state || await f.evaluate((s) => document.body.dataset.state === s, state).catch(() => false))) return f;
    await page.waitForTimeout(100);
  }
  throw new Error(`No map in the state ${state}`);
}
