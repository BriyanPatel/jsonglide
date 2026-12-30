// The tree and the table in the page, with mouse, keys and fingers. That the core orders and finds
// rows rightly is tested in core/views.spec.js; here it is about what a person sees and does.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const go = async (app, name) => { await app.$('#views').getByText(name).click(); await expect(app.$(name === 'Tree' ? '.tree-row .key' : '.grid-row .cell').first()).toBeVisible(); };
const row = (app, name) => app.$('.tree-row:visible').filter({ has: app.page.locator('.key', { hasText: new RegExp(`^${name.replace(/[[\]$]/g, '\\$&')}$`) }) });
const names = (app) => app.$('.tree-row:visible').evaluateAll((all) => all.sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y).map((r) => r.querySelector('.key').textContent));
const column = (app, c) => app.$('.grid-row:visible').evaluateAll((all, c) => all.sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y).map((r) => r.querySelector(`[data-col="${c}"]`)?.textContent ?? null), c);
const cell = (app, r, c) => app.$(`#cell-${r}-${c}`);
const head = (app, name) => app.$('.grid-head [role=columnheader]').filter({ hasText: new RegExp(`^${name}`) });
const chosen = (app) => app.$('.grid [aria-selected=true]');
const crew = { ship: 'Aurora', crew: [{ name: 'Mia', age: 31, id: 'big' }, { name: 'Abe', age: 7 }, { name: 'zoe', age: 120, tags: ['x', 'needle'] }, { name: 'Bo', age: null }], ports: { a: { lat: 1, lon: 2 }, b: { lat: 3, lon: 4 } } };
const text = JSON.stringify(crew).replace('"big"', '12345678901234567890');

test('the tree folds, moves with the keys, edits and undoes, and keeps its state over a look at the map @everywhere', async ({ app, page }) => {
  await app.open('crew.json', text);
  await app.click('$.crew');
  await page.keyboard.press('v');
  await expect(row(app, 'crew')).toHaveAttribute('aria-selected', 'true');
  // Closed, it says what is in it.
  await page.keyboard.press('ArrowLeft');
  await expect(row(app, 'crew')).toHaveAttribute('aria-expanded', 'false');
  await expect(row(app, 'crew')).toContainText('[4]');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => app.crumbs()).toEqual(['$', 'crew', '[0]']);
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => app.crumbs()).toEqual(['$', 'crew', '[0]', 'age']);
  await page.keyboard.press('Enter');
  await expect(app.$('#inline-text')).toHaveValue('31');
  // The field lies on the value.
  const [field, value] = [await app.$('#inline').boundingBox(), await row(app, 'age').first().locator('.value').boundingBox()];
  expect(Math.abs(field.x - value.x)).toBeLessThan(20);
  expect(Math.abs(field.y - value.y)).toBeLessThan(20);
  await app.$('#inline-text').fill('31.50');
  await page.keyboard.press('Enter');
  await expect(row(app, 'age').first()).toContainText('31.50');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(row(app, 'age').first()).toHaveText(/31$/);
  // Up to the parent. Closing around the selected value selects the branch.
  await page.keyboard.press('ArrowDown');
  await row(app, 'crew').locator('.turn').click();
  await expect(row(app, 'crew')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => app.crumbs()).toEqual(['$', 'crew']);
  // The map shows the same value, and the tree is as it was.
  await app.$('#fold').click();
  await expect(app.$('#stage')).toBeHidden();
  await expect.poll(async () => (await app.where('$.crew')).seen).toBe(true);
  await page.keyboard.press('v');
  await expect(row(app, 'crew')).toHaveAttribute('aria-expanded', 'false');
  // A search opens what hides the result.
  await app.$('#query').fill('needle');
  await expect(app.$('.tree-row[data-hit=now]')).toContainText('needle');
  await expect(app.$('.tree-row[aria-selected=true]')).toContainText('needle');
  await app.$('#query').press('Escape');
  await page.keyboard.press('1');
  await expect.poll(() => names(app)).toEqual(['$', 'ship', 'crew', 'ports']);
});

