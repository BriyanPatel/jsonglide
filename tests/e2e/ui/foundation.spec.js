// What all tools, formats and views share, tried with the small ones in examples/.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bare, examples, expect, root, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const tool = async (app, title) => {
  await app.$('#tools').click();
  await app.$('#tools-menu').getByRole('menuitem', { name: title }).click();
  await expect(app.$('#tool')).toBeVisible();
};
const said = (app) => app.$('#tool-said');
const ends = async (app) => { await expect(app.$('#tool-busy')).toBeHidden(); };

test.describe('with nothing registered', () => {
  test.use({ address: bare });
  test('the page shows no trace of tools, formats and views', async ({ app }) => {
    for (const id of ['also', 'tools', 'views', 'origin', 'tool', 'stage']) await expect(app.$(`#${id}`)).toBeHidden();
    await app.sample('voyage');
    await app.$('#map').focus();
    await app.page.keyboard.press('t');
    await app.page.keyboard.press('v');
    for (const id of ['tools', 'views', 'origin', 'tool', 'stage', 'tools-menu']) await expect(app.$(`#${id}`)).toBeHidden();
    await app.$('#save').click();
    await expect(app.$('#save-menu button:visible')).toHaveCount(4);
    expect(await app.page.evaluate(() => [document.querySelectorAll('[data-part]').length, document.getElementById('file').accept, 'extra' in document.body.dataset])).toEqual([0, '.json,.geojson,.txt,application/json', false]);
  });
});

