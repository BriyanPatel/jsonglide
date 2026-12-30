// Blood against plain JavaScript, for the same steps with the same results: from the bytes of a file
// to a finished map (check UTF-8, parse, make cards, find repeated keys, lay out, build the index).
// Nothing is drawn. Each round is a new page in Chrome. The first pass in a page is what a person
// meets who opens a file; the later ones show the speed once the browser has optimised the code.
// Usage: node bench/core.mjs [rounds]

import { createReadStream, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { chromium } from '../tests/e2e/node_modules/@playwright/test/index.mjs';
import { files, results, root } from './lib/places.mjs';
import { machine, spread } from './lib/report.mjs';

const rounds = Number(process.argv[2] ?? 7);
const names = ['shop-1000', 'cars', 'movies', 'shop-10000', 'citm_catalog', 'shop-50000', 'shop-100000', 'github-api'];
const PASSES = 12;

const server = createServer((ask, answer) => {
  if (ask.url === '/') { answer.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>core</title>'); return; }
  const path = ask.url.startsWith('/files/') ? join(files, ask.url.slice(7)) : join(root, ask.url);
  if (!existsSync(path)) { answer.writeHead(404).end(); return; }
  answer.writeHead(200, { 'content-type': /\.m?js$/.test(path) ? 'text/javascript' : 'application/octet-stream' });
  createReadStream(path).pipe(answer);
}).listen(0, '127.0.0.1');
await new Promise((go) => server.once('listening', go));
const home = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const out = { machine: machine(browser.version()), passes: PASSES, rows: [] };
try {
  for (const name of names) {
    const all = { blood: [], port: [], simple: [] };
    for (let round = 0; round < rounds; round++) {
      // Each kind gets its own new page, in a turning order, so none of them warms up or clutters another.
      const order = Object.keys(all).map((_, i, list) => list[(i + round) % list.length]);
      for (const kind of order) {
        const page = await browser.newPage();
        await page.goto(home);
        all[kind].push(await page.evaluate(async ([name, kind, passes]) => {
          const bytes = new Uint8Array(await (await fetch(`/files/${name}.json`)).arrayBuffer());
          const { Engine } = await import('/web/engine.js');
          const { portOf, simple } = await import('/bench/lib/js-core.mjs');
          const engine = await Engine.start(await (await fetch('/build/atlas.wasm')).arrayBuffer());
          engine.camera(0, 1440, 820, 2);
          const work = {
            blood: () => { engine.read(bytes, true); while (engine.readOn(3_000_000, performance.now()) < 2); return engine.facts().cards; },
            port: () => portOf(bytes).cards,
            simple: () => simple(bytes).cards,
          }[kind];
          const times = [];
          let cards;
          for (let i = 0; i < passes; i++) {
            const start = performance.now();
            const n = work();
            times.push(performance.now() - start);
            if (cards !== undefined && n !== cards) throw new Error('the answer changed');
            cards = n;
            await new Promise((go) => setTimeout(go, 20));
          }
          return { times, cards };
        }, [name, kind, PASSES]));
        await page.close();
      }
    }
    const cards = new Set(Object.values(all).flat().map((r) => r.cards));
    if (cards.size !== 1) throw new Error(`${name}: the three do not find the same number of cards`);
    const row = { file: name, cards: [...cards][0] };
    for (const [kind, list] of Object.entries(all)) row[kind] = { first: spread(list.map((r) => r.times[0])), later: spread(list.map((r) => spread(r.times.slice(-6)).median)), raw: list.map((r) => r.times.map((t) => Number(t.toFixed(3)))) };
    out.rows.push(row);
    const show = (s) => `${s.median.toFixed(1)} (${s.min.toFixed(1)} to ${s.max.toFixed(1)})`;
    console.log(`${name}, ${row.cards} cards`);
    for (const kind of Object.keys(all)) console.log(`  ${kind.padEnd(7)} first ${show(row[kind].first)} ms   later ${show(row[kind].later)} ms`);
  }
} finally {
  await browser.close();
  server.close();
}
mkdirSync(results, { recursive: true });
writeFileSync(join(results, 'core.json'), JSON.stringify(out, null, 1));
