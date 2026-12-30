// Makes the tables of docs/benchmarks.md and of the README from the raw results, between the marks
// `<!-- table NAME -->` and `<!-- end -->`. No number in a table is typed by hand.
// Usage: node bench/summary.mjs

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spread } from './lib/report.mjs';
import { results, root } from './lib/places.mjs';

const lines = (name) => (existsSync(join(results, name)) ? readFileSync(join(results, name), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const json = (name) => (existsSync(join(results, name)) ? JSON.parse(readFileSync(join(results, name), 'utf8')) : null);

const runs = lines('compare.jsonl').filter((r) => r.kind === 'run').sort((a, b) => a.nodes - b.nodes);
const big = (n) => Math.round(n).toLocaleString('en-US');
const names = { atlas: 'JSONGlide', crack: 'JSON Crack', raised: 'JSON Crack, limit raised' };

const order = [...new Set(runs.filter((r) => r.which !== 'blank').map((r) => r.file))];
const products = Object.keys(names);
const of = (file, which) => runs.filter((r) => r.file === file && r.which === which);
const nodes = (file) => runs.find((r) => r.file === file).nodes;
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

const time = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 9950 ? 0 : 1)} s` : `${ms.toFixed(0)} ms`);
const range = (list, show) => { const s = spread(list), a = show(s.min), b = show(s.max); const unit = b.match(/ \S+$/)?.[0] ?? ''; return a === b ? show(s.median) : `${show(s.median)} (${unit && a.endsWith(unit) ? a.slice(0, -unit.length) : a} to ${unit && show(s.median).endsWith(unit) && a.endsWith(unit) ? b.slice(0, -unit.length) : b})`; };
// What happened when a file did not open, in a few words.
function trouble(r) {
  if (r.error) return `test failed: ${r.error}`;
  if (r.open.refused) return 'refused: too large';
  if (r.open.timeout) return 'not open after 60 s';
  return /Maximum call stack/.test(r.open.failed) ? 'layout error, no map' : /crashed/.test(r.open.failed) ? 'tab crashed' : r.open.failed;
}
// A cell from all runs: the numbers of those that worked and a count of those that did not.
function cell(list, get, show) {
  if (!list.length) return 'same as default';
  const good = list.filter((r) => !r.error && r.open.full), bad = list.filter((r) => !good.includes(r));
  const why = [...new Set(bad.map(trouble))];
  const parts = [];
  if (good.length) parts.push(range(good.map(get), show) + (bad.length ? ` (${good.length} of ${list.length})` : ''));
  for (const w of why) parts.push(`${w} (${bad.filter((r) => trouble(r) === w).length} of ${list.length})`);
  return parts.join('; ');
}
const label = (file) => `${file}, ${big(nodes(file))}`;
const byFile = (get, show, only = products) => table(['File, nodes', ...only.map((p) => names[p])], order.map((f) => [label(f), ...only.map((p) => cell(of(f, p), get, show))]));

const drawnBy = (f) => products.filter((p) => of(f, p).some((r) => r.open?.full && !r.error));
const gap = (m) => m.toFixed(1);
const share = (list) => { const s = spread(list.map((x) => x * 100)); const d = (x) => (x < 9.95 ? x.toFixed(1) : x.toFixed(0)); return d(s.min) === d(s.max) ? `${d(s.median)}%` : `${d(s.median)}% (${d(s.min)} to ${d(s.max)})`; };
const mid = (list) => spread(list).median;
function frames(part) {
  const rows = [];
  for (const f of order) for (const p of drawnBy(f)) {
    const list = of(f, p).filter((r) => !r.error && r[part]);
    const cells = ['zoom', 'pan'].flatMap((k) => { const m = list.map((r) => r[part][k]); return [mid(m.map((x) => x.perSecond)).toFixed(0), `${gap(mid(m.map((x) => x.median)))} / ${gap(mid(m.map((x) => x.p95)))} ms`, share(m.map((x) => x.dropped))]; });
    rows.push([label(f), names[p], ...cells]);
  }
  return table(['File, nodes', 'Product', 'Zoom: frames a second', 'median / 95% gap', 'dropped', 'Pan: frames a second', 'median / 95% gap', 'dropped'], rows);
}

const MB = (n) => `${n.toFixed(0)} MB`;
const tables = {
  open: byFile((r) => r.open.full, time),
  'open-first': table(['File, nodes', 'first picture with a map', 'complete map', 'camera at rest'], order.map((f) => { const l = of(f, 'atlas'); return [label(f), ...['first', 'full', 'rest'].map((k) => cell(l, (r) => r.open[k], time))]; })),
  frames: frames('whole'),
  'frames-near': frames('reading'),
  memory: byFile((r) => r.memory.all, MB),
  'memory-added': byFile((r) => r.memory.all - r.empty.all, MB),
  'memory-empty': table(['Product', 'All processes', 'of that the graphics process'], ['blank', ...products].map((w) => { const l = runs.filter((r) => r.which === w && r.empty); return [w === 'blank' ? 'an empty page' : names[w], range(l.map((r) => r.empty.all), MB), range(l.map((r) => r.empty.gpu), MB)]; })),
  'memory-gpu': byFile((r) => r.memory.gpu, MB),
  search: byFile((r) => r.search.ms, time),
};

const size = json('size.json');
if (size) {
  const m = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : `${(n / 1e3).toFixed(0)} KB`);
  const row = (name, s, count) => [name, count, m(s.plain), m(s.gzip), m(s.brotli)];
  const rest = Object.fromEntries(['files', 'plain', 'gzip', 'brotli'].map((k) => [k, size.crack[k] - size.crack.editor[k]]));
  tables.size = table(['Product', 'Files', 'Not compressed', 'gzip', 'brotli'], [row('JSONGlide', size.atlas, size.atlas.files), row('JSON Crack', size.crack, size.crack.files), row('JSON Crack without its text editor (Monaco)', rest, rest.files)]);
}

const largest = lines('largest.jsonl');
if (largest.length) {
  const keys = [...new Set(largest.map((r) => `${r.which}:${r.kind}:${r.nodes}`))];
  const kind = { shop: 'generated', first: 'first records of movies.json' };
  tables.largest = table(['Product', 'File', 'Nodes', 'Size', 'Complete map'], keys.map((k) => { const [w, kd, n] = k.split(':'); const l = largest.filter((r) => `${r.which}:${r.kind}:${r.nodes}` === k); return [names[w], kind[kd], big(Number(n)), `${(l[0].bytes / 1e6).toFixed(l[0].bytes < 1e7 ? 2 : 0)} MB`, cell(l, (r) => r.open.full, time)]; }));
}

const widget = lines('widget.jsonl');
if (widget.length) tables.widget = table(['File, nodes', 'JSON Crack, editor page', 'JSON Crack, graph only', 'JSONGlide'], [...new Set(widget.map((r) => r.file))].map((f) => [label(f), cell(of(f, of(f, 'crack').some((r) => r.open.full) ? 'crack' : 'raised'), (r) => r.open.full, time), range(widget.filter((r) => r.file === f && r.full).map((r) => r.full), time), cell(of(f, 'atlas'), (r) => r.open.full, time)]));

const core = json('core.json');
if (core) {
  const ms = (s) => `${s.median.toFixed(1)} (${s.min.toFixed(1)} to ${s.max.toFixed(1)})`;
  tables.core = table(['File, cards', 'Blood, first time', 'JavaScript port, first time', 'Simple JavaScript, first time', 'Blood, later', 'JavaScript port, later', 'Simple JavaScript, later'], core.rows.map((r) => [`${r.file}, ${big(r.cards)}`, ...['first', 'later'].flatMap((w) => ['blood', 'port', 'simple'].map((k) => ms(r[k][w])))]));
}

// The short table of the README.
const short = ['cars', 'shop-1000', 'shop-1500', 'shop-10000', 'shop-50000', 'shop-100000', 'github-api'].filter((f) => order.includes(f));
const plain = (f, p, get, show) => { const l = of(f, p); const g = l.filter((r) => r.open?.full && !r.error); return g.length ? show(mid(g.map(get))) : l.length ? trouble(l[0]) : ''; };
// Above its own limit, the build of JSON Crack with the raised limit is the one to compare with.
const best = (f) => (of(f, 'raised').length ? 'raised' : 'crack');
tables.readme = table(['File', 'Nodes', 'JSONGlide: map complete', 'JSON Crack: map complete', 'JSONGlide: frames a second, whole map', 'JSON Crack: frames a second, whole map', 'JSONGlide: memory', 'JSON Crack: memory'], short.map((f) => {
  const fps = (r) => (r.whole.zoom.perSecond + r.whole.pan.perSecond) / 2;
  const dash = (p, get, show) => (of(f, p).some((r) => r.open?.full && !r.error) ? plain(f, p, get, show) : 'no map');
  return [f, big(nodes(f)), plain(f, 'atlas', (r) => r.open.full, time), plain(f, best(f), (r) => r.open.full, time), dash('atlas', fps, (x) => x.toFixed(0)), dash(best(f), fps, (x) => x.toFixed(0)), dash('atlas', (r) => r.memory.all, MB), dash(best(f), (r) => r.memory.all, MB)];
}));

for (const doc of ['docs/benchmarks.md', 'README.md']) {
  const path = join(root, doc);
  if (!existsSync(path)) continue;
  let text = readFileSync(path, 'utf8');
  text = text.replace(/<!-- table ([\w-]+) -->[\s\S]*?<!-- end -->/g, (all, name) => { if (!tables[name]) throw new Error(`${doc}: no results for the table ${name}`); return `<!-- table ${name} -->\n${tables[name]}\n<!-- end -->`; });
  writeFileSync(path, text);
}
if (process.argv.includes('--print')) for (const [name, t] of Object.entries(tables)) console.log(`\n## ${name}\n${t}`);
console.log(`\n${runs.length} runs; failed as tests: ${runs.filter((r) => r.error).length}; busy before a run: ${range(runs.map((r) => r.busyBefore * 100), (x) => `${x.toFixed(0)}%`)}; input left unanswered for 20 s: ${runs.filter((r) => ['whole', 'reading'].some((k) => r[k] && (r[k].zoom.behind || r[k].pan.behind))).length} runs`);
