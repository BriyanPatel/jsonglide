// The main paths, in Chromium, Firefox and WebKit.
import { dice } from '../core/dice.js';
import { address, expect, test, voyage } from './app.js';

const sameText = (bytes, text) => expect(bytes.equals(Buffer.from(text)), 'the saved bytes').toBe(true);

test.describe('opening', () => {
  test('starts from disk without a network and without errors', async ({ app, page }) => {
    expect(new URL(address).protocol).toBe('file:');
    await expect(page).toHaveTitle('JSONGlide');
    await expect(app.$('h1').first()).toBeVisible();
    const refused = await page.evaluate(async () => { try { await fetch('https://example.org/'); return false; } catch { return true; } }).catch(() => true);
    expect(refused).toBe(true);
  });
  // The refused request is written to the console by the browser itself.
  test.afterEach(({ faults }) => { faults.splice(0, faults.length, ...faults.filter((f) => !f.includes('example.org') && !/connect-src|default-src|Fetch API|Not allowed by|access control/i.test(f))); });

  test('a chosen file becomes a map', async ({ app, page }) => {
    await app.open('trip.json', voyage.text, { button: '#choose' });
    await expect(app.$('#stats')).toHaveText('28 cards90 values5 levels1.6 KB');
    await expect(page).toHaveTitle('trip.json – JSONGlide');
  });

  test('a dropped file becomes a map', async ({ app, page }) => {
    const data = await page.evaluateHandle((text) => { const d = new DataTransfer(); d.items.add(new File([text], 'dropped.json')); return d; }, '{"dropped":[1,2,3]}');
    await page.dispatchEvent('#map', 'dragenter', { dataTransfer: data });
    await expect(app.$('#drop')).toBeVisible();
    await page.dispatchEvent('#map', 'dragover', { dataTransfer: data });
    await page.dispatchEvent('#map', 'drop', { dataTransfer: data });
    await expect(app.$('#drop')).toBeHidden();
    await expect(app.$('#name')).toHaveText('dropped.json');
    await expect(app.$('#stats')).toContainText('2 cards');
  });

  test('pasted text becomes a map', async ({ app, page }) => {
    // Copied from a field and pasted on the map with the keys, through the clipboard of the browser.
    const text = '{"pasted":{"x":12345678901234567890}}';
    await app.$('#query').fill(text);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+x');
    await expect(app.$('#query')).toHaveValue('');
    await page.keyboard.press('Escape');
    await app.$('h1').first().click();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(app.$('#name')).toHaveText('pasted.json');
    await app.click('$.pasted.x');
    await expect(app.$('#value')).toHaveText('12345678901234567890');
    // And into the source, over all that is there.
    await app.$('#toggle-source').click();
    await app.$('#code').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+v');
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => app.source()).toBe(text + text);
    await expect(app.$('#notice-place')).toContainText('Line 1, column 38');
    // A value copied on the map comes back whole.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(app.$('#notice')).toBeHidden();
    await app.click('$.pasted.x');
    await app.$('#copy-path').click();
    await expect(app.$('#said')).toHaveText('Path copied');
    await app.$('#query').focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(app.$('#query')).toHaveValue('$.pasted.x');
    await expect(app.$('#found')).toHaveText('Path found');
    await app.click('$.pasted');
    await expect(app.$('#crumbs')).toHaveText('$/pasted');
    await app.$('#copy-value').click();
    await expect(app.$('#said')).toHaveText('Value copied');
    await app.$('#query').fill('');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(app.$('#query')).toHaveValue('{"x":12345678901234567890}');
  });

  test('every sample opens', async ({ app, page }) => {
    for (const [id, cards] of [['voyage', '28 cards'], ['tricky', '15 cards'], ['shop', /^3,\d\d\d cards/], ['large', '62,999 cards']]) {
      await app.sample(id);
      await expect(app.$('#stats')).toContainText(cards);
      await app.start();
    }
    await app.sample('broken');
    await expect(app.$('#refused-place')).toHaveText('Line 5, column 34 of broken.json');
    void page;
  });
});

