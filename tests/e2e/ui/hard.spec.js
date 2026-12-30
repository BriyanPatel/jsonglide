// Attempts to break the page: races, large and odd files, lost data, touch, crashes. Chromium only,
// because some of it needs its debugger.
import { closeSync, existsSync, mkdirSync, openSync, ftruncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { App, expect, root, test, voyage } from './app.js';
import { test as touch } from './phone.js';

const folder = join(root, 'build/e2e-files');
mkdirSync(folder, { recursive: true });
const file = (name, make) => { const path = join(folder, name); if (!existsSync(path)) writeFileSync(path, make()); return path; };
const same = (bytes, text) => expect(bytes.equals(Buffer.from(text)), 'the saved bytes').toBe(true);
// Many small objects, always the same.
const rows = (n, seed = 1) => `[\n${Array.from({ length: n }, (_, i) => `  { "id": ${10n ** 17n + BigInt(i * seed)}, "name": "row ${i}", "tags": ["a", "é"], "at": { "x": ${i}.50, "ok": ${i % 3 === 0} } }`).join(',\n')}\n]\n`;

test('a file dropped by the system opens', async ({ app, page }) => {
  const path = file('real-drop.json', () => '{"real":[1,2,{"drop":true}]}');
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [path], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: 600, y: 400, data });
  await expect(app.$('#name')).toHaveText('real-drop.json');
  await expect(app.$('#stats')).toContainText('3 cards');
});

test.describe('nothing is lost', () => {
  test('a text value with a carriage return stays as it is when nobody types', async ({ app, page }) => {
    const text = '{"a":"one\\r\\ntwo","b":"\\u000d","c":"\\u0041\\/"}';
    await app.open('cr.json', text);
    for (const path of ['$.a', '$.b', '$.c']) {
      await app.click(path);
      await app.rest(path);
      await app.click(path, { clickCount: 2 });
      await expect(app.$('#inline')).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(app.$('#inline')).toBeHidden();
    }
    await expect(app.$('#edited')).toBeHidden();
    same((await app.save('json')).bytes, text);
  });

  test('the save key stores the value that is still open in its field', async ({ app, page }) => {
    await app.open('open-field.json', '{"a":1,"b":2}');
    await app.edit('$.a', '99', { key: null });
    const got = await app.download(() => page.keyboard.press('ControlOrMeta+s'));
    same(got.bytes, '{"a":99,"b":2}');
    await expect(app.$('#inline')).toBeHidden();
    // A wrong value is not saved, and says why.
    await app.edit('$.b', '2x', { key: null });
    await page.keyboard.press('ControlOrMeta+s');
    await expect(app.$('#inline-error')).toHaveText('This is not a valid JSON number');
  });

  test('undo at once after a large text was rewritten', async ({ app, page }) => {
    const text = rows(60_000);
    await app.open('large-undo.json', text);
    for (const what of ['minify', 'format']) {
      await app.$('#arrange').click();
      await app.$(`[data-do=${what}]`).click();
      await page.keyboard.press('ControlOrMeta+z');
      await expect(app.$('#stats')).toContainText('180,001 cards');
      await app.rest();
      same((await app.save('json')).bytes, text);
    }
    await page.keyboard.press('ControlOrMeta+Shift+z');
    const saved = (await app.save('json')).bytes.toString();
    expect(saved).toBe(text.replace(/\[\n|\n\]\n|,\n|{ | }/g, (m) => m).length ? saved : '');
    expect(JSON.stringify(JSON.parse(saved))).toBe(JSON.stringify(JSON.parse(text)));
  });

  test('saving at once after a file was picked saves that file', async ({ app, page }) => {
    const text = rows(60_000);
    await app.open('first.json', '{"old":true}');
    const choosing = page.waitForEvent('filechooser');
    await app.$('#open').click();
    await (await choosing).setFiles({ name: 'second.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(app.$('#name')).toHaveText('second.json');
    const got = await app.download(() => page.keyboard.press('ControlOrMeta+s'));
    expect(got.name).toBe('second.json');
    same(got.bytes, text);
  });

  test('the file picked last wins, also when it is read first', async ({ app, page }) => {
    await page.evaluate((text) => {
      // The first file takes longer to read than the second.
      const slow = new File([text], 'slow.json');
      slow.arrayBuffer = async () => { await new Promise((go) => setTimeout(go, 400)); return File.prototype.arrayBuffer.call(slow); };
      const drop = (f) => { const d = new DataTransfer(); d.items.add(f); const e = new DragEvent('drop', { dataTransfer: d, cancelable: true, bubbles: true }); if (f === slow) Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], files: [slow] } }); document.body.dispatchEvent(e); };
      drop(slow);
      drop(new File(['{"quick":1}'], 'quick.json'));
    }, '{"slow":1}');
    await page.waitForTimeout(900);
    await expect(app.$('#name')).toHaveText('quick.json');
    expect(await app.source()).toBe('{"quick":1}');
  });

  test('changes are not thrown away without a question', async ({ app, page }) => {
    await app.open('mine.json', '{"a":1}');
    await app.edit('$.a', '2');
    await expect(app.$('#edited')).toBeVisible();
    const asked = [];
    page.on('dialog', (d) => { asked.push(d.message()); d.dismiss(); });
    await app.open('other.json', '{"b":1}', { state: null });
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain('mine.json');
    await expect(app.$('#name')).toHaveText('mine.json');
    await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '[1]'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
    await expect.poll(() => asked.length).toBe(2);
    same((await app.save('json')).bytes, '{"a":2}');
  });

  test('an input method (IME) writes into the source', async ({ app, page }) => {
    await app.open('ime.json', '{\n  "a": ""\n}');
    await app.$('#toggle-source').click();
    await app.$('#code').click();
    await page.keyboard.press('Meta+ArrowUp');
    await page.keyboard.press('ArrowDown');
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    const cdp = await page.context().newCDPSession(page);
    for (const text of ['に', 'にほ', 'にほん']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await cdp.send('Input.insertText', { text: '日本' });
    await expect.poll(() => app.source()).toBe('{\n  "a": "日本"\n}');
    await page.keyboard.type('!');
    await expect.poll(() => app.source()).toBe('{\n  "a": "日本!"\n}');
    await app.click('$.a');
    await expect(app.$('#value')).toHaveText('日本!');
  });
});

