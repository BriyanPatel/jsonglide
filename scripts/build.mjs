// Puts the page, the core and the fonts into one file, dist/index.html, that opens without a server.
// No packages: the modules are few and small, so joining them is enough.
//   node scripts/build.mjs [--from DIR] [--out FILE]
// Tools, formats and views are found in their folders, so no list has to be kept. `--from` takes
// those of another folder instead, for tests. docs/extending.md tells what goes where.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const option = (name) => { const at = process.argv.indexOf(name); return at < 0 ? null : process.argv[at + 1]; };
const from = option('--from'), target = option('--out') ?? join(root, 'dist/index.html');
const read = (path) => readFileSync(join(root, path), 'utf8');
const base64 = (path) => readFileSync(join(root, path)).toString('base64');
const list = (path) => (existsSync(path) ? readdirSync(path).filter((f) => !f.startsWith('.')).sort() : []);
const fail = (text) => { throw new Error(text); };

const home = from ?? join(root, 'web');   // where tools, formats and views are
const find = (file) => [home, join(root, 'web')].map((p) => join(p, file)).find(existsSync) ?? fail(`web/${file} is missing`);

// ---- tools, formats and views

const LARGEST = 4096;            // bytes of a description, which every visitor gets
const KEYS = new Set([...'stvnp/?cf0129+=-']);
const taken = new Set(['open', 'json', 'save', 'png-view', 'png-all', 'svg', 'format', 'minify', 'fit', 'in', 'out', 'actual', 'source', 'help', 'undo', 'redo', 'theme', 'map']);
const kinds = { formats: 'format', tools: 'tool', views: 'view' };
const found = {};
const made = new Map();          // modules the build writes itself
for (const [folder, name] of Object.entries(kinds)) {
  const all = [];
  for (const file of list(join(home, folder)).filter((f) => f.endsWith('.js'))) {
    const where = `${folder}/${file}`, about = (await import(pathToFileURL(resolve(home, where)).href))[name];
    const wrong = (text) => fail(`${where}: ${text}`);
    if (!about) wrong(`it must export \`${name}\``);
    if (`${about.id}.js` !== file || !/^[a-z][a-z0-9-]*$/.test(about.id)) wrong('its id must be the name of the file');
    if (taken.has(about.id)) wrong('this id is taken');
    taken.add(about.id);
    if (!(about.title ?? about.name)) wrong('it has no title');
    if (about.key) { if (!/^[a-z]$/.test(about.key) || KEYS.has(about.key)) wrong(`the key "${about.key}" is taken`); KEYS.add(about.key); }
    if (readFileSync(join(home, where)).length > LARGEST) wrong(`a description is in the page from the start and may have ${LARGEST} bytes. Put the rest into web/${folder}/${about.id}/`);
    all.push({ id: about.id, place: about.place ?? 100 });
  }
  all.sort((a, b) => a.place - b.place || (a.id < b.id ? -1 : 1));
  found[folder] = all;
  made.set(`${folder}/index.js`, `${all.map(({ id }, i) => `import { ${name} as n${i} } from './${id}.js';`).join('\n')}\nexport const ${folder} = [${all.map((_, i) => `n${i}`).join(', ')}];`);
}

// ---- joining modules

// Each module becomes a function that returns what it exports, so names never clash. A module that
// the page or the worker has already is taken from `shared` and not put in again.
const theirs_used = new Set();   // what of third_party/ is joined into a module
const exported = new Map();      // file: the names it exports
function join_modules(entry, { shared = [], wrap } = {}) {
  const done = new Map();
  const out = [];
  const used = new Set();
  const add = (file) => {
    if (done.has(file)) return done.get(file);
    if (shared.includes(file)) { used.add(file); return `shared['${file}']`; }
    const id = `m${done.size}`, others = file.match(/^\.\.\/third_party\/([^/]+)\//)?.[1];
    if (others) theirs_used.add(others);
    done.set(file, id);
    const names = [];
    const code = (made.get(file) ?? readFileSync(find(file), 'utf8'))
      .replace(/^import \{ ([^}]+) \} from '(\.[^']+)';$/gm, (_, what, from) => {
        const other = normalize(join(dirname(file), from)), place = add(other);
        for (const name of what.split(',').map((w) => w.trim().split(' ')[0])) if (!exported.get(other).includes(name)) fail(`${file}: ${other} exports no ${name}. The build reads one name in each \`export const\`.`);
        return `const { ${what.replace(/([\w$]+) as ([\w$]+)/g, '$1: $2')} } = ${place};`;
      })
      .replace(/^export \{ ([^}]+) \};$/gm, (_, what) => { names.push(...what.split(', ')); return ''; })
      .replace(/^export ((?:async )?function\*?|const|let|class) ([\w$]+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; });
    exported.set(file, names);
    if (/^(import|export)\b/m.test(code)) fail(`${file}: an import or export this build does not know`);
    out.push(`const ${id} = (() => {\n${code}\nreturn { ${names.join(', ')} };\n})();`);
    return id;
  };
  const last = add(entry);
  const files = [...done.keys()];
  const code = wrap ? wrap(out.join('\n'), last) : (keep) => `'use strict';\n${out.slice(0, -1).join('\n')}\n(globalThis.ATLAS ??= {}).shared = { ${keep.map((f) => `'${f}': ${done.get(f)}`).join(', ')} };\n${out.at(-1)}`;
  return { code, files: files.filter((f) => f !== entry), used };
}