test.describe('typing in the source', () => {
  test('letters, Return and Delete give the text one sees', async ({ app, page }) => {
    await app.$('#write').click();
    await page.keyboard.type('{');
    await page.keyboard.press('Enter');
    await page.keyboard.type('"a": [1, 2],');
    await page.keyboard.press('Enter');
    await page.keyboard.type('"b": "é"');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('}');
    await expect(app.$('body')).toHaveAttribute('data-state', 'map');
    await expect(app.$('#stats')).toContainText('2 cards');
    const text = await app.source();
    expect(JSON.parse(text)).toEqual({ a: [1, 2], b: 'é' });
    expect(text).toBe('{\n  "a": [1, 2],\n  "b": "é"\n}');
    // What is seen, letter for letter, line for line.
    expect((await app.$('#code').innerText()).trimEnd()).toBe(text);
    sameText((await app.save('json')).bytes, text);
  });

  test('random typing, deleting and selecting gives the text a plain model gives', async ({ app, page }) => {
    await app.$('#write').click();
    const { roll, pick } = dice(12);
    let text = '', from = 0, to = 0;
    const put = (what) => { const [a, b] = [Math.min(from, to), Math.max(from, to)]; text = text.slice(0, a) + what + text.slice(b); from = to = a + what.length; };
    const left = (i) => (i > 1 && /[\udc00-\udfff]/.test(text[i - 1]) ? i - 2 : Math.max(0, i - 1));
    const right = (i) => (/[\ud800-\udbff]/.test(text[i] ?? '') ? i + 2 : Math.min(text.length, i + 1));
    for (let k = 0; k < 220; k++) {
      const what = roll(10);
      if (what < 4) { const w = pick(['[', '{', '1', '"a b"', ',', '  ', '🌊', 'é', ']']); await page.keyboard.insertText(w); put(w); }
      else if (what < 6) { await page.keyboard.press('Enter'); const line = text.slice(0, Math.min(from, to)).split('\n').at(-1); put('\n' + line.match(/^[ \t]*/)[0] + (/[[{]\s*$/.test(line) ? '  ' : '')); }
      else if (what === 6) { await page.keyboard.press('Backspace'); if (from === to) from = left(from); put(''); }
      else if (what === 7) { await page.keyboard.press('Delete'); if (from === to) to = right(to); put(''); }
      else if (what === 8) for (let n = roll(6); n; n--) { await page.keyboard.press('ArrowLeft'); from = to = from !== to ? Math.min(from, to) : left(to); }
      else for (let n = roll(5); n; n--) { await page.keyboard.press('Shift+ArrowLeft'); to = left(to); }
      expect(await app.source(), `step ${k}, action ${what}`).toBe(text);
    }
    expect((await app.$('#code').innerText()).replace(/\n$/, '')).toBe(text);
    sameText((await app.save('json')).bytes, text);
  });

  test('Return at the very end, then more text, loses no line', async ({ app, page }) => {
    await app.$('#write').click();
    await page.keyboard.type('[1,');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('2]');
    await page.keyboard.press('Enter');
    await expect(app.$('#stats')).toContainText('1 card');
    expect((await app.source()).replace(/\n+$/, '\n')).toBe('[1,\n\n2]\n');
    await expect(app.$('#gutter span').last()).toHaveText(String((await app.source()).split('\n').length));
  });

  test('broken text keeps the map, says where, and values still come from the map', async ({ app, page }) => {
    await app.open('trip.json', voyage.text);
    await app.$('#toggle-source').click();
    await app.click('$.vessel.imo');
    await expect(app.$('#value')).toHaveText('9412874');
    await app.$('#code').click({ position: { x: 4, y: 12 } });
    await page.keyboard.press('Home');
    await page.keyboard.type('oops ');
    await expect(app.$('#notice')).toBeVisible();
    await expect(app.$('#notice-place')).toHaveText('Line 1, column 1. The map shows the last valid version.');
    await expect(app.$('#stats')).toContainText('28 cards');
    await app.rest();
    await app.click('$.vessel.tonnage');
    await expect(app.$('#value')).toHaveText('28430.5');
    await app.click('$.vessel.flag');
    await expect(app.$('#value')).toHaveText('PT');
    await app.$('#notice-go').click();
    for (let i = 0; i < 5; i++) await page.keyboard.press('Delete');
    await expect(app.$('#notice')).toBeHidden();
    expect(await app.source()).toBe(voyage.text);
  });
});

test.describe('errors', () => {
  test('say what is wrong and where', async ({ app }) => {
    for (const [text, message, place] of [
      ['{"a":1,}', 'The comma before this bracket has nothing after it', 'Line 1, column 8'],
      ['{\n  "a": [1, 2\n}', 'This bracket does not match the one that is open', 'Line 3, column 1'],
      ['["é🌊" x]', 'A comma or a closing ] should come here', 'Line 1, column 7'],
      ['{"a": 01}', 'This is not a valid JSON number', 'Line 1, column 8'],
      ["{'a': 1}", 'JSON strings use double quotes', 'Line 1, column 2'],
      ['[1] // no', 'JSON does not allow comments', 'Line 1, column 5'],
      ['["a\\q"]', 'This backslash escape does not exist in JSON', 'Line 1, column 4'],
      ['[1,2', 'The text ends before the document is closed', 'Line 1, column 5'],
      ['', 'There is nothing here to read', 'Line 1, column 1'],
      ['  \n ', 'There is nothing here to read', 'Line 2, column 2'],
    ]) {
      await app.open('bad.json', text, { state: 'refused' });
      await expect(app.$('#refused-title')).toHaveText(message);
      await expect(app.$('#refused-place')).toHaveText(`${place} of bad.json`);
      await expect(app.$('#refused-title')).toBeVisible();
      await expect(app.$('body')).toHaveAttribute('data-state', 'refused');
    }
  });

  test('can be mended in place', async ({ app, page }) => {
    await app.sample('broken');
    await app.$('#refused-go').click();
    await expect(app.$('#code')).toBeFocused();
    await page.keyboard.type(',');
    await expect(app.$('body')).toHaveAttribute('data-state', 'map');
    expect(JSON.parse(await app.source()).lights).toHaveLength(3);
  });
});

test.describe('moving', () => {
  test('a drag moves the map by the same distance, and the wheel, keys and buttons zoom', async ({ app, page }) => {
    await app.open('trip.json', voyage.text);
    const box = await app.$('#map').boundingBox();
    const [x, y] = [box.x + 300, box.y + 640];
    const before = await app.where('$.crew');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y - 40, { steps: 5 });
    await page.mouse.move(x + 120, y - 70, { steps: 5 });
    const held = await app.where('$.crew');
    expect(held.x - before.x).toBeCloseTo(120, 0);
    expect(held.y - before.y).toBeCloseTo(-70, 0);
    // A pause before letting go: no glide.
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(150);
    const after = await app.where('$.crew');
    expect(Math.hypot(after.x - held.x, after.y - held.y)).toBeLessThan(1);

    // Zoom with the control key stays on the point under the pointer.
    const target = await app.spot('$.crew');
    await page.mouse.move(target.x, target.y);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -50);
    await page.keyboard.up('Control');
    await expect.poll(async () => (await app.where('$.crew')).zoom).toBeGreaterThan(after.zoom * 1.2);
    await app.rest();
    const now = await app.where('$.crew');
    expect(now.y + now.h / 2).toBeCloseTo(target.y, 0);

    await app.$('#map').focus();
    await page.keyboard.press('0');
    await expect(app.$('#percent')).toHaveText('100%');
    await page.keyboard.press('+');
    await expect(app.$('#percent')).toHaveText('150%');
    await page.keyboard.press('-');
    await expect(app.$('#percent')).toHaveText('100%');
    await app.$('#in').click();
    await expect(app.$('#percent')).toHaveText('150%');
    await app.$('#out').click();
    await expect(app.$('#percent')).toHaveText('100%');
    await app.$('#percent').click();
    await app.$('#fit').click();
    await app.rest();
    const all = await app.where('$');
    expect(all.x).toBeGreaterThan(box.x);
    expect(all.zoom).toBeLessThan(1);
  });

  test('the overview moves the map', async ({ app, page }) => {
    await app.sample('shop');
    await app.$('#map').focus();
    await page.keyboard.press('0');
    await app.rest();
    const before = await app.where('$');
    const mini = await app.$('#mini').boundingBox();
    await page.mouse.click(mini.x + mini.width * 0.75, mini.y + mini.height * 0.7);
    await page.waitForTimeout(200);
    await app.rest();
    const after = await app.where('$');
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(300);
    expect(after.zoom).toBeCloseTo(before.zoom, 2);
  });
});

