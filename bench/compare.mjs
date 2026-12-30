// JSONGlide against JSON Crack: opening, moving, memory and search, one new browser per run.
// Every run is written to bench/results/compare.jsonl as it ends. summary.mjs makes the tables.
// Usage: node bench/compare.mjs [rounds] [file:nodes:word ...]
// RESUME=1 keeps the good runs in the file and makes only the missing ones. A run during which the Mac
// slept, changed its power source or was used by somebody is kept apart in *-spoilt.jsonl and repeated.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alone, machine, outside, quiet, spoilt } from './lib/report.mjs';
import { files, results } from './lib/places.mjs';
import { start, wait } from './lib/stage.mjs';

const rounds = Number(process.argv[2] ?? 5);
// Nodes as JSON Crack counts them, and a word that both find.
const all = process.argv.slice(3).length ? process.argv.slice(3) : ['shop-100:100:teapot', 'cars:407:ford', 'shop-1000:1000:teapot', 'shop-1500:1500:teapot', 'movies:3202:drama', 'shop-10000:10000:teapot', 'citm_catalog:12101:orchestre', 'shop-50000:50000:teapot', 'shop-100000:100000:teapot', 'github-api:121911:repository'];
const LIMIT = 60000;
mkdirSync(results, { recursive: true });
mkdirSync(join(results, 'shots'), { recursive: true });
const raw = join(results, process.env.OUT ?? 'compare.jsonl');
const old = process.env.RESUME && existsSync(raw) ? readFileSync(raw, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
if (!old.length) writeFileSync(raw, '');
const have = (which, file, round) => old.some((r) => r.kind === 'run' && r.which === which && r.file === file && r.round === round);
const write = (row) => appendFileSync(raw, JSON.stringify(row) + '\n');

// One run that nothing from outside has disturbed.
async function good(...what) {
  for (;;) {
    await alone();
    const before = outside(), began = Date.now();
    const row = await session(...what);
    const after = outside(), why = spoilt(before, after, (Date.now() - began) / 1000);
    row.power = after.power;
    if (!why) return row;
    appendFileSync(raw.replace('.jsonl', '-spoilt.jsonl'), JSON.stringify({ ...row, spoilt: why }) + '\n');
    console.log(`       round ${what[4] + 1}  ${what[1]} ${what[0]}: ${why}, once more`);
  }
}

async function session(which, name, nodes, word, round) {
  const row = { kind: 'run', which, file: name, nodes, round, at: new Date().toISOString(), busyBefore: await quiet() };
  const s = await start(which);
  let step = 'start';
  const watchdog = new Promise((_, stop) => { setTimeout(() => stop(new Error(`no answer for five minutes at: ${step}`)), 300000).unref(); });
  const steps = async () => {
    if (round === 0 && name === 'shop-100') write({ kind: 'machine', which, ...machine(s.browser.version()) });
    row.empty = await s.memory();
    if (which === 'blank') return row;
    row.open = await s.open(join(files, `${name}.json`), nodes, LIMIT);
    if (round === 0) await s.shot(join(results, 'shots', `${name}-${which}-open.png`)).catch(() => {});
    if (row.open.timeout || row.open.failed || row.open.refused) return row;
    step = 'memory';
    row.memory = await s.memory();
    row.fit = await s.zoom();
    row.seenFit = await s.inView();
    step = 'whole map';
    row.whole = { zoom: await s.move('zoom in', 4), pan: await s.move('pan', 4) };
    step = 'search';
    row.search = await s.search(word);
    await wait(1500);
    if (round === 0) await s.shot(join(results, 'shots', `${name}-${which}-found.png`)).catch(() => {});
    const a = await s.area();
    step = 'zoom to 100%';
    row.near = await s.zoomTo(1, a.x + a.w / 2, a.y + a.h / 2);
    await wait(500);
    row.seenNear = await s.inView();
    if (round === 0) await s.shot(join(results, 'shots', `${name}-${which}-near.png`)).catch(() => {});
    if (!row.seenNear) throw new Error('no card in view, so moving here would mean nothing');
    step = 'reading';
    row.reading = { zoom: await s.move('zoom out', 4), pan: await s.move('pan', 4) };
    return row;
  };
  try {
    await Promise.race([steps(), watchdog]);
  } catch (error) {
    row.error = String(error).slice(0, 300);
  } finally {
    row.problems = s.problems;
    row.outside = [...new Set(s.outside)];
    await s.close();
  }
  return row;
}

const brief = (r) => (r.error ? r.error : r.open ? (r.open.timeout ? 'over 60 s' : r.open.failed ? r.open.failed : r.open.refused ? `refused after ${r.open.ms.toFixed(0)} ms` : `complete ${r.open.full.toFixed(0)} ms, ${r.memory.all.toFixed(0)} MB, frames a second ${[r.whole.zoom, r.whole.pan, r.reading.zoom, r.reading.pan].map((m) => m.perSecond.toFixed(0)).join('/')}, search ${r.search.ms?.toFixed(0)} ms (${r.search.text})`) : `${r.empty.all.toFixed(0)} MB`);
const started = Date.now();
for (let round = 0; round < rounds; round++) {
  if (process.argv.length < 4 && !have('blank', 'none', round)) write(await good('blank', 'none', 0, '', round));
  for (const entry of all) {
    const [name, n, word] = entry.split(':');
    const nodes = Number(n);
    // The two builds of JSON Crack differ in one number only. Below its limit there is nothing to raise.
    const list = nodes <= 1200 ? ['atlas', 'crack'] : ['atlas', 'crack', 'raised'];
    // Another product goes first in each round.
    for (let i = 0; i < list.length; i++) {
      const which = list[(i + round) % list.length];
      if (have(which, name, round)) continue;
      const row = await good(which, name, nodes, word, round);
      write(row);
      console.log(`${((Date.now() - started) / 60000).toFixed(1).padStart(5)} min  round ${round + 1}  ${name.padEnd(13)} ${which.padEnd(7)} ${brief(row)}`);
    }
  }
}
