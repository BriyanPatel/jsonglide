// The largest file each product opens within 60 seconds: five new browsers for each size.
// `shop` files are generated. `first` files are the start of a real public file (movies.json): its
// first N records, because the shape of the data decides when the layout of JSON Crack gives up.
// Usage: node bench/largest.mjs [runs] [which:kind:nodes ...]

import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { shop } from './make-files.mjs';
import { alone, outside, quiet, spoilt } from './lib/report.mjs';
import { files, results } from './lib/places.mjs';
import { start } from './lib/stage.mjs';

// HEADLESS=1 is for looking around only; the results in the report come from normal windows.
const runs = Number(process.argv[2] ?? 5);
const list = process.argv.slice(3);
const raw = join(results, process.env.OUT ?? 'largest.jsonl');
mkdirSync(results, { recursive: true });
writeFileSync(raw, '');

function file(kind, nodes) {
  const path = join(files, `${kind}-${nodes}.json`);
  if (!existsSync(path)) writeFileSync(path, kind === 'shop' ? shop(nodes) : JSON.stringify(JSON.parse(readFileSync(join(files, 'movies.json'), 'utf8')).slice(0, nodes - 1)));
  return path;
}

for (let run = 0; run < runs; run++) {
  for (const entry of run % 2 ? [...list].reverse() : list) {
    const [which, kind, n] = entry.split(':');
    const nodes = Number(n), path = file(kind, nodes);
    let row, before, began, why;
    do {
      if (!process.env.HEADLESS) await alone();
      before = outside(); began = Date.now();
      row = { which, kind, nodes, bytes: statSync(path).size, run, busyBefore: await quiet() };
      const s = await start(which, { headless: !!process.env.HEADLESS });
      try {
        row.open = await s.open(path, nodes, 60000);
        if (run === 0 && row.open.full) { await s.shot(join(results, 'shots', `largest-${which}-${kind}-${nodes}.png`)).catch(() => {}); row.memory = await s.memory(); }
      } catch (error) { row.error = String(error).slice(0, 300); } finally { row.problems = s.problems; await s.close(); }
      why = process.env.HEADLESS ? '' : spoilt(before, outside(), (Date.now() - began) / 1000);
      row.power = outside().power;
      if (why) console.log(`${entry}: ${why}, once more`);
    } while (why);
    appendFileSync(raw, JSON.stringify(row) + '\n');
    console.log(run + 1, entry, `${(row.bytes / 1e6).toFixed(2)} MB`, row.error ?? (row.open.timeout ? 'over 60 s' : row.open.failed ?? (row.open.refused ? `refused (${row.open.ms.toFixed(0)} ms)` : `complete after ${row.open.full.toFixed(0)} ms`)));
  }
}