test('folding by knob, key and level, and folding again before it ends', async ({ app, page }) => {
  await app.open('trip.json', voyage.text);
  const before = await app.where('$.route');
  await app.knob('$.crew');
  await expect(app.$('#stats')).toContainText('21 of 28 cards');
  await app.knob('$.crew');
  await expect(app.$('#stats')).toHaveText(/^28 cards/);
  await app.rest('$.route');
  const vessel = await app.where('$.vessel'), route = await app.where('$.route');
  expect(route.x - vessel.x).toBeCloseTo(before.x - (await app.where('$.vessel')).x + (route.x - before.x), 0);

  await app.click('$.crew');
  await app.$('#map').focus();
  for (let i = 0; i < 7; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(40); }
  await expect(app.$('#stats')).toContainText('21 of 28 cards');
  await page.keyboard.press('Space');
  await expect(app.$('#stats')).toHaveText(/^28 cards/);
  await app.rest('$.route');
  const again = await app.where('$.route'), base = await app.where('$.vessel');
  expect([again.x - base.x, again.y - base.y].map((n) => Math.round(n / again.zoom))).toEqual([route.x - vessel.x, route.y - vessel.y].map((n) => Math.round(n / route.zoom)));

  await page.keyboard.press('1');
  await expect(app.$('#stats')).toContainText('6 of 28 cards');
  await page.keyboard.press('2');
  await expect(app.$('#stats')).toContainText(/1\d of 28 cards/);
  await app.$('#arrange').click();
  await app.$('[data-do=unfold-all]').click();
  await expect(app.$('#stats')).toHaveText(/^28 cards/);
});

