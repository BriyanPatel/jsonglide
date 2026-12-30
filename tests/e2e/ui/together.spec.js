// Features side by side: what one of them does while another is open, and that no work is lost.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const people = JSON.stringify({ users: Array.from({ length: 30 }, (_, i) => ({ id: i, name: `Ana ${i}`, email: `ana${i}@example.org`, city: 'Lisbon', price: i * 1.5, ok: true, note: 'x' })), shop: { name: 'Corner' } });
const act = (app, name) => app.$('#tool-acts').getByRole('button', { name, exact: true });
const focus = (page) => page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
// Changes a value the short way: the field is opened and what is typed is stored.
const change = (app) => app.edit('$.users[0].name', 'Changed');
const drop = async (page, all, x) => {
  const dataTransfer = await page.evaluateHandle((all) => { const d = new DataTransfer(); for (const [name, text, at] of all) d.items.add(new File([text], name, { lastModified: at })); return d; }, all);
  for (const what of ['dragenter', 'dragover', 'drop']) await page.dispatchEvent('body', what, { dataTransfer, clientX: x });
};

test('a result of jq does not replace unsaved changes without a question', async ({ app, page }) => {
  await app.open('old.json', people);
  await change(app);
  await expect(app.$('#edited')).toBeVisible();
  await app.$('#map').focus();
  await page.keyboard.press('j');
  await page.getByLabel('jq filter', { exact: true }).fill('.shop');
  await act(app, 'Show as a map').click();
  const asked = page.waitForEvent('dialog').then(async (d) => { const text = d.message(); await d.dismiss(); return text; });
  await act(app, 'Open as a document').click();
  expect(await asked).toContain('Your changes to old.json are not saved.');
  await expect(app.$('#name')).toHaveText('old.json');
  await expect(app.$('#edited')).toBeVisible();
  await expect(page.getByLabel('jq filter', { exact: true })).toHaveValue('.shop');
  page.once('dialog', (d) => d.accept());
  await act(app, 'Open as a document').click();
  await expect(app.$('#name')).toHaveText('old-jq.json');
});

test('what stands in an open field is stored before something else takes its place', async ({ app, page }) => {
  await app.open('typed.json', people);
  const name = () => page.evaluate(() => JSON.parse(document.getElementById('code').textContent).users[0].name);
  const open = async (text) => { await app.edit('$.users[0].name', text, { key: null }); };
  await page.keyboard.press('s');
  await open('To the table');
  await app.$('#views').getByText('Table').click();
  await expect.poll(name).toBe('To the table');
  await expect(app.$('#inline')).toBeHidden();
  await app.$('.grid').getByText('To the table').dblclick();
  await app.$('#inline-text').fill('To the map');
  await app.$('#views').getByText('Map', { exact: true }).click();
  await expect.poll(name).toBe('To the map');
  await open('While searching');
  await app.$('#query').fill('Corner');
  await expect(app.$('#found')).toHaveText(/^1/);
  await expect.poll(name).toBe('While searching');
  await app.$('#query').fill('');
  // What cannot be stored stays in the field with the reason, and the view comes back to it.
  await app.edit('$.users[0].id', '12x', { as: 'json', key: null });
  await app.$('#query').fill('Corner');
  await expect(app.$('#inline-error')).not.toBeEmpty();
  await expect(app.$('#inline-text')).toHaveValue('12x');
  await expect(app.$('#inline-text')).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.keyboard.press('s');
  await app.$('#query').fill('');
  // A second file is compared with what was typed, and not with what was there before.
  await open('Dropped upon');
  await drop(page, [['new.json', people]], 1000);
  await expect(app.$('.cmp-kinds')).toBeVisible();
  await page.keyboard.press('n');
  await expect(app.$('.cmp-side.old pre')).toHaveText('"Dropped upon"');
});

