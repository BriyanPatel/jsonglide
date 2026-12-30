// Two files on one map, as a person compares them.
import { shop } from '../../../web/samples.js';
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const old = `{
  "made": 1.0,
  "big": 12345678901234567890,
  "people": [
    { "id": 1, "name": "Ada", "town": "London" },
    { "id": 2, "name": "Bo", "town": "Oslo" },
    { "id": 3, "name": "Cleo", "tags": ["a", "b"] }
  ],
  "<img src=x>": "gone"
}
`;
const fresh = '{"people":[{"id":7,"name":"New","town":"Kobe"},{"id":1,"name":"Ada","town":"London"},{"id":3,"name":"Cleo","tags":["a","b"]},{"id":2,"name":"Bo","town":"Bergen"}],"big":12345678901234567891,"made":1}';

const chips = (app) => app.$('.cmp-kinds button').allTextContents();
const done = (app) => expect(app.$('.cmp-kinds, .tool-empty')).toBeVisible();
async function second(app, name, content, label = 'Choose the second file') {
  const choosing = app.page.waitForEvent('filechooser');
  await app.page.getByRole('button', { name: label }).click();
  await (await choosing).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(content) });
}
async function compare(app, a = old, b = fresh) {
  await app.open('old.json', a);
  await app.page.keyboard.press('d');
  await second(app, 'new.json', b);
  await done(app);
}
const files = (page, all) => page.evaluateHandle((all) => { const d = new DataTransfer(); for (const [name, text, at] of all) d.items.add(new File([text], name, { lastModified: at })); return d; }, all);
const sides = async (app) => [await app.$('.cmp-side.old pre, .cmp-side.old p').textContent(), await app.$('.cmp-side.new pre, .cmp-side.new p').textContent()];
const at = (app) => app.$('.cmp-at');

