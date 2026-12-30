// Takes the built app, ../dist/index.html, apart: this page runs the same engine as the app.
// Writes .generated/ : the engine's worker with a few additions, the core, the map's colours, the app itself.
//
// The page works from its own copy in app-copy/, so a change of the app does not reach it halfway.
//   node scripts/prepare.mjs --take    copies ../dist/index.html first, and counts the lines of its source
//   JSONGLIDE_APP=/path/to/jsonglide   takes it from another copy of the project
//
// The additions are: the sample file, larger files made of it, the place of a value on the map, and a clock.
// If the app's source changes so that an addition no longer fits, this stops with a message.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const project = process.env.JSONGLIDE_APP ?? join(site, '..'), built = join(project, 'dist/index.html');
const kept = join(site, 'app-copy/index.html');
const out = join(site, '.generated');
const take = process.argv.includes('--take') || !existsSync(kept);
if (take && !existsSync(built)) throw new Error(`${built} is missing. Build the app first: sh scripts/build.sh`);
const app = take ? built : kept;

const page = readFileSync(app, 'utf8');
const start = page.match(/<script>globalThis\.\w+ = /);
if (!start) throw new Error('The app no longer carries its engine in one globalThis object');
const from = start.index + start[0].length;
const parts = JSON.parse(page.slice(from, page.indexOf(';</script>', from)));
if (!parts.worker || !parts.wasm || !parts.fonts) throw new Error('The engine object lacks worker, wasm or fonts');

let worker = parts.worker;
function patch(what, find, put, times = 1) {
  const found = worker.split(find).length - 1;
  if (found !== times) throw new Error(`Addition "${what}": expected ${times} place(s) in the app's worker, found ${found}`);
  worker = worker.replaceAll(find, () => put);
}

// For the measurement on the visitor's computer. The clock stops at the first picture after the file was read in which
// no box and no word is missing, as in docs/benchmarks.md. Reading one pixel back waits until it is really drawn.
patch('clock', 'const waiting = words.compose(runs, ids, f.runCount, resting, f.busy ? 3.5 : 7, now);', 'const waiting = words.compose(runs, ids, f.runCount, resting, f.busy ? 3.5 : 7, now), whole = self.CLOCK && !reading && !waiting;');
patch('end of the clock', 'const line = `${f.z.toFixed(4)}', `if (whole) {
    gpu.gl.readPixels(0, 0, 1, 1, gpu.gl.RGBA, gpu.gl.UNSIGNED_BYTE, new Uint8Array(4));
    const ms = performance.now() - self.CLOCK;
    self.CLOCK = 0;
    say('shown', { ms, ...engine.facts() });
  } else if (self.CLOCK) stirred = performance.now();
  const line = \`\${f.z.toFixed(4)}`);

const sample = readFileSync(join(site, 'src/sample.js'), 'utf8').replace('export function', 'function');
patch('messages', 'let queue = Promise.resolve();', `
// ---- added for the landing page
${sample}
Object.assign(actions, {
  sample() { return actions.open({ data: new TextEncoder().encode(makeLights()) }); },
  // A larger file: several registers in one. Making it is not part of the time.
  async more(m) {
    const code = new TextEncoder(), parts = [code.encode('{"register":"Lights of eleven seas","volumes":{')];
    for (let i = 1; i <= m.n; i++) { parts.push(code.encode((i > 1 ? ',"' : '"') + i + '":' + makeLights(i))); say('making', { share: i / m.n }); await breathe(); }
    parts.push(code.encode('}}'));
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { data.set(p, at); at += p.length; }
    parts.length = 0;
    say('made', { bytes: data.length });
    await breathe();
    self.CLOCK = performance.now();
    return actions.open({ data: data.buffer });
  },
  // Where a value lies on the map, in map units.
  spot(m) {
    const value = engine.resolve(m.path);
    const r = value < 0 ? null : engine.rect(value);
    const f = engine.frame(performance.now());
    const { w, h } = size;
    say('spot', { path: m.path, value, x: r ? f.x + (r.x + r.w / 2 - w / 2) / f.z : 0, y: r ? f.y + (r.y + r.h / 2 - h / 2) / f.z : 0, w: r ? r.w / f.z : 0, h: r ? r.h / f.z : 0 });
  },
});

let queue = Promise.resolve();`);
worker = worker.replace("'use strict';", () => "'use strict';\nself.CLOCK = 0;");

const script = page.slice(page.indexOf(';</script>', from));
const body = script.match(/\(\(\) => \{\n((?:(?!\n\}\)\(\);)[\s\S])*?function mapTheme\([\s\S]*?)\nreturn \{[^}]*\};\n\}\)\(\);/);
if (!body) throw new Error('The colours of the map were not found in the app');

const policy = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
if (!policy || !policy.includes("default-src 'none'")) throw new Error("The app's policy no longer says default-src 'none', so the page may not claim it");

// Several builds may run side by side, so a file that is right already is left alone.
const keep = (file, data) => { if (!existsSync(file) || Buffer.compare(readFileSync(file), Buffer.from(data))) writeFileSync(file, data); };
mkdirSync(join(out, 'app'), { recursive: true });
keep(join(out, 'engine.js'), worker);
keep(join(out, 'core.wasm'), Buffer.from(parts.wasm, 'base64'));
keep(join(out, 'colours.js'), `${body[1]}\nexport { mapTheme };\n`);
keep(join(out, 'app.json'), JSON.stringify({ policy, fonts: parts.fonts.map(({ family, range }) => ({ family, range })), bytes: Buffer.byteLength(page) }, null, 1));
keep(join(out, 'app/index.html'), page);
// Only an app that fits is kept.
if (take) {
  mkdirSync(join(site, 'app-copy'), { recursive: true });
  writeFileSync(kept, page);
  // The notices of what is inside the app travel with it.
  copyFileSync(join(project, 'THIRD-PARTY-NOTICES.md'), join(site, 'app-copy/THIRD-PARTY-NOTICES.md'));
  // Lines of the source that ends up in the app: without tests, and without what others wrote.
  const lines = (folder, ends) => readdirSync(join(project, folder), { recursive: true }).filter((f) => ends.test(f) && !/(_tests|package)\.blood$/.test(f)).reduce((n, f) => n + readFileSync(join(project, folder, f), 'utf8').split('\n').length - 1, 0);
  writeFileSync(join(site, 'app-copy/lines.json'), JSON.stringify({ blood: lines('core', /\.blood$/) + (existsSync(join(project, 'parts')) ? lines('parts', /\.blood$/) : 0), js: lines('web', /\.js$/), page: lines('web', /\.(html|css)$/) }) + '\n');
}
if (existsSync(join(site, 'app-copy/THIRD-PARTY-NOTICES.md'))) keep(join(out, 'app/notices.txt'), readFileSync(join(site, 'app-copy/THIRD-PARTY-NOTICES.md')));
console.log(`engine ${(worker.length / 1000).toFixed(0)} KB, core ${(parts.wasm.length * 0.75 / 1000).toFixed(0)} KB, from ${app}`);