test('keys work after a choice in a panel, and the focus stays in the panel @everywhere', async ({ app, page }) => {
  await app.open('keys.json', people);
  await change(app);
  await app.$('#map').focus();
  await page.keyboard.press('g');
  await app.$('#tool').getByText('Kotlin').click();
  await expect(app.$('.types-result')).toContainText('data class');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(app.$('#edited')).toBeVisible();
  await page.keyboard.press('s');
  await expect.poll(() => app.source()).toContain('"Ana 0"');
  await app.$('#tool').getByText('Go', { exact: true }).click();
  await page.keyboard.press('o');
  await expect(app.$('#tool-title')).toHaveText('Check the data');
  // The button that was pressed goes, and the keys stay with the panel.
  await page.keyboard.press('j');
  await page.getByLabel('jq filter', { exact: true }).fill('.users');
  await act(app, 'Show as a map').focus();
  await page.keyboard.press('Enter');
  await expect(act(app, 'Back to the document')).toBeVisible();
  await expect.poll(() => focus(page)).toBe('tool');
  await page.keyboard.press('Escape');
  await expect(app.$('#tool')).toBeHidden();
  await page.keyboard.press('k');
  await page.getByRole('button', { name: 'Make a schema' }).focus();
  await page.keyboard.press('Enter');
  await expect(act(app, 'Check with it')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make a schema' })).toBeFocused();
  await act(app, 'Check with it').focus();
  await page.keyboard.press('Enter');
  await expect(app.$('#tool-said')).toContainText('It fits the schema');
  await expect.poll(() => focus(page)).toBe('tool');
});

test('a file that was stopped is gone, also when the open one is read in another way', async ({ app, page }) => {
  await app.open('small.csv', 'a;b\n1;x\n2;\n');
  await app.open('large.csv', `a,b\n${'1,2\n'.repeat(4e6)}`, { state: null });
  await app.$('#busy-stop').click();
  await expect(app.$('#said')).toHaveText('Stopped');
  await expect(app.$('#name')).toHaveText('small.csv');
  await app.$('#origin').click();
  await app.$('#origin-note').getByLabel('Empty cells').selectOption('null');
  await expect.poll(() => app.source()).toContain('"b": null');
  await expect(app.$('#name')).toHaveText('small.csv');
  // Excel writes UTF-16 too. The file keeps its name and the mark that Excel looks for, and the page tells the rest.
  await app.open('u16.csv', Buffer.from('\ufeffid\tnäme\n1\t漢\n', 'utf16le'));
  await app.$('#origin').click();
  await expect(app.$('#origin-note')).toContainText('The file is UTF-16. It is saved as UTF-8.');
  await page.keyboard.press('Escape');
  const file = await app.download(() => page.keyboard.press('ControlOrMeta+s'));
  expect([file.name, file.bytes.toString()]).toEqual(['u16.csv', '\ufeffid\tnäme\n1\t漢\n']);
});

test('a letter typed a moment before another file opens belongs to the old one', async ({ app, page }) => {
  await app.open('one.json', people);
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(app.$('.table-bar .size')).toHaveText('30 rows, 7 columns');
  await page.keyboard.press('s');
  await page.evaluate(async (text) => { document.getElementById('code').focus(); document.execCommand('insertText', false, ' '); await new Promise((go) => setTimeout(go, 71)); atlas.open(text, 'two.json'); }, '{"b":[{"c":1},{"c":2}]}');
  await expect(app.$('#name')).toHaveText('two.json');
  await expect(app.$('.table-bar .size')).toHaveText('2 rows, 1 column');
  await expect(app.$('#edited')).toBeHidden();
  // And the question comes even when the letter is not read yet.
  const asked = page.waitForEvent('dialog').then(async (d) => { const text = d.message(); await d.dismiss(); return text; });
  await page.evaluate(() => { document.getElementById('code').focus(); document.execCommand('insertText', false, ' '); const d = new DataTransfer(); d.items.add(new File(['{}'], 'three.json')); dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); });
  expect(await asked).toContain('Open three.json anyway?');
});

