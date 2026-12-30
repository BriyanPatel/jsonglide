// CSV in the page: opening, reading in another way, saving with choices, a phone, and a large file.
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { expect, root, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const orders = 'order;zip;note\r\n1001;01234;"Leave at the door;\r\nring twice"\r\n1002;94110;\r\n';
const nested = '{"page":1,"items":[{"id":1,"at":{"city":"Lisbon"},"tags":["a","b"],"note":null},{"id":12345678901234567890,"at":{"city":"=cmd()"},"tags":[]}]}';

test('a CSV file opens, is read in another way, and goes back @everywhere', async ({ app }) => {
  await app.open('orders.csv', `\ufeff${orders}`);
  expect(JSON.parse(await app.source())).toEqual([{ order: 1001, zip: '01234', note: 'Leave at the door;\r\nring twice' }, { order: 1002, zip: '94110', note: '' }]);
  await expect(app.$('#said')).toContainText('orders.csv is CSV. The map shows it as JSON.');
  // The save key gives the same bytes, without a question.
  const same = await app.download(() => app.page.keyboard.press('ControlOrMeta+s'));
  expect([same.name, same.bytes.toString()]).toEqual(['orders.csv', `\ufeff${orders}`]);
  await app.$('#origin').click();
  await expect(app.$('#origin-note')).toContainText('2 rows and 3 columns, separated by semicolons. The first row gives the names.');
  await app.$('#origin-note').getByLabel('First row').selectOption('no');
  await expect(app.$('#stats')).toContainText('4 cards');
  expect((await app.source()).split('\n')[1]).toBe('  {"column1": "order", "column2": "zip", "column3": "note"},');
  // Both choices hold.
  await app.$('#origin').click();
  await app.$('#origin-note').getByLabel('Empty cells').selectOption('null');
  await expect.poll(() => app.source()).toContain('"column1": "1002", "column2": "94110", "column3": null');
});

test('saving a list of objects shows what is lost and lets one choose', async ({ app }) => {
  await app.open('shop.json', nested);
  await app.$('#save').click();
  await app.$('#save-menu [data-save=csv]').click();
  const box = app.$('#loss');
  await expect(box.locator('li')).toHaveCount(5);
  await expect(app.$('#loss-head')).toHaveText('id,at.city,tags,note\n1,Lisbon,"[""a"",""b""]",\n12345678901234567890,=cmd(),[],\n');
  // Each choice writes it again, and the field keeps the focus.
  await box.getByLabel('Nested values').selectOption('json');
  await expect(app.$('#loss-head')).toContainText('id,at,tags,note\n1,"{""city"":""Lisbon""}"');
  await expect(box.getByLabel('Put an apostrophe before formulas')).toHaveCount(0);
  await box.getByLabel('Nested values').focus();
  await box.getByLabel('Nested values').selectOption('all');
  await expect(app.$('#loss-head')).toContainText('id,at.city,tags,tags[0],tags[1],note');
  await expect(box.getByLabel('Nested values')).toBeFocused();
  await box.getByLabel('Put an apostrophe before formulas').check();
  await box.getByLabel('Separator').selectOption('\t');
  await expect(box).toContainText('1 cell begins like a formula and gets an apostrophe in front.');
  const file = await app.download(() => box.getByRole('button', { name: 'Save', exact: true }).click());
  expect([file.name, file.bytes.toString()]).toEqual(['shop.tsv', "id\tat.city\ttags\ttags[0]\ttags[1]\tnote\n1\tLisbon\t\ta\tb\t\n12345678901234567890\t'=cmd()\t[]\t\t\t\n"]);
  // What cannot be a table says so, and the choices stay.
  await app.open('wide.json', `[{"a":[${'1,'.repeat(17000)}1]}]`);
  await app.$('#save').click();
  await app.$('#save-menu [data-save=csv]').click();
  await box.getByLabel('Nested values').selectOption('all');
  await expect(app.$('#loss-error')).toContainText('more than 16,384 columns');
  await expect(app.$('#loss-save')).toBeDisabled();
  await box.getByLabel('Nested values').selectOption('objects');
  await expect(app.$('#loss-save')).toBeEnabled();
  await expect(app.$('#loss-error')).toBeEmpty();
  await app.page.keyboard.press('Escape');
  await expect(box).toBeHidden();
});

test('a quote that is never closed is shown, and the file can be read without quotes', async ({ app }) => {
  await app.open('bad.tsv', 'size\tname\n5\t"wide\n6\tb\n', { state: 'refused' });
  await expect(app.$('#refused-title')).toHaveText('This quote is never closed');
  await expect(app.$('#refused-place')).toHaveText('Line 2, column 3 of bad.tsv');
  await app.$('#refused-as').getByRole('button', { name: 'Read quotes as ordinary letters' }).click();
  await expect(app.$('body')).toHaveAttribute('data-state', 'map');
  expect(JSON.parse(await app.source())).toEqual([{ size: 5, name: '"wide' }, { size: 6, name: 'b' }]);
});

test('a text file that holds a table is recognised, and other text is not', async ({ app }) => {
  await app.open('export.txt', 'a\tb\n1\t2\n');
  await expect(app.$('#origin')).toBeVisible();
  await app.open('letter.txt', 'Dear all,\nsee you, soon\n', { state: 'refused' });
  await expect(app.$('#origin')).toBeHidden();
});

test('JSON Lines become a table, without the lines that cannot be read', async ({ app }) => {
  await app.open('log.jsonl', '{"at":1,"text":"a"}\nbroken\n{"at":2.50,"text":"b, c"}\n');
  await app.$('#save').click();
  await app.$('#save-menu [data-save=csv]').click();
  await expect(app.$('#loss-notes')).toContainText('1 line that cannot be read is left out.');
  const file = await app.download(() => app.$('#loss-save').click());
  expect([file.name, file.bytes.toString()]).toEqual(['log.csv', 'at,text\n1,a\n2.50,"b, c"\n']);
});

onPhone('on a phone the ways to read and to save are within reach', async ({ phone }) => {
  await phone.start();
  await phone.open('orders.csv', orders, { button: '#choose' });
  await phone.menu();
  await phone.$('#more-origin summary').tap();
  await phone.still('#more-menu');
  await checkTargets(phone, 'the menu', false);
  await phone.$('#more-origin').getByLabel('Numbers').selectOption('text');
  await expect(phone.$('#more-menu')).toBeHidden();
  await expect(phone.$('#said')).toContainText('orders.csv is CSV');
  await phone.$('#file').setInputFiles({ name: 'shop.json', mimeType: 'application/json', buffer: Buffer.from(nested) });
  await expect(phone.$('#name')).toHaveText('shop.json');
  await phone.rest();
  await phone.menu('save');
  await phone.$('#more-menu [data-act=csv]').tap();
  await expect(phone.$('#loss')).toBeVisible();
  await phone.still('#loss');
  await checkTargets(phone, 'the window for saving', false);
  const file = await phone.download(() => phone.$('#loss-save').tap());
  expect([file.name, file.bytes.toString().split('\n')[0]]).toEqual(['shop.csv', 'id,at.city,tags,note']);
});

test('a million rows of 100 MB open and are saved without holding up the page', async ({ app }) => {
  test.setTimeout(180_000);
  const folder = join(root, 'build/csv'), path = join(folder, 'large.csv');
  mkdirSync(folder, { recursive: true });
  const file = openSync(path, 'w');
  writeSync(file, 'id,name,zip,price,placed,note\n');
  for (let i = 0; i < 1e6;) {
    let text = '';
    for (const end = i + 1e5; i < end; i++) text += `${i},Customer number ${i},${String(i % 99999).padStart(5, '0')},${(i % 9973) / 100},2026-04-${String(i % 30 + 1).padStart(2, '0')},"Left at door ${i % 97}, rang ""twice"", nobody came out"\n`;
    writeSync(file, text);
  }
  closeSync(file);
  expect(statSync(path).size).toBeGreaterThan(9.5e7);
  // The longest time in which the page did nothing for others.
  await app.page.evaluate(() => { let last = performance.now(); globalThis.longest = 0; setInterval(() => { const now = performance.now(); globalThis.longest = Math.max(globalThis.longest, now - last); last = now; }, 10); });
  await app.open('large.csv', { path }, { state: null });
  await expect(app.$('#busy')).toContainText('CSV');
  await expect(app.$('#stats')).toContainText('1,000,001 cards', { timeout: 90_000 });
  await expect(app.$('#stats')).toContainText('7,000,001 values');
  const last = await app.where('$[999999].zip');
  expect(last.value).toBeGreaterThan(6.9e6);
  const back = await app.download(() => app.page.keyboard.press('ControlOrMeta+s'));
  expect(back.bytes.equals(readFileSync(path))).toBe(true);
  const longest = await app.page.evaluate(() => globalThis.longest);
  console.log(`the page was held up for ${longest.toFixed(0)} ms at most`);
  expect(longest).toBeLessThan(400);
  rmSync(folder, { recursive: true });
});
