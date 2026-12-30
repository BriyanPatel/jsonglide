// Small screens and fingers, in Chromium and WebKit: phones upright and on their side.
import { address, App, voyage } from './app.js';
import { checkTargets, expect, test } from './phone.js';

const SIZES = [[360, 740], [390, 844], [844, 390]];
const upright = (w) => w < 560;

const noScroll = (phone) => phone.page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.scrollingElement.scrollTop, visualViewport.scale]);

for (const [w, h] of SIZES) test.describe(`${w} by ${h}`, () => {
  test.use({ size: [w, h] });

  test('every button is at least 44 pixels, on the screen and not covered', async ({ phone }) => {
    await phone.start();
    await checkTargets(phone, 'start page', false);
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await checkTargets(phone, 'map');
    await phone.menu();
    await checkTargets(phone, 'menu');
    await phone.page.keyboard.press('Escape');
    await phone.goTo('$.vessel.name');
    await phone.still('#inspector');
    await checkTargets(phone, 'details and search', false);
    for (const t of await phone.targets()) if (['prev', 'next', 'clear', 'scope', 'edit', 'copy-value', 'copy-path', 'dismiss', 'more', 'fit'].includes(t.name)) expect.soft(t.reached, `${t.name} is covered`).toBe(true);
    await phone.$('#edit').tap();
    await expect(phone.$('#inline')).toBeVisible();
    await checkTargets(phone, 'editing', false);
    await phone.$('#inline-cancel').tap();
    await phone.$('#toggle-source').tap();
    await checkTargets(phone, 'source', false);
    await phone.$('#to-map').tap();
    expect(await noScroll(phone)).toEqual([0, 0, 1]);
  });

  test('the menu reaches everything the bar has no room for', async ({ phone }) => {
    await phone.start();
    for (const id of ['#arrange', '#theme', '#help']) await expect(phone.$(id)).toBeHidden();
    // Before a file is open, only what makes sense then can be pressed.
    await phone.menu();
    await expect(phone.$('#more-name')).toHaveText('JSONGlide');
    await expect(phone.$('#more-menu [data-act=undo]')).toBeDisabled();
    await phone.page.keyboard.press('Escape');
    await expect(phone.$('#more-menu')).toBeHidden();

    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.menu();
    await expect(phone.$('#more-facts')).toHaveText('28 cards · 90 values · 5 levels · 1.6 KB');
    await phone.$('#more-menu [data-act=theme]').tap();
    await expect(phone.$('html')).toHaveAttribute('data-theme', 'dark');
    await expect(phone.$('#more-menu')).toBeVisible();
    await phone.$('#more-menu [data-act=theme]').tap();
    await expect(phone.$('html')).toHaveAttribute('data-theme', 'light');

    await phone.$('#more-menu [data-to=arrange]').tap();
    await phone.still('#more-menu');
    await checkTargets(phone, 'arrange');
    await phone.$('#more-menu [data-act=fold-all]').tap();
    await expect(phone.$('#more-menu')).toBeHidden();
    await expect(phone.$('#stats')).toContainText('6 of 28 cards');
    await phone.menu('arrange');
    await phone.$('#more-menu [data-act=unfold-all]').tap();
    await expect(phone.$('#stats')).toHaveText(/^28 cards/);
    await phone.menu('arrange');
    await phone.$('#more-menu .back:visible').tap();
    await expect(phone.$('#more-menu [data-page=first]')).toBeVisible();

    await phone.$('#more-menu [data-act=help]').tap();
    await expect(phone.$('#keys')).toBeVisible();
    await expect(phone.$('#keys')).toContainText('Double tap');
    expect(await phone.$('#keys').evaluate((el) => el.scrollTop)).toBe(0);
    await phone.still('#keys');
    await checkTargets(phone, 'keys');
    await phone.$('#keys button').tap();
    await expect(phone.$('#keys')).toBeHidden();

    // Saving and opening: in the menu on a narrow screen, in the bar where there is room.
    const save = async () => { if (upright(w)) { await phone.menu('save'); await phone.$('#more-menu [data-act=json]').tap(); } else { await phone.$('#save').tap(); await phone.$('[data-save=json]').tap(); } };
    const file = await phone.download(save);
    expect(file.name).toBe('voyage.json');
    expect(file.bytes.toString()).toBe(voyage.text);
    await expect(phone.$('#said')).toContainText('Saved voyage.json');
    const choosing = phone.page.waitForEvent('filechooser');
    if (upright(w)) { await phone.menu(); await phone.$('#more-menu [data-act=open]').tap(); } else await phone.$('#open').tap();
    await (await choosing).setFiles({ name: 'next.json', mimeType: 'application/json', buffer: Buffer.from('{"next":[1]}') });
    await expect(phone.$('#stats')).toContainText('2 cards');
  });

  test('tap, double tap, drag with inertia, and a finger stops the glide', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.goTo('$.crew.officers[0].rank');
    await phone.$('#clear').tap();
    await phone.$('#dismiss').tap();
    await expect(phone.$('#inspector')).toBeHidden();
    await phone.tapAt('$.crew.officers[0].name');
    await expect(phone.$('#value')).toHaveText('Inês Carvalho');
    // What was tapped does not stay under the details.
    await phone.page.waitForTimeout(450);
    await phone.rest();
    await phone.still('#inspector');
    const [row, card] = [await phone.where('$.crew.officers[0].name'), await phone.$('#inspector').boundingBox()];
    if (upright(w)) expect(row.y + row.h).toBeLessThan(card.y); else expect(row.x).toBeLessThan(card.x);

    // A double tap edits, also when the second lands a little beside the first.
    const p = await phone.spot('$.crew.officers[0].name');
    await phone.fingers([[p.x, p.y]]); await phone.fingers([]);
    await phone.page.waitForTimeout(80);
    await phone.fingers([[p.x + 9, p.y + 14]]); await phone.fingers([]);
    await expect(phone.$('#inline')).toBeVisible();
    await expect(phone.$('#inline-text')).toBeFocused();
    await expect(phone.$('#inline-text')).toHaveValue('Inês Carvalho');
    await phone.$('#inline-text').fill('Ana');
    await phone.$('#inline button[type=submit]').tap();
    await expect(phone.$('#value')).toHaveText('Ana');
    await phone.menu();
    await phone.$('#more-menu [data-act=undo]').tap();
    await expect(phone.$('#value')).toHaveText('Inês Carvalho');
    await phone.menu();
    await phone.$('#more-menu [data-act=redo]').tap();
    await expect(phone.$('#value')).toHaveText('Ana');
    await phone.$('#dismiss').tap();

    // A drag follows the finger. After a rest it does not glide.
    await phone.rest();
    const from = [w * 0.5, h * 0.5];
    const a = await phone.where('$.crew');
    await phone.swipe(from, [-90, -50], { rest: 150 });
    const b = await phone.where('$.crew');
    expect(Math.hypot(b.x - a.x + 90, b.y - a.y + 50)).toBeLessThan(12);
    await phone.page.waitForTimeout(120);
    const c = await phone.where('$.crew');
    expect(Math.hypot(c.x - b.x, c.y - b.y)).toBeLessThan(1);

    // A flick glides on, and a finger holds it where it is.
    await phone.swipe(from, [110, 40], { steps: 6 });
    const d = await phone.where('$.crew');
    await phone.page.waitForTimeout(90);
    const e = await phone.where('$.crew');
    expect(e.x - d.x, 'the glide').toBeGreaterThan(8);
    await phone.fingers([from]);
    await phone.page.waitForTimeout(60);
    const f = await phone.where('$.crew');
    await phone.page.waitForTimeout(150);
    const g = await phone.where('$.crew');
    await phone.fingers([]);
    expect(Math.hypot(g.x - f.x, g.y - f.y), 'after the finger came down').toBeLessThan(0.5);
  });

  test('a pinch zooms around the fingers, goes over into a drag, and a third finger does no harm', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    const [x, y] = [w / 2, h / 2];
    const a = await phone.where('$.crew');
    await phone.fingers([[x - 40, y]]);
    await phone.fingers([[x - 40, y], [x + 40, y]]);
    for (let i = 1; i <= 10; i++) await phone.fingers([[x - 40 - i * 4, y], [x + 40 + i * 4, y]]);
    await phone.settle();
    // Safari on a phone reports the same pinch a second time in its own way. That must not count twice.
    await phone.page.evaluate(([x, y]) => { for (const [type, scale] of [['gesturestart', 1], ['gesturechange', 2]]) document.getElementById('canvas').dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: x, clientY: y })); }, [x, y]);
    const b = await phone.where('$.crew');
    expect(b.zoom / a.zoom).toBeCloseTo(2, 1);
    expect(b.x - x).toBeCloseTo((a.x - x) * b.zoom / a.zoom, -1);
    // One finger leaves, the other drags on without a jump.
    await phone.fingers([[x - 80, y]]);
    const c = await phone.where('$.crew');
    expect(Math.hypot(c.x - b.x, c.y - b.y)).toBeLessThan(1);
    for (let i = 1; i <= 5; i++) await phone.fingers([[x - 80 + i * 10, y]]);
    await phone.settle();
    const d = await phone.where('$.crew');
    expect(d.x - c.x).toBeCloseTo(50, -1);
    // Three fingers, then two, then one: never a jump.
    await phone.fingers([[x - 30, y], [x + 40, y]]);
    await phone.fingers([[x - 30, y], [x + 40, y], [x, y + 60]]);
    const e = await phone.where('$.crew');
    await phone.fingers([[x - 30, y], [x + 40, y]]);
    await phone.fingers([[x - 20, y], [x + 50, y]]);
    await phone.settle();
    const f = await phone.where('$.crew');
    expect(f.x - e.x).toBeCloseTo(10, 0);
    expect(f.zoom).toBeCloseTo(e.zoom, 3);
    await phone.fingers([]);
    expect(await noScroll(phone)).toEqual([0, 0, 1]);
  });

  test('searching with the keyboard up, and stepping through the results after', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.$('#query').tap();
    // Smaller letters make an iPhone zoom into the page.
    for (const id of ['#query', '#inline-text', '#code']) expect(await phone.$(id).evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), id).toBeGreaterThanOrEqual(16);
    await phone.keyboard(true);
    await phone.$('#query').pressSequentially('name');
    await expect(phone.$('#found')).toHaveText('1 of 10');
    await phone.rest();
    // The result lies in what is left of the map, and the details wait until the keyboard is gone.
    const map = await phone.$('#map').boundingBox();
    const hit = await phone.where('$.vessel.name');
    expect(hit.y).toBeGreaterThan(map.y + (upright(w) ? 40 : 0));
    expect(hit.y + hit.h).toBeLessThan(map.y + map.height);
    expect(map.y + map.height).toBeLessThanOrEqual(phone.page.viewportSize().height + 0.5);
    await expect(phone.$('#inspector')).toBeHidden();
    await expect(phone.$('#fit')).toBeHidden();
    await phone.page.keyboard.press('Enter');
    await expect(phone.$('#query')).not.toBeFocused();
    await expect(phone.$('#found')).toHaveText('1 of 10');
    await phone.keyboard(false);
    await expect(phone.$('#inspector')).toBeVisible();
    await phone.$('#next').tap();
    await expect(phone.$('#found')).toHaveText('2 of 10');
    await phone.rest();
    await phone.still('#inspector');
    const second = await phone.where('$.vessel.holds[0].name'), card = await phone.$('#inspector').boundingBox();
    if (upright(w)) expect(second.y + second.h).toBeLessThan(card.y); else expect(second.x + second.w).toBeLessThan(card.x + 1);
    await phone.$('#scope').selectOption('1');
    await expect(phone.$('#found')).toHaveText(/of 10$/);
    await phone.$('#clear').tap();
    await expect(phone.$('#query')).toHaveValue('');
    await expect(phone.$('#clear')).toBeHidden();
  });

  test('typing in the source with the keyboard up, and finding a mistake', async ({ phone }) => {
    await phone.start();
    await phone.$('#write').tap();
    await expect(phone.$('#code')).toBeFocused();
    await phone.keyboard(true);
    const rows = Array.from({ length: 40 }, (_, i) => `"key ${i}": ${i}`);
    await phone.page.keyboard.insertText(`{${rows.join(',\n')}`);
    await phone.page.keyboard.press('Enter');
    // The last line is above the keyboard.
    const caret = await phone.page.evaluate(() => { const r = document.createRange(); const n = document.getElementById('code').firstChild; r.setStart(n, n.length - 3); r.setEnd(n, n.length - 2); return r.getBoundingClientRect().bottom; });
    expect(caret).toBeLessThan(phone.page.viewportSize().height);
    expect(caret).toBeGreaterThan(0);
    await expect(phone.$('#source-fault')).toContainText('The text ends before the document is closed');
    await phone.page.keyboard.insertText('}');
    await expect(phone.$('#source-fault')).toBeHidden();
    await phone.page.evaluate(() => document.activeElement.blur());
    await phone.keyboard(false);
    await phone.$('#to-map').tap();
    await expect(phone.$('#source')).toBeHidden();
    await expect(phone.$('body')).toHaveAttribute('data-state', 'map');
    await expect(phone.$('#stats')).toContainText('1 card');
    expect(JSON.parse(await phone.source())['key 39']).toBe(39);
  });

  test('a phone without WebGL 2, or without WebAssembly, gets a clear message', async ({ phone }) => {
    for (const [without, words] of [
      ['OffscreenCanvas.prototype.getContext = () => null;', 'The map is drawn with WebGL 2, which this browser does not offer or has switched off.'],
      ['delete globalThis.WebAssembly;', 'The map needs WebAssembly, which this browser does not offer or has switched off.'],
      [null, 'The map is drawn with WebGL 2, which this browser does not offer or has switched off.'],
    ]) {
      const page = await phone.page.context().newPage();
      await page.addInitScript((without) => {
        if (!without) { delete HTMLCanvasElement.prototype.transferControlToOffscreen; return; }
        let kept;
        Object.defineProperty(globalThis, 'ATLAS', { configurable: true, get: () => kept, set: (v) => { v.worker = v.worker.replace("'use strict';", `'use strict';\n${without}`); kept = v; } });
      }, without);
      await page.goto(address);
      await expect(page.locator('#refused-title')).toHaveText('The map cannot start here');
      await expect(page.locator('#refused-place')).toContainText(words);
      await expect(page.locator('#refused-place')).toContainText('An iPhone or iPad needs iOS 17 or newer');
      await expect(page.locator('#refused-title')).toBeInViewport();
      for (const id of ['#refused-open', '#more', '#empty', '#open']) await expect(page.locator(id)).toBeHidden();
      await page.close();
    }
  });
});