const page = join_modules('app.js'), worker = join_modules('worker.js');

// ---- parts: packed, and unpacked in the page on first use

const parts = new Map();
const pack = (name, data) => { if (parts.has(name)) fail(`two parts are called ${name}`); parts.set(name, { from: data.length, text: deflateRawSync(data, { level: 9 }).toString('base64') }); };
const needed = { page: new Set(), worker: new Set() };
// A module, with the style next to it, that runs in the page or in the worker.
function pack_module(folder, file, side) {
  const style = side === page && list(dirname(find(`${folder}/${file}`))).includes('style.css') ? `document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(readFileSync(find(`${folder}/style.css`), 'utf8'))} }));\n` : '';
  const { code, used } = join_modules(`${folder}/${file}`, { shared: side.files, wrap: (inside, last) => `globalThis.ATLAS.part = (shared) => {\n'use strict';\n${style}${inside}\nreturn ${last};\n};` });
  for (const f of used) needed[side === page ? 'page' : 'worker'].add(f);
  pack(`${folder}/${file}`, Buffer.from(code));
}
// A module with all it needs, for a worker of its own. See `alone` in web/jobs.js.
function pack_alone(folder) {
  const { code } = join_modules(`${folder}/alone.js`, { wrap: (inside, last) => `'use strict';\n${inside}
onmessage = ({ data: port }) => { port.onmessage = async ({ data: { call, args } }) => {
  const move = [];
  try { port.postMessage({ done: await ${last}[call](args, move) }, move); } catch (error) { port.postMessage({ failed: { text: String(error?.message ?? error), fault: error?.fault ?? null } }); }
}; };` });
  pack(`${folder}/alone.js`, Buffer.from(code));
}
if (found.tools.length) pack_module('panel', 'panel.js', page);
if (found.views.length) pack_module('stage', 'stage.js', page);
for (const [folder, all] of Object.entries(found)) for (const { id } of all) {
  const inside = `${folder}/${id}`, front = folder === 'tools' ? 'panel.js' : folder === 'views' ? 'view.js' : null;
  const files = list(join(home, inside));
  const must = front ?? 'work.js';
  if (!files.includes(must)) fail(`web/${inside}/${must} is missing`);
  if (front) pack_module(inside, front, page);
  if (files.includes('work.js')) pack_module(inside, 'work.js', worker);
  if (files.includes('alone.js')) pack_alone(inside);
}
for (const name of list(join(from ?? root, 'parts'))) {
  if (existsSync(join(from ?? root, 'parts', name, 'package.blood'))) pack(`parts/${name}.wasm`, readFileSync(join(root, 'build/parts', `${name}.wasm`)));
}
// Of others only what lies in third_party/<name>/page/ goes in, or what a module imports, and only
// with its licence.
const plain = (text) => text.replace(/\s+/g, ' ').trim();
const theirs = read('THIRD-PARTY-NOTICES.md').match(/<!-- in the page -->\n([\s\S]*?)<!-- end of the page part -->/)?.[1];
if (!theirs || !theirs.includes('SIL OPEN FONT LICENSE') || !theirs.includes('UNICODE LICENSE V3')) fail('THIRD-PARTY-NOTICES.md lacks the part for the page');
for (const name of list(join(root, 'third_party'))) {
  const licence = join(root, 'third_party', name, 'LICENSE');
  if (!existsSync(licence)) fail(`third_party/${name} has no LICENSE`);
  const inside = list(join(root, 'third_party', name, 'page'));
  if (from) continue;
  if ((inside.length || theirs_used.has(name)) && !plain(theirs).includes(plain(readFileSync(licence, 'utf8')))) fail(`The part for the page of THIRD-PARTY-NOTICES.md lacks the licence of third_party/${name}`);
  for (const file of inside) pack(`third_party/${name}/${file}`, readFileSync(join(root, 'third_party', name, 'page', file)));
}

