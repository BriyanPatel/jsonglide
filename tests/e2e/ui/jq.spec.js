// jq in the page: typing runs it, the result goes to the map and to a file whole, and a filter
// without end never holds anything up.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const said = (app) => app.$('#tool-said');
const field = (app) => app.page.getByLabel('jq filter', { exact: true });
const result = (app) => app.$('.jq-out .tool-code');
const act = (app, name) => app.$('#tool-acts').getByRole('button', { name, exact: true });
const start = async (app) => { await app.$('#map').focus(); await app.page.keyboard.press('j'); await expect(field(app)).toBeFocused(); };
const users = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `User ${i}`, city: ['Rome', 'Oslo', 'Lima'][i % 3], price: i * 1.5 }));
const shop = `{"users":${JSON.stringify(users(9))},"big":12345678901234567890,"exact":1.500}`;

test('an example, a filter by hand, the map and a file @everywhere', async ({ app }) => {
  await app.open('shop.json', shop);
  await app.$('#tools').click();
  await app.$('#tools-menu').getByRole('menuitem', { name: 'Filter with jq' }).click();
  await app.$('#tool').getByRole('button', { name: 'How many are in “users” .users | length' }).click();
  await expect(result(app)).toHaveText('9');
  await expect(field(app)).toHaveValue('.users | length');
  await field(app).fill('.big, .exact, (.users[:2][] | .name)');
  await expect(result(app)).toHaveText('12345678901234567890\n1.500\n"User 0"\n"User 1"');
  await expect(said(app)).toHaveText('4 results, 45 bytes');
  await expect(app.$('.jq-notes')).toHaveText('1 number has more than 17 digits. jq passes it on as written, but rounds when it calculates.');
  await act(app, 'Show as a map').click();
  await expect(said(app)).toHaveText('4 results as one list on the map');
  await expect(app.$('#stats')).toContainText('5 values');
  // The map follows the filter from here on.
  await field(app).fill('{big, users: .users[:3]}');
  await expect(app.$('#stats')).toContainText('18 values');
  const file = await app.download(() => act(app, 'Save').click());
  expect(file.name).toBe('shop-jq.json');
  expect(file.bytes.toString()).toBe(`${JSON.stringify({ big: 'BIG', users: users(3) }, null, 2).replace('"BIG"', '12345678901234567890')}\n`);
  await act(app, 'Back to the document').click();
  await expect(app.$('#stats')).toContainText('49 values');
  await act(app, 'Show as a map').click();
  await act(app, 'Open as a document').click();
  await expect(app.$('#name')).toHaveText('shop-jq.json');
  expect(await app.source()).toContain('12345678901234567890');
});

test('a filter without end stops by hand, or makes way for the next one, and the page goes on', async ({ app, page }) => {
  await app.open('shop.json', shop);
  await start(app);
  await page.evaluate(() => { let last = performance.now(); globalThis.longest = 0; const tick = () => { const now = performance.now(); globalThis.longest = Math.max(globalThis.longest, now - last); last = now; setTimeout(tick, 5); }; tick(); });
  await field(app).fill('last(repeat(1))');
  await expect(app.$('#tool-busy')).toBeVisible();
  await app.$('#tool-stop').click();
  await expect(said(app)).toHaveText('Stopped');
  await expect(app.$('#tool-busy')).toBeHidden();
  await field(app).fill('def f: f; f');
  await expect(app.$('#tool-busy')).toBeVisible();
  await field(app).fill('.exact');
  await expect(result(app)).toHaveText('1.500');
  // One that gives results for ever is counted for a moment and shown as far as it goes.
  await field(app).fill('repeat(1)');
  await expect(said(app)).toHaveText(/^More than [\d,]+ results$/);
  await expect(app.$('.tool-cut')).toContainText('perhaps without end');
  // One that eats the memory ends jq and nothing else.
  await field(app).fill('[range(1e9)]');
  await expect(app.$('.jq-trouble')).toContainText('jq has used all the memory it may have here', { timeout: 30_000 });
  await field(app).fill('.exact');
  await expect(result(app)).toHaveText('1.500');
  expect(await page.evaluate(() => globalThis.longest)).toBeLessThan(400);
});

test('mistakes are told in the words of jq with a hint, and what was there stays', async ({ app, page }) => {
  await app.open('sly.json', '{"<img src=x onerror=alert(1)>":"<b>bold</b>","list":[{"a":1}]}');
  await start(app);
  await field(app).fill('.');
  await expect(result(app)).toContainText('<b>bold</b>');
  await expect(app.$('#tool-body img, #tool-body b')).toHaveCount(0);
  await field(app).fill('.list[');
  await expect(app.$('.jq-trouble')).toContainText('syntax error, unexpected end of file');
  await expect(app.$('.jq-trouble')).toContainText('The filter ends too early.');
  await expect(result(app)).toContainText('<b>bold</b>');
  await expect(app.$('.jq-out')).toHaveAttribute('aria-busy', 'true');
  await field(app).fill('.list | .a');
  await expect(app.$('.jq-trouble')).toHaveText('Cannot index array with string ("a")Here is a list, and .a is in its items. Take them out first: .[] | .a');
  await field(app).fill('.list[] | .a, error("late")');
  await expect(result(app)).toHaveText('1');
  await expect(app.$('.jq-trouble')).toHaveText('late');
  await field(app).fill('.list[] | select(.a > 1)');
  await expect(app.$('.tool-empty')).toContainText('Nothing came out');
  // Escape leaves, and the keys of the map work again.
  await field(app).press('Escape');
  await expect(app.$('#tool')).toBeHidden();
  await page.keyboard.press('j');
  await expect(field(app)).toBeFocused();
});

