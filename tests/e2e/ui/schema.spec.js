// "JSON Schema" in the page: faults lead to their places, mending them clears them, what is missing
// can be given, and a made schema can be saved and used.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const said = (app) => app.$('#tool-said');
const rows = (app) => app.$('#tool .list-row');
const doc = JSON.stringify({ shop: 'Corner', items: [{ id: 1, name: 'Tea', price: 2.5 }, { id: 2, name: '', price: '3.10' }, { id: 3, price: 4 }, { id: 4, name: '', price: 5 }] });
const schema = JSON.stringify({ $schema: 'http://json-schema.org/draft-07/schema#', properties: { items: { items: { required: ['id', 'name', 'price'], properties: { name: { minLength: 1 }, price: { type: 'number', description: 'In euro. <img src=x onerror=alert(1)>' } } } } } });
const begin = async (app) => { await app.$('#map').focus(); await app.page.keyboard.press('k'); await expect(app.$('#tool')).toBeVisible(); };
async function give(app, name, text, button = 'Open a schema') {
  const choosing = app.page.waitForEvent('filechooser');
  await app.$('#tool').getByRole('button', { name: button }).click();
  await (await choosing).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
}
// A file that a hand lets go of over the page.
const drop = (app, name, text) => app.page.evaluate(([name, text]) => { const dataTransfer = new DataTransfer(); dataTransfer.items.add(new File([text], name)); for (const type of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer })); }, [name, text]);

test('faults lead to their places, one rule can be picked, and mending clears them @everywhere', async ({ app }) => {
  await app.open('shop.json', doc);
  await app.$('#tools').click();
  await app.$('#tools-menu').getByRole('menuitem', { name: 'JSON Schema' }).click();
  await give(app, 'shop.schema.json', schema);
  await expect(said(app)).toHaveText('4 faults in 18 values.');
  await expect(rows(app).locator('.list-text')).toHaveText(['$.items[1].namemust have 1 letter or more, but has 0', '$.items[1].pricemust be a number, but is the text "3.10"', '$.items[2]has no "name"', '$.items[3].namemust have 1 letter or more, but has 0']);
  await rows(app).nth(1).click();
  await expect.poll(() => app.crumbs()).toEqual(['$', 'items', '[1]', 'price']);
  await expect(app.$('.sch-now')).toContainText('The schema says: In euro. <img src=x onerror=alert(1)>');
  await expect(app.$('.sch-now')).toContainText('Rule #/properties/items/items/properties/price/type');
  await app.$('#tool').getByLabel('Show the faults of one rule').selectOption({ label: 'name: minLength 1 (2)' });
  await expect(rows(app)).toHaveCount(2);
  await app.$('#tool .list').press('End');
  await expect.poll(() => app.crumbs()).toEqual(['$', 'items', '[3]', 'name']);
  // Mended on the map, it is checked again by itself.
  await app.edit('$.items[1].price', '3.10', { as: 'json' });
  await expect(said(app)).toHaveText('3 faults in 18 values.');
  await app.edit('$.items[1].name', 'Jam');
  await expect(said(app)).toHaveText('2 faults in 18 values.');
});

