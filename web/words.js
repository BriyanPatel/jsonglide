// Keeps drawn words in a texture. A word is drawn by the browser once per size, so any script,
// emoji or ligature comes out as the system draws it, and moving the map draws no text at all.

import { PAGE, PAGES } from './gpu.js';

const CELL = 7.2;
const MONO = '"Atlas Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';
// Roles from core/scene.blood.
const TITLE = 2, PLACE = 7;

export class Words {
  constructor(gpu, letters) {
    this.gpu = gpu;
    this.letters = letters;
    this.strip = new OffscreenCanvas(PAGE, 256);
    this.pen = this.strip.getContext('2d', { willReadFrequently: true });
    this.out = new Float32Array(24000 * 10);
    this.reset();
  }

  setInks(inks, halo) {
    this.inks = inks;
    this.halo = halo;
    this.reset();
  }

  reset() {
    this.known = new Map();
    this.pages = Array.from({ length: PAGES }, () => []);
    this.page = 0;
    this.shelf = { x: 0, y: 0, h: 0, from: 0 };
  }

  // Forgets the words of some values after an edit.
  forget(keys) { for (const key of keys) this.known.delete(key); }

  flush() {
    const s = this.shelf;
    if (s.x > s.from) this.gpu.upload(this.strip, this.page, s.from, s.y, s.x - s.from, s.h);
    s.from = s.x;
  }

  // Room for a word of w by h device pixels.
  place(w, h) {
    const s = this.shelf;
    if (s.h !== h || s.x + w > PAGE) {
      this.flush();
      s.y += s.h;
      s.x = s.from = 0;
      s.h = h;
      if (s.y + h > PAGE) {
        s.y = 0;
        this.page = (this.page + 1) % PAGES;
        for (const key of this.pages[this.page]) if (this.known.get(key)?.page === this.page) this.known.delete(key);
        this.pages[this.page] = [];
      }
      this.pen.clearRect(0, 0, PAGE, 256);
    }
    const x = s.x;
    s.x += w;
    return x;
  }

  draw(key, id, role, ink, cells, scale, now, old) {
    const size = 12 * scale;
    const place = role >= PLACE;
    const text = this.letters(id, role);
    const pen = this.pen;
    pen.font = `${place ? 600 : role === TITLE || ink === 6 ? 600 : 430} ${size}px ${MONO}`;
    pen.textBaseline = 'alphabetic';
    pen.fontKerning = 'none';
    const pad = place ? Math.ceil(size * 0.3) : 1;
    // Fallback fonts can be wider than their cells; those words are squeezed, never cut.
    const room = cells * CELL * scale;
    const natural = pen.measureText(text).width;
    const width = Math.min(natural, room);
    const w = Math.min(Math.ceil(width) + pad * 2, PAGE);
    const h = Math.min(Math.ceil(size * 1.6) + (place ? 2 : 0), 256);
    const x = this.place(w, h);
    const base = Math.round(h * 0.5 + size * 0.34);
    if (place) {
      pen.lineJoin = 'round';
      pen.lineWidth = size * 0.34;
      pen.strokeStyle = this.halo;
      pen.strokeText(text, x + pad, base, room);
    }
    pen.fillStyle = this.inks[ink];
    pen.fillText(text, x + pad, base, room);
    const word = { page: this.page, x, y: this.shelf.y, w, h, pad, scale, born: old ? old.born : now };
    this.known.set(key, word);
    this.pages[this.page].push(key);
    return word;
  }

  // Fills the text instances of a frame. While the zoom moves, words are stretched; once it rests
  // they are drawn again at the exact size. `budget` is how many milliseconds drawing may take.
  // Answers true when some words still wait.
  compose(runs, ids, count, resting, budget, now) {
    const start = performance.now();
    const out = this.out;
    let n = 0, waiting = false, spent = false;
    for (let i = 0; i < count; i++) {
      const at = i * 8;
      const scale = runs[at + 2], role = runs[at + 5], id = ids[at + 4];
      const key = (id * 16 + role) * 16 + runs[at + 7];
      let word = this.known.get(key);
      const off = word ? word.scale / scale : 0;
      if (!word || (resting ? Math.abs(off - 1) > 0.002 : off < 0.55 || off > 2.4)) {
        if (!spent) {
          word = this.draw(key, id, role, runs[at + 7], runs[at + 3], scale, now, word);
          spent = performance.now() - start > budget;
        } else {
          waiting = true;
        }
      }
      if (!word || n * 10 >= out.length) continue;
      const stretch = scale / word.scale;
      const w = word.w * stretch, h = word.h * stretch;
      let x = runs[at] - word.pad * stretch, y = runs[at + 1] - h * 0.5;
      if (stretch === 1 || Math.abs(stretch - 1) < 0.002) { x = Math.round(x); y = Math.round(y); }
      const age = budget === Infinity ? 1 : Math.min(1, (now - word.born) / 110);
      if (age < 1) waiting = true;
      const o = n * 10;
      out[o] = x; out[o + 1] = y; out[o + 2] = w; out[o + 3] = h;
      out[o + 4] = word.x; out[o + 5] = word.y; out[o + 6] = word.w; out[o + 7] = word.h;
      out[o + 8] = word.page; out[o + 9] = runs[at + 6] * age;
      n++;
    }
    this.flush();
    this.gpu.fill(this.gpu.text, out.subarray(0, n * 10), n);
    return waiting;
  }
}