// ---- the page

const LATIN = 'U+D, U+20-7E, U+A0-FF, U+131, U+152-153, U+1FA-1FB, U+2C6, U+2DA, U+2DC, U+300-301, U+303-304, U+308, U+30A, U+323, U+200B, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+2215';
const LATIN_EXT = 'U+D, U+20, U+A0, U+100-107, U+10A-11B, U+11E-123, U+126-130, U+132-133, U+136-137, U+139-148, U+14A-151, U+154-15B, U+15E-17E, U+18F, U+1E6-1E7, U+1F4-1F5, U+1FA-1FF, U+218-21B, U+232-233, U+237, U+259, U+2C7, U+2DD, U+300-301, U+303-304, U+308, U+323, U+1E80-1E85, U+1E9E, U+1EF2-1EF3, U+1EF8-1EF9, U+2020';
const fonts = [['Atlas Mono', 'mono-latin', LATIN], ['Atlas Mono', 'mono-latin-ext', LATIN_EXT], ['Atlas Sans', 'sans-latin', LATIN]]
  .map(([family, file, range]) => ({ family, range, data: base64(`web/fonts/${file}.woff2`) }));

// Every copy of the page carries the licences of what is in it, as text that no browser runs.
const licences = `JSONGlide\n\n${read('LICENSE')}\n${theirs}`;
const face = (f) => `@font-face{font-family:"${f.family}";font-weight:300 700;font-display:block;unicode-range:${f.range};src:url(data:font/woff2;base64,${f.data}) format("woff2")}`;
const safe = (code) => code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

const workerCode = worker.code([...needed.worker]), pageCode = page.code([...needed.page]);
const data = { worker: workerCode, wasm: base64('build/atlas.wasm'), fonts: fonts.filter((f) => f.family === 'Atlas Mono') };
// The page may not talk to any address, not even its own.
const policy = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'";
const lying = [...parts].map(([name, { text }]) => `<script type="text/plain" data-part="${name}">${text}</script>\n`).join('');
const whole = read('web/index.html')
  .replace('<meta charset="utf-8">', () => `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`)
  .replace('<!-- build:style -->', () => `<!-- JSONGlide, MIT License, Copyright (c) 2026 Briyan Hingrajiya. https://github.com/BriyanPatel/jsonglide\n     The licences of the fonts and of the libraries in it are at the end of this file. -->\n<style>\n${fonts.map(face).join('\n')}\n${read('web/style.css')}</style>`)
  .replace('<!-- build:script -->', () => `<script>globalThis.ATLAS = ${safe(JSON.stringify(data))};</script>\n<script>\n${safe(pageCode)}\n</script>\n${lying}<script type="text/plain" id="licences">\n${safe(licences)}</script>`);

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, whole);

// What each part of the page weighs, for scripts/sizes.mjs.
const size = (text) => Buffer.byteLength(text);
const described = Object.entries(found).flatMap(([folder, all]) => all.map(({ id }) => [`${folder}/${id}.js, its description`, size(readFileSync(find(`${folder}/${id}.js`)))]));
const start = [
  ['Core, build/atlas.wasm', size(data.wasm)],
  ['Fonts', size(JSON.stringify(data.fonts)) + size(fonts.map(face).join('\n'))],
  ['Worker', size(safe(JSON.stringify(workerCode)))],
  ['Page script', size(safe(pageCode)) - described.reduce((a, [, n]) => a + n, 0)],
  ...described,
  ['Style', size(read('web/style.css'))],
  ['Page', size(read('web/index.html'))],
  ['Licences', size(safe(licences))],
];
const sizes = { page: target, total: size(whole), start, parts: [...parts].map(([name, { from, text }]) => [name, size(text), from]) };
writeFileSync(join(root, 'build', `${basename(target, '.html') === 'index' ? 'sizes' : `sizes-${basename(target, '.html')}`}.json`), JSON.stringify(sizes, null, 1));
console.log(`${target.replace(`${root}/`, '')}  ${(sizes.total / 1000).toFixed(0)} KB`);