test('filters used before come back with the arrow keys, also another day, until they are forgotten', async ({ app, page }) => {
  await app.open('shop.json', shop);
  await start(app);
  for (const f of ['.big', '.users[0].name']) { await field(app).fill(f); await field(app).press('Enter'); await expect(said(app)).toContainText('1 result'); await expect(result(app)).not.toHaveText(''); }
  await expect(result(app)).toHaveText('"User 0"');
  await app.start();
  await app.open('shop.json', shop);
  await start(app);
  await field(app).fill('.dra');
  await field(app).press('ArrowUp');
  await expect(field(app)).toHaveValue('.users[0].name');
  await field(app).press('ArrowUp');
  await expect(field(app)).toHaveValue('.big');
  await expect(result(app)).toHaveText('12345678901234567890');
  await field(app).press('ArrowDown');
  await field(app).press('ArrowDown');
  await expect(field(app)).toHaveValue('.dra');
  await app.$('#tool').getByRole('button', { name: 'Examples' }).click();
  await expect(app.$('.jq-pick h3')).toHaveText(['From this document', 'Used before']);
  await app.$('#tool').getByRole('button', { name: 'Forget them' }).click();
  await expect(app.$('.jq-pick h3')).toHaveText(['From this document']);
  expect(await page.evaluate(() => localStorage.getItem('atlas.jq-used'))).toBe('[]');
});

test('the result follows edits, another file and the choice for JSON Lines', async ({ app }) => {
  await app.open('a.json', '{"n":1,"n":2,"m":1e5}');
  await start(app);
  await field(app).fill('.m + 1');
  await expect(result(app)).toHaveText('100001');
  await expect(app.$('.jq-notes summary')).toHaveText('jq changes 2 things in this document');
  await expect(app.$('.jq-notes')).toContainText('1 repeated key is left out');
  await app.edit('$.m', '7', { as: 'json' });
  await expect(result(app)).toHaveText('8');
  await app.$('#map').focus();
  await app.page.keyboard.press('ControlOrMeta+z');
  await expect(result(app)).toHaveText('100001');
  app.page.once('dialog', (d) => d.accept()); // the changes to a.json are not saved
  await app.open('log.jsonl', '{"m":1}\n{"m":\n{"m":2.50}\n"x"\n');
  await expect(result(app)).toHaveText('2\n3.5');
  await expect(app.$('.jq-trouble')).toContainText('at $[2]');
  await field(app).fill('map(.m?)');
  await app.page.getByLabel('What the filter runs on').selectOption({ label: 'On all lines as a list (-s)' });
  await app.page.getByText('One line').click();
  await expect(result(app)).toHaveText('[1,2.50]');
  await app.click('$[1].m');
  await app.$('#tool').getByRole('button', { name: 'Examples' }).click();
  await expect(app.$('.jq-example').first()).toHaveText('The value selected on the map.m');
});

test('a large document: the start is shown, everything is saved and drawn', async ({ app }) => {
  test.setTimeout(90_000);
  const all = users(150_000);
  await app.open('large.json', JSON.stringify({ users: all }));
  await start(app);
  await field(app).fill('.users[] | {id, name, more: [.city, .city, .city, .city]}');
  await expect(said(app)).toHaveText('150,000 results', { timeout: 40_000 });
  await expect(app.$('.tool-cut')).toHaveText('The first 300,000 letters are shown. Copy, Save and the map take all.');
  await app.page.getByText('One line').click();
  await expect(result(app)).toContainText('{"id":1,"name":"User 0","more":["Rome","Rome","Rome","Rome"]}', { timeout: 20_000 });
  const file = await app.download(() => act(app, 'Save').click());
  expect(file.name).toBe('large-jq.jsonl');
  expect(file.bytes.toString() === all.map(({ id, name, city }) => `${JSON.stringify({ id, name, more: [city, city, city, city] })}\n`).join('')).toBe(true);
  await act(app, 'Show as a map').click();
  await expect(said(app)).toHaveText('150,000 results as one list on the map', { timeout: 40_000 });
  await expect(app.$('#stats')).toContainText('1,200,001 values');
});

onPhone('on a phone the filter, the result and the buttons fit, and too large a file is refused', async ({ phone }) => {
  await phone.start();
  await phone.open('shop.json', shop, { button: '#choose' });
  await phone.menu('tools');
  await phone.$('#more-menu [data-act="tool:jq"]').tap();
  await expect(phone.$('.jq-example').first()).toBeVisible();
  await phone.still('#tool');
  await checkTargets(phone, 'examples', false);
  await phone.$('.jq-example').nth(1).tap();
  await expect(said(phone)).toContainText('9 results');
  await checkTargets(phone, 'result', false);
  await act(phone, 'Show as a map').tap();
  await expect(said(phone)).toHaveText('9 results as one list on the map');
  await act(phone, 'Back').tap();
  await expect(act(phone, 'Show as a map')).toBeVisible();
  await phone.$('#tool-close').tap();
  await phone.menu();
  await phone.open('huge.json', `["${'a'.repeat(41e6)}"]`, { button: '#more-menu [data-act=open]' });
  await phone.menu('tools');
  await phone.$('#more-menu [data-act="tool:jq"]').tap();
  await expect(phone.$('.tool-empty')).toContainText('This document is too large for jq here');
  await expect(field(phone)).toBeHidden();
});
