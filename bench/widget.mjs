// JSON Crack without its text editor: its own /widget page, which other sites embed, gets the text by
// a message and draws the graph only. This shows how much of its opening time is the graph itself.
// Usage: node bench/widget.mjs [runs]

import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { files, results } from './lib/places.mjs';
import { alone, outside, quiet, spoilt } from './lib/report.mjs';
import { products, start } from './lib/stage.mjs';

const runs = Number(process.argv[2] ?? 5);
const raw = join(results, 'widget.jsonl');
writeFileSync(raw, '');
products.widget = { ...products.raised, path: '/widget' };
for (let run = 0; run < runs; run++) for (const [name, nodes] of [['cars', 407], ['shop-1000', 1000], ['shop-1500', 1500]]) {
  let s, answer, before, began, why;
  do {
    await alone();
    before = outside(); began = Date.now();
    await quiet();
    s = await start('widget');
    try {
      const text = readFileSync(join(files, `${name}.json`), 'utf8');
      await s.trace();
      await s.page.evaluate(async ([text, nodes]) => {
        const space = document.querySelector('.jsoncrack-space');
        const count = () => document.querySelectorAll('.jsoncrack-canvas g[id*="node-"]').length;
        performance.mark('bench:start');
        window.postMessage({ json: text, options: { theme: 'light' } }, '*');
        await new Promise((go) => { const look = new MutationObserver(() => { if ((document.querySelector('.jsoncrack-space') ?? space).style.opacity === '1' && count() === nodes) { look.disconnect(); go(); } }); look.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] }); });
        performance.mark('bench:shown');
        await new Promise((go) => setTimeout(go, 1000));
      }, [text, nodes]);
      const t = await s.stopTrace();
      const from = t.mark('bench:start'), first = t.frames.find((f) => f >= t.mark('bench:shown'));
      // The canvas fades in for 120 ms from here, as in the editor.
      answer = { full: t.frames.filter((f) => f <= first + 140).at(-1) - from };
    } catch (error) { answer = { error: String(error).slice(0, 300) }; } finally { await s.close(); }
    why = spoilt(before, outside(), (Date.now() - began) / 1000);
    if (why) console.log(`${name}: ${why}, once more`);
  } while (why);
  appendFileSync(raw, JSON.stringify({ file: name, nodes, run, ...answer, problems: s.problems }) + '\n');
  console.log(run + 1, name, answer);
}