test('the table sorts, filters and edits without changing what nobody touched @everywhere', async ({ app, page }) => {
  await app.open('crew.json', text);
  await go(app, 'Table');
  await expect(app.$('.which')).toHaveText('$.crew');
  await expect(app.$('.table-bar .size')).toHaveText('4 rows, 4 columns');
  expect(await column(app, 1)).toEqual(['31', '7', '120', 'null']);
  expect(await column(app, 2)).toEqual(['12345678901234567890', '', '', '']);
  await head(app, 'age').click();
  await expect(head(app, 'age')).toHaveAttribute('aria-sort', 'ascending');
  await expect.poll(() => column(app, 0)).toEqual(['Abe', 'Mia', 'zoe', 'Bo']);
  await head(app, 'age').click();
  await expect.poll(() => column(app, 0)).toEqual(['Bo', 'zoe', 'Mia', 'Abe']);
  await head(app, 'name').click();
  await expect.poll(() => column(app, 0)).toEqual(['Abe', 'Bo', 'Mia', 'zoe']);
  // Only one column, with a comparison.
  await head(app, 'age').hover();
  await head(app, 'age').locator('.more').click();
  await page.getByRole('menuitem', { name: 'Filter by this column' }).click();
  await page.keyboard.type('> 10');
  await expect(app.$('.table-bar .size')).toHaveText('2 of 4 rows, 4 columns');
  await expect.poll(() => column(app, 0)).toEqual(['Mia', 'zoe']);
  // An edit here is an edit of the document. The row stays where the hand is.
  await cell(app, 0, 1).dblclick();
  await expect(app.$('#inline-text')).toHaveValue('31');
  await app.$('#inline-text').fill('3');
  await page.keyboard.press('Enter');
  await expect(cell(app, 0, 1)).toHaveText('3');
  await expect(app.$('.table-note')).toContainText('since the rows were sorted and filtered');
  await app.$('.table-note button').click();
  await expect.poll(() => column(app, 0)).toEqual(['zoe']);
  await app.$('.sieve button').click();
  await expect.poll(() => column(app, 1)).toEqual(['7', 'null', '3', '120']);
  const { bytes } = await app.save('json');
  expect(bytes.toString()).toBe(text.replace('"age":31', '"age":3'));
  await app.$('.grid').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => column(app, 1)).toEqual(['7', 'null', '31', '120']);
});

test('a double click counts when the row is drawn again between press and release @everywhere', async ({ app, page }) => {
  await app.open('crew.json', text);
  await go(app, 'Table');
  await expect.poll(() => column(app, 1)).toEqual(['31', '7', '120', 'null']);
  const { x, y, width, height } = await cell(app, 0, 1).boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.down({ clickCount: 2 });
  await app.$('.grid').evaluate((box) => { Object.defineProperty(box, 'scrollLeft', { value: 1 }); box.dispatchEvent(new Event('scroll')); });
  await page.mouse.up({ clickCount: 2 });
  await expect(app.$('#inline-text')).toHaveValue('31');
});

test('the table follows the selected value and search, into other lists and back', async ({ app, page }) => {
  await app.open('crew.json', text);
  await app.click('$.ports.b');
  await go(app, 'Table');
  await expect(app.$('.which')).toHaveText('$.ports');
  await expect(chosen(app)).toHaveText('b');
  await expect(chosen(app)).toHaveAttribute('role', 'rowheader');
  await app.$('#query').fill('needle');
  await expect(app.$('.which')).toHaveText('$.crew');
  await expect(chosen(app)).toHaveAttribute('id', 'cell-2-3');
  await expect(chosen(app).getByRole('img', { name: 'Search results inside' })).toBeVisible();
  await app.$('#query').press('Escape');
  // A list in a cell opens as a table of its own, and the way back is one key.
  await page.keyboard.press('Enter');
  await expect(app.$('.which')).toHaveText('$.crew[2].tags');
  await expect.poll(() => column(app, 0)).toEqual(['x', 'needle']);
  await app.$('.grid').press('Backspace');
  await expect(app.$('.which')).toHaveText('$.crew');
  await expect(chosen(app)).toHaveAttribute('id', 'cell-2-3');
  // Over the map and back: the same table, the same order, the same place.
  await head(app, 'name').click();
  await expect(chosen(app)).toHaveAttribute('id', 'cell-3-3');
  await page.keyboard.press('v');
  await expect(app.$('#stage')).toBeHidden();
  await app.click('$.crew[1].name');
  await go(app, 'Table');
  await expect(head(app, 'name')).toHaveAttribute('aria-sort', 'ascending');
  await expect(chosen(app)).toHaveText('Abe');
  // Hidden by the filter it says so, and offers a way out.
  await app.$('.sieve input').fill('zoe');
  await expect(app.$('.table-note')).toContainText('hides the selected row');
  await app.$('.table-note button').click();
  await expect(chosen(app)).toHaveText('Abe');
  await app.$('.which').click();
  await expect(page.getByRole('menu', { name: 'Lists' })).toContainText('$.ports2 rows');
  await page.keyboard.press('Escape');
  await expect(app.$('.which')).toBeFocused();
});