test('search over keys and values, forth and back, and by path', async ({ app, page }) => {
  await app.open('trip.json', voyage.text);
  await page.keyboard.press('/');
  await expect(app.$('#query')).toBeFocused();
  await page.keyboard.type('name');
  await expect(app.$('#found')).toHaveText('1 of 10');
  const seen = [];
  for (let i = 0; i < 10; i++) { seen.push((await app.crumbs()).join('/')); await page.keyboard.press('Enter'); await expect(app.$('#found')).toHaveText(`${(i + 1) % 10 + 1} of 10`); }
  expect(new Set(seen).size).toBe(10);
  await expect.poll(async () => (await app.crumbs()).join('/')).toBe(seen[0]);
  await page.keyboard.press('Shift+Enter');
  await expect(app.$('#found')).toHaveText('10 of 10');
  await app.$('#next').click();
  await expect(app.$('#found')).toHaveText('1 of 10');
  await app.$('#prev').click();
  await expect(app.$('#found')).toHaveText('10 of 10');
  await app.$('#scope').selectOption('2');
  await expect(app.$('#found')).toHaveText('Not found');
  await app.$('#scope').selectOption('0');
  await app.$('#query').fill('inês');
  await expect(app.$('#found')).toHaveText('1 of 1');
  await app.rest();
  const box = await app.$('#map').boundingBox();
  const hit = await app.where('$.crew.officers[0].name');
  expect(hit.x > box.x && hit.x + hit.w < box.x + box.width && hit.y > box.y && hit.y < box.y + box.height && hit.zoom > 0.7, JSON.stringify(hit)).toBe(true);
  await app.$('#query').fill('$.route[2].position.lat');
  await expect(app.$('#found')).toHaveText('Path found');
  await expect(app.$('#value')).toHaveText('51.9497');
  await app.$('#query').fill('$.route[7]');
  await expect(app.$('#found')).toHaveText('No such path');
  await page.keyboard.press('Escape');
  await expect(app.$('#query')).toHaveValue('');
  await expect(app.$('#map')).toBeFocused();
});

test('words that begin with a dollar sign can be searched', async ({ app }) => {
  await app.open('schema.json', '{"$schema":"x","items":{"$ref":"#/a"},"other":[{"$ref":"#/b"}],"price":"$5"}');
  for (const [word, found] of [['$ref', '1 of 2'], ['$schema', '1 of 1'], ['$5', '1 of 1'], ['$', 'Path found'], ['$.items', 'Path found'], ['$.nothing', 'No such path'], ['$nothing', 'Not found']]) {
    await app.$('#query').fill(word);
    await expect(app.$('#found'), word).toHaveText(found);
  }
});

