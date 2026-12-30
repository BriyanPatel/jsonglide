// JSON Lines: one value on each line, in files that are clean, broken, wrongly named and long.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const body = (app) => app.$('body');
const said = (app) => app.$('#tool-said');
const rows = (app) => app.$('#tool .list-row b');
const save = (app) => app.download(() => app.page.keyboard.press('ControlOrMeta+s'));

test('an edited file differs from the opened one only in that value @everywhere', async ({ app }) => {
  const text = '\ufeff{"id": 12345678901234567890, "n":1.500}\r\n\r\n{"id":2,"id":3\r\n  [true,"é"]  \r\n"last"';
  await app.open('events.jsonl', text);
  await expect(app.$('#origin')).toHaveText('JSON Lines 1');
  await expect(app.$('#stats')).toContainText('1 broken line');
  await expect(app.$('#said')).toHaveText('1 of 4 lines cannot be read. Click "JSON Lines" to see them.');
  await app.edit('$[1][0]', 'false', { as: 'json' });
  await expect(app.$('#edited')).toBeVisible();
  expect(await app.crumbs()).toEqual(['$', 'Line 4', '[0]']);
  const back = await save(app);
  expect([back.name, back.bytes.toString()]).toEqual(['events.jsonl', text.replace('true', 'false')]);
  await expect(app.$('#edited')).toBeHidden();
  // As a list it loses the broken line, so that is said first.
  await app.$('#save').click();
  await app.$('#save-json').click();
  await expect(app.$('#loss')).toContainText('1 line that cannot be read is left out.');
  const list = await app.download(() => app.$('#loss').getByRole('button', { name: 'Save anyway' }).click());
  expect([list.name, list.bytes.toString()]).toEqual(['events.json', '[\n{"id": 12345678901234567890, "n":1.500},\n[false,"é"],\n"last"\n]\n']);
});

test('the content decides when the name promises something else', async ({ app }) => {
  await app.open('export.json', '{"a":1}\n{"a":2}\n');
  await expect(app.$('#origin')).toHaveText('JSON Lines');
  await expect(app.$('#said')).toContainText('it is read as JSON Lines');
  expect((await app.save('json')).name).toBe('export-list.json');
  await app.open('server.log', 'starting\n{"a":1}\n');
  await expect(app.$('#origin')).toHaveText('JSON Lines 1');
  await app.open('one.jsonl', '[\n  1,\n  2\n]\n');
  await expect(app.$('#origin')).toBeHidden();
  await expect(app.$('#said')).toHaveText('one.jsonl is one JSON document, not JSON Lines.');
  await app.open('plain.json', '{"a":1}\n}', { state: 'refused' });
  await expect(app.$('#origin')).toBeHidden();
  await app.page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', '{"a":1}\n[2]'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true })); });
  await expect(app.$('#name')).toHaveText('pasted.jsonl');
});

test('a list becomes JSON Lines, every value as it was written', async ({ app }) => {
  await app.open('list.json', '[\n  {"a": 1.500, "a": "x y\\n"},\n  [ ],\n  -0\n]');
  const lines = await app.save('json-lines');
  expect([lines.name, lines.bytes.toString()]).toEqual(['list.jsonl', '{"a":1.500,"a":"x y\\n"}\n[]\n-0\n']);
});

test('broken lines are listed, shown in the source, and mended there', async ({ app }) => {
  await app.open('a.jsonl', '{"a":1}\n{"a":2\n\nnope\n{"a":5}\n');
  await app.$('#origin').click();
  await app.$('#origin-note').getByRole('button', { name: 'Show these lines' }).click();
  await expect(said(app)).toContainText('2 lines cannot be read.');
  await expect(rows(app)).toHaveText(['Line 2', 'Line 4']);
  await expect(app.$('#tool .list-row').first()).toContainText('The line ends before its value is closed');
  await app.$('#tool .list-row').nth(1).click();
  await expect(app.$('#source')).toBeVisible();
  await expect(app.$('#gutter .aim')).toHaveText('4');
  await expect(app.$('#gutter .bad')).toHaveText(['2', '4']);
  const go = async (line) => { await app.$('#line-number').fill(line); await app.$('#line-number').press('Enter'); };
  await go('5');
  await expect(app.$('#crumbs')).toHaveText('$/Line 5');
  await go('3');
  await expect(app.$('.line-note')).toHaveText('Line 3 is empty.');
  await go('99');
  await expect(app.$('.line-note')).toHaveText('The last line is 5.');
  // Mending one shortens the list.
  const second = await app.$('#gutter .bad').first().boundingBox();
  const code = await app.$('#code').boundingBox();
  await app.page.mouse.click(code.x + 200, second.y + second.height / 2);
  await app.page.keyboard.type('}');
  await expect(rows(app)).toHaveText(['Line 4']);
  await expect(app.$('#origin')).toHaveText('JSON Lines 1');
  // A new mistake is one like in JSON: the map keeps what it had until the line is whole again.
  await app.page.keyboard.press('Backspace');
  await expect(app.$('#notice-text')).toHaveText('The line ends before its value is closed');
  await expect(app.$('#notice-place')).toHaveText('Line 2, column 7. The map shows the last valid version.');
  await expect(app.$('#stats')).toContainText('4 cards');
  await app.page.keyboard.press('ControlOrMeta+z');
  await expect(app.$('#notice')).toBeHidden();
  // The tool is about lines, so it goes when JSON comes.
  app.page.once('dialog', (d) => d.accept());
  await app.open('b.json', '[1]');
  await expect(app.$('#tool')).toBeHidden();
  await app.$('#tools').click();
  await expect(app.$('#tools-menu [data-do="tool:lines"]')).toBeDisabled();
});