test.describe('the examples', () => {
  test.use({ address: examples });

  test('a file of another format opens as JSON and says so @everywhere', async ({ app }) => {
    await expect(app.$('#also')).toHaveText('It also reads Lines of text.');
    await app.open('todo.lines', 'buy "tea"\n\n12.500\n');
    expect(await app.source()).toBe('[\n  "buy \\"tea\\"",\n  "",\n  "12.500"\n]\n');
    await expect(app.$('#said')).toHaveText('todo.lines is Lines of text. The map shows it as JSON.');
    await expect(app.$('#origin')).toHaveText('Lines of text as JSON');
    // An option reads the same file again, and its note is told.
    await app.$('#origin').click();
    await app.$('#origin-note').getByLabel('Leave out empty lines').check();
    await expect(app.$('#stats')).toContainText('3 values');
    await expect(app.$('#said')).toContainText('1 empty line was left out.');
    // The save key writes the format the file came in.
    const back = await app.download(() => app.page.keyboard.press('ControlOrMeta+s'));
    expect([back.name, back.bytes.toString()]).toEqual(['todo.lines', 'buy "tea"\n12.500\n']);
    const json = await app.save('json');
    expect(json.name).toBe('todo.json');
    // JSON afterwards is plain JSON again.
    await app.open('plain.json', '{"a":1}');
    await expect(app.$('#origin')).toBeHidden();
  });

  test('the content decides when the name says nothing', async ({ app }) => {
    await app.open('notes.txt', '#lines\none');
    await expect(app.$('#origin')).toBeVisible();
    // A name that ends in json is never doubted.
    await app.open('notes.json', '#lines\none', { state: 'refused' });
    await expect(app.$('#origin')).toBeHidden();
    await app.$('#refused-as').getByRole('button', { name: 'Read it as Lines of text' }).click();
    await expect(app.$('body')).toHaveAttribute('data-state', 'map');
    await expect(app.$('#origin')).toBeVisible();
  });

  test('a file that its format cannot read shows the place', async ({ app }) => {
    await app.open('bad.lines', 'one\ntwo\nth\0ree\nfour', { state: 'refused' });
    await expect(app.$('#refused-title')).toHaveText('A line of text cannot hold a zero');
    await expect(app.$('#refused-place')).toHaveText('Line 3, column 3 of bad.lines');
    await expect(app.$('#excerpt .bad')).toContainText('th');
    await expect(app.$('#refused-go')).toBeHidden();
    await expect(app.$('#origin')).toHaveText('Lines of text');
    await app.$('#refused-as').getByRole('button', { name: 'Read it as JSON' }).click();
    await expect(app.$('#refused-title')).not.toHaveText('A line of text cannot hold a zero');
    await expect(app.$('#refused-go')).toBeVisible();
  });

  test('the bar has room for the switch and the name of the format in a window of any width', async ({ app }) => {
    await app.open('todo.lines', 'two\nthree\n');
    for (const width of [870, 1000, 1100, 1240, 1600]) {
      await app.page.setViewportSize({ width, height: 700 });
      for (const text of ['', 't']) {
        await app.$('#query').fill(text);
        if (text) await expect(app.$('#found')).toContainText('2');
        const boxes = await app.page.evaluate(() => ['toggle-source', 'name', 'origin', 'views', 'query', 'open', 'arrange', 'save', 'tools', 'theme', 'help'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, r.left, r.right, r.width]; }));
        for (let i = 1; i < boxes.length; i++) expect(boxes[i][1], `${width}, "${text}": ${boxes[i][0]} after ${boxes[i - 1][0]}`).toBeGreaterThanOrEqual(boxes[i - 1][2] - 1);
        expect(boxes.at(-1)[2], `${width}: the end`).toBeLessThanOrEqual(width);
        for (const [id, , , w] of boxes) expect(w, `${width}: ${id}`).toBeGreaterThan(20);
        if (text) { await app.$('#next').click(); await app.$('#prev').click(); }
      }
    }
  });

  test('what a format cannot hold is said before saving', async ({ app }) => {
    await app.open('a.json', '{"a":{"b":1.10},"c":[2]}');
    await app.$('#save').click();
    await app.$('#save-menu [data-save=lines]').click();
    await expect(app.$('#loss')).toContainText('The keys of 2 objects are left out.');
    await app.page.keyboard.press('s');
    await expect(app.$('#source')).toBeHidden();
    await app.page.keyboard.press('Escape');
    await expect(app.$('#loss')).toBeHidden();
    await app.$('#save').click();
    await app.$('#save-menu [data-save=lines]').click();
    const file = await app.download(() => app.$('#loss').getByRole('button', { name: 'Save anyway' }).click());
    expect([file.name, file.bytes.toString()]).toEqual(['a.lines', '1.10\n2\n']);
  });

  test('reading a large file of another format can be stopped', async ({ app }) => {
    await app.open('first.json', '{"stays":true}');
    await app.open('big.lines', 'a line of text\n'.repeat(3e6), { state: null });
    await app.$('#busy-stop').click();
    await expect(app.$('#busy')).toBeHidden();
    await expect(app.$('#said')).toHaveText('Stopped');
    await expect(app.$('#name')).toHaveText('first.json');
    await expect(app.$('#stats')).toContainText('2 values');
  });

  test('the menu of tools works with keys, and a tool that needs a map waits for one @everywhere', async ({ app }) => {
    await app.$('body').press('t');
    await expect(app.$('#tools-menu')).toBeVisible();
    await expect(app.$('#tools-menu [data-do="tool:mark"]')).toBeDisabled();
    await expect(app.$('#tools-menu [data-do="tool:count"]')).toBeFocused();
    await app.page.keyboard.press('Escape');
    await app.sample('voyage');
    await app.page.keyboard.press('t');
    await expect(app.$('#tools-menu [data-do="tool:mark"]')).toBeFocused();
    await app.page.keyboard.press('Enter');
    await expect(app.$('#tool')).toHaveAttribute('aria-label', 'Mark values');
    await expect(said(app)).toHaveText('36 values found');
    await expect(app.$('#tool')).toBeFocused();
    await app.page.keyboard.press('Escape');
    await expect(app.$('#tool')).toBeHidden();
    await expect(app.$('#map')).toBeFocused();
    await app.page.keyboard.press('m');
    await expect(app.$('#tool')).toBeVisible();
    await app.page.keyboard.press('?');
    await expect(app.$('#keys')).toContainText('Mark values');
  });

  test('a result list leads to places on the map, and lives beside the source and the details', async ({ app }) => {
    await app.sample('voyage');
    await tool(app, 'Mark values');
    await expect(said(app)).toHaveText('36 values found');
    await expect(app.$('#tool-legend')).toHaveText('Changed 36');
    await app.$('#tool [data-row="2"]').click();
    await expect.poll(() => app.crumbs()).toEqual(['$', 'vessel', 'flag']);
    await app.page.keyboard.press('ArrowDown');
    await expect.poll(() => app.crumbs()).toEqual(['$', 'vessel', 'holds', '[0]', 'name']);
    await expect(app.$('#tool [aria-selected=true]')).toContainText('$.vessel.holds[0].name');
    await app.$('#toggle-source').click();
    const [source, map, details, panel] = await Promise.all(['#source', '#map', '#inspector', '#tool'].map((s) => app.$(s).boundingBox()));
    expect(source.x + source.width).toBeLessThanOrEqual(map.x + 1);
    expect(map.width).toBeGreaterThanOrEqual(338);
    expect(map.x + map.width).toBeLessThanOrEqual(panel.x + 1);
    expect(details.x).toBeGreaterThanOrEqual(map.x);
    expect(details.x + details.width).toBeLessThanOrEqual(panel.x);
    expect(panel.x + panel.width).toBeLessThanOrEqual(1281);
  });

  test('the panel gets the width a person gives it, and keeps it', async ({ app }) => {
    await app.sample('voyage');
    await tool(app, 'Mark values');
    const grip = await app.$('#tool-grip').boundingBox(), width = async () => Math.round((await app.$('#tool').boundingBox()).width);
    const was = await width();
    await app.page.mouse.move(grip.x + 2, 300);
    await app.page.mouse.down();
    await app.page.mouse.move(grip.x - 78, 300, { steps: 4 });
    await app.page.mouse.up();
    expect(await width()).toBe(was + 80);
    await app.$('#tool-grip').press('ArrowRight');
    expect(await width()).toBe(was + 56);
    await app.start();
    await app.sample('voyage');
    await tool(app, 'Mark values');
    expect(await width()).toBe(was + 56);
    await app.page.setViewportSize({ width: 900, height: 700 });
    await expect.poll(async () => (await app.$('#map').boundingBox()).width).toBeGreaterThanOrEqual(338);
  });

  test('work can be stopped, and ends when the document changes under it', async ({ app }) => {
    await app.sample('shop');
    await tool(app, 'Mark values');
    await ends(app);
    const field = app.$('#tool input');
    await field.fill('slow');
    await field.press('Enter');
    await expect(app.$('#tool-busy')).toBeVisible();
    await expect.poll(() => app.$('#tool-bar').evaluate((b) => b.value)).toBeGreaterThan(0);
    // The page goes on meanwhile.
    await app.click('$');
    await expect(app.$('#inspector')).toBeVisible();
    await app.$('#tool-stop').click();
    await expect(said(app)).toHaveText('Stopped');
    await field.press('Enter');
    await expect(app.$('#tool-busy')).toBeVisible();
    await app.$('#arrange').click();
    await app.$('[data-do=minify]').click();
    await expect(app.$('#tool-stale')).toBeVisible();
    await expect(app.$('#tool-busy')).toBeHidden();
    await field.fill('"');
    await app.$('#tool-again').click();
    await expect(said(app)).toContainText('values found');
    await expect(app.$('#tool-stale')).toBeHidden();
    // Escape stops first and closes afterwards.
    await field.fill('slow');
    await field.press('Enter');
    await expect(app.$('#tool-busy')).toBeVisible();
    await field.press('Escape');
    await expect(said(app)).toHaveText('Stopped');
    await field.press('Escape');
    await expect(app.$('#tool')).toBeHidden();
  });

  test('a new document closes a tool about the old one', async ({ app }) => {
    await app.open('a.json', '{"a":"b"}');
    await tool(app, 'Mark values');
    await app.open('b.json', '{"c":"d"}');
    await expect(app.$('#tool')).toBeHidden();
    await tool(app, 'Count letters');
    await app.open('c.json', '{"c":"d"}');
    await expect(said(app)).toHaveText('Changed: open');
    await app.edit('$.c', 'e');
    await expect(said(app)).not.toHaveText('Changed: open');
  });

  test('a text as a result can be copied and saved', async ({ app, context, browserName }) => {
    await tool(app, 'Count letters');
    await expect(app.$('.tool-code')).toHaveText('nothing\nnothing\nnothing\n');
    const file = await app.download(() => app.$('#tool-acts').getByRole('button', { name: 'Save' }).click());
    expect([file.name, file.bytes.toString()]).toEqual(['letters.txt', 'nothing\nnothing\nnothing\n']);
    if (browserName !== 'chromium') return;
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await app.$('#tool-acts').getByRole('button', { name: 'Copy' }).click();
    await expect(app.$('#said')).toHaveText('Copied');
    expect(await app.page.evaluate(() => navigator.clipboard.readText())).toBe('nothing\nnothing\nnothing\n');
  });

  for (const theme of ['light', 'dark']) test(`marks are on the map near, far and in the overview, and go with the tool (${theme})`, async ({ app, page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await app.sample('shop');
    const colour = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--added').trim());
    // The canvas is out of reach from here, so a picture of the page is read in another page.
    const reader = await page.context().newPage();
    const points = async (where) => {
      const box = await app.$(where).boundingBox(), shot = (await page.screenshot({ clip: box })).toString('base64');
      return reader.evaluate(async ({ shot, colour }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${shot}`;
        await image.decode();
        const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
        c.drawImage(image, 0, 0);
        const want = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)), d = c.getImageData(0, 0, image.width, image.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (want.every((w, k) => Math.abs(d[i + k] - w) < 14)) n++;
        return n;
      }, { shot, colour });
    };
    await page.keyboard.press('m');
    await ends(app);
    await app.$('#tool input').fill('9');
    await app.$('#tool input').press('Enter');
    await expect(app.$('#tool-legend')).toContainText('Added');
    await page.waitForTimeout(500);
    const far = await points('#map');
    expect(far, 'from far').toBeGreaterThan(40);
    await app.$('#tool [data-row="1"]').click();
    await app.rest();
    await page.waitForTimeout(300);
    expect(await points('#map'), 'near').toBeGreaterThan(20);
    await expect(app.$('#mini')).toBeVisible();
    expect(await points('#mini'), 'in the overview').toBeGreaterThan(5);
    await app.$('#tool-close').click();
    await page.waitForTimeout(400);
    expect(await points('#map'), 'afterwards').toBeLessThan(5);
    await reader.close();
  });

  test('another view keeps the selected value, and the map comes back to it @everywhere', async ({ app }) => {
    await app.sample('voyage');
    await app.click('$.crew');
    await app.$('#views').getByText('Outline').click();
    await expect(app.$('#stage')).toBeVisible();
    await expect(app.$('#stage [aria-current=true]')).toHaveText('crew');
    await app.$('#stage').getByRole('button', { name: 'weather' }).click();
    await expect(app.$('#stage [aria-current=true]')).toHaveText('weather');
    await expect.poll(() => app.crumbs()).toEqual(['$', 'weather']);
    await app.$('#stage').getByRole('button', { name: 'weather' }).press('v');
    await expect(app.$('#stage')).toBeHidden();
    await expect(app.$('#views input[value=map]')).toBeChecked();
    expect((await app.where('$.weather')).seen).toBe(true);
    // A change of the document reaches the view.
    await app.page.keyboard.press('v');
    await expect(app.$('#stage')).toContainText('weather');
    await app.open('b.json', '{"only":1}');
    await expect(app.$('#stage')).toHaveText('only');
    await app.open('bad.json', '{', { state: 'refused' });
    await expect(app.$('#stage')).toBeHidden();
    await expect(app.$('#views input').first()).toBeDisabled();
  });

  test('a view that starts while the source is broken says so and comes when it is mended', async ({ app }) => {
    await app.open('a.json', '{"a":1}');
    await app.$('#toggle-source').click();
    await app.$('#code').press('ControlOrMeta+a');
    await app.page.keyboard.type('{"a":1');
    await expect(app.$('#notice')).toBeVisible();
    await app.$('#views').getByText('Outline').click();
    await expect(app.$('#stage')).toContainText('The source has a mistake');
    await app.$('#code').press('ControlOrMeta+a');
    await app.page.keyboard.type('{"a":1,"b":2}');
    await expect(app.$('#stage').getByRole('button', { name: 'b' })).toBeVisible();
  });

  test('a program around the page opens, hears and saves @everywhere', async ({ app, page }) => {
    await page.evaluate((text) => {
      globalThis.log = [];
      globalThis.editor = atlas.host({
        title: (t) => log.push(['title', t.name, t.edited]),
        changed: (c) => log.push(['changed', c.edited, c.undo, c.redo]),
        async save({ name, kind, blob }) { log.push(['save', name, kind, await blob.text()]); },
      });
      editor.open(new TextEncoder().encode(text), 'inside.json');
    }, '{"n":12345678901234567890}');
    await expect(app.$('#name')).toHaveText('inside.json');
    await app.rest();
    await app.edit('$.n', '1.50', { as: 'json' });
    await expect(app.$('#edited')).toBeVisible();
    expect(await page.evaluate(async () => (await editor.bytes()).text())).toBe('{"n":1.50}');
    await page.keyboard.press('ControlOrMeta+s');
    await expect(app.$('#edited')).toBeHidden();
    await page.evaluate(() => editor.undo());
    await expect.poll(() => page.evaluate(async () => (await editor.bytes()).text())).toBe('{"n":12345678901234567890}');
    const log = await page.evaluate(() => globalThis.log);
    expect(log).toContainEqual(['save', 'inside.json', 'json', '{"n":1.50}']);
    expect(log).toContainEqual(['changed', true, 1, 0]);
    expect(log).toContainEqual(['title', 'inside.json', true]);
    await page.evaluate(() => editor.saved());
    await expect(app.$('#edited')).toBeHidden();
    await page.evaluate(() => editor.theme('dark'));
    await expect(app.$('html')).toHaveAttribute('data-theme', 'dark');
    // A file of another format goes back as what it was.
    await page.evaluate(() => editor.open(new TextEncoder().encode('one\ntwo'), 'x.lines'));
    await expect(app.$('#name')).toHaveText('x.lines');
    await app.rest();
    expect(await page.evaluate(async () => (await editor.bytes()).text())).toBe('one\ntwo\n');
  });

  test('another page cannot reach the handle, by a frame or by messages', async ({ page }) => {
    const folder = join(root, 'build/frames');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'outer.html'), `<iframe src="${examples}" style="width:900px;height:600px"></iframe>`);
    await page.goto(`file://${join(folder, 'outer.html')}`);
    const inner = page.frames()[1];
    await inner.waitForFunction(() => document.body?.dataset.ready === 'yes');
    const got = await page.evaluate(() => {
      const other = document.querySelector('iframe').contentWindow;
      for (const m of [{ t: 'open', data: new ArrayBuffer(4) }, { t: 'job' }, 'open']) other.postMessage(m, '*');
      try { return typeof other.atlas.host; } catch (e) { return e.name; }
    });
    expect(got).toBe('SecurityError');
    await page.waitForTimeout(300);
    expect(await inner.evaluate(() => document.body.dataset.state)).toBe('empty');
    rmSync(folder, { recursive: true });
  });
});

test('the build refuses a description that would clash or weigh too much', () => {
  const folder = join(root, `build/wrong-${process.pid}`);
  const build = (files) => {
    rmSync(folder, { recursive: true, force: true });
    for (const [name, text] of Object.entries(files)) { mkdirSync(join(folder, name, '..'), { recursive: true }); writeFileSync(join(folder, name), text); }
    const { status, stderr } = spawnSync('node', ['scripts/build.mjs', '--from', folder, '--out', join(folder, 'page.html')], { cwd: root, encoding: 'utf8' });
    return status === 0 ? 'built' : stderr;
  };
  const good = { 'tools/a.js': "export const tool = { id: 'a', title: 'A', key: 'x' };", 'tools/a/panel.js': 'export function open() {}\n' };
  expect(build(good)).toBe('built');
  expect(build({ ...good, 'tools/b.js': "export const tool = { id: 'b', title: 'B', key: 'x' };", 'tools/b/panel.js': 'export function open() {}\n' })).toContain('the key "x" is taken');
  expect(build({ ...good, 'views/a.js': "export const view = { id: 'a', title: 'A' };", 'views/a/view.js': 'export function open() {}\n' })).toContain('this id is taken');
  expect(build({ 'tools/a.js': good['tools/a.js'] })).toContain('web/tools/a/panel.js is missing');
  expect(build({ ...good, 'tools/a.js': `${good['tools/a.js']}//${'x'.repeat(5000)}` })).toContain('4096 bytes');
  expect(build({ ...good, 'tools/a/panel.js': "import { nothing } from '../../bits.js';\nexport function open() {}\n" })).toContain('exports no nothing');
  rmSync(folder, { recursive: true });
});

onPhone.describe('on a phone', () => {
  onPhone.use({ address: examples });

  onPhone('the tool is a sheet that rests low, half way and high, and makes room for the details', async ({ phone }) => {
    await phone.start();
    await phone.$('[data-sample=voyage]').tap();
    await phone.rest();
    await phone.menu('tools');
    await checkTargets(phone, 'the page of tools');
    await phone.$('#more-menu [data-act="tool:mark"]').tap();
    await expect(said(phone)).toHaveText('36 values found');
    await phone.still('#tool');
    await checkTargets(phone, 'the tool', false);
    const top = async () => { await phone.still('#tool'); return (await phone.$('#tool').boundingBox()).y; };
    const half = await top();
    await phone.$('#tool-size').tap();
    const high = await top();
    expect(high).toBeLessThan(half - 100);
    await phone.$('#tool-size').tap();
    const low = await top();
    expect(low).toBeGreaterThan(half + 100);
    await phone.$('#tool-size').tap();
    expect(await top()).toBeCloseTo(half, 0);
    // A place from the list: the details stand above the head of the tool, which returns after them.
    await phone.$('#tool [data-row="1"]').tap();
    await expect(phone.$('#inspector')).toBeVisible();
    await phone.still('#inspector');
    expect(await top()).toBeCloseTo(low, 0);
    const card = await phone.$('#inspector').boundingBox();
    expect(card.y + card.height).toBeLessThanOrEqual(low + 14);
    const row = await phone.where('$.vessel.name');
    expect(row.y + row.h).toBeLessThan(card.y);
    await phone.$('#dismiss').tap();
    expect(await top()).toBeCloseTo(half, 0);
    // A finger moves it, and throws it out.
    const head = await phone.$('#tool-title').boundingBox();
    await phone.swipe([200, head.y + 5], [0, -260]);
    expect(await top()).toBeCloseTo(high, 0);
    await phone.$('#tool-close').tap();
    await expect(phone.$('#tool')).toBeHidden();
  });

  onPhone('the menu has the views, what the file was, and its options', async ({ phone }) => {
    await phone.start();
    await phone.open('todo.lines', 'one\n\ntwo', { button: '#choose' });
    await phone.menu();
    await checkTargets(phone, 'the menu');
    await expect(phone.$('#more-origin')).toContainText('This file is Lines of text.');
    await phone.$('#more-origin').getByLabel('Leave out empty lines').tap();
    await expect(phone.$('#more-facts')).toContainText('3 values');
    await expect(phone.$('#more-menu')).toBeHidden();
    await phone.menu();
    await phone.$('#more-views').getByText('Outline').tap();
    await expect(phone.$('#stage')).toBeVisible();
    await expect(phone.$('#more-menu')).toBeHidden();
  });
});