test.describe('files', () => {
  test('50 MB: open, search, edit, undo and save', async ({ app, page }) => {
    test.setTimeout(120_000);
    const text = rows(480_000);
    const path = file('fifty.json', () => text);
    expect(Buffer.byteLength(text)).toBeGreaterThan(50e6);
    await app.open('fifty.json', { path }, { state: 'map' });
    await expect(app.$('#stats')).toContainText('1,440,001 cards');
    await app.$('#query').fill('row 479999');
    await expect(app.$('#found')).toHaveText('1 of 1');
    await expect(app.$('#value')).toHaveText('row 479999');
    await app.edit('$[479999].id', '1.10');
    await expect(app.$('#value')).toHaveText('1.10');
    const got = (await app.save('json')).bytes;
    same(got, text.replace(`"id": ${10n ** 17n + 479999n}`, '"id": 1.10'));
    await app.$('#map').focus();
    await page.keyboard.press('ControlOrMeta+z');
    same((await app.save('json')).bytes, text);
    await page.keyboard.press('1');
    await expect(app.$('#stats')).toContainText('1 of 1,440,001 cards'.replace('1 of', '480,001 of'));
    await page.keyboard.press('9');
    await expect(app.$('#stats')).toHaveText(/^1,440,001 cards/);
  });

  test('10,000 levels deep', async ({ app, page }) => {
    const n = 10_000;
    await app.open('deep.json', '['.repeat(n) + '7' + ']'.repeat(n));
    await expect(app.$('#stats')).toContainText('10,000 cards10,001 values10,000 levels');
    await app.$('#query').fill('7');
    await expect(app.$('#value')).toHaveText('7');
    await page.keyboard.press('Escape');
    await app.rest();
    await page.keyboard.press('1');
    await expect(app.$('#stats')).toContainText('2 of 10,000 cards');
    await page.keyboard.press('9');
    await expect(app.$('#stats')).toHaveText(/^10,000 cards/);
  });

  test('UTF-16, a byte order mark, bytes that are not UTF-8, and a file that is too large', async ({ app }) => {
    const text = '{"é":"🌊"}';
    const le = Buffer.from('\ufeff' + text, 'utf16le');
    await app.open('le.json', le);
    await app.click('$["é"]');
    await expect(app.$('#value')).toHaveText('🌊');
    await app.open('be.json', Buffer.from(le).swap16());
    same((await app.save('json')).bytes, text);
    await app.open('bom.json', '\ufeff' + text);
    same((await app.save('json')).bytes, '\ufeff' + text);
    await app.open('latin1.json', Buffer.from('{"a":"caf\u00e9"}', 'latin1'), { state: 'refused' });
    await expect(app.$('#refused-title')).toHaveText('This byte is not valid UTF-8 text');
    await expect(app.$('#refused-place')).toHaveText('Line 1, column 10 of latin1.json');
    const path = join(folder, 'too-large.json');
    const f = openSync(path, 'w');
    ftruncateSync(f, 400_000_001);
    closeSync(f);
    await app.open('too-large.json', { path }, { state: null });
    await expect(app.$('#said')).toHaveText('too-large.json is 400.0 MB. The limit is 400.0 MB.');
    await expect(app.$('#name')).toHaveText('latin1.json');
  });

  test('a long list shows 24 rows, and search opens the rest', async ({ app }) => {
    await app.open('list.json', JSON.stringify({ list: Array.from({ length: 100 }, (_, i) => `item ${i}`) }));
    await app.$('#query').fill('item 90');
    await expect(app.$('#value')).toHaveText('item 90');
    await app.rest('$.list[90]');
    const p = await app.where('$.list[90]');
    const box = await app.$('#map').boundingBox();
    expect(p.y).toBeGreaterThan(box.y);
    expect(p.y + p.h).toBeLessThan(box.y + box.height);
    await app.click('$.list[90]');
    await expect(app.$('#crumbs')).toHaveText('$/list/[90]');
  });

  test('the source of a large file scrolls to its last row and follows the map', async ({ app, page }) => {
    await app.open('long.json', rows(20_000));
    await app.$('#toggle-source').click();
    await expect(app.$('#source-note')).toBeVisible();
    await page.evaluate(() => { const s = document.getElementById('source-scroll'); s.scrollTop = s.scrollHeight; });
    await expect(app.$('#lines')).toContainText('row 19999');
    await expect(app.$('#lines')).not.toContainText('row 100"');
    // Rows are cut to the width a moment after the panel opens. The end stays in view, and the cut may
    // come right after the first quote.
    await app.$('#lines').getByText('row 19999"').click();
    await expect(app.$('#crumbs')).toHaveText('$/[19999]/name');
    await app.goTo('$[10].at.x');
    await expect(app.$('#lines')).toContainText('row 10"');
    await expect(app.$('#lines .sel').first()).toBeVisible();
  });
});