test('from two files to a report and back again @everywhere', async ({ app, page }) => {
  await app.open('old.json', old);
  await app.click('$.people[1].town');
  await page.keyboard.press('d');
  await second(app, 'new.json', fresh);
  await done(app);
  // An item put in is one addition, the order of keys does not count, and 1.0 is 1.
  expect(await chips(app)).toEqual(['1 added', '1 removed', '2 changed']);
  await expect(at(app)).toHaveText('4 differences');
  await expect(app.$('#inspector')).toBeHidden();
  await app.$('.cmp-more summary').click();
  await expect(app.$('.cmp-options')).toContainText('Items are matched by id in 1 list.');
  await expect(app.$('.cmp-options')).toContainText('1 item moved within its list.');
  await expect(app.$('.cmp-options')).toContainText('1 number is written differently but equal, the first at $.made.');
  await app.$('.cmp-more summary').click();

  // From one to the next, with a flight to each. Numbers stay as they are written.
  await app.rest();
  await page.keyboard.press('n');
  await expect(at(app)).toHaveText('1 of 4');
  await expect(app.$('.cmp-path')).toHaveText('$.people[0]');
  expect((await sides(app))[0]).toBe('Not there');
  // What was removed stays behind what it followed, and a quick hand gets where it wants.
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await expect(app.$('.cmp-path')).toHaveText('$.big');
  expect(await sides(app)).toEqual(['12345678901234567890', '12345678901234567891']);
  await expect(app.$('.list-row[aria-selected=true]')).toContainText('$.big');
  await page.keyboard.press('p');
  await page.keyboard.press('p');
  await expect(app.$('.cmp-path')).toHaveText('$.people[3].town');
  expect(await sides(app)).toEqual(['"Oslo"', '"Bergen"']);
  await app.rest('$.people[3].town');
  const spot = await app.where('$.people[3].town'), map = await app.$('#map').boundingBox();
  expect(spot.zoom).toBeGreaterThan(0.79);
  expect(spot.x > map.x && spot.x + spot.w < map.x + map.width && spot.y > map.y && spot.y < map.y + map.height, 'it is in view').toBe(true);
  // A hand on the map finds the difference too, and what is the same is told as well.
  await app.click('$.big');
  await expect(app.$('.cmp-path')).toHaveText('$.big');
  await expect(at(app)).toHaveText('4 of 4');
  await app.click('$.people[1].name');
  await expect(app.$('.cmp-sides')).toContainText('The same in both files.');

  // What is saved. A name from the file must not become part of the page.
  const report = await app.download(() => page.getByRole('button', { name: 'Save report' }).click());
  expect(report.name).toBe('old and new.html');
  const page2 = await page.context().newPage();
  await page2.setContent(report.bytes.toString());
  await expect(page2.locator('tbody tr')).toHaveCount(4);
  await expect(page2.locator('body')).toContainText('<img src=x>');
  await expect(page2.locator('img')).toHaveCount(0);
  await page2.close();
  const patch = await app.download(() => page.getByRole('button', { name: 'Save patch' }).click());
  expect(patch.name).toBe('old to new.patch.json');
  expect(JSON.parse(patch.bytes)).toContainEqual({ op: 'remove', path: '/<img src=x>' });
  expect(patch.bytes.toString()).toContain('12345678901234567891');
  await expect(app.$('#tool-said')).toContainText('Applied to old.json it gave new.json.');

  // Old and new change places.
  await page.getByRole('button', { name: 'Swap old and new' }).click();
  await expect(app.$('.cmp-names b').first()).toHaveText('new.json');
  expect(await chips(app)).toEqual(['1 added', '1 removed', '2 changed']);
  await page.keyboard.press('n');
  await expect(app.$('.cmp-path')).toHaveText('$.big');
  expect(await sides(app)).toEqual(['12345678901234567891', '12345678901234567890']);

  // The open document was never touched, also when it is saved meanwhile, and comes back as it was.
  expect((await app.save('json')).bytes.toString()).toBe(old);
  await page.getByRole('button', { name: 'Close: Compare two files' }).click();
  await expect(app.$('#crumbs button').last()).toHaveText('town');
  await expect(app.$('#edited')).toBeHidden();
  await app.rest();
  expect((await app.where('$.people[1].town')).seen).toBe(true);
  await page.keyboard.press('s');
  expect(await app.source()).toBe(old);
});

test('the kinds filter the list, the steps and the colours', async ({ app, page }) => {
  await compare(app);
  await app.rest();
  const colours = () => page.evaluate(async () => {
    const pic = atlas.next('file');
    atlas.ask({ t: 'export', kind: 'png-all', scale: 1 });
    const image = await createImageBitmap((await pic).blob), pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
    pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, image.width, image.height), want = { added: [20, 128, 74], removed: [184, 50, 26], changed: [107, 70, 200] }, seen = {};
    for (let i = 0; i < data.length; i += 4) for (const [k, c] of Object.entries(want)) if (c.every((v, j) => Math.abs(v - data[i + j]) < 4)) seen[k] = true;
    return Object.keys(seen).sort();
  });
  expect(await colours()).toEqual(['added', 'changed', 'removed']);
  const chip = (name) => page.locator('.cmp-kinds').getByRole('button', { name });
  await chip('changed').click();
  await chip('added').click();
  await expect(chip('added')).toHaveAttribute('aria-pressed', 'false');
  await expect(app.$('.list-row')).toHaveCount(1);
  await expect(at(app)).toHaveText('1 difference');
  expect(await colours()).toEqual(['removed']);
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await expect(app.$('.cmp-path')).toHaveText("$['<img src=x>']");
});

