// A small file server for the built page. It behaves like Netlify: 404 page, slash after a folder, and the
// headers of netlify.toml, so the checks run with the headers visitors get.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8', '.xml': 'application/xml' };

export function rules() {
  const text = readFileSync(join(import.meta.dirname, '../netlify.toml'), 'utf8').replace(/^\s*#.*$/gm, '');
  return text.split(/^\[\[/m).filter((b) => b.startsWith('headers]]')).map((block) => {
    const [, path] = block.match(/for = "(.*)"/);
    const values = [...block.slice(block.indexOf('[headers.values]')).matchAll(/^\s*([\w-]+) = "(.*)"$/gm)].map((m) => [m[1], m[2]]);
    return { path, values, fits: (p) => path.endsWith('*') ? p.startsWith(path.slice(0, -1)) : p === path };
  });
}

// The redirect rules, and what Netlify would answer to a visitor from a country. Without a country no condition is met.
export function answer(path, country) {
  const text = readFileSync(join(import.meta.dirname, '../netlify.toml'), 'utf8').replace(/^\s*#.*$/gm, '');
  for (const block of text.split(/^\[\[/m).filter((b) => b.startsWith('redirects]]'))) {
    const get = (key) => block.match(new RegExp(`^\\s*${key} = "?([^"\\n]*)"?$`, 'm'))?.[1];
    if (get('from') !== path || get('status') !== '200') continue;
    const list = block.match(/Country = \[([^\]]*)\]/)?.[1].match(/[A-Z]{2}/g);
    if (!list || list.includes(country)) return get('to');
  }
  return null;
}

export function serve(root, port = 0) {
  const all = rules();
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const extra = {};
    for (const r of all) if (r.fits(path)) for (const [k, v] of r.values) { if (extra[k]) throw new Error(`netlify.toml sets ${k} twice for ${path}`); extra[k] = v; }
    // The test server has no certificate.
    delete extra['Strict-Transport-Security'];
    const send = (code, file) => {
      // Safari plays a film only when it can ask for a part of it.
      const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      if (part && code === 200) {
        const all = readFileSync(file), a = Number(part[1]), b = Math.min(Number(part[2] || all.length - 1), all.length - 1);
        res.writeHead(206, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Content-Range': `bytes ${a}-${b}/${all.length}`, 'Accept-Ranges': 'bytes', ...extra }); res.end(all.subarray(a, b + 1)); return;
      }
      res.writeHead(code, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', ...extra }); res.end(readFileSync(file)); };
    let file = join(root, answer(path, req.headers['x-country']) ?? path);
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith('/')) { res.writeHead(301, { Location: `${path}/` }); res.end(); return; }
      file = join(file, 'index.html');
    }
    if (existsSync(file)) send(200, file); else send(404, join(root, '404.html'));
  });
  return new Promise((go) => server.listen(port, '127.0.0.1', () => go({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}