test('long messages of jq do not hold up the page', async ({ app, page }) => {
  await app.open('long.json', JSON.stringify({ users: Array.from({ length: 40000 }, (_, i) => ({ id: i, name: `User ${i}`, city: 'Lisbon' })) }));
  await app.$('#map').focus();
  await page.keyboard.press('j');
  await page.evaluate(() => { let last = performance.now(); globalThis.longest = 0; const tick = () => { const now = performance.now(); globalThis.longest = Math.max(globalThis.longest, now - last); last = now; setTimeout(tick, 5); }; tick(); });
  const field = page.getByLabel('jq filter', { exact: true });
  await field.fill('debug | length');
  await expect(app.$('.jq-said')).toContainText(/\["DEBUG:",\{"users":\[\{"id":0[^]*… 2,000 of [\d,]+ letters are shown$/);
  await field.fill('error');
  await expect(app.$('.jq-trouble')).toContainText(/2,000 of [\d,]+ letters are shown/);
  await field.fill('tojson | halt_error');
  await expect(app.$('.jq-trouble')).toContainText('{"users":[{"id":0');
  await field.fill('.users | length');
  await expect(app.$('.jq-out .tool-code')).toHaveText('40000');
  expect(await page.evaluate(() => globalThis.longest)).toBeLessThan(300);
});

test('the bottom line keeps its buttons, and a table without room has two lines above it', async ({ app, page }) => {
  await page.setViewportSize({ width: 900, height: 760 });
  await app.open('a-rather-long-name-of-a-file-2026-12.csv', `id,name,price\n${Array.from({ length: 30 }, (_, i) => `${i},Ana,${i}`).join('\n')}\n`);
  await expect(app.$('#said')).toContainText('is CSV');
  for (const width of [900, 1100, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    const fit = await app.$('#fit').boundingBox(), said = await app.$('#said').boundingBox(), out = await app.$('#out').boundingBox();
    expect(fit.x + fit.width, `Fit at ${width}`).toBeLessThanOrEqual(width);
    expect(said.x + said.width, `the message at ${width}`).toBeLessThanOrEqual(out.x + 1);
  }
  await page.setViewportSize({ width: 1100, height: 760 });
  await app.open('people.json', people);
  await page.keyboard.press('s');
  await app.$('#map').focus();
  await page.keyboard.press('g');
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(app.$('.table-bar .size')).toHaveText('30 rows, 7 columns');
  const bar = await app.$('.table-bar').boundingBox(), size = await app.$('.table-bar .size').boundingBox(), sieve = await app.$('.sieve').boundingBox();
  expect(size.x + size.width).toBeLessThanOrEqual(bar.x + bar.width);
  expect(sieve.width).toBeGreaterThan(200);
  // The picture is one of the map, which is behind the table.
  await app.$('#save').click();
  await expect(app.$('#save-menu [data-save=png-view]')).toBeDisabled();
  await expect(app.$('#save-menu [data-save=png-all]')).toBeEnabled();
});

test('tools go on with the next file, and say what became of a second one', async ({ app, page }) => {
  await app.open('one.json', people);
  await page.keyboard.press('g');
  await expect(app.$('.types-result')).toContainText('User');
  await app.open('two.json', '{"planets":[{"mass":1}]}');
  await expect(app.$('.types-result')).toContainText('Planet');
  await expect(app.$('.types-result')).not.toContainText('User');
  // The older of two files is broken, so it is shown and the other one is named.
  await drop(page, [['old.json', '{"a": 1,,}', 1000], ['new.json', '{"a":2}', 2000]], 100);
  await expect(app.$('#refused-title')).toBeVisible();
  await expect(app.$('#said')).toContainText('new.json was not compared, because old.json has a mistake.');
  // Another file comes while two are compared: there is nothing to run again.
  const large = JSON.stringify(Array.from({ length: 200000 }, (_, i) => ({ id: i, name: `n${i}`, v: [i] })));
  await app.open('large.json', large);
  await page.keyboard.press('d');
  await expect(app.$('.cmp-choose')).toBeVisible();
  await drop(page, [['larger.json', large.replace('n77', 'm77')]], 1000);
  await expect(app.$('#tool-busy')).toBeVisible();
  await app.open('small.json', '{"x":1}');
  await expect(app.$('.cmp-slot').first()).toContainText('small.json');
  await expect(app.$('#tool-busy')).toBeHidden();
  await expect(app.$('#tool-stale')).toBeHidden();
});

test('a comparison shows where long texts differ, keeps its options in sight, and gives sizes honestly', async ({ app, page }) => {
  const key = 'k'.repeat(200), z = 'z'.repeat(5000), far = 'é'.repeat(30000);
  await app.open('a.csv', `id,v,long,far,${key}\n1,007,${z}z,${far}a,p\n2,x,,,q\n`);
  await page.keyboard.press('d');
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose the second file' }).click();
  await (await choosing).setFiles({ name: 'b.yaml', mimeType: 'text/plain', buffer: Buffer.from(`- {id: 1, v: "007", long: ${z}y, far: ${far}b, ${key}: p}\n- {id: 2, v: x, long: "", far: "", ${key}: q}\n`) });
  await expect(app.$('.list-row')).toHaveCount(2);
  await expect(app.$('.list-row').first()).toContainText('…zzzz');
  await expect(app.$('.list-row').first()).toContainText('zz" → …zz');
  await expect(app.$('.list-row').first()).toContainText('zzy"');
  await page.keyboard.press('n');
  await expect(app.$('.cmp-side.new mark')).toHaveText('y');
  await page.keyboard.press('n');
  await expect(app.$('.cmp-side.old mark')).toHaveText('a');
  await expect(app.$('.cmp-side.new mark')).toHaveText('b');
  await app.$('.cmp-more summary').click();
  const panel = await app.$('#tool').boundingBox();
  for (const field of [page.getByLabel('Match list items'), page.getByLabel('1.0 and 1 are the same number')]) { const r = await field.boundingBox(); expect(r.x + r.width).toBeLessThanOrEqual(panel.x + panel.width - 10); }
  const report = (await app.download(() => act(app, 'Save report').click())).bytes.toString();
  expect(report).toMatch(/Old: <b>a\.csv<\/b>, CSV, [\d.]+ KB as JSON,/);
  expect(report).toMatch(/New: <b>b\.yaml<\/b>, YAML, [\d.]+ KB as JSON,/);
  expect(report).toMatch(/…<\/i>z+z&quot;[^]*…<\/i>z+y&quot;/);
});

test('the list of keys has those of tools and views', async ({ app, page }) => {
  await app.open('help.json', '{"a":1}');
  await page.keyboard.press('?');
  const line = (text) => app.$('#keys dl div').filter({ hasText: text });
  await expect(line('Next and previous difference').locator('kbd')).toHaveText(['N', 'P']);
  await expect(line('Back from a nested table').locator('kbd')).toHaveText(['Backspace']);
  await expect(line('Clear the selection, or close the tool').locator('kbd')).toHaveText(['Esc']);
  await expect(line('Save in the format of the file, open a file')).toBeVisible();
});

onPhone('on a phone the way back names the view, and fields for choices are high enough @everywhere', async ({ phone }) => {
  await phone.start();
  await phone.open('orders.csv', 'id,name\n1,Ana\n2,Bo\n', { button: '#choose' });
  await phone.menu();
  await phone.$('#more-views').getByText('Table').tap();
  await expect(phone.$('.grid')).toBeVisible();
  await expect(phone.$('#details')).toBeVisible();
  await phone.$('#toggle-source').tap();
  await expect(phone.$('#details')).toBeHidden();
  await expect(phone.$('#to-map')).toHaveText('Show the table');
  await phone.$('#to-map').tap();
  await expect(phone.$('.grid')).toBeVisible();
  await phone.menu('save');
  await phone.$('#more-menu [data-act=csv]').tap();
  await phone.still('#loss');
  await checkTargets(phone, 'the window for saving', false);
  await phone.$('#loss').getByRole('button', { name: 'Cancel' }).tap();
  await phone.menu('tools');
  await phone.$('#more-menu [data-act="tool:types"]').tap();
  await phone.still('#tool');
  await phone.$('.types-form summary').tap();
  await checkTargets(phone, 'Make types', false);
  await phone.$('#tool-close').tap();
  await phone.menu('tools');
  await phone.$('#more-menu [data-act="tool:compare"]').tap();
  await expect(phone.$('.cmp-choose')).toContainText('Old and new can be swapped afterwards.');
  await expect(phone.$('.cmp-choose')).not.toContainText('drop');
});

onPhone.describe('on a tablet', () => {
  onPhone.use({ size: [820, 1180] });
  onPhone('a message does not cover the head of a tool', async ({ phone }) => {
    await phone.start();
    await phone.open('orders.csv', 'id,name\n1,Ana\n2,Bo\n');
    await phone.menu('tools');
    await phone.$('#more-menu [data-act="tool:odd-ones"]').tap();
    await phone.still('#tool');
    await expect(phone.$('#said')).toContainText('is CSV');
    const said = await phone.$('#said').boundingBox(), tool = await phone.$('#tool').boundingBox();
    expect(said.x + said.width).toBeLessThanOrEqual(tool.x);
  });
});