test('the map and the source follow each other', async ({ app, page }) => {
  await app.open('trip.json', voyage.text);
  await app.$('#toggle-source').click();
  await expect(app.$('#source')).toBeVisible();
  const marked = () => page.evaluate(() => { const r = [...(CSS.highlights?.get('sel') ?? [])][0]; return r && r.startContainer.data.slice(r.startOffset, r.endOffset); });
  await app.rest();
  await app.click('$.weather.sea.height');
  await expect.poll(marked).toBe('"height": 2.7');
  await app.click('$.weather.sea');
  await expect.poll(marked).toBe('"sea": { "height": 2.7, "period": 8, "state": "rough" }');
  const spot = await page.evaluate(() => { const n = document.getElementById('code').firstChild; const at = n.data.indexOf('Rotterdam'); const r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + 1); document.getElementById('source-scroll').scrollLeft = 0; const b = r.getBoundingClientRect(); return [b.x + 1, b.y + b.height / 2]; });
  await page.mouse.click(...spot);
  await expect(app.$('#crumbs')).toHaveText('$/route/[2]/name');
  await page.keyboard.press('ArrowUp');
  await expect(app.$('#crumbs')).toHaveText('$/route/[1]/name');
});

test('a value edited on the map changes only itself in the saved file', async ({ app, page }) => {
  const text = '{\r\n  "id" : 12345678901234567890,\r\n\t"n": 1.500, "n": -0,\r\n  "t": "caf\\u00e9 \\ud83d", "list": [ true , null ,"x" ]\r\n}\r\n\r\n';
  await app.open('exact.json', text);
  sameText((await app.save('json')).bytes, text);
  await app.edit('$.id', '98765432109876543210');
  await expect(app.$('#value')).toHaveText('98765432109876543210');
  await expect(app.$('#edited')).toBeVisible();
  await app.edit('$.list[1]', 'say "hi"\\ 🌊', { as: 'text' });
  const want = text.replace('12345678901234567890', '98765432109876543210').replace('null', '"say \\"hi\\"\\\\ 🌊"');
  const file = await app.save('json');
  expect(file.name).toBe('exact.json');
  sameText(file.bytes, want);
  await expect(app.$('#edited')).toBeHidden();
  await app.$('#map').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  sameText((await app.save('json')).bytes, text);
  await page.keyboard.press('Escape');
  await app.$('#map').focus();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  sameText((await app.save('json')).bytes, want);
});

test('a wrong value is refused, Escape gives up, and the kind can be changed', async ({ app }) => {
  await app.open('small.json', '{"a":"12","b":7}');
  await app.edit('$.b', '01', { as: 'json' });
  await expect(app.$('#inline-error')).toHaveText('This is not a valid JSON number');
  await app.$('#inline-text').press('Escape');
  await expect(app.$('#inline')).toBeHidden();
  await app.edit('$.a', '12', { as: 'json' });
  await expect(app.$('#kind')).toHaveText('Number');
  await app.edit('$.b', '7', { as: 'text' });
  await expect(app.$('#kind')).toHaveText('Text');
  sameText((await app.save('json')).bytes, '{"a":12,"b":"7"}');
});

test('pictures and drawings are saved', async ({ app, page }) => {
  await app.open('trip.json', voyage.text);
  const png = await app.save('png-all');
  expect(png.name).toBe('trip.png');
  expect(png.bytes.subarray(1, 4).toString()).toBe('PNG');
  const [w, h] = [png.bytes.readUInt32BE(16), png.bytes.readUInt32BE(20)];
  expect(w).toBeGreaterThan(2000);
  expect(h).toBeGreaterThan(900);
  const view = await app.save('png-view');
  const box = await app.$('#map').boundingBox();
  expect(view.bytes.readUInt32BE(16) / view.bytes.readUInt32BE(20)).toBeCloseTo(box.width / box.height, 1);
  const svg = await app.save('svg');
  expect(svg.name).toBe('trip.svg');
  const drawn = await page.evaluate((text) => { const d = new DOMParser().parseFromString(text, 'image/svg+xml'); return { wrong: d.querySelector('parsererror')?.textContent ?? null, cards: d.querySelectorAll('rect.c').length, words: [...d.querySelectorAll('text')].map((t) => t.textContent) }; }, svg.bytes.toString());
  expect(drawn.wrong).toBeNull();
  expect(drawn.cards).toBe(28);
  for (const word of ['"Tomasz Zieliński"', '28430.5', 'officers', 'null']) expect(drawn.words).toContain(word);
});