test.describe('sheets', () => {
  test('the details follow a finger, spring back, grow with a long value and leave when thrown down', async ({ phone }) => {
    await phone.start();
    await phone.open('long.json', JSON.stringify({ long: 'word '.repeat(400), short: 1 }), { button: '#choose' });
    await phone.goTo('$.long');
    await phone.still('#inspector');
    const card = await phone.$('#inspector').boundingBox();
    const grip = [195, card.y + 8];
    // Held half way: the sheet is exactly where the finger is.
    await phone.fingers([grip]);
    await phone.fingers([[195, grip[1] + 7]]);
    await phone.fingers([[195, grip[1] + 47]]);
    await phone.settle();
    expect((await phone.$('#inspector').boundingBox()).y - card.y).toBeCloseTo(40, 0);
    await phone.page.waitForTimeout(120);
    await phone.fingers([]);
    await phone.still('#inspector');
    expect((await phone.$('#inspector').boundingBox()).y).toBeCloseTo(card.y, 0);
    // Up: more of the value.
    const before = (await phone.$('#value').boundingBox()).height;
    await phone.swipe(grip, [0, -260]);
    await phone.still('#inspector');
    expect((await phone.$('#value').boundingBox()).height).toBeGreaterThan(before + 150);
    await checkTargets(phone, 'tall details', false);
    const tall = await phone.$('#inspector').boundingBox();
    expect(tall.y).toBeGreaterThan(100);
    // Down and away.
    await phone.swipe([195, tall.y + 8], [0, 620], { steps: 10 });
    await expect(phone.$('#inspector')).toBeHidden();
    await expect(phone.$('#inspector')).toHaveAttribute('hidden', '');
    // The next one is small again.
    await phone.tapAt('$.short');
    await phone.still('#inspector');
    await expect(phone.$('#value')).toHaveText('1');
  });

  test('the menu is pulled down, or left with a tap beside it', async ({ phone }) => {
    await phone.start();
    await phone.menu();
    const box = await phone.$('#more-menu').boundingBox();
    expect(box.x).toBe(0);
    expect(box.y + box.height).toBeCloseTo(844, 0);
    await phone.swipe([195, box.y + 10], [0, 30], { rest: 120 });
    await phone.still('#more-menu');
    await expect(phone.$('#more-menu')).toBeVisible();
    await phone.swipe([195, box.y + 10], [0, 220]);
    await expect(phone.$('#more-menu')).toBeHidden();
    await phone.menu();
    await phone.page.touchscreen.tap(195, 200);
    await expect(phone.$('#more-menu')).toBeHidden();
  });

  test('turning the phone keeps the selection in view', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.goTo('$.weather.sea.period');
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await phone.page.setViewportSize({ width, height });
      await phone.page.waitForTimeout(150);
      await phone.rest();
      await phone.still('#inspector');
      const row = await phone.where('$.weather.sea.period'), card = await phone.$('#inspector').boundingBox();
      expect(row.x > 0 && row.y > 50 && row.y + row.h < height, JSON.stringify(row)).toBe(true);
      if (upright(width)) expect(row.y + row.h).toBeLessThan(card.y); else expect(row.x + row.w).toBeLessThan(card.x + 1);
      expect(await noScroll(phone)).toEqual([0, 0, 1]);
    }
  });

  test('a long path shows its end, also after the phone was turned', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.goTo('$.crew.officers[2].licence.number');
    // How far the last part sticks out of the path at the right.
    const out = () => phone.$('#crumbs').evaluate((box) => Math.round(box.lastElementChild.getBoundingClientRect().right - box.getBoundingClientRect().right));
    for (const [width, height] of [[390, 844], [844, 390], [360, 740]]) {
      await phone.page.setViewportSize({ width, height });
      await phone.still('#inspector');
      await expect.poll(out).toBeLessThanOrEqual(0);
    }
    expect(await phone.$('#crumbs').evaluate((box) => [box.scrollWidth > box.clientWidth, box.className])).toEqual([true, 'crumbs cut']);
    await phone.$('#crumbs').evaluate((box) => { box.scrollLeft = 0; });
    await expect(phone.$('#crumbs')).toHaveClass('crumbs rest');
  });

  test('double tap on empty ground zooms in, a tap near the round button folds', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    const a = await phone.where('$');
    for (let i = 0; i < 2; i++) { await phone.fingers([[195, 150]]); await phone.fingers([]); await phone.page.waitForTimeout(60); }
    await phone.page.waitForTimeout(400);
    await phone.rest();
    expect((await phone.where('$')).zoom / a.zoom).toBeCloseTo(2, 1);
    await phone.goTo('$.crew');
    const p = await phone.where('$.crew');
    await phone.fingers([[p.x + p.w + 12 * p.zoom, p.y + 15 * p.zoom + 14]]);
    await phone.fingers([]);
    await expect(phone.$('#stats')).toContainText('21 of 28 cards');
  });

  test('the room for the notch and the home bar is kept free', async ({ phone, browserName }) => {
    await phone.start();
    // Chromium can pretend to have a notch. In WebKit the page is given the sizes where it would read them.
    const cdp = browserName === 'chromium' && await phone.page.context().newCDPSession(phone.page);
    const inset = (top, right, bottom, left) => !cdp ? phone.page.evaluate((sizes) => {
      for (const [side, size] of Object.entries(sizes)) document.documentElement.style.setProperty(`--safe-${side}`, `${size}px`);
      dispatchEvent(new Event('resize'));
    }, { top, right, bottom, left }) : cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, right, rightMax: right, bottom, bottomMax: bottom, left, leftMax: left } });
    await phone.$('[data-sample=voyage]').tap();
    await phone.goTo('$.vessel.name');
    await inset(59, 0, 34, 0);
    await phone.rest();
    await phone.still('#inspector');
    for (const t of await phone.targets()) expect.soft(t.y >= 59 && t.bottom <= 844 - 34, `${t.name}: ${t.y} to ${t.bottom}`).toBe(true);
    await phone.menu();
    for (const t of await phone.targets()) expect.soft(t.bottom <= 844 - 34, `${t.name}: to ${t.bottom}`).toBe(true);
    await phone.page.keyboard.press('Escape');
    await phone.page.setViewportSize({ width: 844, height: 390 });
    await inset(0, 59, 21, 59);
    await phone.rest();
    await phone.still('#inspector');
    for (const t of await phone.targets()) expect.soft(t.x >= 59 && t.right <= 844 - 59 && t.bottom <= 390 - 21, `on its side, ${t.name}: ${t.x} to ${t.right}, ${t.bottom}`).toBe(true);
  });
});