test('the table is worked by keys alone, and reads out where it is', async ({ app, page }) => {
  await app.open('crew.json', text);
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(app.$('.grid')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(app.$('.grid')).toHaveAttribute('aria-activedescendant', 'cell-0-0');
  for (const k of ['ArrowRight', 'ArrowDown', 'ArrowRight']) await page.keyboard.press(k);
  // There is no id in this row, so there is nothing to change.
  await expect(chosen(app)).toHaveAttribute('id', 'cell-1-2');
  await page.keyboard.press('Enter');
  await expect(app.$('#said')).toHaveText('This row has no id');
  await expect(app.$('#inline')).toBeHidden();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(app.$('.grid')).toHaveAttribute('aria-activedescendant', 'cell--1-2');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemradio', { name: 'As in the document' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(app.$('.grid')).toBeFocused();
  await expect(head(app, 'id')).toHaveAttribute('aria-sort', 'descending');
  await page.keyboard.press('ControlOrMeta+End');
  await expect(app.$('.grid')).toHaveAttribute('aria-activedescendant', 'cell-3-3');
  await page.keyboard.press('Escape');
  await expect(app.$('#inspector')).toBeHidden();
});

test('typing in the source reaches both, also when values move and while it is broken', async ({ app, page }) => {
  await app.open('crew.json', text);
  await app.$('#toggle-source').click();
  await go(app, 'Table');
  await head(app, 'name').click();
  await expect.poll(() => column(app, 0)).toEqual(['Abe', 'Bo', 'Mia', 'zoe']);
  const type = async (now) => { await app.$('#code').press('ControlOrMeta+a'); await page.keyboard.insertText(now); };
  await type(text.slice(0, -1));
  await expect(app.$('#notice')).toBeVisible();
  expect(await column(app, 0)).toEqual(['Abe', 'Bo', 'Mia', 'zoe']);
  // A new key in front gives every value another number, and there is one more row.
  await type(text.replace('{', '{"first":[1,2,3],').replace('{"name":"Bo"', '{"name":"Cy"},{"name":"Bo"'));
  await expect(app.$('#notice')).toBeHidden();
  await expect.poll(() => column(app, 0)).toEqual(['Abe', 'Bo', 'Cy', 'Mia', 'zoe']);
  await go(app, 'Tree');
  await expect.poll(() => names(app).then((all) => all.slice(0, 3))).toEqual(['$', 'first', '[0]']);
  await go(app, 'Table');
  await type('{"only":"text"}');
  await expect(app.$('#stage')).toContainText('There is no list for a table here');
  await app.$('#stage').getByRole('button', { name: 'Show the tree' }).click();
  await expect.poll(() => names(app)).toEqual(['$', 'only']);
});

test('marks of a tool are seen in the tree and the table, also from outside a closed branch', async ({ app }) => {
  const users = Array.from({ length: 40 }, (_, i) => ({ id: i, name: `User ${i}`, mail: `u${i}@example.com`, age: i === 9 ? 'old' : 30 + i }));
  await app.open('users.json', JSON.stringify({ users }));
  await app.$('#tools').click();
  await app.$('[data-do="tool:odd-ones"]').click();
  const place = app.$('#tool').getByRole('button', { name: '$.users[9].age' });
  await expect(place).toBeVisible();
  await go(app, 'Table');
  await expect(cell(app, 9, 3)).toHaveAttribute('data-mark', 'attention');
  await expect(cell(app, 9, 3).getByRole('img', { name: 'Look here' })).toBeVisible();
  await go(app, 'Tree');
  await app.$('#map').press('1');
  await expect(row(app, 'users').getByRole('img', { name: 'Inside: look here' })).toBeVisible();
  await place.click();
  await expect(app.$('.tree-row[aria-selected=true]')).toHaveAttribute('data-mark', 'attention');
  await app.$('#tool-close').click();
  await expect(app.$('.tree-row[data-mark]')).toHaveCount(0);
});

test('hundreds of thousands of rows and thousands of columns are only made where one looks', async ({ app, page }) => {
  const rows = Array.from({ length: 300_000 }, (_, i) => `{"n":${i},"m":${300_000 - i}}`);
  rows[5] = `{${Array.from({ length: 3000 }, (_, k) => `"c${k}":${k}`)}}`;
  await app.open('many.json', `[${rows}]`);
  await go(app, 'Table');
  await cell(app, 0, 0).click();
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  await expect(cell(app, 299_999, 0)).toHaveText('299999');
  // A movement by the wheel is a movement by rows, though the page cannot be as high as they are.
  // Cells are made anew when more is known, so asking one for its place may have to wait for the next.
  const place = async () => { let box; await expect.poll(async () => (box = await cell(app, 299_990, 0).boundingBox())).not.toBeNull(); return box.y; };
  const y = await place();
  await app.$('.grid').hover();
  await page.mouse.wheel(0, -280);
  await expect.poll(async () => Math.round(await place() - y)).toBe(280);
  await page.waitForTimeout(400);
  expect(Math.round(await place() - y), 'at rest').toBe(280);
  await page.keyboard.press('ControlOrMeta+ArrowUp');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ControlOrMeta+ArrowRight');
  await expect(cell(app, 5, 3001)).toHaveText('2999');
  expect(await app.$('.grid .cell').count()).toBeLessThan(900);
  await head(app, 'c2999').click();
  await expect(cell(app, 0, 3001)).toHaveText('2999');
  await go(app, 'Tree');
  await app.$('.tree').focus();
  await page.keyboard.press('9');
  await page.keyboard.press('End');
  await expect(app.$('.tree-row[aria-selected=true]')).toHaveText('m1');
  expect(await app.$('.tree-row').count()).toBeLessThan(80);
});

test('columns get wider by hand, and a repeated key has a column of its own', async ({ app, page }) => {
  await app.open('twice.json', '[{"a":1,"a":2,"b":"a text that is far longer than what its column shows, so somebody makes it wider"},{"a":3}]');
  await go(app, 'Table');
  await expect(head(app, 'a').nth(1)).toHaveText('aagain');
  expect([await column(app, 0), await column(app, 1)]).toEqual([['1', '3'], ['2', '']]);
  const before = await head(app, 'b').boundingBox();
  await page.mouse.move(before.x + before.width - 3, before.y + 10);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width + 97, before.y + 10, { steps: 4 });
  await page.mouse.up();
  expect(Math.round((await head(app, 'b').boundingBox()).width - before.width)).toBe(100);
  await expect(head(app, 'b'), 'and it is not sorted by that').toHaveAttribute('aria-sort', 'none');
  await app.$('.grid-head [data-col="2"] .edge').dblclick();
  await expect.poll(() => cell(app, 0, 2).evaluate((c) => c.firstChild.scrollWidth <= c.firstChild.clientWidth)).toBe(true);
});

