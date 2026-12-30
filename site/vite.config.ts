import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { assemble, escape } from './scripts/page.mjs';

const root = import.meta.dirname;
const base = '/';
const analytics = JSON.parse(readFileSync(join(root, 'src/analytics.json'), 'utf8')) as { measurementId: string; host: string };

// Puts the sections, numbers and claims into the page while it is built, so they are there without JavaScript.
// How the sections are written: src/parts/README.md.
function facts(): Plugin {
  return {
    name: 'facts',
    configureServer(server) {
      const words = ['parts', 'src/features.json', 'src/numbers.json', 'src/title.json'].map((f) => join(root, f));
      server.watcher.add(words);
      server.watcher.on('all', (_, file) => { if (words.some((w) => file.startsWith(w))) server.ws.send({ type: 'full-reload' }); });
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const { numbers, claims } = JSON.parse(readFileSync(join(root, 'src/numbers.json'), 'utf8'));
        const { policy } = JSON.parse(readFileSync(join(root, '.generated/app.json'), 'utf8'));
        const page = assemble(html);
        if (page.wrong.length) throw new Error(page.wrong.join('\n'));
        // Without a measurement ID the page has no notice, no counter, and says so.
        html = analytics.measurementId ? page.html.replace(/<!-- no-analytics[\s\S]*?\/no-analytics -->\n?/g, '').replace(/<!-- \/?analytics -->\n?/g, '')
          : page.html.replace(/<!-- analytics -->[\s\S]*?<!-- \/analytics -->\n?/g, '').replace(/<!-- no-analytics|\/no-analytics -->/g, '');
        return html.replace(/\{\{([a-z0-9_]+)(?:\|(\w+))?\}\}/g, (_, key: string, field?: string) => {
          if (key === 'measurement') return analytics.measurementId;
          if (key === 'host') return analytics.host;
          // One line for each rule. The text stays the policy of the app, sign by sign.
          if (key === 'policy') return escape(policy).split('; ').map((rule: string, i: number, all: string[]) => { const tag = i ? 'span' : 'strong'; return `<${tag}>${rule}${i < all.length - 1 ? '; ' : ''}</${tag}>`; }).join('');
          const item = numbers[key] ?? claims[key];
          if (!item) throw new Error(`numbers.json has no "${key}"`);
          if (item.status === 'live') throw new Error(`"${key}" is measured in the browser and has no fixed value`);
          return escape(String(field ? item[field] : item.value));
        }).replace(/(\d) (?=(?:MB|KB|GB|s|bytes)\b)/g, '$1\u00a0');
      },
    },
  };
}

// The page's own policy. Every script written into the page is named by its hash, so no other can run there.
// The frame of the policy test inherits this policy, so its script is on the list too.
function policy(): Plugin {
  return {
    name: 'policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { filename }) {
        const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => hash(m[1]));
        // The counter is the only place that may reach Google, and it may do nothing else.
        const google = filename.endsWith('count.html') && `default-src 'none'; script-src ${inline.join(' ')} https://www.googletagmanager.com; style-src-attr 'unsafe-inline'; connect-src https://*.google-analytics.com; img-src https://*.google-analytics.com; base-uri 'none'; form-action 'none'`;
        const probe = hash(readFileSync(join(root, 'src/parts/_probe.js'), 'utf8'));
        const rule = google || `default-src 'none'; script-src 'self' 'wasm-unsafe-eval' ${[...inline, probe].join(' ')}; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'`;
        return html.replace('<meta charset="utf-8">', (t) => `${t}\n<meta http-equiv="Content-Security-Policy" content="${rule}">`);
      },
    },
  };
}

// The app itself, at /app/.
function theApp(): Plugin {
  const file = join(root, '.generated/app/index.html');
  return {
    name: 'the-app',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== `${base}app/`) return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(readFileSync(file));
      });
    },
    writeBundle({ dir }) {
      mkdirSync(join(dir!, 'app'), { recursive: true });
      copyFileSync(file, join(dir!, 'app/index.html'));
      copyFileSync(join(root, '.generated/app/notices.txt'), join(dir!, 'app/notices.txt'));
    },
  };
}

export default defineConfig({
  base,
  appType: 'mpa',
  plugins: [facts(), policy(), theApp()],
  build: {
    target: 'es2023',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rollupOptions: { input: { index: join(root, 'index.html'), 404: join(root, '404.html'), privacy: join(root, 'privacy/index.html'), ...(analytics.measurementId ? { count: join(root, 'count.html') } : {}) } },
  },
  server: { port: 5190, strictPort: true },
  preview: { port: 5191, strictPort: true },
});