test('light, dark, and the choice is kept', async ({ app, page }) => {
  await app.open('trip.json', voyage.text);
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await ground();
  await app.$('#theme').click();
  await expect(app.$('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(ground).not.toBe(light);
  await app.start();
  await expect(app.$('html')).toHaveAttribute('data-theme', 'dark');
  await app.$('#theme').click();
  await expect(app.$('html')).toHaveAttribute('data-theme', 'light');
});

test('the whole way with keys alone', async ({ app, page, browserName }) => {
  // Safari goes to buttons with Option and Tab, as macOS wants it.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(tab);
  for (let i = 0; i < 25 && !(await page.evaluate(() => document.activeElement.dataset?.sample === 'voyage')); i++) await page.keyboard.press(tab);
  await page.keyboard.press('Enter');
  await expect(app.$('body')).toHaveAttribute('data-state', 'map');
  await expect(app.$('#map')).toBeFocused();
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown']) await page.keyboard.press(key);
  await expect(app.$('#crumbs')).toHaveText('$/vessel');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await app.crumbs()).length).toBeGreaterThan(1);
  await app.$('#query').focus();
  await page.keyboard.type('$.vessel.imo');
  await expect(app.$('#found')).toHaveText('Path found');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(app.$('#inline-text')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await expect(app.$('#value')).toHaveText('1');
  await expect(app.$('#map')).toBeFocused();
  await page.keyboard.press('?');
  await expect(app.$('#keys')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(app.$('#keys')).toBeHidden();
  const file = await app.download(() => page.keyboard.press('ControlOrMeta+s'));
  sameText(file.bytes, voyage.text.replace('9412874', '1'));
});

test('the bar has room for everything in a window of any width', async ({ app, page }) => {
  await app.sample('voyage');
  await app.$('#query').fill('name');
  await expect(app.$('#found')).toHaveText('1 of 10');
  let at = 1;
  for (const width of [500, 560, 639, 640, 700, 780, 860, 861, 900, 960, 1000, 1024, 1060, 1280, 1920]) {
    await page.setViewportSize({ width, height: 700 });
    const seen = await page.evaluate(() => {
      const q = document.getElementById('query'), style = getComputedStyle(q);
      const parts = [...document.querySelectorAll('.bar button, .bar input, .bar select, .bar output, .bar .doc')].filter((el) => el.checkVisibility({ visibilityProperty: true })).map((el) => ({ id: el.id || el.className, r: el.getBoundingClientRect() }));
      const over = [];
      for (const a of parts) for (const b of parts) if (a !== b && Math.min(a.r.right, b.r.right) - Math.max(a.r.x, b.r.x) > 0.5 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.y, b.r.y) > 0.5) over.push(`${a.id} and ${b.id}`);
      return { room: q.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), over };
    });
    expect.soft(seen.over, `at ${width}`).toEqual([]);
    expect.soft(seen.room, `letters at ${width}`).toBeGreaterThanOrEqual(120);
    const b = await app.$('#next').boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    at = at % 10 + 1;
    await expect(app.$('#found'), `Next at ${width}`).toHaveText(`${at} of 10`);
  }
});

test('a click on the map draws no frame around it, a key does', async ({ app, page }) => {
  await app.sample('voyage');
  const frame = () => page.evaluate(() => { const s = getComputedStyle(document.getElementById('map'), '::after'); return s.content !== 'none' && s.boxShadow !== 'none'; });
  await app.$('#query').click();
  await page.keyboard.type('name');
  await expect(app.$('#found')).toHaveText('1 of 10');
  const box = await app.$('#map').boundingBox();
  await page.mouse.click(box.x + 20, box.y + box.height - 20);
  await expect(app.$('#map')).toBeFocused();
  expect(await frame()).toBe(false);
  await page.keyboard.press('ArrowDown');
  await expect.poll(frame).toBe(true);
});
