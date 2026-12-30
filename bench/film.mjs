// Checks the clock of compare.mjs against pictures. Chrome keeps every picture it showed while a file
// opens; this finds the first one that already looks like the last one, and the moment the clock of
// compare.mjs names. It also puts a few of the pictures next to each other in bench/results.
// Taking the pictures costs time, so these numbers are a check and not the result.
// Usage: node bench/film.mjs file nodes product...

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { files, results } from './lib/places.mjs';
import { start } from './lib/stage.mjs';

const [file, nodes, ...which] = process.argv.slice(2);
mkdirSync(results, { recursive: true });
for (const w of which) {
  const s = await start(w);
  try {
    const o = await s.open(join(files, `${file}.json`), Number(nodes), 60000, true);
    if (!o.film) { console.log(w, JSON.stringify(o)); continue; }
    const page = await s.browser.newPage();
    await page.setViewportSize({ width: 1500, height: 420 });
    const seen = await page.evaluate(async (film) => {
      const pixels = [];
      for (const f of film) {
        const image = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + f.picture)).blob());
        const c = new OffscreenCanvas(image.width, image.height), pen = c.getContext('2d');
        pen.drawImage(image, 0, 0);
        // The band at the bottom left holds a message that comes and goes, so only the map part counts.
        pixels.push(pen.getImageData(Math.round(image.width * 0.32), Math.round(image.height * 0.07), Math.round(image.width * 0.66), Math.round(image.height * 0.82)).data);
      }
      const last = pixels.at(-1);
      const away = pixels.map((p) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - last[i]) + Math.abs(p[i + 1] - last[i + 1]) + Math.abs(p[i + 2] - last[i + 2]) > 12) n++; return n / (p.length / 4); });
      return away;
    }, o.film).then((away) => {
      // How different the picture was just before the map came. "Like the last one" means less than
      // a tenth of that: the map of JSON Crack can be a thin line, so a fixed limit would miss it.
      const before = away[Math.max(0, o.film.findLastIndex((f) => f.ms < o.first - 25))];
      let k = away.length - 1;
      while (k > 0 && away[k - 1] < before * 0.1) k--;
      return { away, k, before };
    });
    const rest = o.film[seen.k].ms;
    console.log(`${w}: ${o.film.length} pictures. Clock: first map ${o.first.toFixed(0)} ms, complete ${o.full.toFixed(0)} ms${o.rest ? `, at rest ${o.rest.toFixed(0)} ms` : ''}. Pictures: like the last one from ${rest.toFixed(0)} ms on (before the map ${(seen.before * 100).toFixed(2)}% of it was different)`);
    const near = (ms) => o.film.filter((f) => f.ms <= ms + 1).at(-1) ?? o.film[0];
    const after = (ms) => o.film.find((f) => f.ms >= ms - 1) ?? o.film.at(-1);
    const strip = [['before the map', near(o.first - 20)], ['first map', after(o.first)], ['complete', after(o.full)], ['last', o.film.at(-1)]];
    await page.setContent(`<body style="margin:12px;font:15px system-ui;display:flex;gap:10px">${strip.map(([t, f]) => `<figure style="margin:0"><figcaption>${t}, picture of ${f.ms.toFixed(0)} ms</figcaption><img width="360" style="border:1px solid #999" src="data:image/jpeg;base64,${f.picture}"></figure>`).join('')}`);
    await page.screenshot({ path: join(results, `film-${file}-${w}.png`) });
    writeFileSync(join(results, `film-${file}-${w}.json`), JSON.stringify({ first: o.first, full: o.full, rest: o.rest, pictureRest: rest, pictures: o.film.map((f, i) => [Number(f.ms.toFixed(1)), Number(seen.away[i].toFixed(4))]) }));
  } finally { await s.close(); }
}