test('what a schema lacks can be given, and mistakes in it are told', async ({ app }) => {
  await app.open('a.json', '{"$schema":"https://example.com/my.json","size":"big","when":"soon"}');
  await begin(app);
  await expect(app.$('.sch-hint')).toContainText('This document names its schema: https://example.com/my.json. JSONGlide does not fetch it.');
  await drop(app, 'broken.json', '{"type": "object",\n"properties" {}}');
  await expect(app.$('#tool-error')).toHaveText('The schema is not JSON. Line 2, column 14: a colon should be here');
  await app.$('#tool').getByRole('button', { name: 'Choose another schema' }).click();
  await app.$('#tool textarea').fill('{"$defs":{"d":{"type":"dat"}},"properties":{"size":{"$ref":"sizes.json"},"when":{"format":"date"}}}');
  await app.$('#tool').getByRole('button', { name: 'Check with it' }).click();
  await expect(app.$('.sch-note')).toHaveText([/^1 schema that it refers to is not here, and nothing is fetched.*sizes\.json/, /^The schema itself has 1 mistake.*#\/\$defs\/d\/type must be one of null, boolean/]);
  await expect(rows(app)).toHaveText([/\$\.whenmust be a date/]);
  await give(app, 'sizes.json', '{"enum":["S","M"]}', 'Open the file of sizes.json');
  await expect(rows(app)).toHaveText([/\$\.sizemust be "S" or "M", but is "big"/, /\$\.when/]);
  await app.$('#tool summary').click();
  await app.$('#tool').getByLabel('Check formats').uncheck();
  await expect(said(app)).toHaveText('1 fault in 4 values.');
  // Another document dropped now is a document, and is checked at once. A schema is a schema.
  await drop(app, 'b.json', '{"size":"M"}');
  await expect(app.$('#name')).toHaveText('b.json');
  await expect(said(app)).toHaveText('No faults in what could be checked.');
  await drop(app, 'other.json', '{"$schema":"https://json-schema.org/draft/2020-12/schema","required":["id"]}');
  await expect(rows(app)).toHaveText([/\$has no "id"/]);
});

test('a schema made from the document can be saved, used, and checked itself', async ({ app }) => {
  await app.open('shop.json', doc);
  await begin(app);
  await app.$('#tool').getByRole('button', { name: 'Make a schema' }).click();
  await expect(app.$('.tool-code')).toContainText('"required": ["id", "price"]');
  await app.$('#tool').getByLabel('Require what is always there').uncheck();
  await expect(app.$('.tool-code')).not.toContainText('required');
  await app.$('#tool').getByLabel('Allow other keys').uncheck();
  await expect(app.$('.tool-code')).toContainText('"additionalProperties": false');
  const file = await app.download(() => app.$('#tool-acts').getByRole('button', { name: 'Save' }).click());
  expect(file.name).toBe('shop.schema.json');
  expect(JSON.parse(file.bytes).properties.items.items.properties.price).toEqual({ type: ['string', 'number'] });
  await app.$('#tool-acts').getByRole('button', { name: 'Check with it' }).click();
  await expect(said(app)).toHaveText('It fits the schema. 18 values checked.');
  await app.open('other.json', '{"shop":1,"more":2}');
  await expect(rows(app)).toHaveText([/\$\.shopmust be text, but is 1/, /\$\.morehas a key that the schema does not allow here/]);
  // The schema as a document, by the rules for schemas.
  await app.open('mine.json', JSON.stringify({ $schema: 'http://json-schema.org/draft-07/schema#', properties: { a: { minLength: -1 } } }));
  await app.$('#tool').getByRole('button', { name: 'Choose another schema' }).click();
  await app.$('#tool').getByRole('button', { name: 'Check it by the rules of draft 7' }).click();
  await expect(rows(app)).toHaveText([/\$\.properties\.a\.minLengthmust be 0 or more, but is -1/]);
});

test('a million values and a pattern made to hang: the page goes on, and it can be stopped', async ({ app, page }) => {
  test.setTimeout(90_000);
  await app.open('large.json', JSON.stringify({ users: Array.from({ length: 250_000 }, (_, i) => ({ id: i, name: `User ${i}`, code: `${'a'.repeat(30)}!` })) }));
  await page.evaluate(() => { let last = performance.now(); globalThis.longest = 0; const tick = () => { const now = performance.now(); globalThis.longest = Math.max(globalThis.longest, now - last); last = now; setTimeout(tick, 5); }; tick(); });
  await begin(app);
  await give(app, 's.json', JSON.stringify({ properties: { users: { items: { properties: { id: { maximum: 199_999 }, code: { pattern: '^(a+)+$' } } } } } }));
  await app.$('#tool-stop').click();
  await expect(said(app)).toHaveText('Stopped');
  // The map answers while the check runs.
  await app.$('#tool-acts').getByRole('button', { name: 'Check again' }).click();
  await app.$('#query').fill('$.users[7].id');
  await expect(app.$('#found')).toHaveText('Path found');
  await expect(said(app)).toHaveText('300,000 faults in 1,000,002 values. 4,000 are listed and marked: up to 2,000 of each rule, and 10,000 in all.', { timeout: 60_000 });
  await app.$('#tool').getByLabel('Show the faults of one rule').selectOption({ label: 'id: maximum 199999 (50,000)' });
  await app.$('#tool .list').press('Home');
  await expect.poll(() => app.crumbs()).toEqual(['$', 'users', '[200000]', 'id']);
  expect(await page.evaluate(() => globalThis.longest)).toBeLessThan(400);
});

onPhone('on a phone the faults come first in the sheet, and everything can be tapped', async ({ phone }) => {
  await phone.start();
  await phone.open('shop.json', doc, { button: '#choose' });
  await phone.menu('tools');
  await phone.$('#more-menu [data-act="tool:schema"]').tap();
  await phone.still('#tool');
  await checkTargets(phone, 'choosing a schema', false);
  await give(phone, 'shop.schema.json', schema.replace('"required"', '"$ref":"x.json","required"').replace('draft-07/schema#', 'draft-07/schema').replace('http://json-schema.org/draft-07/schema', 'https://json-schema.org/draft/2020-12/schema'));
  await expect(rows(phone).first()).toBeInViewport();
  await checkTargets(phone, 'faults', false);
  await rows(phone).first().tap();
  await expect(phone.$('#inspector')).toBeVisible();
  await expect(phone.$('#tool')).toHaveClass(/low/);
});