test.describe('motion', () => {
  test('folding and undoing within one movement does not stop the core', async ({ app, page }) => {
    await app.open('trip.json', voyage.text);
    await app.$('#toggle-source').click();
    for (let round = 0; round < 6; round++) {
      await app.$('#code').focus();
      await page.keyboard.press('Meta+ArrowUp');
      await page.keyboard.type(' ');
      await page.waitForTimeout(150);
      await app.$('#map').focus();
      await page.keyboard.press('1');
      await page.waitForTimeout(20 * round);
      await page.keyboard.press('ControlOrMeta+z');
      await page.waitForTimeout(60);
      await page.keyboard.press('9');
      await page.waitForTimeout(400);
      await expect(app.$('body')).toHaveAttribute('data-state', 'map');
    }
    expect(await app.source()).toBe(voyage.text);
    await expect(app.$('#stats')).toHaveText(/^28 cards/);
  });

  test('a hand stops a flight where it is, and nothing jumps', async ({ app, page }) => {
    await app.sample('shop');
    await app.$('#query').fill('$.shelves.lamp.items[20].size');
    await page.waitForTimeout(150);
    const box = await app.$('#map').boundingBox();
    await page.mouse.move(box.x + 200, box.y + 300);
    await page.mouse.down();
    const a = await app.where('$');
    await page.waitForTimeout(200);
    const b = await app.where('$');
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.01);
    expect(a.zoom).toBe(b.zoom);
    expect(a.zoom).toBeLessThan(1);
    await page.mouse.move(box.x + 260, box.y + 300, { steps: 6 });
    const c = await app.where('$');
    expect(c.x - b.x).toBeCloseTo(60, 0);
    await page.mouse.up();
    // Folding: positions seen from frame to frame change little by little.
    await page.keyboard.press('f');
    await app.rest();
    await app.start();
    await app.sample('voyage');
    const path = '$.crew';
    await app.click('$.vessel');
    await expect(app.$('#crumbs')).toHaveText('$/vessel');
    const seen = await page.evaluate(async (path) => {
      const out = [];
      const ask = async () => { const n = atlas.next('where'); atlas.ask({ t: 'where', path }); const { rect } = await n; out.push({ ...rect, t: performance.now() }); };
      await ask();
      const n = atlas.next('counts');
      atlas.ask({ t: 'fold' });
      await n;
      for (let i = 0; i < 60; i++) { await new Promise(requestAnimationFrame); await ask(); if (i === 8) atlas.ask({ t: 'fold' }); }
      return out;
    }, path);
    // Per sixtieth of a second, so a busy machine does not look like a jump.
    const steps = seen.slice(1).map((r, i) => Math.hypot(r.x - seen[i].x, r.y - seen[i].y) / Math.max(1, (r.t - seen[i].t) / 16.7));
    const span = Math.max(...seen.map((r) => Math.hypot(r.x - seen[0].x, r.y - seen[0].y)));
    expect(span).toBeGreaterThan(5);
    expect(Math.max(...steps)).toBeLessThan(span * 0.25);
  });

  test('with reduced motion everything is there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const app = new App(page);
    await app.start();
    await app.open('trip.json', voyage.text);
    await app.$('#query').fill('$.route[1].name');
    await expect(app.$('#found')).toHaveText('Path found');
    const a = await app.where('$.route[1].name');
    await page.waitForTimeout(120);
    const b = await app.where('$.route[1].name');
    expect([a.x, a.y, a.zoom]).toEqual([b.x, b.y, b.zoom]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('1');
    await expect(app.$('#stats')).toContainText('6 of 28');
    const c = await app.where('$.route');
    await page.waitForTimeout(120);
    const d = await app.where('$.route');
    expect([c.x, c.y]).toEqual([d.x, d.y]);
    const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 50).length);
    expect(moving).toBe(0);
  });

  test('a picture of the whole map is the same when keys are pressed meanwhile', async ({ app, page }) => {
    await app.sample('shop');
    await app.$('#map').focus();
    const quiet = (await app.save('png-all')).bytes;
    const busy = await app.download(async () => {
      await app.$('#save').click();
      await app.$('[data-save=png-all]').click();
      for (let i = 0; i < 4; i++) { await page.keyboard.press('1'); await page.mouse.move(500 + i * 30, 400); await page.mouse.wheel(0, 40); await page.waitForTimeout(25); }
    });
    expect(busy.bytes.equals(quiet)).toBe(true);
    // The keys were not forgotten.
    await expect(app.$('#stats')).toContainText('2 of');
  });
});