onPhone('both are good on a phone: large targets, taps and the details', async ({ phone }) => {
  await phone.start();
  await phone.open('crew.json', text, { button: '#choose' });
  await phone.menu();
  await phone.$('#more-views').getByText('Table').tap();
  await expect(cell(phone, 0, 0)).toBeVisible();
  await expect(phone.$('#more-menu')).toBeHidden();
  await checkTargets(phone, 'table');
  await head(phone, 'age').tap();
  await expect(phone.page.getByRole('menu', { name: 'Column age' })).toBeVisible();
  await phone.still('.kit-menu');
  await checkTargets(phone, 'menu of a column');
  await phone.page.getByRole('menuitemradio', { name: 'Smallest first' }).tap();
  await expect.poll(() => column(phone, 0)).toEqual(['Abe', 'Mia', 'zoe', 'Bo']);
  // Two taps edit, also when the first brings up the details.
  await phone.$('#details').tap();
  await cell(phone, 3, 0).tap();
  await cell(phone, 3, 0).tap();
  await expect(phone.$('#inline-text')).toHaveValue('Bo');
  await phone.$('#inline-text').fill('Bob');
  await phone.$('#inline [type=submit]').tap();
  await expect(cell(phone, 3, 0)).toHaveText('Bob');
  await expect(phone.$('#inspector')).toBeVisible();
  await phone.still('#inspector');
  // Nothing lies under the details, and the chosen row is still in sight.
  const [card, stage, mine] = [await phone.$('#inspector').boundingBox(), await phone.$('#stage').boundingBox(), await cell(phone, 3, 0).boundingBox()];
  expect(stage.y + stage.height).toBeLessThanOrEqual(card.y + 1);
  expect(mine.y + mine.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
  await checkTargets(phone, 'details');
  await phone.menu();
  await phone.$('#more-views').getByText('Tree').tap();
  await expect(phone.$('.tree-row[aria-selected=true]')).toContainText('Bob');
  await expect(phone.$('#more-menu')).toBeHidden();
  await checkTargets(phone, 'tree');
  await row(phone, '[3]').locator('.turn').tap();
  await expect(row(phone, '[3]')).toHaveAttribute('aria-expanded', 'false');
});