test('a file without a line that can be read says so, and bytes that are no text are kept', async ({ app }) => {
  await app.open('boot.log', 'up\ndown\n', { state: 'refused' });
  await expect(app.$('#refused-place')).toHaveText('Line 1, column 1 of boot.log');
  await expect(app.$('#refused-as').getByRole('button', { name: 'Read it as JSON' })).toBeVisible();
  const bytes = Buffer.concat([Buffer.from('{"a":1}\n"'), Buffer.from([0xff]), Buffer.from('"\n[2]\n')]);
  await app.open('raw.jsonl', bytes);
  await app.page.keyboard.press('s');
  await expect(app.$('#source-note')).toContainText('Some bytes of this file are not text');
  await expect(app.$('#code')).toBeHidden();
  // Taking the white space out goes over the bytes as they are, too.
  await app.$('#arrange').click();
  await expect(app.$('#arrange-menu [data-do=format]')).toBeDisabled();
  await app.$('#arrange-menu [data-do=minify]').click();
  await app.edit('$[0].a', '10', { as: 'json' });
  const back = await save(app);
  expect(back.bytes.equals(Buffer.concat([Buffer.from('{"a":10}\n"'), Buffer.from([0xff]), Buffer.from('"\n[2]\n')]))).toBe(true);
});

test('three hundred thousand lines open as a few groups, and any line is a step away', async ({ app }) => {
  test.slow();
  const total = 300_000;
  const text = Array.from({ length: total }, (_, i) => (i === 123_455 ? '{"n":' : `{"n":${i + 1},"level":"info","where":{"host":"web-${i % 7}"}}`)).join('\n') + '\n';
  await app.open('big.ndjson', text);
  await expect(app.$('#stats')).toContainText('31 of ');
  // Its head opens and closes a group.
  const group = await app.where('$');
  const click = () => app.page.mouse.click(group.x + 230 * group.zoom, group.y + 55 * group.zoom);
  await click();
  await expect(app.$('#stats')).toContainText('131 of ');
  await expect(app.$('#inspector')).toBeHidden();
  await app.page.waitForTimeout(400);
  await app.page.keyboard.press('1');
  await expect(app.$('#stats')).toContainText('31 of ');
  await app.page.keyboard.press('l');
  await expect(rows(app)).toHaveText(['Line 123,456']);
  await app.$('#line-number').fill('234567');
  await app.$('#line-number').press('Enter');
  await expect(app.$('#crumbs')).toHaveText('$/Line 234,567');
  await expect(app.$('#value')).toContainText('"n":234567,');
  await expect(app.$('#stats')).toContainText('231 of ');
  await app.$('#tool .list-row').click();
  await expect(app.$('#gutter .bad')).toHaveText('123456');
  await app.$('#tool-close').click();
  await app.goTo('$[299998].where.host');
  await app.edit('$[299998].where.host', 'db', { as: 'text' });
  const back = await save(app);
  const want = Buffer.from(text.replace(/web-\d("}}\n)$/, 'db$1'));
  expect(back.bytes.equals(want)).toBe(true);
  await app.$('#save').click();
  await app.$('#save-json').click();
  const list = JSON.parse((await app.download(() => app.$('#loss').getByRole('button', { name: 'Save anyway' }).click())).bytes);
  expect([list.length, list[123_455].n, list.at(-1).where.host]).toEqual([total - 1, 123_457, 'db']);
});

onPhone('on a phone the menu leads to the broken lines and back', async ({ phone }) => {
  await phone.start();
  await phone.open('a.jsonl', '{"a":1}\n{"a":2\n{"a":3}\n', { button: '#choose' });
  await expect(phone.$('#said')).toHaveText('1 of 3 lines cannot be read. The menu shows them.');
  await phone.menu();
  await checkTargets(phone, 'the menu');
  await phone.$('#more-origin button').tap();
  await expect(rows(phone)).toHaveText(['Line 2']);
  await phone.still('#tool');
  await checkTargets(phone, 'the lines');
  await phone.$('#tool .list-row').tap();
  await expect(phone.$('#gutter .aim')).toHaveText('2');
  await phone.$('#to-map').tap();
  await expect(rows(phone)).toBeVisible();
  await phone.$('#line-number').fill('3');
  await phone.$('#tool .line-form button').tap();
  await expect(phone.$('#crumbs')).toHaveText('$/Line 3');
});