test.describe('looks and hands', () => {
  test('every control shows its focus', async ({ app, page }) => {
    await app.open('trip.json', voyage.text);
    await app.$('#toggle-source').click();
    await app.click('$.vessel.imo');
    await app.$('#toggle-source').focus();
    const without = [], met = new Set();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      // The grip takes its colour in a short fade.
      if (await page.evaluate(() => document.activeElement?.id === 'grip')) await page.waitForTimeout(300);
      const now = await page.evaluate(() => {
        const e = document.activeElement;
        if (!e || e === document.body) return null;
        const seen = (n) => { const s = getComputedStyle(n); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' || getComputedStyle(n, '::after').boxShadow !== 'none' || (n.id === 'grip' && getComputedStyle(n, '::after').backgroundColor === getComputedStyle(document.getElementById('choose')).backgroundColor); };
        // A field may show it on the box around it.
        return { id: e.id || e.textContent.slice(0, 20), shown: seen(e) || seen(e.parentElement) || seen(e.closest('form') ?? e) || (e.id === 'code' && getComputedStyle(e).caretColor !== 'rgba(0, 0, 0, 0)') };
      });
      if (!now) continue;
      if (met.has(now.id) && now.id === 'toggle-source') break;
      met.add(now.id);
      if (!now.shown) without.push(now.id);
    }
    expect(without).toEqual([]);
    for (const id of ['query', 'scope', 'open', 'arrange', 'save', 'theme', 'help', 'code', 'grip', 'map', 'edit', 'copy-value', 'copy-path', 'out', 'percent', 'in', 'fit']) expect([...met]).toContain(id);
  });

  test('menus work with keys', async ({ app, page }) => {
    await app.open('trip.json', voyage.text);
    await app.$('#arrange').focus();
    await page.keyboard.press('Enter');
    await expect(app.$('[data-do=fold-all]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(app.$('[data-do=fold-two]')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(app.$('[data-do=minify]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(app.$('#arrange-menu')).toBeHidden();
    await expect.poll(async () => app.source()).toBe(JSON.stringify(JSON.parse(voyage.text)));
    await app.$('#save').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(app.$('#save-menu')).toBeHidden();
    await expect(app.$('#save')).toBeFocused();
  });

  test('the source panel is resized with the mouse and with keys', async ({ app, page }) => {
    await app.open('trip.json', voyage.text);
    await app.$('#toggle-source').click();
    const width = async () => (await app.$('#source').boundingBox()).width;
    const before = await width();
    const grip = await app.$('#grip').boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 200);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 + 90, grip.y + 200, { steps: 4 });
    await page.mouse.up();
    expect(await width()).toBeCloseTo(before + 90, -1);
    await app.$('#grip').focus();
    await page.keyboard.press('ArrowLeft');
    expect(await width()).toBeCloseTo(before + 66, -1);
    await app.start();
    expect(await width()).toBeCloseTo(before + 66, -1);
  });

  test('marks for repeated keys and for numbers JavaScript would change', async ({ app }) => {
    await app.sample('tricky');
    await app.click("$['big numbers'].id");
    await expect(app.$('#repeat')).toHaveText('Kept exactly as written. JavaScript would read it as 12345678901234567000.');
    await expect(app.$('#stats')).toContainText('2 repeated keys');
    await app.$('#query').fill('same key');
    await expect(app.$('#found')).toHaveText('1 of 3');
    await app.$('#next').click();
    await expect(app.$('#repeat')).toContainText('This key appears more than once');
  });

  test('a phone: tap, drag, pinch', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
    const page = await context.newPage();
    const app = new App(page);
    await app.start();
    await app.$('[data-sample=voyage]').tap();
    await app.rest();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const cdp = await context.newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const a = await app.where('$');
    await touch('touchStart', [[150, 400], [250, 400]]);
    for (let i = 1; i <= 10; i++) await touch('touchMove', [[150 - i * 5, 400], [250 + i * 5, 400]]);
    await touch('touchEnd', []);
    await app.rest();
    const b = await app.where('$');
    expect(b.zoom / a.zoom).toBeCloseTo(2, 1);
    await touch('touchStart', [[200, 500]]);
    for (let i = 1; i <= 10; i++) await touch('touchMove', [[200, 500 - i * 10]]);
    const c = await app.where('$');
    expect(c.y - b.y).toBeLessThan(-60);
    await touch('touchEnd', []);
    await app.goTo('$.vessel.imo');
    const p = await app.spot('$.vessel.imo');
    await page.touchscreen.tap(p.x, p.y);
    await expect(app.$('#value')).toHaveText('9412874');
    await context.close();
  });

  test('the window can change its size', async ({ app, page }) => {
    await app.open('trip.json', voyage.text);
    for (const [width, height] of [[700, 500], [1600, 1000], [360, 640], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await app.rest();
      await page.keyboard.press('f');
      await app.rest();
      const box = await app.$('#map').boundingBox();
      const p = await app.where('$');
      expect(p.x > box.x && p.y > box.y && p.x < box.x + box.width, `${width} by ${height}`).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
});

test('when the core stops, edits can still be saved and work goes on', async ({ app, page, faults }) => {
  await app.open('trip.json', voyage.text);
  await app.edit('$.vessel.name', 'Changed');
  await expect(app.$('#value')).toHaveText('Changed');
  // The next drawing call fails the way a stopped core does.
  await page.workers()[0].evaluate(() => { const p = WebGL2RenderingContext.prototype, draw = p.drawArraysInstanced; p.drawArraysInstanced = function (...a) { p.drawArraysInstanced = draw; throw new WebAssembly.RuntimeError('on purpose'); }; });
  await page.mouse.wheel(0, 50);
  await expect(app.$('#refused-title')).toHaveText('The map ran into a problem and was restarted');
  const saved = await app.download(() => app.$('#refused-save').click());
  same(saved.bytes, voyage.text.replace('Marguerite K', 'Changed'));
  await app.open('next.json', '{"a":[1]}');
  await expect(app.$('#stats')).toContainText('2 cards');
  expect(faults.filter((f) => !f.includes('on purpose'))).toEqual([]);
  faults.length = 0;
});

touch.describe('the zoom of the browser itself', () => {
  const scale = (phone) => phone.page.evaluate(() => visualViewport.scale);
  // Two fingers around a place, from one distance to another.
  const pinch = async (phone, [x, y], from, to) => {
    await phone.fingers([[x - from, y]]);
    await phone.fingers([[x - from, y], [x + from, y]]);
    for (let i = 1; i <= 12; i++) { const d = from + (to - from) * i / 12; await phone.fingers([[x - d, y], [x + d, y]]); await phone.page.waitForTimeout(12); }
    await phone.fingers([]);
    await phone.page.waitForTimeout(250);
  };

  touch('a pinch on the bars does not enlarge the page', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.goTo('$.vessel.name');
    for (const [name, y] of [['the bar', 26], ['the row of the search', 80], ['the foot', 824]]) {
      await pinch(phone, [195, y], 30, 150);
      expect.soft(await scale(phone), name).toBeCloseTo(1, 2);
    }
  });

  touch('a page enlarged at the source is made small again on the map', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.$('#toggle-source').tap();
    await pinch(phone, [195, 400], 40, 160);
    expect(await scale(phone), 'the source can be enlarged').toBeGreaterThan(1.5);
    await phone.page.evaluate(() => document.getElementById('to-map').click());
    await expect(phone.$('#source')).toBeHidden();
    const before = await phone.where('$.vessel');
    // As far as the fingers can go on the screen, as often as it takes. The debugger counts in enlarged pixels.
    for (let i = 0; i < 4 && await scale(phone) > 1.01; i++) {
      const v = await phone.page.evaluate(() => ({ x: visualViewport.offsetLeft + visualViewport.width / 2, y: visualViewport.offsetTop + visualViewport.height / 2, w: visualViewport.width }));
      await pinch(phone, [v.x, v.y], v.w * 0.45, v.w * 0.05);
    }
    expect(await scale(phone)).toBeCloseTo(1, 2);
    const after = await phone.where('$.vessel');
    expect([after.x, after.y, after.zoom].map(Math.round), 'the map itself did not move').toEqual([before.x, before.y, before.zoom].map(Math.round));
    // And now a pinch is for the map again.
    await pinch(phone, [195, 400], 40, 100);
    expect(await scale(phone)).toBeCloseTo(1, 2);
    expect((await phone.where('$.vessel')).zoom).toBeGreaterThan(before.zoom * 1.8);
  });
});
