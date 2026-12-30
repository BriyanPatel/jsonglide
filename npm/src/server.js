// A server for one person and one file. It listens on this computer only and knows a few addresses.
// None of them is used to find anything on the disk.

import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { Problem } from './input.js';

const ALWAYS = {
  'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

const hashOf = (page, tag) => `'sha256-${createHash('sha256').update(page.split(`<${tag}>`)[1].split(`</${tag}>`)[0]).digest('base64')}'`;

// `grace` is how long, in milliseconds, the last page may be gone before `gone` is fulfilled. A
// reload needs a moment.
export async function serve(input, { port = 0, grace = 3000 } = {}) {
  const page = await readFile(new URL('page.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../app/index.html', import.meta.url));
  // Firefox and Safari count a file saved by the app as a page loaded into its frame, hence blob.
  const policy = `default-src 'none'; script-src ${hashOf(page, 'script')}; style-src ${hashOf(page, 'style')}; img-src data:; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;

  const pages = new Set();
  let visited = false, leaving, allGone;
  const gone = new Promise((go) => { allGone = go; });

  const secret = () => `/${randomBytes(24).toString('hex')}/`;
  const root = secret();
  const answers = new Map([
    [root, (res) => {
      res.writeHead(200, { ...ALWAYS, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy }).end(page);
    }],
    [`${root}app`, (res) => {
      // The app brings its own, stricter policy. This only adds who may show it in a frame.
      res.writeHead(200, { ...ALWAYS, 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': app.length, 'Content-Security-Policy': "frame-ancestors 'self'" }).end(app);
    }],
    [`${root}file`, async (res) => {
      if (!input) { res.writeHead(204, ALWAYS).end(); return; }
      let content;
      try { content = await input.open(); } catch { refuse(res, 410); return; }
      // Closing the connection afterwards lets the page notice a file that was cut short meanwhile.
      res.writeHead(200, { ...ALWAYS, 'Content-Type': 'application/octet-stream', 'Content-Length': content.size, 'Connection': 'close', 'File-Name': encodeURIComponent(input.name.toWellFormed()) });
      try { await pipeline(content.stream, res); } catch { res.destroy(); }
    }],
    [`${root}alive`, (res) => {
      visited = true;
      clearTimeout(leaving);
      pages.add(res);
      res.on('close', () => {
        pages.delete(res);
        if (!pages.size) leaving = setTimeout(allGone, grace);
      });
      res.writeHead(200, { ...ALWAYS, 'Content-Type': 'text/event-stream' }).write('retry: 500\n\n');
    }],
  ]);

  let hosts;
  const refuse = (res, status, more) => res.writeHead(status, { ...ALWAYS, ...more, 'Content-Length': 0 }).end();
  const server = createServer((req, res) => {
    // Another website can point its own name at this computer, but it cannot change this header.
    if (!hosts.has(req.headers.host)) return refuse(res, 403);
    const answer = answers.get(req.url);
    if (!answer) return refuse(res, 404);
    if (req.method !== 'GET') return refuse(res, 405, { Allow: 'GET' });
    if (visited && !pages.size) leaving.refresh();
    answer(res);
  });

  server.listen(port, '127.0.0.1');
  try { await once(server, 'listening'); } catch (error) {
    if (error.code === 'EADDRINUSE') throw new Problem(`Port ${port} is already in use. Choose another one, or leave out --port.`);
    if (error.code === 'EACCES') throw new Problem(`You do not have permission to use port ${port}. Choose one above 1023, or leave out --port.`);
    throw error;
  }
  const used = server.address().port;
  hosts = new Set([`127.0.0.1:${used}`, `localhost:${used}`]);
  // Browsers leave out the usual port.
  if (used === 80) hosts.add('127.0.0.1').add('localhost');

  return {
    port: used,
    url: `http://127.0.0.1:${used}${root}`,
    // An address that leads to the page one time. It is for the browser's command line, which other
    // people on this computer can read in the list of processes.
    once() {
      const path = secret();
      answers.set(path, (res) => {
        answers.set(path, (late) => late.writeHead(410, { ...ALWAYS, 'Content-Type': 'text/plain' }).end('This address worked once. Open the one that is printed in the terminal.'));
        res.writeHead(303, { ...ALWAYS, 'Location': root, 'Content-Length': 0 }).end();
      });
      return `http://127.0.0.1:${used}${path}`;
    },
    gone,
    get visited() { return visited; },
    close() { clearTimeout(leaving); server.close(); server.closeAllConnections(); },
  };
}