test.describe('a large screen', () => {
  const faded = (page) => page.evaluate(() => Number(getComputedStyle(document.getElementById('mini')).opacity));
  // The look of the corner itself, because the overview is drawn on the canvas of the map. Not its
  // top, where a card has letters: drawn words are kept for sizes that differ by less than 0.2 %.
  const corner = async (page) => { const b = await page.locator('#mini').boundingBox(); return page.screenshot({ clip: { x: b.x, y: b.y + 20, width: b.width, height: b.height - 20 } }); };

  test('the overview leaves when the whole map is in view and comes back when a part is not', async ({ app, page }) => {
    await app.sample('voyage');
    const mini = app.$('#mini');
    await expect(mini).toBeHidden();
    // What it used to cover can be tapped.
    const at = await mini.boundingBox();
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [at.x + 20, at.y + 20])).toBe('canvas');
    await page.waitForTimeout(300);
    const without = await corner(page);

    await app.$('#in').click();
    await app.$('#in').click();
    await expect(mini).toBeVisible();
    const between = await page.waitForFunction(() => { const o = Number(getComputedStyle(document.getElementById('mini')).opacity); return o > 0 ? o : false; });
    expect(await between.jsonValue()).toBeLessThanOrEqual(1);
    await expect.poll(() => faded(page)).toBe(1);
    await app.rest();
    expect((await corner(page)).equals(without), 'the corner has changed').toBe(false);
    // It leads to places, as before.
    const a = await app.where('$');
    const box = await mini.boundingBox();
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.7);
    await page.waitForTimeout(200);
    await app.rest();
    const b = await app.where('$');
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(100);

    await app.$('#fit').click();
    await app.rest();
    await expect(mini).toBeHidden();
    await page.waitForTimeout(350);
    expect((await corner(page)).equals(without), 'the corner is as it was').toBe(true);
    // Moved a little, without zoom: a part is outside again.
    await page.mouse.move(500, 700);
    await page.mouse.down();
    await page.mouse.move(700, 700, { steps: 4 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await expect(mini).toBeHidden({ timeout: 1 }).catch(() => {});
    await page.mouse.move(500, 700);
    await page.mouse.down();
    await page.mouse.move(100, 700, { steps: 4 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await expect(mini).toBeVisible();
  });

  test('the overview stays under the hand that moves it', async ({ app, page }) => {
    await app.sample('voyage');
    await app.$('#out').click();
    await app.rest();
    await page.mouse.move(640, 700);
    await page.mouse.down();
    await page.mouse.move(200, 500, { steps: 4 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    const mini = app.$('#mini');
    await expect(mini).toBeVisible();
    await expect.poll(() => faded(page)).toBe(1);
    const b = await mini.boundingBox();
    await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 10, b.y + b.height / 2, { steps: 3 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    await page.waitForTimeout(300);
    await expect(mini).toBeVisible();
    await page.mouse.up();
    await expect(mini).toBeHidden();
  });

  test('with reduced motion the overview comes and goes at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const app = new App(page);
    await app.start();
    await app.sample('voyage');
    await expect(app.$('#mini')).toBeHidden();
    await page.waitForTimeout(100);
    await app.$('#percent').click();
    await expect(app.$('#mini')).toBeVisible();
    expect(await faded(page)).toBe(1);
  });

  test('the bar is as it was, and the menu of small screens is not there', async ({ app }) => {
    await app.sample('voyage');
    for (const id of ['#open', '#arrange', '#save', '#theme', '#help', '#scope']) await expect(app.$(id)).toBeVisible();
    for (const id of ['#more', '#clear', '#dismiss', '#to-map']) await expect(app.$(id)).toBeHidden();
  });
});

test.describe('a tablet', () => {
  test.use({ size: [1180, 820] });
  test('has the whole bar, and undo in the menu', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    for (const id of ['#open', '#tools', '#arrange', '#save', '#more']) await expect(phone.$(id)).toBeVisible();
    await checkTargets(phone, 'tablet');
    // With tools in the bar, the choice of what to search comes with the field.
    await phone.$('#query').tap();
    await phone.$('#scope').selectOption('1');
    await expect(phone.$('#scope')).toBeVisible();
    await checkTargets(phone, 'the search of a tablet');
    await phone.$('#map').tap({ position: { x: 600, y: 700 } });
    await expect(phone.$('#scope')).toBeHidden();
    await phone.menu();
    for (const act of ['undo', 'redo', 'theme', 'help']) await expect(phone.$(`#more-menu [data-act=${act}]`)).toBeVisible();
    await expect(phone.$('#more-menu [data-to=arrange]')).toBeHidden();
    await checkTargets(phone, 'menu of a tablet');
  });
});

test.describe('less motion', () => {
  test.use({ still: true });
  test('the sheets are there at once', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.$('#more').tap();
    await expect(phone.$('#more-menu')).toBeVisible();
    await phone.page.waitForTimeout(50);
    expect((await phone.$('#more-menu').boundingBox()).y + (await phone.$('#more-menu').boundingBox()).height).toBeCloseTo(844, 0);
  });
});

// Small faults two people found before the launch, each with the test that shows it.

test.describe('room in the bar', () => {
  test.use({ size: [560, 900] });
  test('what was typed can be read, and nothing lies on anything else', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=large]').tap();
    await expect(phone.$('#stats')).toContainText('cards');
    await phone.$('#query').fill('kettle');
    await expect(phone.$('#found')).toHaveText('1 of 1,207');
    for (const [width, height] of [[320, 568], [360, 740], [560, 900], [600, 1024], [640, 360], [667, 375], [739, 400], [740, 360], [844, 390], [860, 1100], [861, 1100], [900, 1200], [980, 700], [1024, 768], [1180, 820]]) {
      await phone.page.setViewportSize({ width, height });
      const seen = await phone.page.evaluate(() => {
        const q = document.getElementById('query'), style = getComputedStyle(q);
        const parts = [...document.querySelectorAll('.bar button, .bar input, .bar select, .bar output, .bar .doc')].filter((el) => el.checkVisibility({ visibilityProperty: true })).map((el) => ({ id: el.id || el.className, r: el.getBoundingClientRect() }));
        const over = [];
        for (const a of parts) for (const b of parts) if (a !== b && Math.min(a.r.right, b.r.right) - Math.max(a.r.x, b.r.x) > 0.5 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.y, b.r.y) > 0.5) over.push(`${a.id} and ${b.id}`);
        return { room: q.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), over, out: parts.filter((p) => p.r.x < 0 || p.r.right > innerWidth + 0.5).map((p) => p.id) };
      });
      expect.soft(seen.room, `letters at ${width} by ${height}`).toBeGreaterThanOrEqual(120);
      expect.soft(seen.over, `at ${width} by ${height}`).toEqual([]);
      expect.soft(seen.out, `outside at ${width} by ${height}`).toEqual([]);
      const before = await phone.$('#found').textContent();
      await phone.$('#next').tap();
      await expect(phone.$('#found')).not.toHaveText(before);
      // Open and Save are in the bar or in the menu, never in both and never nowhere.
      await phone.menu();
      expect.soft(await phone.$('#more-menu [data-act=open]').isVisible(), `Open at ${width} by ${height}`).toBe(!await phone.$('#open').isVisible());
      expect.soft(await phone.$('#more-menu [data-to=save]').isVisible(), `Save at ${width} by ${height}`).toBe(!await phone.$('#save').isVisible());
      await phone.page.keyboard.press('Escape');
      await expect(phone.$('#more-menu')).toBeHidden();
    }
  });
});

