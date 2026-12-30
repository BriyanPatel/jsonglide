// The command, and the page it gives, in real browsers. Skipped without Playwright, which this
// package does not bring. JSONGLIDE_PLAYWRIGHT names another copy, JSONGLIDE_SHOTS a folder for pictures.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { start } from './run.js';

const place = process.env.JSONGLIDE_PLAYWRIGHT ?? join(import.meta.dirname, '../../tests/e2e/node_modules/playwright');
const playwright = existsSync(place) ? await import(pathToFileURL(join(place, 'index.mjs'))) : null;
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const windows = process.platform === 'win32';

const oddName = windows ? "Größe it's 数据 😀.json" : `Größe "it's" 数据 $(id) 😀.json`;
const text = `{\n  "ship": "Aurora",\n  "big": 123456789012345678901234567890.10,\n  "k": 1,\n  "k": 2,\n  "crew": [{ "name": "数据", "age": 41 }, { "name": "Zoë", "age": 38 }],\n  "cargo": { "tea": 12, "maps": [1, 2, 3] }\n}\n`;

let dir;
before(async () => { dir = await mkdtemp(join(tmpdir(), 'jsonglide-')); });
after(() => rm(dir, { recursive: true, force: true }));

for (const name of ['chromium', 'webkit', 'firefox']) {
  const missing = !playwright ? 'Playwright is not here' : !existsSync(playwright[name].executablePath()) ? `${name} is not installed` : false;
  describe(name, { skip: missing, timeout: 240_000 }, () => {
    let browser;
    // The full Chromium, because its small headless twin draws without the graphics card.
    before(async () => { browser = await playwright[name].launch(name === 'chromium' ? { channel: 'chromium' } : {}); });
    after(() => browser?.close());

    // Runs the command and opens its address in a tab. Any error on the console fails the test.
    async function visit(run, { size = { width: 1280, height: 800 }, state = 'map', phone = false } = {}) {
      const context = await browser.newContext({ viewport: size, hasTouch: phone, ...(phone && name !== 'firefox' ? { isMobile: true, deviceScaleFactor: 3 } : {}) });
      const page = await context.newPage();
      const faults = [];
      page.on('console', (m) => { if (m.type() === 'error') faults.push(m.text()); });
      page.on('pageerror', (e) => faults.push(e.message));
      const url = await run.url();
      page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && !r.url().startsWith(url)) faults.push(`asked for ${r.url()}`); });
      await page.goto(url);
      const tab = {
        context, page, faults, url,
        get app() { return page.frames().find((f) => f.url() === `${url}app`); },
        get: (s) => page.frameLocator('iframe').locator(s),
        async ready(want = state) {
          await tab.get(`body[data-state="${want}"][data-ready]`).waitFor({ timeout: 90_000 });
          await page.locator('#wait').waitFor({ state: 'detached' });
        },
        async until(what, test, arg) {
          for (let i = 0; i < 100; i++) { if (await test(arg)) return; await page.waitForTimeout(50); }
          assert.fail(`Waited in vain: ${what}`);
        },
        async shot(called) {
          if (!process.env.JSONGLIDE_SHOTS) return;
          await page.waitForTimeout(700);
          const before = faults.length;
          await page.screenshot({ path: join(process.env.JSONGLIDE_SHOTS, `${name}-${called}.png`) });
          // In WebKit, Playwright tries to add a style for the picture, which our policy refuses.
          faults.splice(before, Infinity, ...faults.slice(before).filter((f) => !/stylesheet/.test(f)));
        },
      };
      await tab.ready();
      return tab;
    }

    async function closed(run, tab) {
      assert.deepEqual(tab.faults, []);
      const since = performance.now();
      await tab.context.close();
      assert.deepEqual(await run.done, { code: 0, signal: null });
      assert.match(run.out, /The page was closed\. Run the command again to open it\.\n$/);
      assert.ok(performance.now() - since < 6000);
    }

    test('shows the file, hands keys, search, clipboard and saving to the app, and ends with the tab', async () => {
      const file = join(dir, oddName);
      await writeFile(file, text);
      const run = start(['--no-open', file]);
      const tab = await visit(run);
      const { page, get } = tab;
      assert.equal(await get('#name').textContent(), oddName);
      assert.equal(await page.title(), `${oddName} – JSONGlide`);
      assert.match(await get('#stats').textContent(), /^6 cards18 values3 levels\d+ bytes1 repeated key$/);
      assert.match(await page.locator('link[rel=icon]').getAttribute('href'), /^data:image\/svg/);
      await tab.shot('desktop');

      // Keys, without touching the page first.
      await page.keyboard.press('/');
      await page.keyboard.type('tea');
      await tab.until('a result', async () => /1/.test(await get('#found').textContent()));
      await page.keyboard.press(`${mod}+f`);
      await page.keyboard.type('$.crew[1].name');
      await tab.until('the path', async () => (await get('#found').textContent()) === 'Path found');
      await get('#query').press('Enter');
      await get('#inspector').waitFor();
      await tab.shot('search');

      // The clipboard. WebKit would write to that of the person at this computer, so there it is only asked.
      if (name === 'webkit') await tab.app.evaluate(() => { navigator.clipboard.write = async ([item]) => { globalThis.copied = await (await item.getType('text/plain')).text(); }; });
      if (name === 'chromium') await tab.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(tab.url).origin });
      await get('#copy-path').click();
      await tab.until('the note about copying', async () => /Path copied/.test(await get('#said').textContent()));
      const copied = await tab.app.evaluate(() => globalThis.copied ?? navigator.clipboard.readText?.());
      assert.equal(copied, '$.crew[1].name');

      // The colour of the app goes to the tab.
      const colour = () => page.locator('meta[name=theme-color]').getAttribute('content');
      const old = await colour();
      await get('#theme').click();
      await tab.until('another colour', async () => (await colour()) !== old);
      await get('#theme').click();

      const coming = page.waitForEvent('download');
      await get('#map').focus();
      await page.keyboard.press(`${mod}+s`);
      const saved = await coming;
      assert.equal(await readFile(await saved.path(), 'utf8'), text);
      if (name === 'chromium') assert.equal(saved.suggestedFilename(), oddName.replaceAll('"', '_'));
      else assert.match(saved.suggestedFilename(), /数据/);
      const picture = page.waitForEvent('download');
      await get('#save').click();
      await get('[data-save=png-view]').click();
      assert.equal((await readFile(await (await picture).path())).subarray(1, 4).toString(), 'PNG');

      // A reload reads the file again and the command stays.
      await writeFile(file, '{"new":[{"a":1},{"b":2}]}');
      await page.reload();
      await tab.ready();
      assert.match(await get('#stats').textContent(), /^4 cards/);
      await page.waitForTimeout(3500);
      assert.equal(run.child.exitCode, null);

      // A changed map is not thrown away without a question.
      await tab.app.evaluate(() => { atlas.ask({ t: 'reshape', what: 0 }); });
      await get('#edited').waitFor();
      assert.match(await page.title(), /^• /);
      await get('#map').click();
      const asked = page.waitForEvent('dialog').then((dialog) => dialog.accept());
      await page.reload();
      await asked;
      await tab.ready();
      await closed(run, tab);
    });

    test('on a phone', async () => {
      const file = join(dir, 'phone.json');
      await writeFile(file, text);
      const run = start(['--no-open', file]);
      const tab = await visit(run, { size: { width: 390, height: 844 }, phone: true });
      const box = await tab.page.locator('iframe').boundingBox();
      assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 390, 844]);
      assert.equal(await tab.app.evaluate(() => innerWidth), 390);
      await tab.shot('phone');
      await tab.get('#more').tap();
      await tab.get('#more-facts').waitFor();
      assert.match(await tab.get('#more-facts').textContent(), /^6 cards/);
      await tab.shot('phone-menu');
      await closed(run, tab);
    });

    test('a pipe, UTF-16, a byte order mark and broken text', async () => {
      const wide = start(['--no-open'], { input: Buffer.from(`\ufeff${text}`, 'utf16le') });
      let tab = await visit(wide);
      assert.equal(await tab.get('#name').textContent(), 'piped.json');
      assert.match(await tab.get('#stats').textContent(), /^6 cards/);
      await tab.page.reload(); // a pipe gives its data once, the command keeps it
      await tab.ready();
      await closed(wide, tab);

      const marked = start(['--no-open'], { input: `\ufeff${text}` });
      tab = await visit(marked);
      const coming = tab.page.waitForEvent('download');
      await tab.page.keyboard.press(`${mod}+s`);
      assert.equal(await readFile(await (await coming).path(), 'utf8'), `\ufeff${text}`);
      await closed(marked, tab);

      const broken = start(['--no-open'], { input: '{\n  "a": 1,\n  "b": oops\n}' });
      tab = await visit(broken, { state: 'refused' });
      assert.match(await tab.get('#refused-place').textContent(), /^Line 3, column 8 of piped\.json/);
      await tab.shot('broken');
      await closed(broken, tab);
    });

    test('a file that has gone, and the command stopped while the tab is open', async () => {
      const file = join(dir, 'gone.json');
      await writeFile(file, text);
      const run = start(['--no-open', file]);
      const { page, get, context, ...tab } = await visit(run);
      await rename(file, `${file}.away`);
      await page.reload();
      await page.getByText('The file could not be read').waitFor();
      await rename(`${file}.away`, file);
      await page.reload();
      await get('body[data-state=map]').waitFor();
      run.child.kill('SIGINT');
      const { code } = await run.done;
      if (!windows) assert.equal(code, 0);
      await page.waitForTimeout(500);
      // The map is in the tab and goes on without the command.
      await get('#query').fill('$.cargo.tea');
      await tab.until('the path', async () => (await get('#found').textContent()) === 'Path found');
      await context.close();
    });

    test('200 MB, opened, saved at once and reloaded', async () => {
      const parts = ['['];
      const note = 'x'.repeat(900);
      let size = 0;
      for (let i = 0; size < 200e6; i++) { const row = `${i ? ',' : ''}{"id":${i},"name":"Row ${i}","note":"${note}","tags":["a","b"]}`; parts.push(row); size += row.length; }
      parts.push(']');
      const file = join(dir, 'large.json');
      const all = parts.join('\n');
      await writeFile(file, all);
      const run = start(['--no-open', file]);
      const since = performance.now();
      const tab = await visit(run);
      console.log(`${name}: 200 MB on the map ${Math.round(performance.now() - since)} ms after the command was started`);
      assert.match(await tab.get('#stats').textContent(), new RegExp(`${((parts.length - 2) * 2 + 1).toLocaleString('en-GB')} cards`));
      const coming = tab.page.waitForEvent('download');
      await tab.page.keyboard.press(`${mod}+s`);
      assert.ok((await readFile(await (await coming).path())).equals(Buffer.from(all)));
      await tab.shot('large');
      await tab.page.reload();
      await tab.ready();
      await closed(run, tab);
    });
  });
}

describe('without a file', { skip: !playwright && 'Playwright is not here' }, () => {
  test('opens the empty app, which can take a file by hand', async () => {
    const { serve } = await import('../src/server.js');
    const server = await serve(null);
    const browser = await playwright.chromium.launch({ channel: 'chromium' });
    const page = await browser.newPage();
    await page.goto(server.once()); // what the command gives to the browser
    assert.equal(page.url(), server.url);
    await page.locator('#wait').waitFor({ state: 'detached' });
    const app = page.frameLocator('iframe');
    await app.locator('body[data-state=empty][data-ready]').waitFor();
    if (process.env.JSONGLIDE_SHOTS) await page.screenshot({ path: join(process.env.JSONGLIDE_SHOTS, 'chromium-empty.png') });
    const choosing = page.waitForEvent('filechooser');
    await page.keyboard.press(`${mod}+o`);
    await (await choosing).setFiles({ name: 'by-hand.json', mimeType: 'application/json', buffer: Buffer.from('[1]') });
    await app.locator('body[data-state=map]').waitFor();
    assert.match(await page.title(), /^by-hand\.json/);
    await browser.close();
    await server.gone;
    server.close();
  });
});