test('how it compares can be chosen', async ({ app, page }) => {
  await compare(app, '{"n":1.50,"l":[{"id":1,"sku":"a","v":1},{"id":2,"sku":"b","v":2}]}', '{"n":1.5,"l":[{"id":2,"sku":"a","v":1},{"id":1,"sku":"b","v":2}]}');
  expect(await chips(app)).toEqual(['0 added', '0 removed', '4 changed']);
  await app.$('.cmp-more summary').click();
  await page.getByLabel('Match list items').selectOption('By sku');
  await expect.poll(() => chips(app)).toEqual(['0 added', '0 removed', '2 changed']);
  await app.$('.cmp-more summary').click();
  await expect(app.$('.cmp-options')).toContainText('Items are matched by sku in 1 list.');
  await page.getByLabel('1.0 and 1 are the same number').uncheck();
  await expect.poll(() => chips(app)).toEqual(['0 added', '0 removed', '3 changed']);
});

test('files dropped and text pasted reach the comparison', async ({ app, page }) => {
  await app.open('one.json', '{"a":1}');
  // Over a map one half of the page opens a file and the other compares it.
  const drop = async (all, x) => {
    const dataTransfer = await files(page, all);
    await page.dispatchEvent('body', 'dragenter', { dataTransfer, clientX: x });
    await page.dispatchEvent('body', 'dragover', { dataTransfer, clientX: x });
    const said = await app.$('#drop').textContent();
    await page.dispatchEvent('body', 'drop', { dataTransfer, clientX: x });
    return said;
  };
  expect(await drop([['two.json', '{"a":2}']], 1000)).toBe('OpenCompare with one.json');
  await done(app);
  expect(await chips(app)).toEqual(['0 added', '0 removed', '1 changed']);
  // With the panel open everything goes there: another file, a text, a file that is wrong.
  expect(await drop([['three.json', '{"a":1,"b":[]}']], 100)).toBe('Compare with one.json');
  await expect.poll(() => chips(app)).toEqual(['1 added', '0 removed', '0 changed']);
  await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '{ "a" : 1.0 }'); document.getElementById('map').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); });
  await expect(app.$('.tool-empty')).toContainText('Some numbers are only written differently.');
  await expect(app.$('#name')).toHaveText('one.json');
  await expect(app.$('#stats')).toContainText('2 values');
  await drop([['bad.json', '{\n"a":1,,}']], 100);
  await expect(app.$('#tool-error')).toContainText('bad.json could not be read. Line 2, column 7');
  await expect(app.$('#toggle-source')).toBeEnabled();
  // Two at once: the older one is the old one, in whatever order they come.
  await page.getByRole('button', { name: 'Close: Compare two files' }).click();
  await drop([['tuesday.json', '[1,2]', 2000], ['monday.json', '[1]', 1000]], 100);
  await done(app);
  expect(await app.$('.cmp-names b').allTextContents()).toEqual(['monday.json', 'tuesday.json']);
  expect(await chips(app)).toEqual(['1 added', '0 removed', '0 changed']);
  // Opening another document ends it.
  await app.open('next.json', '{"x":0}');
  await expect(app.$('#stats')).toContainText('2 values');
  await expect(app.$('.cmp-slot').first()).toContainText('next.json');
});

test('files of other formats are compared as the JSON they become', async ({ app }) => {
  // Lines on both sides, one of them broken, and an item more than the page shows without groups.
  const lines = (n, more = []) => [...Array.from({ length: n }, (_, i) => `{"id":${i},"n":${i}.0}`), ...more].join('\n');
  await app.open('monday.jsonl', lines(1200, ['{"id":', '{"id":5000}']));
  await app.page.keyboard.press('d');
  await second(app, 'tuesday.jsonl', lines(1201));
  await done(app);
  expect(await chips(app)).toEqual(['1 added', '1 removed', '0 changed']);
  await app.$('.cmp-more summary').click();
  await expect(app.$('.cmp-options')).toContainText('monday.jsonl is compared as one list, with an item for each line. 1 broken line is left out.');
  await app.$('.cmp-more summary').click();
  await app.page.keyboard.press('n');
  await expect(app.$('.cmp-path')).toHaveText('$[1200]');
  await app.page.getByRole('button', { name: 'Another file' }).click();
  await second(app, 'list.yaml', '- id: 1\n  n: 7\n');
  await expect.poll(() => chips(app)).toEqual(['0 added', '1,200 removed', '1 changed']);
});