test.describe('editing on a phone on its side', () => {
  test.use({ size: [844, 390] });
  const inView = async (phone, ids) => {
    const top = await phone.page.evaluate(() => document.getElementById('map').getBoundingClientRect().y), low = await phone.page.evaluate(() => document.getElementById('map').getBoundingClientRect().bottom);
    for (const id of ids) await expect.poll(async () => { const b = await phone.$(id).boundingBox(); return b.y >= top - 0.5 && b.y + b.height <= low + 0.5 && b.height > 0; }, { message: `${id} is on the map as a whole` }).toBe(true);
  };

  test('a long text leaves Cancel and Done in view, with and without the keyboard', async ({ phone }) => {
    await phone.start();
    await phone.open('long.json', JSON.stringify({ long: 'word '.repeat(160), short: 1 }), { button: '#choose' });
    await phone.goTo('$.long');
    await phone.$('#edit').tap();
    await expect(phone.$('#inline-text')).toBeFocused();
    await inView(phone, ['#inline-text', '#inline-cancel', '#inline [type=submit]']);
    for (const height of [170, 150]) {
      await phone.page.setViewportSize({ width: 844, height });
      await expect(phone.$('body')).toHaveAttribute('data-keyboard', 'up');
      await inView(phone, ['#inline-text', '#inline-cancel', '#inline [type=submit]']);
    }
    await phone.$('#inline [type=submit]').tap();
    await expect(phone.$('#inline')).toBeHidden();
    await expect(phone.$('.bar')).toBeVisible();
  });

  test('a refused value says so above the keyboard', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.goTo('$.vessel.imo');
    await phone.$('#edit').tap();
    await expect(phone.$('#inline-text')).toBeFocused();
    await phone.page.setViewportSize({ width: 844, height: 150 });
    await expect(phone.$('body')).toHaveAttribute('data-keyboard', 'up');
    await phone.$('#inline-text').fill('nope');
    await phone.page.keyboard.press('Enter');
    await expect(phone.$('#inline-error')).toHaveText('Only true, false and null can stand without quotes');
    await inView(phone, ['#inline-text', '#inline-error', '#inline-cancel', '#inline [type=submit]']);
  });
});

