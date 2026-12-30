// Make types: the panel, its choices, what it copies and saves, and a large document.
import { expect, test } from './app.js';
import { checkTargets, test as onPhone } from './phone.js';

const code = (app) => app.$('#tool .tool-code');
const said = (app) => app.$('#tool-said');
const box = (app, name) => app.page.getByRole('checkbox', { name });
const shop = '{"shop":"x","orders":[{"id":12345678901234567890,"when":"2026-01-02","note":null},{"id":1,"when":"2026-01-03","tags":["</script>"]}],"mix":[1,"a"]}';

test('types appear with their colours, follow the choices, and are copied and saved whole @everywhere', async ({ app, page, browserName }) => {
  await app.open('my-shop.json', shop);
  await page.keyboard.press('g');
  await expect(code(app)).toContainText('export interface MyShop {\n  shop: string;\n  orders: Order[];\n  mix: (string | number)[];\n}');
  await expect(said(app)).toHaveText('2 types from 15 values');
  await expect(code(app).locator('.c-word').first()).toHaveText('export');
  await expect(app.$('.types-notes')).toContainText('JSON.parse rounds large and long numbers, such as 12345678901234567890.');
  await box(app, 'Write type in place of interface').check();
  await expect(code(app)).toContainText('export type MyShop = {');
  // The language is kept for the next time, and the arrow keys change it.
  await page.getByRole('radio', { name: 'TypeScript' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(code(app)).toContainText('ID   uint64   `json:"id"`');
  await expect(page.getByRole('radio', { name: 'Go', exact: true })).toBeFocused();
  await page.getByLabel('Type name').fill('week report');
  await expect(code(app)).toContainText('type WeekReport struct {');
  const shown = await code(app).textContent();
  const file = await app.download(() => app.$('#tool-acts').getByRole('button', { name: 'Save' }).click());
  expect([file.name, file.bytes.toString()]).toEqual(['week_report.go', shown]);
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await app.$('#tool-acts').getByRole('button', { name: 'Copy' }).click();
    await expect(app.$('#said')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
  }
  await page.locator('#tool-close').click();
  await page.keyboard.press('g');
  await expect(code(app)).toContainText('type MyShop struct {');
});

test('the selected value is followed, and a change of the document is told', async ({ app, page }) => {
  await app.open('my-shop.json', shop);
  await page.keyboard.press('g');
  await page.getByLabel('Made from').selectOption({ label: 'The selected value' });
  await expect(app.$('#tool-body')).toContainText('No value is selected');
  await expect(app.$('#tool-acts')).toBeEmpty();
  await app.goTo('$.orders[1]');
  await expect(code(app)).toHaveText('export interface Order {\n  id: number;\n  /** A date, such as 2026-01-03. */\n  when: string;\n  tags: string[];\n}\n');
  await app.goTo('$.mix');
  await expect(code(app)).toHaveText('export type Mix = (string | number)[];\n');
  await app.edit('$.mix[1]', '2', { as: 'json' });
  await expect(app.$('#tool-stale')).toBeVisible();
  await app.$('#tool-again').click();
  await expect(code(app)).toHaveText('export type Mix = number;\n');
  await app.goTo('$.mix');
  await expect(code(app)).toHaveText('export type Mix = number[];\n');
});

test('a million values: the page stays awake, and the work can be stopped', async ({ app, page }) => {
  await page.evaluate(() => atlas.open(atlas.shop(75000), 'shop.json'));
  await expect(app.$('body')).toHaveAttribute('data-state', 'map', { timeout: 30_000 });
  // The longest time between two beats of the page while the tool works.
  await page.evaluate(() => { let last = performance.now(); globalThis.gap = 0; const beat = () => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; setTimeout(beat, 5); }; beat(); });
  await page.keyboard.press('g');
  await expect(said(app)).toHaveText(/^5 types from 1,2\d\d,\d{3} values$/, { timeout: 30_000 });
  await expect(code(app)).toContainText('shelves: Record<string, Shelf>;');
  expect(await page.evaluate(() => gap)).toBeLessThan(400);
  // Stopped at once, before it can end.
  await page.evaluate(() => { document.querySelector('.types-tick input').click(); document.getElementById('tool-stop').click(); });
  await expect(said(app)).toHaveText('Stopped');
  await box(app, 'Many similar keys are a dictionary').check();
  await expect(said(app)).toHaveText(/^5 types/, { timeout: 30_000 });
});

onPhone('on a phone everything is in reach', async ({ phone }) => {
  await phone.start();
  await phone.page.evaluate((text) => atlas.open(text, 'my-shop.json'), shop);
  await expect(phone.$('body')).toHaveAttribute('data-state', 'map');
  await phone.menu('tools');
  await phone.$('#more-menu [data-act="tool:types"]').tap();
  await expect(code(phone)).toContainText('export interface MyShop');
  await phone.$('#tool-size').tap();
  await phone.$('.types-form summary').tap();
  await phone.page.getByText('Kotlin', { exact: true }).tap();
  await expect(code(phone)).toContainText('data class MyShop(');
  await phone.still('#tool');
  await phone.$('#tool-body').evaluate((e) => { e.scrollTop = 0; });
  await checkTargets(phone, 'the tool', false);
  const wide = await phone.page.evaluate(() => [document.documentElement.scrollWidth, document.getElementById('tool-body').scrollWidth]);
  expect(Math.max(...wide)).toBeLessThanOrEqual(390);
});
