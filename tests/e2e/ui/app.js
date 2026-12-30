// The built page in a real browser. Every test drives it with the mouse, keys, files and downloads.
// Set ATLAS_PAGE to test another copy of dist/index.html.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test as base, expect } from '@playwright/test';

export { expect };
export const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const address = pathToFileURL(process.env.ATLAS_PAGE ?? join(root, 'dist/index.html')).href;

// Pages built by setup.js, with the tools of examples/ and with none: `test.use({ address: examples })`.
export const examples = pathToFileURL(join(root, 'build/examples.html')).href;
export const bare = pathToFileURL(join(root, 'build/bare.html')).href;

export const test = base.extend({
  address: [address, { option: true }],
  // Any error on the console, any uncaught error and any request to elsewhere fails the test.
  faults: [async ({ page }, use) => {
    const faults = [];
    page.on('console', (m) => { if (m.type() === 'error') faults.push(m.text()); });
    page.on('pageerror', (e) => faults.push(e.message));
    page.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) faults.push(`asked for ${r.url()}`); });
    await use(faults);
    expect(faults, 'errors on the console').toEqual([]);
  }, { auto: true }],
  app: async ({ page, address }, use) => {
    const app = new App(page);
    await app.start(address);
    await use(app);
  },
});

export class App {
  constructor(page) { this.page = page; this.$ = (s) => page.locator(s); }

  async start(from = this.from ?? address) {
    this.from = from;
    await this.page.goto(from);
    await this.page.waitForFunction(() => document.body.dataset.ready === 'yes');
  }

  // Through the button and the file window.
  async open(name, content, { state = 'map', button = '#open' } = {}) {
    const choosing = this.page.waitForEvent('filechooser');
    await this.$(button).click();
    await (await choosing).setFiles(typeof content === 'object' && content.path ? content.path : { name, mimeType: 'application/json', buffer: Buffer.from(content) });
    if (state) await expect(this.$('body')).toHaveAttribute('data-state', state);
    if (state === 'map') { await expect(this.$('#name')).toHaveText(name); await this.rest(); }
  }

  async sample(id) {
    await this.$(`[data-sample=${id}]`).click();
    if (id !== 'broken') { await expect(this.$('body')).toHaveAttribute('data-state', 'map'); await this.rest(); }
  }

  // Where a value is drawn now, in pixels of the page.
  async where(path) {
    return this.page.evaluate(async (path) => {
      const answer = atlas.next('where');
      atlas.ask({ t: 'where', path });
      const { rect, zoom, value } = await answer;
      const r = document.getElementById('map').getBoundingClientRect();
      return { value, zoom, seen: !!rect, x: rect ? rect.x + r.x : NaN, y: rect ? rect.y + r.y : NaN, w: rect?.w, h: rect?.h, row: rect?.row };
    }, path);
  }

  // Waits until the map stands still.
  async rest(path = '$') {
    let last = '';
    await expect.poll(async () => { const p = await this.where(path); const now = [p.x, p.y, p.zoom].map((n) => n.toFixed(2)).join(); const same = now === last; last = now; return same; }, { intervals: [70], timeout: 8000 }).toBe(true);
  }

  async spot(path) {
    const p = await this.where(path);
    if (!p.seen) throw new Error(`${path} is not on the map`);
    return { x: p.x + Math.min(p.w / 2, 30 * p.zoom), y: p.y + p.h / 2 };
  }

  // Clicks a value on the canvas, after flying there when it is not in view.
  async click(path, options = {}) {
    await this.rest(path);
    const box = await this.$('#map').boundingBox();
    let p = await this.spot(path);
    const zoom = (await this.where(path)).zoom;
    if (zoom < 0.45 || p.x < box.x + 5 || p.y < box.y + 5 || p.x > box.x + box.width - 360 || p.y > box.y + box.height - 160) { await this.goTo(path); p = await this.spot(path); }
    await this.page.mouse.move(p.x, p.y);
    await this.page.mouse.click(p.x, p.y, options);
    return p;
  }

  async goTo(path) {
    await this.$('#query').fill(path);
    await expect(this.$('#found')).toHaveText('Path found');
    await this.rest(path);
  }

  async knob(path) {
    const p = await this.where(path);
    await this.page.mouse.click(p.x + p.w, p.y + 15 * p.zoom);
  }

  async crumbs() { return this.$('#crumbs button').allTextContents(); }

  source() { return this.page.evaluate(() => document.getElementById('code').textContent); }

  async download(start) {
    const coming = this.page.waitForEvent('download');
    await start();
    const file = await coming;
    return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
  }

  async save(what) {
    return this.download(async () => { await this.$('#save').click(); await this.$(`[data-save=${what}]`).click(); });
  }

  // Edits a value with a double click, as a person does. `as` picks how it is stored.
  async edit(path, text, { as, key = 'Enter' } = {}) {
    await this.click(path);
    await this.rest(path);
    await this.click(path, { clickCount: 2 });
    await expect(this.$('#inline')).toBeVisible();
    if (as) await this.$(`#inline label:has([value=${as}])`).click();
    await this.$('#inline-text').fill(text);
    if (key) await this.$('#inline-text').press(key);
  }
}

export const voyage = {
  text: readFileSync(join(root, 'web/samples.js'), 'utf8').match(/const voyage = `([^`]+)`/)[1],
};