test('a broken file fits the screen, and the mark is in view', async ({ phone }) => {
  await phone.start();
  await phone.$('[data-sample=broken]').tap();
  await expect(phone.$('#refused')).toBeVisible();
  const check = async (width) => {
    await phone.page.setViewportSize({ width, height: 740 });
    // Every width is shown for a moment. Two changes within one picture never happen in a hand.
    await phone.page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))));
    await expect.poll(() => phone.page.evaluate(() => { const box = document.getElementById('excerpt').getBoundingClientRect(), m = document.querySelector('#excerpt mark').getBoundingClientRect(); return m.x >= box.x && m.right <= box.right; }), { message: `the mark at ${width}` }).toBe(true);
    const seen = await phone.page.evaluate(() => { const s = document.getElementById('refused'), box = document.getElementById('excerpt').getBoundingClientRect(); return { wide: s.scrollWidth - s.clientWidth, end: innerWidth - box.right, top: s.scrollTop }; });
    expect.soft(seen.wide, `the page at ${width}`).toBe(0);
    expect.soft(seen.end, `the excerpt at ${width}`).toBeGreaterThanOrEqual(10);
    expect.soft(seen.top).toBe(0);
  };
  for (const width of [390, 320]) await check(width);
  const items = Array.from({ length: 30 }, (_, i) => `{"id":${i}}`).join(',');
  await phone.$('#refused-open').scrollIntoViewIfNeeded();
  await phone.open('line.json', `{"items":[${items},{"id" 5}]}`, { state: 'refused', button: '#refused-open' });
  await expect(phone.$('#refused-place')).toContainText('line.json');
  for (const width of [390, 320]) await check(width);
});

