// Measures dist/index.html in Chrome: how long a file takes to open, and how far apart frames are while
// the map moves. Close other programs first; the numbers mean little on a busy machine.
// Usage: node scripts/measure.mjs [products...]   (one product is about five cards)

import { cpus } from 'node:os';
import { close, js, load, media, view } from './browser.mjs';

const sizes = process.argv.slice(2).map(Number);
if (!sizes.length) sizes.push(760, 12600, 50000, 200000);
// A card among many others, so that every zoom has a full screen to draw.
const middle = "atlas.ask({ t: 'find', text: '$.shelves.lamp.items[40].size', scope: 0, go: true }); await new Promise((r) => setTimeout(r, 1500))";
const at = (list, share) => list[Math.min(list.length - 1, Math.floor(list.length * share))];

await view(1440, 900);
await media(false, false);
try {
  console.log(`${new Date().toISOString().slice(0, 10)}, ${cpus()[0].model}, 1440 by 900 at 2x`);
  for (const size of sizes) {
    await load();
    // The files are made in the page by the same code as the samples.
    const opened = await js(`
      const text = atlas.shop(${size});
      const took = atlas.next('took');
      const start = performance.now();
      atlas.open(text, 'measure.json');
      const { ms } = await took;
      const whole = performance.now() - start;
      await new Promise((r) => setTimeout(r, 1600));
      return { ms, whole, stats: $('stats').textContent, parts: [...$('stats').children].map((s) => s.textContent) };`);
    console.log(`\n${opened.parts.join(', ')}`);
    console.log(`  open: ${opened.ms.toFixed(0)} ms in the worker, ${opened.whole.toFixed(0)} ms as seen by the page`);
    for (const [name, set] of [['whole map', "atlas.ask({ t: 'fit' })"], ['15%', `${middle}; atlas.ask({ t: 'scale', z: 0.15 })`], ['50%', `${middle}; atlas.ask({ t: 'scale', z: 0.5 })`], ['100%', `${middle}; atlas.ask({ t: 'scale', z: 1 })`]]) {
      await js(`${set}; await new Promise((r) => setTimeout(r, 1500))`);
      for (const zoom of [false, true]) {
        const move = zoom ? "{ t: 'zoom', by: i % 60 < 30 ? 1.03 : 1 / 1.03, x: innerWidth / 2, y: 400, smooth: false }" : "{ t: 'pan', dx: i % 60 < 30 ? 14 : -14, dy: i % 120 < 60 ? 6 : -6 }";
        const { page, map } = await js(`return atlas.trial(300, (i) => (${move}))`);
        if (map.some((f) => f.boxes < 50)) throw new Error('the view was empty for part of the run, so its times mean nothing');
        const gaps = (times) => times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
        const drawn = gaps(map.map((f) => f.at)), own = gaps(page);
        const work = map.map((f) => f.work).sort((a, b) => a - b);
        const late = (list) => `${list.filter((g) => g > 20).length} of ${list.length}`;
        const seconds = (map.at(-1).at - map[0].at) / 1000;
        console.log(`  ${name.padEnd(9)} ${zoom ? 'zoom' : 'pan '}  ${((map.length - 1) / seconds).toFixed(1)} frames a second, gap 99% ${at(drawn, 0.99).toFixed(1)} ms, late ${late(drawn)} (page ${late(own)});  work median ${at(work, 0.5).toFixed(1)}, max ${work.at(-1).toFixed(1)} ms;  ${map[150].boxes} boxes, ${map[150].words} words`);
      }
    }
    const search = await js(`const start = performance.now(); let found; atlas.ask({ t: 'find', text: 'kettle', scope: 0, go: false }); do { found = await atlas.next('found'); } while (found.done < 1); return { ms: performance.now() - start, count: found.count }`);
    console.log(`  search: ${search.count} results in ${search.ms.toFixed(0)} ms`);
  }
} finally {
  await close();
}