test('starting with nothing open, and changing the document while the panel is there', async ({ app, page }) => {
  await page.keyboard.press('d');
  await second(app, 'a.json', '{"a":1}', 'Choose the old file');
  await second(app, 'b.json', '{"a":1}');
  await expect(app.$('.tool-empty')).toContainText('No differences');
  await app.edit('$.a', '5');
  await expect(app.$('#tool-stale')).toBeVisible();
  await page.getByRole('button', { name: 'Run again' }).click();
  await done(app);
  await expect.poll(() => chips(app)).toEqual(['0 added', '0 removed', '1 changed']);
  // The map of both cannot be changed, and undo does not reach the document behind it.
  await app.goTo('$.a');
  await app.$('#map').focus();
  await page.keyboard.press('Enter');
  await expect(app.$('#said')).toContainText('Close the tool to change the document.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(app.$('#inline')).toBeHidden();
  await page.getByRole('button', { name: 'Close: Compare two files' }).click();
  await expect(app.$('#edited')).toBeVisible();
  expect((await app.save('json')).bytes.toString()).toBe('{"a":5}');
});

test('two large files are compared while the page goes on', async ({ app, page }) => {
  test.setTimeout(120_000);
  const a = shop(26000, 5), d = JSON.parse(a), want = { added: 0, removed: 0, changed: 0 };
  let n = 0;
  for (const shelf of Object.values(d.shelves)) {
    shelf.items = shelf.items.flatMap((item) => {
      n++;
      if (n % 997 === 0) { want.removed++; return []; }
      if (n % 101 === 0) { item.price += 1; want.changed++; }
      if (n % 887 === 0) { want.added++; return [item, { id: 900000 + n, name: 'New', price: 1 }]; }
      return [item];
    });
  }
  await app.open('large.json', a);
  await page.keyboard.press('d');
  await expect(app.$('.cmp-choose')).toBeVisible();
  await page.evaluate(() => { globalThis.gaps = []; let last = performance.now(); const tick = () => { const now = performance.now(); gaps.push(now - last); last = now; globalThis.ticking = setTimeout(tick, 5); }; tick(); });
  await second(app, 'larger.json', JSON.stringify(d));
  await done(app);
  expect(await chips(app)).toEqual(Object.entries(want).map(([k, v]) => `${v} ${k}`));
  const longest = await page.evaluate(() => { clearTimeout(ticking); return Math.max(...gaps); });
  expect(longest, 'the page stood still').toBeLessThan(400);
  await page.keyboard.press('p');
  await expect(app.$('.list-row[aria-selected=true]')).toBeInViewport();
});

onPhone('on a phone the map stays in view above the sheet, and fingers reach everything', async ({ phone }) => {
  const { page } = phone;
  await phone.start();
  await phone.page.evaluate((t) => atlas.open(t, 'old.json'), old);
  await phone.rest();
  await phone.menu('tools');
  await phone.$('[data-act="tool:compare"]').tap();
  await phone.still('#tool');
  await checkTargets(phone, 'choosing', false);
  await second(phone, 'new.json', fresh);
  await done(phone);
  await phone.rest();
  await checkTargets(phone, 'half way', false);
  await page.getByRole('button', { name: 'Next difference' }).tap();
  await expect(at(phone)).toHaveText('1 of 4');
  await phone.rest('$.people[0]');
  const spot = await phone.where('$.people[0]'), sheet = await phone.$('#tool').boundingBox();
  expect(spot.y > 48 && spot.y + spot.h < sheet.y, 'the difference is above the sheet').toBe(true);
  await phone.tapAt('$.people[0].name');
  await expect(phone.$('.cmp-path')).toHaveText('$.people[0].name');
  await expect(at(phone)).toHaveText('1 of 4');
  await phone.$('#tool-size').tap();
  await phone.still('#tool');
  await phone.$('.cmp-more summary').tap();
  await checkTargets(phone, 'open', false);
});