for (const [w, h] of [[195, 422], [240, 520]]) test.describe(`${w} by ${h}, a phone with the page enlarged`, () => {
  test.use({ size: [w, h] });
  test('every control is on the screen', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await checkTargets(phone, 'map');
    await phone.menu();
    const cut = () => phone.page.evaluate(() => [...document.querySelectorAll('.menu:popover-open section:not([inert]) button, dialog[open] dd, #inspector .acts button, #inline button, #inline label')].filter((el) => el.checkVisibility() && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)).map((el) => el.textContent.trim()));
    await checkTargets(phone, 'menu', false);
    for (const page of ['first', 'arrange', 'save']) {
      if (page !== 'first') { await phone.$(`#more-menu [data-to=${page}]`).tap(); await phone.still('#more-menu'); await phone.still(`#more-menu [data-page=${page}]`); }
      for (const t of await phone.targets()) expect.soft(t.x >= 0 && t.right <= w + 0.5, `menu ${page}: ${t.name} from ${t.x} to ${t.right}`).toBe(true);
      expect.soft(await cut(), `cut off in the menu, ${page}`).toEqual([]);
      if (page !== 'first') { await phone.$('#more-menu .back:visible').tap(); await phone.still('#more-menu'); }
    }
    await phone.$('#more-menu [data-act=help]').tap();
    await phone.still('#keys');
    expect.soft(await phone.$('#keys').evaluate((el) => el.scrollWidth - el.clientWidth), 'the list of gestures').toBe(0);
    await phone.$('#keys button').tap();
    await phone.goTo('$.vessel.imo');
    const room = await phone.$('#query').evaluate((q) => q.clientWidth - parseFloat(getComputedStyle(q).paddingLeft) - parseFloat(getComputedStyle(q).paddingRight));
    expect.soft(room, 'letters in the search').toBeGreaterThanOrEqual(60);
    await phone.still('#inspector');
    // The path scrolls, so its first parts may be outside.
    for (const t of (await phone.targets()).filter((t) => !['$', 'vessel'].includes(t.name))) expect.soft(t.x >= 0 && t.right <= w + 0.5 && t.w >= 43.9 || t.name === 'query', `details and search: ${t.name} from ${t.x} to ${t.right}`).toBe(true);
    expect.soft(await cut(), 'cut off in the details').toEqual([]);
    await phone.$('#edit').tap();
    await expect(phone.$('#inline')).toBeVisible();
    for (const id of ['#inline-text', '#inline-cancel', '#inline [type=submit]']) { const b = await phone.$(id).boundingBox(); expect.soft(b.x >= 0 && b.x + b.width <= w, `${id}: ${b.x} to ${b.x + b.width}`).toBe(true); }
    expect.soft(await cut(), 'cut off in the editor').toEqual([]);
    await phone.$('#inline-cancel').tap();
  });
});

test.describe('a tablet, on its side and upright', () => {
  test.use({ size: [1024, 768] });
  test('a long path stays inside the details', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.goTo('$.crew.officers[1].licence.number');
    await phone.still('#inspector');
    const [last, kind] = [await phone.$('#crumbs [aria-current]').boundingBox(), await phone.$('#kind').boundingBox()];
    expect(last.x).toBeGreaterThanOrEqual(kind.x - 1);
    const card = await phone.$('#inspector').boundingBox();
    expect(last.x + last.width).toBeLessThanOrEqual(card.x + card.width);
    // One line, as on a phone.
    expect((await phone.$('#crumbs').boundingBox()).height).toBeLessThan(50);
  });
});

test.describe('turning', () => {
  test.use({ size: [844, 390] });
  test('a small menu leaves with its button', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.$('#save').tap();
    await expect(phone.$('#save-menu')).toBeVisible();
    await phone.page.setViewportSize({ width: 390, height: 844 });
    await expect(phone.$('#save')).toBeHidden();
    await expect(phone.$('#save-menu')).toBeHidden();
    await phone.page.setViewportSize({ width: 1024, height: 768 });
    await phone.$('#arrange').tap();
    await expect(phone.$('#arrange-menu')).toBeVisible();
    // Where the button stays, the menu goes with it.
    await phone.page.setViewportSize({ width: 1180, height: 820 });
    await expect.poll(async () => { const [m, b] = [await phone.$('#arrange-menu').boundingBox(), await phone.$('#arrange').boundingBox()]; return Math.round(m.x + m.width - b.x - b.width); }).toBe(0);
    await phone.page.setViewportSize({ width: 768, height: 1024 });
    await expect(phone.$('#arrange-menu')).toBeHidden();
  });
});

test('the menu says when changes are not saved', async ({ phone }) => {
  await phone.start();
  await phone.$('[data-sample=voyage]').tap();
  await phone.rest();
  await phone.menu();
  await expect(phone.$('#more-edited')).toBeHidden();
  await phone.page.keyboard.press('Escape');
  await phone.goTo('$.voyage');
  await phone.$('#edit').tap();
  await expect(phone.$('#inline-text')).not.toHaveValue('');
  await phone.$('#inline-text').fill('changed');
  await phone.$('#inline [type=submit]').tap();
  await expect(phone.$('#more')).toHaveAccessibleName('Menu, changes not saved');
  await phone.menu();
  await expect(phone.$('#more-edited')).toBeVisible();
  await expect(phone.$('#more-edited')).toHaveText('Edited');
  await phone.download(async () => { await phone.$('#more-menu [data-to=save]').tap(); await phone.$('#more-menu [data-act=json]').tap(); });
  await expect(phone.$('#more')).toHaveAccessibleName('Menu');
});

test('what lies under the open source cannot be reached', async ({ phone }) => {
  await phone.start();
  await phone.$('[data-sample=voyage]').tap();
  await phone.rest();
  await phone.goTo('$.vessel.name');
  const reached = () => phone.$('#value').evaluate((el) => { el.focus(); const had = document.activeElement === el; el.blur(); return had; });
  expect(await reached()).toBe(true);
  await phone.$('#toggle-source').tap();
  await expect(phone.$('#source')).toBeVisible();
  expect(await reached()).toBe(false);
  // Side by side on a large screen, both can be used.
  await phone.page.setViewportSize({ width: 1180, height: 820 });
  await expect.poll(reached).toBe(true);
  await phone.page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(reached).toBe(false);
  await phone.$('#to-map').tap();
  await expect(phone.$('#map')).toBeFocused();
  expect(await reached()).toBe(true);
});

test('a broken file says so when the source was open before', async ({ phone }) => {
  await phone.start();
  await phone.$('[data-sample=voyage]').tap();
  await phone.rest();
  await phone.$('#toggle-source').tap();
  await expect(phone.$('#source')).toBeVisible();
  for (const [name, text, words] of [['bad.json', '{"a": 1 "b": 2}', 'A comma or a closing } should come here'], ['none.json', '', 'There is nothing here to read']]) {
    await phone.menu();
    const choosing = phone.page.waitForEvent('filechooser');
    await phone.$('#more-menu [data-act=open]').tap();
    await (await choosing).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(phone.$('#refused-title')).toHaveText(words);
    await expect(phone.$('#source')).toBeHidden();
    await expect(phone.$('#refused-open')).toBeInViewport();
    await expect(phone.$('body')).toHaveAttribute('data-state', 'refused');
    await phone.$('#toggle-source').tap();
    await expect(phone.$('#source')).toBeVisible();
  }
});
